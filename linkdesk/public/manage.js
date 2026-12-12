import { confirmDeletion, copyAddress, expiryLabel, find, layout, message, request } from "./ui.js"

const TARGET = /^\/manage\/(link|note)\/([^/]+)$/
const LINK_ID = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/
const NOTE_ID = /^[A-Za-z0-9_-]{22}$/
const TOKEN = /^#([A-Za-z0-9_-]{32})$/

export async function showManagement(root, path) {
  const match = TARGET.exec(path)
  const kind = match?.[1]
  const id = match?.[2]
  const note = kind === "note"
  const token = TOKEN.exec(location.hash)?.[1]
  if (!match || !(note ? NOTE_ID : LINK_ID).test(id) || (note && !token)) {
    root.innerHTML = layout("Manage a share", "Open the complete management link.", `<a class="secondary" href="/">Go to LinkDesk</a>`)
    return
  }

  root.innerHTML = layout(
    `Manage ${note ? "note" : "link"}`,
    "View its status or delete it.",
    `<p class="form-status" id="manage-status" role="status">Checking access…</p>
     <div id="manage-details" hidden>
       <div id="managed-link" hidden>
         <p class="field-label">Destination</p>
         <p class="destination-address" id="managed-destination"></p>
       </div>
       <p class="helper" id="managed-expiry"></p>
       <p class="helper" id="managed-usage"></p>
       <div class="inline-actions">
         <button class="danger" id="remove-share" type="button"></button>
         <button class="secondary" id="copy-share-management" type="button" hidden>Copy management link</button>
       </div>
     </div>
     <a class="secondary" id="leave-management" href="${note ? "/note" : "/"}" hidden>Go to ${note ? "Private notes" : "Short links"}</a>`
  )
  const base = `/api/${note ? "notes" : "links"}/${id}`
  const status = find("#manage-status")
  const remove = find("#remove-share")
  try {
    const item = await request(`${base}/manage`, { token })
    if (!note) {
      find("#managed-link").hidden = false
      find("#managed-destination").textContent = item.destination
    }
    find("#managed-expiry").textContent = expiryLabel(item.expiresAt)
    find("#managed-usage").textContent = note ? `${item.remainingReads} reads left` : `${item.opens} ${item.opens === 1 ? "open" : "opens"}`
    find("#manage-details").hidden = false
    remove.textContent = `Delete ${kind}`
    const copy = find("#copy-share-management")
    copy.hidden = !token
    copy.onclick = () => copyAddress(location.href, status, "Management link copied.")
    message(status)
  } catch (error) {
    message(status, error.message, true)
    find("#leave-management").hidden = false
    return
  }

  remove.onclick = async () => {
    if (!(await confirmDeletion(kind))) return
    remove.disabled = true
    try {
      await request(`${base}/delete`, { token })
      history.replaceState(null, "", location.pathname)
      find("#manage-details").hidden = true
      find("#leave-management").hidden = false
      message(status, note ? "Note deleted." : "Short link deleted.")
    } catch (error) {
      message(status, error.message, true)
      remove.disabled = false
    }
  }
}
