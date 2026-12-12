export const ROOM_TTL = 10 * 60 * 1000
export const ROOM_ID = /^[A-Za-z0-9_-]{22}$/
export const ACCESS_TOKEN = /^[A-Za-z0-9_-]{32}$/
export const SHA256_HEX = /^[a-f0-9]{64}$/
export const IV = /^[A-Za-z0-9_-]{16}$/
export const CIPHERTEXT = /^[A-Za-z0-9_-]{22,11200}$/

export function randomToken(size) {
  const bytes = crypto.getRandomValues(new Uint8Array(size))
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")
}

export async function hashToken(token) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("")
}

export function send(socket, message) {
  if (socket?.readyState !== WebSocket.OPEN) return false
  try {
    socket.send(JSON.stringify(message))
    return true
  } catch {
    return false
  }
}
