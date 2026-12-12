export class RequestError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export function json(data, status = 200, headers = new Headers()) {
  headers.set("Cache-Control", "no-store")
  headers.set("X-Content-Type-Options", "nosniff")
  return Response.json(data, { status, headers })
}

export async function readJSON(request) {
  if (request.headers.get("Content-Type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") {
    throw new RequestError(415, "Send JSON with this request.")
  }

  const limit = 96 * 1024
  if (Number(request.headers.get("Content-Length")) > limit) throw new RequestError(413, "This request is too large.")
  if (!request.body) throw new RequestError(400, "This request is missing its data.")

  const stream = request.body.getReader()
  const decoder = new TextDecoder()
  let size = 0
  let text = ""
  while (true) {
    const { done, value } = await stream.read()
    if (done) break
    size += value.byteLength
    if (size > limit) {
      await stream.cancel()
      throw new RequestError(413, "This request is too large.")
    }
    text += decoder.decode(value, { stream: true })
  }

  try {
    const data = JSON.parse(text + decoder.decode())
    if (!data || Array.isArray(data) || typeof data !== "object") throw new Error("Expected an object")
    return data
  } catch {
    throw new RequestError(400, "This request contains invalid JSON.")
  }
}

export async function rateLimit(request, env, action) {
  const address = request.headers.get("CF-Connecting-IP") ?? "local"
  const { success } = await env.CREATE_LIMIT.limit({ key: `${action}:${address}` })
  if (!success) throw new RequestError(429, "Too many requests. Try again in a minute.")
}

