import { createRemoteJWKSet, jwtVerify } from "jose"
import { json, rateLimit, readJSON, RequestError } from "./http.js"
import { countOpen, createLink, linkDestination, listLinks, manageLink, SLUG } from "./links.js"
import { LiveRoom } from "./live-room.js"
import { createNote, manageNote, readNote } from "./notes.js"
import { ROOM_ID, ROOM_TTL, hashToken, randomToken } from "./shared.js"

export { LiveRoom }

const SESSION_COOKIE = "__Host-linkdesk"
const CHALLENGE_COOKIE = "__Host-linkdesk-nonce"
const SESSION_MAX_AGE = 7 * 24 * 60 * 60
const CHALLENGE_MAX_AGE = 10 * 60
const GOOGLE_KEYS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"))
const PAGES = new Set(["/", "/index.html", "/note", "/live", "/privacy", "/account/links"])
const PAGE_PREFIXES = ["/n/", "/live/", "/peek/", "/manage/"]

function cookie(name, value, maxAge) {
  return `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`
}

function readCookie(request, name) {
  const value = request.headers.get("Cookie")?.split(";").map(item => item.trim())
    .find(item => item.startsWith(`${name}=`))?.slice(name.length + 1)
  return value && /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null
}

function sameOrigin(request, env) {
  const origin = request.headers.get("Origin")
  return origin === new URL(request.url).origin || (env.PREVIEW_ORIGIN && origin === env.PREVIEW_ORIGIN)
}

async function sessionAccount(request, env) {
  const token = readCookie(request, SESSION_COOKIE)
  if (!token) return null
  const row = await env.DB.prepare("SELECT account_id FROM sessions WHERE token_hash = ? AND expires_at > ?")
    .bind(await hashToken(token), Date.now()).first()
  return row?.account_id ?? null
}

async function challenge(request, env) {
  if (new URL(request.url).origin !== env.PUBLIC_ORIGIN || !env.GOOGLE_CLIENT_ID) {
    throw new RequestError(400, "Google sign-in is available at the published LinkDesk address.")
  }

  await rateLimit(request, env, "sign-in")
  const nonce = randomToken(32)
  await env.DB.prepare("INSERT INTO login_challenges (nonce_hash, expires_at) VALUES (?, ?)")
    .bind(await hashToken(nonce), Date.now() + CHALLENGE_MAX_AGE * 1000).run()

  const headers = new Headers()
  headers.append("Set-Cookie", cookie(CHALLENGE_COOKIE, nonce, CHALLENGE_MAX_AGE))
  return json({ nonce }, 200, headers)
}

async function signIn(request, env) {
  const { credential } = await readJSON(request)
  const nonce = readCookie(request, CHALLENGE_COOKIE)
  if (!nonce || typeof credential !== "string" || credential.length > 11000) {
    throw new RequestError(401, "Start Google sign-in again.")
  }

  let accountId
  try {
    const { payload } = await jwtVerify(credential, GOOGLE_KEYS, {
      algorithms: ["RS256"],
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: env.GOOGLE_CLIENT_ID,
      requiredClaims: ["sub", "exp", "iat", "nonce"],
      maxTokenAge: "10 minutes",
      clockTolerance: 10
    })
    if (payload.nonce !== nonce || (payload.azp && payload.azp !== env.GOOGLE_CLIENT_ID)) throw new Error("Credential mismatch")
    if (typeof payload.sub !== "string" || !payload.sub) throw new Error("Missing account")
    accountId = payload.sub
  } catch {
    throw new RequestError(401, "Google sign-in could not be verified. Try again.")
  }

  const accepted = await env.DB.prepare("DELETE FROM login_challenges WHERE nonce_hash = ? AND expires_at > ? RETURNING nonce_hash")
    .bind(await hashToken(nonce), Date.now()).first()
  if (!accepted) throw new RequestError(401, "This sign-in request expired. Start again.")

  const token = randomToken(32)
  const oldToken = readCookie(request, SESSION_COOKIE)
  const insert = env.DB.prepare("INSERT INTO sessions (token_hash, account_id, expires_at) VALUES (?, ?, ?)")
    .bind(await hashToken(token), accountId, Date.now() + SESSION_MAX_AGE * 1000)
  if (oldToken) {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await hashToken(oldToken)),
      insert
    ])
  } else {
    await insert.run()
  }

  const headers = new Headers()
  headers.append("Set-Cookie", cookie(SESSION_COOKIE, token, SESSION_MAX_AGE))
  headers.append("Set-Cookie", cookie(CHALLENGE_COOKIE, "", 0))
  return json({ signedIn: true }, 200, headers)
}

async function signOut(request, env) {
  const token = readCookie(request, SESSION_COOKIE)
  if (token) await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await hashToken(token)).run()
  const headers = new Headers({ "Set-Cookie": cookie(SESSION_COOKIE, "", 0) })
  return json({ signedIn: false }, 200, headers)
}

async function createRoom(request, env) {
  await rateLimit(request, env, "rooms")
  const roomId = randomToken(16)
  const senderToken = randomToken(24)
  const recipientToken = randomToken(24)
  const expiresAt = Date.now() + ROOM_TTL
  const [senderHash, recipientHash] = await Promise.all([hashToken(senderToken), hashToken(recipientToken)])
  const room = env.LIVE_ROOMS.getByName(roomId)
  if (!(await room.initialize(senderHash, recipientHash, expiresAt))) {
    throw new RequestError(503, "Could not start a session. Try again.")
  }
  return json({ roomId, senderToken, recipientToken, expiresAt }, 201)
}

