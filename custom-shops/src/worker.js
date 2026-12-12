const themes = new Set(["studio","market","night"])
const currencies = new Set(["USD","CAD","EUR","GBP","AUD"])
const slugPattern = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2,"0")).join("")
const digest = async value => hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))))
const escape = value => value.replace(/[&<>"']/g,char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[char])
const headers = {"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"}
const json = (data,status=200) => Response.json(data,{status,headers})
const err = (message,status) => json({error:message},status)
const text = value => typeof value === "string" ? value.trim() : ""

function safeLink(value) {
  const raw = text(value)
  if (!raw) return ""
  if (raw.length > 500) throw new Error("Keep links under 500 characters.")
  let url
  try { url = new URL(raw) } catch {}
  if (!url || url.protocol !== "https:" || url.username || url.password) throw new Error("Use a complete HTTPS address for each image and order link.")
  return url.href
}

async function readObject(request) {
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") throw new Error("Send shop details as JSON.")
  let size = 0
  const chunks = []
  for await (const chunk of request.body ?? []) {
    size += chunk.length
    if (size > 90000) throw new Error("Shop details are too long.")
    chunks.push(chunk)
  }
  return new Response(new Blob(chunks)).json().catch(() => null)
}

async function read(request) {
  const data = await readObject(request)
  const name = text(data?.name)
  const description = text(data?.description)
  const theme = text(data?.theme)
  const currency = text(data?.currency)
  if (!name || name.length > 80 || description.length > 600 || !themes.has(theme) || !currencies.has(currency)) throw new Error("Check your shop name, description, theme, and currency.")
  if (!Array.isArray(data.products) || data.products.length < 1 || data.products.length > 24) throw new Error("Add between 1 and 24 products.")
  const products = data.products.map(product => {
    const name = text(product?.name)
    const description = text(product?.description)
    const price = product?.price
    if (!name || name.length > 100 || description.length > 360 || !Number.isInteger(price) || price < 0 || price > 99999999) {
      throw new Error("Each product needs a name and a valid price.")
    }
    return {name,description,price,available:product.available === true,image:safeLink(product.image),order:safeLink(product.order)}
  })
  return {name,description,theme,currency,products,logo:safeLink(data.logo),revision:data.revision}
}

function storePage(data, slug) {
  const title = escape(data?.name ?? "Shop unavailable")
  const formatter = new Intl.NumberFormat("en",{style:"currency",currency:data?.currency ?? "USD",currencyDisplay:"code"})
  const articles = data?.products.map((product,index) => {
    const image = product.image ? `<img src="${escape(product.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""
    const action = !product.available ? '<span class="availability">Sold out</span>' :
      product.order ? `<a class="order" href="${escape(product.order)}" rel="noreferrer">Order ↗</a>` : `<a class="order" href="https://shops.anything-co.workers.dev/inquiry.html#${slug}.${index}">Ask to order ↗</a>`
    return `<article>${image}<div class="details"><h2>${escape(product.name)}</h2><p class="price">${escape(formatter.format(product.price/100))}</p><p class="description">${escape(product.description)}</p>${action}</div></article>`
  }).join("") ?? ""
  const logo = data?.logo ? `<img class="store-logo" src="${escape(data.logo)}" alt="" referrerpolicy="no-referrer">` : ""
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="description" content="${escape(data?.description ?? "A Custom Shops storefront.")}"><title>${title}</title><link rel="icon" href="/logo.png"><link rel="stylesheet" href="/store.css"></head><body class="${data?.theme ?? "studio"}"><main><header>${logo}<h1>${title}</h1><p>${escape(data?.description ?? "Check the shop address and try again.")}</p></header><div class="catalog">${articles}</div><footer><a href="https://shops.anything-co.workers.dev/">Made with Custom Shops</a></footer></main></body></html>`,{
    status:data ? 200 : 404,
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
      if (!["GET","HEAD"].includes(method)) return err("Method unavailable.",405)
      if (["/logo.png","/store.css"].includes(url.pathname)) return env.ASSETS.fetch(request)
      if (url.pathname !== "/") return storePage()
      const row = await env.DB.prepare("SELECT data FROM shops WHERE slug=?").bind(mapped).first()
      return storePage(row && JSON.parse(row.data),mapped)
    }
    if (!url.pathname.startsWith("/api/") && !url.pathname.startsWith("/s/")) return env.ASSETS.fetch(request)
    const storefront = url.pathname.match(/^\/s\/([^/]+)\/?$/)
    if (storefront && (method === "GET" || method === "HEAD")) {
      if (!slugPattern.test(storefront[1])) return storePage()
      const result = await env.DB.prepare("SELECT data FROM shops WHERE slug=?").bind(storefront[1]).first()
      return storePage(result && JSON.parse(result.data),storefront[1])
    }
    const path = url.pathname.match(/^\/api\/shops(?:\/([^/]+)(?:\/(inquiries))?)?$/)
    if (!path) return err("Page unavailable.",404)
    const slug = path[1]
    if (slug && !slugPattern.test(slug)) return err("Shop unavailable.",404)
    if (method !== "GET") {
      if (request.headers.get("Origin") !== url.origin) return err("Open Custom Shops to make changes.",403)
      const {success} = await env.WRITES.limit({key:request.headers.get("CF-Connecting-IP") ?? "local"})
      if (!success) return err("Too many changes. Try again in a minute.",429)
    }
    if (path[2] && method === "POST") {
      const input = await readObject(request).catch(() => null)
      const contact = text(input?.contact)
      const message = text(input?.message)
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact) || contact.length > 160 || !message || message.length > 800 ||
        !Number.isInteger(input?.product) || input.product < 0) return err("Enter an email and a message about this product.",400)
      const current = await env.DB.prepare("SELECT data,revision FROM shops WHERE slug=?").bind(slug).first()
      const product = current && JSON.parse(current.data).products[input.product]
      if (!product?.available || text(input.item) !== product.name) return err("This product changed or sold out. Visit the storefront again.",409)
      const id = hex(crypto.getRandomValues(new Uint8Array(12)))
      const result = await env.DB.prepare(`INSERT INTO inquiries(id,shop,item,contact,message)
        SELECT ?,slug,?,?,? FROM shops WHERE slug=? AND revision=? AND (SELECT COUNT(*) FROM inquiries WHERE shop=?)<500`)
        .bind(id,product.name,contact,message,slug,current.revision,slug).run()
      return result.meta.changes ? json({ok:true},201) : err("The shop is unable to accept this inquiry.",409)
    }
    if (path[2] && method === "GET" && url.searchParams.has("product") && !request.headers.has("X-Shop-Key")) {
      const index = url.searchParams.get("product")
      if (!/^\d{1,2}$/.test(index)) return err("Product unavailable.",404)
      const current = await env.DB.prepare("SELECT data FROM shops WHERE slug=?").bind(slug).first()
      const product = current && JSON.parse(current.data).products[Number(index)]
      return product?.available ? json({item:product.name}) : err("Product unavailable.",404)
    }
    if (method === "POST" && !slug) {
      const proposed = request.headers.get("X-Shop-Slug") ?? ""
      if (!slugPattern.test(proposed)) return err("Use 3–40 lowercase letters, numbers, or hyphens for the shop address.",400)
      let details
      try { details = await read(request) } catch (error) { return err(error.message,400) }
      const key = hex(crypto.getRandomValues(new Uint8Array(32)))
      const result = await env.DB.prepare("INSERT INTO shops (slug,edit_hash,data) VALUES (?,?,?) ON CONFLICT(slug) DO NOTHING")
        .bind(proposed,await digest(key),JSON.stringify(details)).run()
      return result.meta.changes ? json({slug:proposed,key,revision:1},201) : err("That shop address is taken. Try another.",409)
    }
    if (!slug || !["GET","PUT","DELETE"].includes(method)) return err("Page unavailable.",404)
    const key = request.headers.get("X-Shop-Key") ?? ""
    if (!/^[a-f0-9]{64}$/.test(key)) return err("Open your private shop editing link.",403)
    const hash = await digest(key)
    const shop = await env.DB.prepare("SELECT data,revision FROM shops WHERE slug=? AND edit_hash=?").bind(slug,hash).first()
    if (!shop) return err("This shop or editing link could not be found.",404)
    if (path[2]) {
      if (method === "GET") {
        const {results} = await env.DB.prepare("SELECT id,item,contact,message,state,submitted_at FROM inquiries WHERE shop=? ORDER BY submitted_at DESC").bind(slug).all()
        return json(results)
      }
      if (method === "PUT") {
        const input = await readObject(request).catch(() => null)
        if (!/^[a-f0-9]{24}$/.test(input?.id ?? "") || !["New","In progress","Complete"].includes(input?.state)) return err("Choose a valid status.",400)
        const result = await env.DB.prepare("UPDATE inquiries SET state=? WHERE id=? AND shop=?").bind(input.state,input.id,slug).run()
        return result.meta.changes ? json({ok:true}) : err("Inquiry unavailable.",404)
      }
      return err("Method unavailable.",405)
    }
    if (method === "GET") return json({...JSON.parse(shop.data),revision:shop.revision})
    if (method === "DELETE") {
      if (Object.values(customHosts(env)).includes(slug)) return err("Disconnect the custom domain before deleting this publication.",409)
      await env.DB.prepare("DELETE FROM shops WHERE slug=? AND edit_hash=?").bind(slug,hash).run()
      return json({ok:true})
    }
    let details
    try { details = await read(request) } catch (error) { return err(error.message,400) }
    const result = await env.DB.prepare("UPDATE shops SET data=?,revision=revision+1 WHERE slug=? AND edit_hash=? AND revision=? RETURNING revision")
      .bind(JSON.stringify(details),slug,hash,Number.isSafeInteger(details.revision) ? details.revision : -1).first()
    return result ? json(result) : err("The shop changed in another tab. Reload the editor to continue.",409)
  }
}
