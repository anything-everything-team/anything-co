const LIMIT = 6000
const MAX_TEXT = 40000
const prefix = "#view="
const compressed = Boolean(globalThis.CompressionStream && globalThis.DecompressionStream)

async function readBytes(stream, limit) {
  const reader = stream.getReader()
  const chunks = []
  let length = 0
  try {
    for (;;) {
      const {done,value} = await reader.read()
      if (done) break
      length += value.length
      if (length > limit) {
        await reader.cancel()
        throw new Error("This snapshot is too large to share as a link.")
      }
      chunks.push(value)
    }
  } finally { reader.releaseLock() }
  return new Uint8Array(await new Blob(chunks).arrayBuffer())
}
async function makeLink(data) {
  const plain = new TextEncoder().encode(JSON.stringify(data))
  if (plain.length > MAX_TEXT) throw new Error("This snapshot is too large to share as a link.")
  const bytes = compressed ? await readBytes(new Blob([plain]).stream().pipeThrough(new CompressionStream("gzip")),LIMIT) : plain
  const encoded = btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join("")).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"")
  if (encoded.length > LIMIT) throw new Error("This snapshot is too large to share as a link.")
  return location.origin + "/" + prefix + (compressed ? "z." : "p.") + encoded
}
async function openLink() {
  const match = location.hash.slice(prefix.length).match(/^([pz])\.([a-zA-Z0-9_-]+)$/)
  if (!match || match[2].length > LIMIT) throw new Error("This share link is incomplete or invalid.")
  const [,format,data] = match
  const bytes = Uint8Array.from(atob(data.replaceAll("-","+").replaceAll("_","/")),char => char.charCodeAt(0))
  const decoded = format === "z" ? await readBytes(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")),MAX_TEXT) : bytes
  return JSON.parse(new TextDecoder().decode(decoded))
}
function element(tag,text) {
  return Object.assign(document.createElement(tag),{textContent:text})
}
async function showSnapshot(title) {
  const main = document.querySelector("main")
  main.replaceChildren(element("h1",title))
  main.append(element("p","Read-only snapshot"))
  const card = document.createElement("section")
  main.append(card)
  try {
    const snapshot = await openLink()
    if (snapshot.title !== title || !Array.isArray(snapshot.rows) || snapshot.rows.length > 500) throw new Error()
    const list = document.createElement("ul")
    for (const row of snapshot.rows) {
      if (typeof row?.title !== "string" || !Array.isArray(row.details) || row.details.length > 8 || row.details.some(detail => typeof detail !== "string")) throw new Error()
      const item = element("li","")
      item.className = "record"
      item.append(element("strong",row.title),...row.details.filter(Boolean).map(detail => element("p",detail)))
      list.append(item)
    }
    if (typeof snapshot.note === "string") card.append(element("p",snapshot.note))
    card.append(list)
  } catch { card.append(element("p","This share link could not be read. Ask the sender for a new link.")) }
  const back = element("a","Open my workspace")
  back.href = "/"
  main.append(back)
}
window.anythingShare = function({title,makeSnapshot,button,status}) {
  if (location.hash.startsWith(prefix)) {
    void showSnapshot(title)
    return
  }
  button.addEventListener("click",async () => {
    button.disabled = true
    try {
      const {rows,note} = makeSnapshot()
      if (!rows.length) throw new Error("Add something to share first.")
      const url = await makeLink({title,rows,note})
      try {
        await navigator.clipboard.writeText(url)
        status.textContent = "Share link copied. Anyone with it can view this snapshot."
      } catch {
        const message = element("span","Copy this share link: ")
        const field = Object.assign(document.createElement("input"),{type:"url",readOnly:true,value:url})
        field.setAttribute("aria-label","Snapshot share link")
        status.replaceChildren(message,field)
        field.select()
      }
    } catch (error) { status.textContent = error.message }
    finally { button.disabled = false }
  })
}
