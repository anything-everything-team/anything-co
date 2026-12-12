import { json, rateLimit, readJSON, RequestError } from "./http.js"
import { ACCESS_TOKEN, hashToken, randomToken } from "./shared.js"

export const SLUG = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/
const RANDOM_ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz"
const RESERVED = new Set(["api", "assets", "live", "note", "privacy"])
const DAY = 24 * 60 * 60 * 1000
const GUEST_DAYS = 3
const LINK_DAYS = new Set([3, 7, 30, 90])
const LINK_FIELDS = "slug, destination, expires_at AS expiresAt, created_at AS createdAt, opens"

function destinationURL(value) {
  if (typeof value !== "string" || value.length > 4096) throw new RequestError(400, "Enter a valid website URL.")

  const address = value.trim()
  const hasScheme = /^(?:https?:|[a-z][a-z0-9+.-]*:\/\/)/i.test(address)
  try {
    if (!hasScheme && /^[\/\\?#]/.test(address)) throw new Error("Missing hostname")
    const url = new URL(hasScheme ? address : `https://${address}`)
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new Error("Invalid URL")
    if (!hasScheme && !url.hostname.replace(/\.$/, "").includes(".") && !url.hostname.startsWith("[")) {
      throw new Error("Missing domain")
    }
    return url.href
  } catch {
    throw new RequestError(400, "Enter a website address like example.com or https://example.com/page.")
  }
}

function randomSlug() {
  const values = crypto.getRandomValues(new Uint8Array(7))
  return Array.from(values, value => RANDOM_ALPHABET[value & 31]).join("")
}

export async function createLink(request, env, owner) {
  const data = await readJSON(request)
  const destination = destinationURL(data.destination)
  const custom = Object.hasOwn(data, "slug")
  if (custom && !owner) throw new RequestError(401, "Sign in with Google to choose a custom link.")
  if (Object.hasOwn(data, "days") && !owner) throw new RequestError(401, "Sign in with Google to choose a link expiration.")

  const slug = typeof data.slug === "string" ? data.slug.trim().toLowerCase() : ""
  if (custom && (!SLUG.test(slug) || RESERVED.has(slug))) {
    throw new RequestError(400, "Choose 3–40 letters, numbers, or hyphens. Start and end with a letter or number.")
  }

  const days = owner ? (data.days ?? null) : GUEST_DAYS
  if (days !== null && !LINK_DAYS.has(days)) throw new RequestError(400, "Choose a link expiration from the list.")
  await rateLimit(request, env, "links")

  const now = Date.now()
  const expiresAt = days === null ? null : now + days * DAY
  const deleteToken = owner ? null : randomToken(24)
  const deleteHash = deleteToken ? await hashToken(deleteToken) : null

  const insert = env.DB.prepare(`
    INSERT INTO links (slug, destination, owner_id, created_at, expires_at, delete_token_hash)
    SELECT ?, ?, ?, ?, ?, ?
    WHERE NOT EXISTS (SELECT 1 FROM retired_slugs WHERE slug = ?)
    ON CONFLICT (slug) DO NOTHING RETURNING slug
  `)
  for (let attempt = 0; attempt < (custom ? 1 : 5); attempt++) {
    const candidate = custom ? slug : randomSlug()
    const row = await insert.bind(candidate, destination, owner, now, expiresAt, deleteHash, candidate).first()
    if (row) return json({ slug: row.slug, expiresAt, deleteToken }, 201)
  }

  if (custom) throw new RequestError(409, "That ending is unavailable. Try a different one.")
  throw new RequestError(503, "Could not create a link. Try again.")
}

export async function linkDestination(env, slug) {
  return env.DB.prepare(`
    SELECT destination, expires_at AS expiresAt FROM links
    WHERE slug = ? AND (expires_at IS NULL OR expires_at > ?)
  `).bind(slug, Date.now()).first()
}

export async function countOpen(env, slug) {
  try {
    await env.DB.prepare("UPDATE links SET opens = opens + 1 WHERE slug = ?").bind(slug).run()
  } catch {
    // Visit counts are best effort. A failed count must never block a redirect.
  }
}

export async function manageLink(request, env, slug, owner, remove) {
  const { token } = await readJSON(request)
  const tokenHash = typeof token === "string" && ACCESS_TOKEN.test(token) ? await hashToken(token) : null
  const access = "WHERE slug = ? AND (owner_id = ? OR (owner_id IS NULL AND delete_token_hash = ?))"
  const statement = remove ? `DELETE FROM links ${access} RETURNING slug` : `SELECT ${LINK_FIELDS} FROM links ${access}`
  const row = await env.DB.prepare(statement).bind(slug, owner, tokenHash).first()

  if (!row) throw new RequestError(404, "This link is unavailable or you don’t have permission to manage it.")
  return json(remove ? { deleted: true } : row)
}

export async function listLinks(env, owner, params) {
  if (!owner) throw new RequestError(401, "Sign in with Google to see your links.")

  const query = (params.get("q") ?? "").trim().slice(0, 150).toLowerCase()
  const filter = params.get("filter") ?? "all"
  if (!["all", "permanent", "expiring"].includes(filter)) throw new RequestError(400, "Choose a link filter.")

  const cursor = params.get("before")
  const boundary = /^(\d{1,15})\.([a-z0-9-]{3,40})$/.exec(cursor ?? "")
  const beforeTime = boundary ? Number(boundary[1]) : Number.MAX_SAFE_INTEGER
  const beforeSlug = boundary?.[2] ?? ""
  const { results } = await env.DB.prepare(`
    SELECT ${LINK_FIELDS} FROM links
    WHERE owner_id = ?
      AND (expires_at IS NULL OR expires_at > ?)
      AND (created_at < ? OR (created_at = ? AND slug < ?))
      AND (? = 'all' OR (? = 'permanent' AND expires_at IS NULL) OR (? = 'expiring' AND expires_at IS NOT NULL))
      AND (? = '' OR instr(slug, ?) > 0 OR instr(lower(destination), ?) > 0)
    ORDER BY created_at DESC, slug DESC LIMIT 21
  `).bind(owner, Date.now(), beforeTime, beforeTime, beforeSlug, filter, filter, filter, query, query, query).all()

  const items = results.slice(0, 20)
  const last = items.at(-1)
  return json({ items, next: results.length > 20 ? `${last.createdAt}.${last.slug}` : null })
}
