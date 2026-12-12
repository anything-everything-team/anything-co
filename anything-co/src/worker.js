import { createRemoteJWKSet, jwtVerify } from "jose"
import { escape, renderDirectory, renderLaunchpad } from "./catalog.js"
import initial from "./default.json"
import { dashboardInbox } from "./inbox.js"
import { json, rateLimit, readJSON, RequestError } from "./http.js"
import { randomToken, hashToken } from "./shared.js"

const GOOGLE_KEYS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"))
const SESSION = "__Host-anything-admin"
const NONCE = "__Host-anything-nonce"
const DASH_SESSION = "__Host-anything-dashboard"
const DASH_NONCE = "__Host-anything-dashboard-nonce"
const WEEK = 7 * 86400

function addCookie(headers, name, value, age) {
  headers.append("Set-Cookie", `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`)
}

function readCookie(request, name) {
  const value = (request.headers.get("Cookie") ?? "").split(";").map(item => item.trim())
    .find(item => item.startsWith(name + "="))?.slice(name.length + 1)
  return /^[\w-]{43}$/.test(value ?? "") ? value : null
}

async function ownerSession(request, db) {
  const token = readCookie(request, SESSION)
  return token && await db.prepare(`
    SELECT 1 FROM sessions JOIN owner ON owner.subject = sessions.subject
    WHERE sessions.hash = ? AND expires_at > ?
  `).bind(await hashToken(token), Date.now()).first()
}

async function challenge(request, env, nonceName = NONCE) {
  await rateLimit(request, env, "challenge")
  const nonce = randomToken(32)
  const expires = Date.now() + 600000
  await env.DB.batch([
    env.DB.prepare("DELETE FROM challenges WHERE expires_at <= ?").bind(Date.now()),
    env.DB.prepare("INSERT INTO challenges VALUES (?, ?)").bind(await hashToken(nonce), expires)
  ])
  const headers = new Headers()
  addCookie(headers, nonceName, nonce, 600)
  return json({ nonce }, 200, headers)
}

async function signIn(request, env, keys, dashboard = false) {
  await rateLimit(request, env, "signin")
  const { credential, code } = await readJSON(request)
  const nonce = readCookie(request, dashboard ? DASH_NONCE : NONCE)
  if (!nonce || typeof credential !== "string" || credential.length > 11000) {
    throw new RequestError(401, "Start Google sign-in again.")
  }
  let subject
  let displayName=""
  let email=""
  try {
    const { payload } = await jwtVerify(credential, keys, {
      algorithms: ["RS256"], issuer: ["accounts.google.com", "https://accounts.google.com"],
      audience: env.GOOGLE_CLIENT_ID, requiredClaims: ["sub", "iat", "exp", "nonce"], maxTokenAge: "10 minutes"
    })
    if (payload.nonce !== nonce || !payload.sub || (payload.azp && payload.azp !== env.GOOGLE_CLIENT_ID)) throw new Error()
    subject = payload.sub
    displayName=typeof payload.name==="string"?payload.name.trim().slice(0,90):""
    email=payload.email_verified===true&&typeof payload.email==="string"?payload.email.trim().slice(0,200):""
  } catch {
    throw new RequestError(401, "Google sign-in could not be verified.")
  }
  const db = env.DB
  const consumed = await db.prepare("DELETE FROM challenges WHERE hash = ? AND expires_at > ? RETURNING hash")
    .bind(await hashToken(nonce), Date.now()).first()
  if (!consumed) throw new RequestError(401, "Sign-in expired. Try again.")

  if (dashboard) {
    const token = randomToken(32)
    await db.batch([
      db.prepare("DELETE FROM dashboard_sessions WHERE expires_at <= ?").bind(Date.now()),
      db.prepare("INSERT INTO dashboard_sessions VALUES (?, ?, ?)").bind(await hashToken(token),subject,Date.now()+WEEK*1000),
      db.prepare(`INSERT INTO dashboard_profiles(subject,name,email) VALUES(?,?,?)
        ON CONFLICT(subject) DO UPDATE SET name=excluded.name,email=excluded.email`).bind(subject,displayName,email)
    ])
    const headers = new Headers()
    addCookie(headers,DASH_SESSION,token,WEEK)
    addCookie(headers,DASH_NONCE,"",0)
    return json({signedIn:true},200,headers)
  }

  const owner = await db.prepare("SELECT subject FROM owner WHERE id = 1").first()
  if (!owner) {
    if (typeof code !== "string" || code.length > 256 || !env.ADMIN_SETUP_CODE || env.ADMIN_SETUP_CODE.length < 32) {
      throw new RequestError(403, "The first sign-in needs the site’s setup code.")
    }
    const [actual, expected] = await Promise.all([hashToken(code), hashToken(env.ADMIN_SETUP_CODE)])
    let difference = 0
    for (let i = 0; i < actual.length; i++) difference |= actual.charCodeAt(i) ^ expected.charCodeAt(i)
    if (difference) throw new RequestError(403, "The setup code is incorrect.")
    await db.prepare("INSERT INTO owner VALUES (1, ?) ON CONFLICT (id) DO NOTHING").bind(subject).run()
  }
  const token = randomToken(32)
  // Check the owner again in the insert itself so concurrent first sign-ins cannot both succeed.
  const session = await db.prepare(`
    INSERT INTO sessions (hash, subject, expires_at)
    SELECT ?, subject, ? FROM owner WHERE id = 1 AND subject = ? RETURNING hash
  `).bind(await hashToken(token), Date.now() + WEEK * 1000, subject).first()
  if (!session) throw new RequestError(403, "Use the Google account that owns this site.")
  await db.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(Date.now()).run()
  const headers = new Headers()
  addCookie(headers, SESSION, token, WEEK)
  addCookie(headers, NONCE, "", 0)
  return json({ signedIn: true }, 200, headers)
}