async function api(request, env, url) {
  const path = url.pathname
  if (request.method === "GET" && path === "/api/auth/session") {
    return json({
      signedIn: Boolean(await sessionAccount(request, env)),
      googleClientId: url.origin === env.PUBLIC_ORIGIN ? env.GOOGLE_CLIENT_ID : null
    })
  }
  if (request.method === "GET" && path === "/api/links/mine") {
    return listLinks(env, await sessionAccount(request, env), url.searchParams)
  }
  const preview = /^\/api\/links\/([^/]+)\/preview$/.exec(path)
  if (request.method === "GET" && preview && SLUG.test(preview[1])) {
    const link = await linkDestination(env, preview[1])
    if (!link) throw new RequestError(404, "This short link is unavailable.")
    return json(link)
  }

  const live = /^\/api\/live\/([^/]+)\/socket$/.exec(path)
  if (live && ROOM_ID.test(live[1]) && request.method === "GET") {
    if (!sameOrigin(request, env)) throw new RequestError(403, "Open the session from LinkDesk.")
    return env.LIVE_ROOMS.getByName(live[1]).fetch(request)
  }

  if (request.method !== "POST") throw new RequestError(405, "This request uses the wrong method.")
  if (!sameOrigin(request, env)) throw new RequestError(403, "Make this request from LinkDesk.")

  switch (path) {
    case "/api/auth/challenge": return challenge(request, env)
    case "/api/auth/google": return signIn(request, env)
    case "/api/auth/logout": return signOut(request, env)
    case "/api/links": return createLink(request, env, await sessionAccount(request, env))
    case "/api/notes": return createNote(request, env)
    case "/api/live": return createRoom(request, env)
  }

  const link = /^\/api\/links\/([^/]+)\/(manage|delete)$/.exec(path)
  if (link && SLUG.test(link[1])) {
    return manageLink(request, env, link[1], await sessionAccount(request, env), link[2] === "delete")
  }
  const note = /^\/api\/notes\/([^/]+)\/(read|manage|delete)$/.exec(path)
  if (note && ROOM_ID.test(note[1])) {
    if (note[2] === "read") return readNote(request, env, note[1])
    return manageNote(request, env, note[1], note[2] === "delete")
  }
  throw new RequestError(404, "That action was not found.")
}

async function page(request, env, url, status = 200) {
  const asset = await env.ASSETS.fetch(new Request(new URL("/index.html", url), { method: request.method }))
  const headers = new Headers(asset.headers)
  const socketOrigins = [`${url.protocol === "https:" ? "wss" : "ws"}://${url.host}`]
  if (env.PREVIEW_ORIGIN) socketOrigins.push(`wss://${new URL(env.PREVIEW_ORIGIN).host}`)
  const privatePage = PAGE_PREFIXES.some(prefix => url.pathname.startsWith(prefix)) || url.pathname === "/account/links"
  headers.set("Cache-Control", "no-store")
  headers.set("Referrer-Policy", privatePage ? "no-referrer" : "strict-origin-when-cross-origin")
  if (privatePage) headers.set("X-Robots-Tag", "noindex, nofollow")
  headers.set("X-Content-Type-Options", "nosniff")
  headers.set("Cross-Origin-Opener-Policy", "same-origin-allow-popups")
  headers.set("Content-Security-Policy", [
    "default-src 'self'",
    "script-src 'self' https://accounts.google.com/gsi/client",
    "style-src 'self' https://accounts.google.com/gsi/style",
    "img-src 'self' data:",
    `connect-src 'self' ${socketOrigins.join(" ")} https://accounts.google.com/gsi/`,
    "frame-src https://accounts.google.com/gsi/",
    "form-action 'self'",
    "base-uri 'none'",
    "object-src 'none'",
    "frame-ancestors 'none'"
  ].join("; "))
  return new Response(asset.body, { headers, status })
}

export default {
  async fetch(request, env, context) {
    const url = new URL(request.url)
    try {
      if (url.pathname.startsWith("/api/")) return await api(request, env, url)
      if (request.method !== "GET" && request.method !== "HEAD") {
        throw new RequestError(405, "This request uses the wrong method.")
      }
      if (url.pathname === "/favicon.ico") return new Response(null, { status: 204 })
      if (PAGES.has(url.pathname) || PAGE_PREFIXES.some(prefix => url.pathname.startsWith(prefix))) {
        return await page(request, env, url)
      }

      const slug = url.pathname.slice(1)
      if (SLUG.test(slug)) {
        const link = await linkDestination(env, slug)
        if (link) {
          if (request.method === "GET") context.waitUntil(countOpen(env, slug))
          return new Response(null, {
            status: 302,
            headers: { "Location": link.destination, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" }
          })
        }
      }
      return await page(request, env, url, 404)
    } catch (error) {
      if (error instanceof RequestError) return json({ error: error.message }, error.status)
      console.error("LinkDesk request failed", error.name)
      return json({ error: "Something went wrong. Try again." }, 500)
    }
  },

  async scheduled(_, env) {
    const now = Date.now()
    await env.DB.batch([
      env.DB.prepare("DELETE FROM links WHERE expires_at <= ?").bind(now),
      env.DB.prepare("DELETE FROM notes WHERE expires_at <= ?").bind(now),
      env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(now),
      env.DB.prepare("DELETE FROM login_challenges WHERE expires_at <= ?").bind(now)
    ])
  }
}
