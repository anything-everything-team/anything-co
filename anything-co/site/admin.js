const find = selector => document.querySelector(selector)
const message = find("#message")
const editor = find("#editor")
const publish = find("#publish")
const retry = find("#retry")
const googleMount = find("#google")
const products = find("#products-editor")
const roadmap = find("#roadmap-editor")
let revision

function status(text) { message.textContent = text }

async function api(path, data) {
  const response = await fetch("/api/" + path, data === undefined ? {} : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data)
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error ?? "Something went wrong.")
  return result
}

function input(label, name, value, limit, required) {
  const field = document.createElement("label")
  field.textContent = label
  const control = document.createElement(name === "description" ? "textarea" : "input")
  control.name = name
  control.value = value ?? ""
  control.maxLength = limit
  control.required = required
  if (name === "url") control.type = "url"
  if (name === "description") control.rows = 2
  field.append(control)
  return field
}

function addRow(list, entry = {}) {
  const product = list === products
  const row = document.createElement("fieldset")
  row.className = "edit-row"
  const legend = document.createElement("legend")
  legend.textContent = product ? "Product" : "Roadmap item"
  row.append(legend, input("Name", "title", entry.title, 80, true),
    input("Description", "description", entry.description, 300, false),
    product ? input("Website address", "url", entry.url, 500, true)
      : input("Status label (optional)", "status", entry.status, 40, false))
  if (!product) row.append(input("Phase (optional)", "phase", entry.phase, 48, false),
    input("Live tool link (optional)", "url", entry.url, 500, false))
  const actions = document.createElement("div")
  actions.className = "row-actions"
  for (const [label, action] of [
    ["Move up", () => row.previousElementSibling?.before(row)],
    ["Move down", () => row.nextElementSibling?.after(row)],
    ["Remove", () => row.remove()]
  ]) {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "secondary"
    button.textContent = label
    button.onclick = () => { action(); if (button.isConnected) button.focus() }
    actions.append(button)
  }
  row.append(actions)
  list.append(row)
  return row
}

function values(list) {
  return Array.from(list.children, row => Object.fromEntries(
    Array.from(row.querySelectorAll("[name]"), control => [control.name, control.value])
  ))
}

async function loadEditor() {
  const data = await api("content")
  revision = data.revision
  for (const key of ["heading", "intro", "comingSoon"]) editor.elements[key].value = data.content[key]
  editor.elements.roadmapTitle.value = data.content.roadmapTitle ?? "Roadmap"
  find("#archive-roadmap").checked = false
  products.replaceChildren()
  roadmap.replaceChildren()
  data.content.products.forEach(entry => addRow(products, entry))
  data.content.roadmap.forEach(entry => addRow(roadmap, entry))
  find("#gate").hidden = true
  editor.hidden = false
  status("")
}

find("#add-product").onclick = () => addRow(products).querySelector("input").focus()
find("#add-entry").onclick = () => addRow(roadmap).querySelector("input").focus()
find("#sign-out").onclick = async () => {
  try {
    await api("sign-out", {})
    window.google?.accounts?.id?.disableAutoSelect()
    location.reload()
  } catch (error) { status(error.message) }
}

editor.onsubmit = async event => {
  event.preventDefault()
  publish.disabled = true
  status("Publishing…")
  try {
    const content = Object.fromEntries(["heading", "intro", "comingSoon", "roadmapTitle"].map(key => [key, editor.elements[key].value]))
    content.products = values(products)
    content.roadmap = values(roadmap)
    const result = await api("content", { content, revision, archiveRoadmap: find("#archive-roadmap").checked })
    revision = result.revision
    find("#archive-roadmap").checked = false
    status("Published. Your changes are live on the homepage.")
  } catch (error) { status(error.message) }
  finally { publish.disabled = false; message.focus() }
}

async function googleScript() {
  if (window.google?.accounts?.id) return
  await new Promise((resolve, reject) => {
    const script = document.createElement("script")
    script.src = "https://accounts.google.com/gsi/client"
    script.onload = resolve
    script.onerror = () => { script.remove(); reject(new Error("Google sign-in couldn’t load.")) }
    document.head.append(script)
  })
}

async function startSignIn(session) {
  retry.hidden = true
  googleMount.replaceChildren()
  status("Preparing Google sign-in…")
  try {
    const [{ nonce }] = await Promise.all([api("challenge", {}), googleScript()])
    window.google.accounts.id.initialize({
      client_id: session.clientId, nonce, ux_mode: "popup", use_fedcm_for_button: true,
      callback: async ({ credential }) => {
        googleMount.replaceChildren()
        try {
          await api("sign-in", { credential, code: find("#code").value.trim() })
          find("#code").value = ""
          await loadEditor()
        } catch (error) { status(error.message); retry.hidden = false }
      }
    })
    window.google.accounts.id.renderButton(googleMount, { theme: "outline", size: "large", text: "continue_with" })
    status(session.needsSetup ? "Enter your setup code, then continue with Google." : "Use the Google account that owns this site.")
  } catch (error) { status(error.message); retry.hidden = false }
}

try {
  const session = await api("session")
  if (session.signedIn) await loadEditor()
  else if (session.clientId) {
    find("#setup").hidden = !session.needsSetup
    retry.onclick = () => startSignIn(session)
    await startSignIn(session)
  } else {
    status("Google sign-in becomes available on the configured site after owner setup is enabled.")
  }
} catch (error) { status(error.message) }
