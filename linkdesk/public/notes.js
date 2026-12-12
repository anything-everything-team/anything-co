import { decode, decrypt, encode, encrypt, hashToken, noteKey, protectedNoteKey, random } from "./crypto.js"
import { expiryLabel, fillManagementLink, fillShareLink, find, layout, linkPanel, managementActions, message, request } from "./ui.js"

const NOTE_ID = /^[A-Za-z0-9_-]{22}$/
const NOTE_LINK = /^#([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{32})$/
const LOCKED_LINK = /^#p\.([A-Za-z0-9_-]{43})$/

export function showNotes(root) {
  root.innerHTML = layout(
    "Private note",
    "Encrypt a note in your browser and choose when its link stops working.",
    `<form id="note-form">
      <div class="field-group">
        <label for="note-content">Note</label>
        <textarea id="note-content" rows="7" maxlength="8192" placeholder="Write your note here" required></textarea>
      </div>
      <div class="option-pair field-group">
        <div>
          <label for="expires">Expires after</label>
          <select id="expires">
            <option value="0.25">15 minutes</option>
            <option value="1">1 hour</option>
            <option value="6">6 hours</option>
            <option value="24" selected>24 hours</option>
            <option value="72">3 days</option>
            <option value="168">7 days</option>
            <option value="720">30 days</option>
          </select>
        </div>
        <div>
          <label for="read-limit">Read limit</label>
          <select id="read-limit">
            <option value="1">One read</option>
            <option value="3">3 reads</option>
            <option value="5">5 reads</option>
            <option value="10">10 reads</option>
          </select>
        </div>
      </div>
      <details class="options-disclosure">
        <summary>Add a password</summary>
        <label for="note-password">Password</label>
        <input id="note-password" type="password" autocomplete="new-password" minlength="8" maxlength="128" placeholder="At least 8 characters">
        <p class="helper">Send the password to the recipient separately.</p>
      </details>
      <div class="form-actions">
        <button class="primary" id="create-note" type="submit">Create note link</button>
      </div>
      <p class="form-status" id="note-status" role="status"></p>
    </form>`,
    linkPanel("Note link", "Send the whole link to the person who should read the note.", `
      <p id="note-details" class="result-details" hidden></p>
      ${managementActions()}`)
  )

  const form = find("#note-form")
  const status = find("#note-status")
  const button = find("#create-note")
  const content = find("#note-content")
  const passwordField = find("#note-password")
  form.onsubmit = async event => {
    event.preventDefault()
    if (button.disabled) return
    button.disabled = true
    message(status, "Encrypting your note…")
    try {
      const secret = random(32)
      const password = passwordField.value
      const { key, readToken } = password
        ? await protectedNoteKey(secret, password)
        : { key: await noteKey(secret), readToken: encode(random(24)) }
      const data = await encrypt(key, content.value)
      const reads = Number(find("#read-limit").value)
      const saved = await request("/api/notes", {
        ...data,
        readTokenHash: await hashToken(readToken),
        hours: Number(find("#expires").value),
        reads
      })
      const fragment = password ? `p.${encode(secret)}` : `${encode(secret)}.${readToken}`
      fillShareLink(`/n/${saved.id}#${fragment}`)
      fillManagementLink(`/manage/note/${saved.id}#${saved.deleteToken}`, "Manage note")
      const details = find("#note-details")
      details.hidden = false
      details.textContent = `${reads} ${reads === 1 ? "read" : "reads"} · ${expiryLabel(saved.expiresAt)}${password ? " · Password required" : ""}`
      content.value = ""
      passwordField.value = ""
      message(status, "Note link ready.")
    } catch (error) {
      message(status, error.message, true)
    } finally {
      button.disabled = false
    }
  }
}

export function openNote(root, id) {
  const locked = LOCKED_LINK.exec(location.hash)
  const unprotected = NOTE_LINK.exec(location.hash)
  if ((!locked && !unprotected) || !NOTE_ID.test(id)) {
    root.innerHTML = layout("Private note", "Open the complete link you were sent.", `<a class="secondary" href="/note">Write a note</a>`)
    return
  }

  root.innerHTML = layout(
    "Private note",
    "Opening the note counts toward its read limit.",
    `<form id="read-form">
       ${locked ? `
         <div class="field-group">
           <label for="unlock-password">Note password</label>
           <input id="unlock-password" type="password" autocomplete="off" maxlength="128" required>
         </div>` : ""}
       <button class="primary" id="read-note" type="submit">Read note</button>
     </form>
     <p class="form-status" id="read-status" role="status"></p>
     <pre class="secret-content" id="opened-note" hidden></pre>
     <a class="secondary" id="write-note" href="/note" hidden>Write a note</a>`
  )
  const form = find("#read-form")
  const read = find("#read-note")
  const status = find("#read-status")
  form.onsubmit = async event => {
    event.preventDefault()
    if (read.disabled) return
    read.disabled = true
    message(status, locked ? "Unlocking the note…" : "Opening the note…")
    try {
      const { key, readToken } = locked
        ? await protectedNoteKey(decode(locked[1]), find("#unlock-password").value)
        : { key: await noteKey(decode(unprotected[1])), readToken: unprotected[2] }
      const { ciphertext, iv, remainingReads } = await request(`/api/notes/${id}/read`, { token: readToken })
      history.replaceState(null, "", location.pathname)
      const opened = find("#opened-note")
      opened.textContent = await decrypt(key, ciphertext, iv)
      opened.hidden = false
      const result = remainingReads
        ? `Note opened. ${remainingReads} ${remainingReads === 1 ? "read remains" : "reads remain"}.`
        : "Note opened. The link has been used."
      message(status, result)
      form.reset()
      form.hidden = true
      find("#write-note").hidden = false
    } catch (error) {
      message(status, error.message, true)
      read.disabled = error.status === 410 || !location.hash
    }
  }
}