async function exchangeOfficeTicket(request,env) {
  if(request.method!=="POST") throw new RequestError(405,"Method unavailable.")
  const {ticket,verifier}=await readJSON(request)
  if(!/^[A-Za-z0-9_-]{43}$/.test(ticket??"")||!/^[a-f0-9]{64}$/.test(verifier??""))
    throw new RequestError(400,"The sign-in code is invalid.")
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier))
  const challenge=Array.from(new Uint8Array(hash),value=>value.toString(16).padStart(2,"0")).join("")
  const result=await env.DB.prepare(`DELETE FROM office_tickets WHERE hash=? AND challenge=? AND expires>? RETURNING subject`)
    .bind(await hashToken(ticket),challenge,Date.now()).first()
  if(!result)throw new RequestError(401,"This sign-in expired.")
  const profile=await env.DB.prepare("SELECT name,email FROM dashboard_profiles WHERE subject=?").bind(result.subject).first()
  return json({subject:result.subject,name:profile?.name??"",email:profile?.email??""})
}

async function dashboardApi(request,env,url,keys) {
  const action = url.pathname.slice("/api/dashboard/".length)
  const canGoogle = url.origin === env.PUBLIC_ORIGIN && Boolean(env.GOOGLE_CLIENT_ID)
  if (request.method === "POST") {
    if (request.headers.get("Origin") !== url.origin) throw new RequestError(403, "Open your dashboard to make changes.")
    if (action === "challenge" || action === "sign-in") {
      if (!canGoogle) throw new RequestError(403, "Google sign-in uses the main site address.")
      return action === "challenge" ? challenge(request,env,DASH_NONCE) : signIn(request,env,keys,true)
    }
  }
  const token = readCookie(request,DASH_SESSION)
  const hash = token && await hashToken(token)
  const account = hash && await env.DB.prepare("SELECT subject FROM dashboard_sessions WHERE hash=? AND expires_at>?")
    .bind(hash,Date.now()).first()
  if (request.method === "GET" && action === "session") return json({signedIn:Boolean(account),clientId:canGoogle ? env.GOOGLE_CLIENT_ID : null})
  if (!account) throw new RequestError(401, "Sign in to open your bookmarks.")
  const {subject} = account
  if (request.method === "GET" && action === "inbox") {
    await rateLimit(request,env,"inbox")
    return json(await dashboardInbox(env.DB,subject))
  }
  if (request.method === "GET" && action === "bookmarks") {
    const {results}=await env.DB.prepare("SELECT id,label,url,collection,pinned FROM bookmarks WHERE subject=? ORDER BY pinned DESC, collection COLLATE NOCASE, rowid DESC").bind(subject).all()
    return json(results)
  }
  if (request.method !== "POST") throw new RequestError(405,"Method unavailable.")
  if (action === "sign-out") {
    await env.DB.prepare("DELETE FROM dashboard_sessions WHERE hash=?").bind(hash).run()
    const headers=new Headers()
    addCookie(headers,DASH_SESSION,"",0)
    return json({ok:true},200,headers)
  }
  const input=await readJSON(request)
  if(action==="office-ticket"){
    if(!canGoogle||!/^[a-f0-9]{64}$/.test(input.challenge??""))throw new RequestError(400,"Open Anything Co Office to start sign-in.")
    await rateLimit(request,env,"office-ticket")
    const ticket=randomToken(32)
    await env.DB.batch([
      env.DB.prepare("DELETE FROM office_tickets WHERE expires<=?").bind(Date.now()),
      env.DB.prepare("INSERT INTO office_tickets VALUES(?,?,?,?)").bind(await hashToken(ticket),subject,input.challenge,Date.now()+90000)
    ])
    return json({ticket})
  }
  if (action === "remove") {
    if (!/^[\w-]{22}$/.test(input.id ?? "")) throw new RequestError(400,"Choose a saved link.")
    await env.DB.prepare("DELETE FROM bookmarks WHERE id=? AND subject=?").bind(input.id,subject).run()
    return json({ok:true})
  }
  if (action === "organize") {
    if (!/^[\w-]{22}$/.test(input.id ?? "") || typeof input.pinned !== "boolean") {
      throw new RequestError(400,"Choose a saved link and pin setting.")
    }
    const collection=field(input.collection,60,"collection name",true)
    const updated=await env.DB.prepare("UPDATE bookmarks SET collection=?, pinned=? WHERE id=? AND subject=?")
      .bind(collection,Number(input.pinned),input.id,subject).run()
    if (!updated.meta.changes) throw new RequestError(404,"Saved link unavailable.")
    return json({ok:true})
  }
  if (action !== "bookmarks") throw new RequestError(404,"Page unavailable.")
  const label=field(input.label,90,"bookmark label")
  const raw=field(input.url,1000,"website address")
  const collection=input.collection===undefined ? null : field(input.collection,60,"collection name",true)
  let link
  try { link=new URL(raw) } catch {}
  if (!link || !["https:","http:"].includes(link.protocol) || link.username || link.password || link.href.length>1000) {
    throw new RequestError(400,"Enter a complete HTTP or HTTPS address.")
  }
  const update=await env.DB.prepare(`INSERT INTO bookmarks(id,subject,label,url,collection)
    SELECT ?,?,?,?,COALESCE(?,'') WHERE (SELECT count(*) FROM bookmarks WHERE subject=?)<150 OR EXISTS(SELECT 1 FROM bookmarks WHERE subject=? AND url=?)
    ON CONFLICT(subject,url) DO UPDATE SET label=excluded.label, collection=COALESCE(?,bookmarks.collection)`)
    .bind(randomToken(16),subject,label,link.href,collection,subject,subject,link.href,collection).run()
  if (!update.meta.changes) throw new RequestError(409,"Remove a saved link before adding another.")
  return json({ok:true})
}
async function current(db) {
  const row = await db.prepare("SELECT content, revision FROM site WHERE id = 1").first()
  return row ? { content: JSON.parse(row.content), revision: row.revision } : { content: initial, revision: 0 }
}

