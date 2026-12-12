const idPattern = /^[a-f0-9]{24}$/
const keyPattern = /^[a-f0-9]{64}$/
const themes = new Set(["paper", "mint", "night"])
const headers = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "default-src 'none'; style-src 'self'; frame-ancestors 'none'; base-uri 'none'"
}
const json = (data, status = 200) => Response.json(data, {status, headers})
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("")
const random = size => hex(crypto.getRandomValues(new Uint8Array(size)))
const digest = async value => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))))
const escape = value => value.replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[char])

async function readPage(request) {
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") return null
  let size = 0
  const chunks = []
  for await (const chunk of request.body ?? []) {
    size += chunk.length
    if (size > 64000) return null
    chunks.push(chunk)
  }
  const data = await new Response(new Blob(chunks)).json().catch(() => null)
  const title = typeof data?.title === "string" ? data.title.trim() : ""
  const body = typeof data?.body === "string" ? data.body.trim() : ""
  if (!title || title.length > 100 || !body || body.length > 10000 || !themes.has(data.theme)) return null
  return {title, body, theme: data.theme}
}

function renderPage(page) {
  const title = escape(page?.title ?? "Page unavailable")
  const body = escape(page?.body ?? "This page may have been removed. Check the address and try again.")
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} · Quick Pages</title><link rel="stylesheet" href="/style.css"><body class="${page?.theme ?? "paper"}"><main class="published"><h1>${title}</h1><div class="body">${body}</div><footer><a href="/">Quick Pages</a></footer></main></body></html>`, {
    status: page ? 200 : 404,
    headers: {...headers, "Content-Type":"text/html; charset=utf-8"}
  })
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const [, section, id, extra] = url.pathname.split("/")
    if (extra !== undefined || (id !== undefined && !idPattern.test(id))) return renderPage()
    const {method} = request
    if (section === "p" && id && (method === "GET" || method === "HEAD")) {
      return renderPage(await env.DB.prepare("SELECT title, body, theme FROM pages WHERE id=?").bind(id).first())
    }
    if (section !== "api" || !["POST", "PUT", "DELETE", "GET"].includes(method)) return renderPage()
    if (method !== "GET") {
      if (request.headers.get("Origin") !== url.origin) return json({error:"Open Quick Pages to make changes."}, 403)
      const {success} = await env.WRITES.limit({key: request.headers.get("CF-Connecting-IP") ?? "local"})
      if (!success) return json({error:"Too many changes. Try again in a minute."}, 429)
    }
    if (!id && method === "POST") {
      const page = await readPage(request)
      if (!page) return json({error:"Enter a title, page text, and a theme."}, 400)
      const pageId = random(12)
      const key = random(32)
      await env.DB.prepare("INSERT INTO pages VALUES (?, ?, ?, ?, ?)")
        .bind(pageId, await digest(key), page.title, page.body, page.theme).run()
      return json({id:pageId, key}, 201)
    }
    if (!id || method === "POST") return json({error:"Page unavailable."}, 404)
    const key = request.headers.get("X-Page-Key") ?? ""
    if (!keyPattern.test(key)) return json({error:"Open your editing link."}, 403)
    const hash = await digest(key)
    const page = await env.DB.prepare("SELECT title, body, theme FROM pages WHERE id=? AND edit_hash=?")
      .bind(id, hash).first()
    if (!page) return json({error:"This editing link could not be opened."}, 404)
    if (method === "GET") return json(page)
    if (method === "DELETE") {
      await env.DB.prepare("DELETE FROM pages WHERE id=? AND edit_hash=?").bind(id, hash).run()
      return json({ok:true})
    }
    const update = await readPage(request)
    if (!update) return json({error:"Enter a title, page text, and a theme."}, 400)
    const result = await env.DB.prepare("UPDATE pages SET title=?, body=?, theme=? WHERE id=? AND edit_hash=?")
      .bind(update.title, update.body, update.theme, id, hash).run()
    return result.meta.changes ? json({ok:true}) : json({error:"This page was removed."}, 404)
  }
}
