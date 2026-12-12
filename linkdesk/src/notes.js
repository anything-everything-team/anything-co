import { json, rateLimit, readJSON, RequestError } from "./http.js"
import { ACCESS_TOKEN, CIPHERTEXT, IV, SHA256_HEX, hashToken, randomToken } from "./shared.js"

const NOTE_HOURS = new Set([0.25, 1, 6, 24, 72, 168, 720])
const NOTE_READS = new Set([1, 3, 5, 10])

export async function createNote(request, env) {
  const { ciphertext, iv, readTokenHash, hours, reads = 1 } = await readJSON(request)
  if (typeof ciphertext !== "string" || !CIPHERTEXT.test(ciphertext) ||
      typeof iv !== "string" || !IV.test(iv) ||
      typeof readTokenHash !== "string" || !SHA256_HEX.test(readTokenHash) ||
      !NOTE_HOURS.has(hours) || !NOTE_READS.has(reads)) {
    throw new RequestError(400, "Check the note’s length, expiration, and read limit.")
  }

  await rateLimit(request, env, "notes")
  const id = randomToken(16)
  const deleteToken = randomToken(24)
  const expiresAt = Date.now() + hours * 3600 * 1000
  await env.DB.prepare(`
    INSERT INTO notes (id, read_token_hash, ciphertext, iv, expires_at, reads_left, delete_token_hash)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).bind(id, readTokenHash, ciphertext, iv, expiresAt, reads, await hashToken(deleteToken)).run()

  return json({ id, expiresAt, deleteToken }, 201)
}

export async function readNote(request, env, id) {
  const { token } = await readJSON(request)
  if (typeof token !== "string" || !ACCESS_TOKEN.test(token)) {
    throw new RequestError(400, "Open the complete note link you were sent.")
  }

  await rateLimit(request, env, `read-note:${id}`)
  const now = Date.now()
  const [read] = await env.DB.batch([
    env.DB.prepare(`
      UPDATE notes SET reads_left = reads_left - 1
      WHERE id = ? AND read_token_hash = ? AND expires_at > ? AND reads_left > 0
      RETURNING ciphertext, iv, reads_left AS remainingReads
    `).bind(id, await hashToken(token), now),
    env.DB.prepare("DELETE FROM notes WHERE id = ? AND reads_left = 0").bind(id)
  ])
  if (read.results[0]) return json(read.results[0])

  const available = await env.DB.prepare("SELECT 1 FROM notes WHERE id = ? AND expires_at > ?").bind(id, now).first()
  if (available) throw new RequestError(401, "That password or note link didn’t work.")
  throw new RequestError(410, "This note has already been read or has expired.")
}

export async function manageNote(request, env, id, remove) {
  const { token } = await readJSON(request)
  if (typeof token !== "string" || !ACCESS_TOKEN.test(token)) {
    throw new RequestError(404, "This management link is incomplete or the note is gone.")
  }

  const statement = remove
    ? "DELETE FROM notes WHERE id = ? AND delete_token_hash = ? RETURNING id"
    : "SELECT expires_at AS expiresAt, reads_left AS remainingReads FROM notes WHERE id = ? AND delete_token_hash = ?"
  const row = await env.DB.prepare(statement).bind(id, await hashToken(token)).first()
  if (!row) throw new RequestError(404, "This management link is invalid or the note is gone.")
  return json(remove ? { deleted: true } : row)
}