function field(value, max, label, optional = false) {
  if (typeof value !== "string" || value.length > max || (!optional && !value.trim())) {
    throw new RequestError(400, `Check the ${label}. It can be up to ${max} characters.`)
  }
  return value.trim()
}

function roadmapLink(value) {
  if (value === undefined || value === "") return ""
  const input=field(value,500,"roadmap link",true)
  if(!input)return ""
  try {
    const url=new URL(input)
    if (!["https:","http:"].includes(url.protocol) || url.username || url.password || url.href.length>500) throw new Error()
    return url.href
  } catch { throw new RequestError(400,"Use a full website address for a roadmap link.") }
}

function validate(content) {
  if (!content || !Array.isArray(content.products) || content.products.length > 60 ||
      !Array.isArray(content.roadmap) || content.roadmap.length > 50) {
    throw new RequestError(400, "Use up to 60 products and 50 roadmap entries.")
  }
  return {
    heading: field(content.heading, 64, "heading"),
    intro: field(content.intro, 240, "introduction", true),
    comingSoon: field(content.comingSoon, 240, "closing note", true),
    roadmapTitle: field(content.roadmapTitle ?? "Roadmap", 76, "roadmap name"),
    products: content.products.map(entry => {
      let url
      try {
        url = new URL(field(entry?.url, 500, "product address"))
        if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.href.length > 500) throw new Error()
      } catch { throw new RequestError(400, "Each product needs a full website address starting with https:// or http://.") }
      return { title: field(entry?.title, 80, "product name"), description: field(entry.description, 300, "product description", true), url: url.href }
    }),
    roadmap: content.roadmap.map(entry => ({
      title: field(entry?.title, 80, "roadmap title"),
      description: field(entry.description, 300, "roadmap description", true),
      status: field(entry.status, 40, "roadmap status", true),
      phase: field(entry.phase ?? "", 48, "roadmap phase", true),
      url: roadmapLink(entry.url)
    }))
  }
}

