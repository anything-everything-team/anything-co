const encoder = new TextEncoder()
const decoder = new TextDecoder("utf-8", { fatal: true })
const MAX_MESSAGE_BYTES = 8192

export function encode(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")
}

export function decode(value) {
  return Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), character => character.charCodeAt(0))
}

export function random(size) {
  return crypto.getRandomValues(new Uint8Array(size))
}

function checkMessage(text) {
  if (!text.trim()) throw new Error("Write a message first.")
  if (encoder.encode(text).byteLength > MAX_MESSAGE_BYTES) throw new Error("This message is too long. Shorten it and try again.")
}

export async function hashToken(token) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(token))
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("")
}

export function noteKey(raw) {
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"])
}

export async function encrypt(key, text) {
  checkMessage(text)
  const iv = random(12)
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(text))
  return { ciphertext: encode(ciphertext), iv: encode(iv) }
}

export async function decrypt(key, ciphertext, iv) {
  const bytes = await crypto.subtle.decrypt({ name: "AES-GCM", iv: decode(iv) }, key, decode(ciphertext))
  return decoder.decode(bytes)
}

export async function liveKeyPair() {
  const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"])
  return {
    privateKey: pair.privateKey,
    publicKey: encode(await crypto.subtle.exportKey("raw", pair.publicKey))
  }
}

export async function sharedLiveKey(privateKey, peer, secret, roomId) {
  const publicKey = await crypto.subtle.importKey("raw", decode(peer), { name: "ECDH", namedCurve: "P-256" }, false, [])
  const sharedBits = await crypto.subtle.deriveBits({ name: "ECDH", public: publicKey }, privateKey, 256)
  const material = await crypto.subtle.importKey("raw", sharedBits, "HKDF", false, ["deriveKey", "deriveBits"])
  const parameters = label => ({ name: "HKDF", hash: "SHA-256", salt: decode(secret), info: encoder.encode(`linkdesk/${roomId}/${label}`) })
  const key = await crypto.subtle.deriveKey(parameters("message"), material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])
  const codeBits = await crypto.subtle.deriveBits(parameters("safety-code"), material, 32)
  const digits = (new DataView(codeBits).getUint32(0) % 1000000).toString().padStart(6, "0")
  return { key, code: `${digits.slice(0, 3)} ${digits.slice(3)}` }
}

export async function protectedNoteKey(secret, password) {
  const material = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"])
  const bits = await crypto.subtle.deriveBits({
    name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt: secret
  }, material, 256)
  const key = await noteKey(bits)

  // The Worker checks this proof without having the password or the decryption key.
  const label = encoder.encode("linkdesk/note-access/v1")
  const input = new Uint8Array(label.length + bits.byteLength)
  input.set(label)
  input.set(new Uint8Array(bits), label.length)
  const digest = await crypto.subtle.digest("SHA-256", input)
  return { key, readToken: encode(digest.slice(0, 24)) }
}
