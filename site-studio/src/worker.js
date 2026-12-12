const themes = new Set(["studio","market","night"])
const slugPattern = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/
const pagePattern = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2,"0")).join("")
const digest = async value => hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))))
const escape = value => value.replace(/[&<>"']/g,char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[char])
const headers = {"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"}
const json = (value,status=200) => Response.json(value,{status,headers})
const error = (message,status) => json({error:message},status)
const text = value => typeof value === "string" ? value.trim() : ""
function safeUrl(value) {
  const source = text(value)
  if (!source) return ""
  let url
  try { url = new URL(source) } catch {}
  if (source.length > 500 || !url || url.protocol !== "https:" || url.username || url.password) throw new Error("Use a complete HTTPS address for image and button links.")
  return url.href
}
const blockOrder=["text","photo","gallery","schedule","button"]

function blockLines(value,limit,readLine) {
  if (value === undefined || value === "") return []
  if (typeof value !== "string" || value.length>6500) throw new Error("Check the page blocks.")
  const lines=value.split(/\r?\n/).map(line=>line.trim()).filter(Boolean)
  if (lines.length>limit) throw new Error(`Use up to ${limit} lines per block.`)
  return lines.map(line=>{
    const cut=line.indexOf("|")
    if (cut<0) throw new Error("Separate the two parts of each block line with |.")
    return readLine(line.slice(0,cut).trim(),line.slice(cut+1).trim())
  })
}
async function read(request) {
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") throw new Error("Send site details in JSON.")
  const chunks = []
  let size = 0
  for await (const chunk of request.body ?? []) {
    size += chunk.length
    if (size > 128000) throw new Error("Site details are too large.")
    chunks.push(chunk)
  }
  const input = await new Response(new Blob(chunks)).json().catch(() => null)
  const name = text(input?.name)
  const description = text(input?.description)
  const theme = text(input?.theme)
  if (!name || name.length > 80 || description.length > 300 || !themes.has(theme)) throw new Error("Check the site name, description, and theme.")
  if (!Array.isArray(input.pages) || !input.pages.length || input.pages.length > 8) throw new Error("Add between 1 and 8 pages.")
  const used = new Set()
  const pages = input.pages.map(page => {
    const title = text(page?.title)
    const slug = text(page?.slug)
    const body = text(page?.body)
    const label = text(page?.label)
    const link = safeUrl(page?.link)
    if (!title || title.length > 80 || !pagePattern.test(slug) || !body || body.length > 6000 || label.length > 48 || Boolean(label) !== Boolean(link)) {
      throw new Error("Each page needs a title, address, and text. A button needs both a label and a link.")
    }
    if (used.has(slug)) throw new Error("Use a different address for each page.")
    used.add(slug)
    const gallery=blockLines(page.gallery,8,(url,caption)=>{
      const image=safeUrl(url)
      if(!image || !caption || caption.length>150) throw new Error("Each gallery image needs an HTTPS address and a short description.")
      return {image,caption}
    })
    const schedule=blockLines(page.schedule,12,(date,event)=>{
      if(!date || date.length>80 || !event || event.length>160) throw new Error("Each schedule entry needs a time and an event.")
      return {date,event}
    })
    const order=typeof page.blockOrder === "string" ? page.blockOrder.split(",") : blockOrder
    if(order.length!==blockOrder.length || !blockOrder.every(block=>order.includes(block))) throw new Error("Choose a valid block order.")
    return {title,slug,body,label,link,image:safeUrl(page.image),gallery,schedule,blockOrder:order}
  })
  return {name,description,theme,pages,logo:safeUrl(input.logo),revision:input.revision}
}
function sitePage(site,slug,pageSlug,custom = false) {
  const base = custom ? "" : "/s/"+slug
  const page = site && (pageSlug ? site.pages.find(page => page.slug === pageSlug) : site.pages[0])
  const title = escape(page?.title ?? "Page unavailable")
  const browserTitle = site ? `${title} · ${escape(site.name)}` : title
  const top = site ? `<a class="site-brand" href="${base || "/"}">${site.logo ? `<img src="${escape(site.logo)}" alt="">` : ""}${escape(site.name)}</a>` : '<a class="site-brand" href="/">Site Studio</a>'
  const navigation = site ? site.pages.map((item,index) => `<a href="${index ? base + "/" + item.slug : base || "/"}"${item === page ? ' aria-current="page"' : ""}>${escape(item.title)}</a>`).join("") : ""
  const image = page?.image ? `<img class="page-image" src="${escape(page.image)}" alt="" referrerpolicy="no-referrer">` : ""
  const button = page?.link ? `<a class="order" rel="noreferrer" href="${escape(page.link)}">${escape(page.label)} ↗</a>` : ""
  const blocks={
    text: `<p class="page-copy">${escape(page?.body ?? "Check the website address and try again.")}</p>`,
    photo: image,
    gallery: page?.gallery?.length ? `<section class="page-gallery" aria-label="Photo gallery">${page.gallery.map(item=>`<figure><img src="${escape(item.image)}" alt="${escape(item.caption)}" loading="lazy" referrerpolicy="no-referrer"><figcaption>${escape(item.caption)}</figcaption></figure>`).join("")}</section>` : "",
    schedule: page?.schedule?.length ? `<section class="page-schedule"><h2>Schedule</h2><dl>${page.schedule.map(item=>`<div><dt>${escape(item.date)}</dt><dd>${escape(item.event)}</dd></div>`).join("")}</dl></section>` : "",
    button
  }
  const content=(page?.blockOrder ?? ["photo","text","gallery","schedule","button"]).map(name=>blocks[name]).join("")
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="description" content="${escape(site?.description ?? "A Site Studio website.")}"><title>${browserTitle}</title><link rel="icon" href="/logo.png"><link rel="stylesheet" href="/store.css"></head><body class="${site?.theme ?? "studio"}"><header class="site-header">${top}<nav aria-label="Pages">${navigation}</nav></header><main><header><h1>${title}</h1></header>${content}<footer><a href="https://sitestudio.anything-co.workers.dev/">Made with Site Studio</a></footer></main></body></html>`,{
    status:page ? 200 : 404,
    headers:{...headers,"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"default-src 'none'; img-src 'self' https:; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"}
  })
}
function customHosts(env) {
  if (!env.CUSTOM_HOSTS) return {}
  try {
    const hosts = JSON.parse(env.CUSTOM_HOSTS)
    return hosts && typeof hosts === "object" && !Array.isArray(hosts) ? hosts : {}
  } catch { return {} }
}

function customSlug(env, host) {
  const hosts = customHosts(env)
  return Object.hasOwn(hosts,host) && typeof hosts[host] === "string" && slugPattern.test(hosts[host]) ? hosts[host] : ""
}
export default {
  async fetch(request,env) {
    const url = new URL(request.url)
    const {method} = request
    const mapped = customSlug(env,url.hostname)
    if (mapped) {
      if (!["GET","HEAD"].includes(method)) return error("Method unavailable.",405)
      if (["/logo.png","/store.css"].includes(url.pathname)) return env.ASSETS.fetch(request)
      const page = url.pathname === "/" ? "" : url.pathname.slice(1).replace(/\/$/,"")
      if (page && !pagePattern.test(page)) return sitePage()
      const row = await env.DB.prepare("SELECT data FROM sites WHERE slug=?").bind(mapped).first()
      return sitePage(row && JSON.parse(row.data),mapped,page,true)
    }
    if (!url.pathname.startsWith("/api/") && !url.pathname.startsWith("/s/")) return env.ASSETS.fetch(request)
    const publicPath = url.pathname.match(/^\/s\/([^/]+)(?:\/([^/]+))?\/?$/)
    if (publicPath && (method === "GET" || method === "HEAD")) {
      const [,slug,page] = publicPath
      if (!slugPattern.test(slug) || (page && !pagePattern.test(page))) return sitePage()
      const result = await env.DB.prepare("SELECT data FROM sites WHERE slug=?").bind(slug).first()
      return sitePage(result && JSON.parse(result.data),slug,page)
    }
    const path = url.pathname.match(/^\/api\/sites(?:\/([^/]+))?$/)
    if (!path) return error("Page unavailable.",404)
    const slug = path[1]
    if (slug && !slugPattern.test(slug)) return error("Site unavailable.",404)
    if (method !== "GET") {
      if (request.headers.get("Origin") !== url.origin) return error("Open Site Studio to make changes.",403)
      const {success} = await env.WRITES.limit({key:request.headers.get("CF-Connecting-IP") ?? "local"})
      if (!success) return error("Too many changes. Try again in a minute.",429)
    }
    if (method === "POST" && !slug) {
      const proposed = request.headers.get("X-Site-Slug") ?? ""
      if (!slugPattern.test(proposed)) return error("Use 3–40 lowercase letters, numbers, or hyphens for the site address.",400)
      let details
      try { details = await read(request) } catch (issue) { return error(issue.message,400) }
      const key = hex(crypto.getRandomValues(new Uint8Array(32)))
      const result = await env.DB.prepare("INSERT INTO sites (slug,edit_hash,data) VALUES (?,?,?) ON CONFLICT(slug) DO NOTHING")
        .bind(proposed,await digest(key),JSON.stringify(details)).run()
      return result.meta.changes ? json({slug:proposed,key,revision:1},201) : error("That site address is taken. Try another.",409)
    }
    if (!slug || !["GET","PUT","DELETE"].includes(method)) return error("Page unavailable.",404)
    const key = request.headers.get("X-Site-Key") ?? ""
    if (!/^[a-f0-9]{64}$/.test(key)) return error("Open your private site editing link.",403)
    const hash = await digest(key)
    const site = await env.DB.prepare("SELECT data,revision FROM sites WHERE slug=? AND edit_hash=?").bind(slug,hash).first()
    if (!site) return error("This site or editing link could not be found.",404)
    if (method === "GET") return json({...JSON.parse(site.data),revision:site.revision})
    if (method === "DELETE") {
      if (Object.values(customHosts(env)).includes(slug)) return error("Disconnect the custom domain before deleting this publication.",409)
      await env.DB.prepare("DELETE FROM sites WHERE slug=? AND edit_hash=?").bind(slug,hash).run()
      return json({ok:true})
    }
    let details
    try { details = await read(request) } catch (issue) { return error(issue.message,400) }
    const result = await env.DB.prepare("UPDATE sites SET data=?,revision=revision+1 WHERE slug=? AND edit_hash=? AND revision=? RETURNING revision")
      .bind(JSON.stringify(details),slug,hash,Number.isSafeInteger(details.revision) ? details.revision : -1).first()
    return result ? json(result) : error("The site changed in another tab. Reload the editor and try again.",409)
  }
}