async function api(request, env, url, keys) {
  const path = url.pathname
  if(path==="/api/office/exchange")return exchangeOfficeTicket(request,env)
  if (path.startsWith("/api/dashboard/")) return dashboardApi(request,env,url,keys)
  const canGoogle = url.origin === env.PUBLIC_ORIGIN && Boolean(env.GOOGLE_CLIENT_ID)
  if (request.method === "GET" && path === "/api/session") {
    const owner = await env.DB.prepare("SELECT 1 FROM owner WHERE id = 1").first()
    return json({ signedIn: Boolean(await ownerSession(request, env.DB)), needsSetup: !owner, clientId: canGoogle && (owner || env.ADMIN_SETUP_CODE?.length >= 32) ? env.GOOGLE_CLIENT_ID : null })
  }
  if (request.method === "POST") {
    const origin = request.headers.get("Origin")
    if (origin !== url.origin && (!env.PREVIEW_ORIGIN || origin !== env.PREVIEW_ORIGIN)) throw new RequestError(403, "Open the site to make changes.")
    if (path === "/api/challenge" || path === "/api/sign-in") {
      if (!canGoogle) throw new RequestError(403, "Google sign-in uses the configured site address.")
      return path === "/api/challenge" ? challenge(request, env) : signIn(request, env, keys)
    }
    if (path === "/api/sign-out") {
      const token = readCookie(request, SESSION)
      if (token) await env.DB.prepare("DELETE FROM sessions WHERE hash = ?").bind(await hashToken(token)).run()
      const headers = new Headers()
      addCookie(headers, SESSION, "", 0)
      return json({ signedIn: false }, 200, headers)
    }
  }

  if (path !== "/api/content") throw new RequestError(404, "Page unavailable.")
  if (!await ownerSession(request, env.DB)) throw new RequestError(401, "Sign in with the site owner’s Google account.")
  if (request.method === "GET") return json(await current(env.DB))
  if (request.method !== "POST") throw new RequestError(405, "That method is unavailable.")
  const { content, revision, archiveRoadmap } = await readJSON(request)
  if (!Number.isSafeInteger(revision) || revision < 0) throw new RequestError(400, "Reload the editor and try again.")
  const previous = await current(env.DB)
  if (previous.revision !== revision) throw new RequestError(409, "Another editor saved a newer version. Reload before publishing again.")
  const next = validate(content)
  const archive = previous.content.roadmapArchive ?? []
  if (archiveRoadmap === true) {
    if (archive.length >= 50) throw new RequestError(400, "The roadmap archive already holds 50 plans.")
    next.roadmapArchive = [{
      title: previous.content.roadmapTitle ?? "Roadmap",
      archivedAt: new Date().toISOString().slice(0, 10),
      entries: previous.content.roadmap,
      note: previous.content.comingSoon
    }, ...archive]
  } else {
    next.roadmapArchive = archive
  }
  const payload = JSON.stringify(next)
  const update = revision === 0
    ? env.DB.prepare("INSERT INTO site VALUES (1, ?, 1) ON CONFLICT (id) DO NOTHING RETURNING revision").bind(payload)
    : env.DB.prepare("UPDATE site SET content = ?, revision = revision + 1 WHERE id = 1 AND revision = ? RETURNING revision").bind(payload, revision)
  const saved = await update.first()
  if (!saved) throw new RequestError(409, "Another editor saved a newer version. Reload before publishing again.")
  return json(saved)
}

function roadmapRows(entries, heading = "h3") {
  return `<ol>${entries.map(entry => `<li><div><${heading}>${entry.url ? `<a class="roadmap-item-link" href="${escape(entry.url)}">${escape(entry.title)}</a>` : escape(entry.title)}</${heading}><p>${escape(entry.description)}</p></div>
    ${entry.status ? `<span class="status${entry.status === "Next" ? " next" : ""}">${escape(entry.status)}</span>` : ""}</li>`).join("")}</ol>`
}

function renderRoadmap(entries, navigation = false) {
  if (!entries.some(entry => entry.phase)) return roadmapRows(entries)
  const groups = []
  for (const entry of entries) {
    const title = entry.phase || "Other projects"
    if (groups.at(-1)?.title !== title) groups.push({title, entries: []})
    groups.at(-1).entries.push(entry)
  }
  const jumps = navigation ? `<nav class="phase-nav" aria-label="Roadmap phases">${groups.map((group,index) =>
    `<a href="#phase-${index + 1}">${escape(group.title)}</a>`).join("")}</nav>` : ""
  return jumps + groups.map((group,index) => `<section class="roadmap-phase"${navigation ? ` id="phase-${index + 1}"` : ""}>
    <h3>${escape(group.title)}</h3>${roadmapRows(group.entries,"h4")}</section>`).join("")
}

function renderArchive(content) {
  const archive = content.roadmapArchive ?? []
  return `<section class="hero archive-hero"><h1>Roadmap archive.</h1>
    <p>See earlier plans or open the latest roadmap on the homepage.</p></section>
    <section class="archive-current"><h2>Current roadmap</h2><p>${escape(content.roadmapTitle ?? "Roadmap")}</p>
    <a class="button" href="/#roadmap">View latest roadmap →</a></section>
    <section class="archive-list"><h2>Past roadmaps</h2>
    ${archive.length ? archive.map(roadmap => `<details><summary>${escape(roadmap.title)} <span>Archived ${escape(roadmap.archivedAt)}</span></summary>
      ${renderRoadmap(roadmap.entries)}<p class="upcoming">${escape(roadmap.note ?? "")}</p></details>`).join("") : "<p>No roadmaps have been archived yet.</p>"}</section>`
}

function render(content) {
  return renderDirectory(content) + `
    <section id="roadmap" class="roadmap">
      <div class="section-title"><h2>${escape(content.roadmapTitle ?? "Roadmap")}</h2><a href="/roadmaps">Roadmap archive →</a></div>
      ${renderRoadmap(content.roadmap,true)}
      <p class="upcoming">${escape(content.comingSoon)}</p>
    </section>`
}

export function makeWorker(keys = GOOGLE_KEYS) {
  return { async fetch(request, env) {
    const url = new URL(request.url)
    try {
      if (url.pathname.startsWith("/api/")) return await api(request, env, url, keys)
      if (url.pathname === "/admin.html" || url.pathname === "/admin/") return Response.redirect(new URL("/admin", url), 302)
      if (url.pathname === "/roadmaps/") return Response.redirect(new URL("/roadmaps", url), 302)
      if (url.pathname === "/dashboard/") return Response.redirect(new URL("/dashboard",url),302)
      const admin = url.pathname === "/admin"
      const dashboard = url.pathname === "/dashboard"
      const archive = url.pathname === "/roadmaps"
      if (!admin && !dashboard && !archive && !["/", "/index.html"].includes(url.pathname)) return new Response("Page unavailable.", { status: 404 })
      if (!["GET", "HEAD"].includes(request.method)) return new Response(null, { status: 405 })
      const asset = await env.ASSETS.fetch(new URL(admin ? "/admin.html" : dashboard ? "/dashboard.html" : "/index.html", url))
      const template = await asset.text()
      const markup = archive ? template.replace("<title>Anything Co</title>", "<title>Roadmap archive · Anything Co</title>") : template
      const skipCatalog = admin || (dashboard && /^[a-f0-9]{64}$/.test(url.searchParams.get("office") ?? ""))
      const renderPage = dashboard ? renderLaunchpad : archive ? renderArchive : render
      const rendered = skipCatalog ? "" : renderPage((await current(env.DB)).content)
      const googleStyles = admin || dashboard ? " 'unsafe-inline'" : ""
      const googleImages = admin || dashboard ? " img-src 'self' data:;" : ""
      return new Response(request.method === "HEAD" ? null : markup.replace("<!-- CONTENT -->", () => rendered), {
        headers: {
          "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff", "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
          "Referrer-Policy": "strict-origin-when-cross-origin",
          "Content-Security-Policy": `default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; style-src 'self' https://accounts.google.com/gsi/style${googleStyles};${googleImages} frame-src https://accounts.google.com/gsi/; connect-src 'self' https://accounts.google.com/gsi/; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`
        }
      })
    } catch (error) {
      if (error instanceof RequestError) return json({ error: error.message }, error.status)
      console.error("Anything Co request failed", error.name)
      return json({ error: "Something went wrong. Try again." }, 500)
    }
  } }
}

export default makeWorker()
