const get = id => document.getElementById(id)
const form = document.querySelector("form")
const title = get("title")
const body = get("body")
const theme = get("theme")
const publish = get("publish")
const remove = get("delete")
const status = get("status")
let owner = null

function preview() {
  get("preview").className = theme.value
  get("preview-title").textContent = title.value || "Page title"
  get("preview-body").textContent = body.value || "Your text will appear here."
}

async function api(method, edit, data) {
  const headers = edit ? {"X-Page-Key": edit.key} : {}
  if (data) headers["Content-Type"] = "application/json"
  const response = await fetch(edit ? `/api/${edit.id}` : "/api", {
    method, headers, body: data ? JSON.stringify(data) : undefined
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error ?? "Try again.")
  return result
}

function showLinks() {
  get("links").hidden = false
  get("public-link").href = `/p/${owner.id}`
  get("edit-link").href = `/#${owner.id}.${owner.key}`
}

async function busy(action) {
  publish.disabled = remove.disabled = true
  try { await action() }
  catch (error) { status.textContent = error.message || "Try again." }
  finally { publish.disabled = remove.disabled = false }
}

form.addEventListener("input", preview)
form.addEventListener("submit", event => {
  event.preventDefault()
  busy(async () => {
    const data = {title:title.value, body:body.value, theme:theme.value}
    if (owner) {
      await api("PUT", owner, data)
      status.textContent = "Changes published."
    } else {
      owner = await api("POST", null, data)
      history.replaceState(null, "", `/#${owner.id}.${owner.key}`)
      publish.textContent = "Save changes"
      get("heading").textContent = "Edit your page."
      remove.hidden = false
      showLinks()
      status.textContent = "Page published."
    }
  })
})
remove.addEventListener("click", () => {
  if (!confirm("Permanently delete this page?")) return
  busy(async () => {
    await api("DELETE", owner)
    history.replaceState(null, "", "/")
    location.reload()
  })
})
for (const kind of ["public", "edit"]) {
  get(`copy-${kind}`).addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(get(`${kind}-link`).href)
      status.textContent = kind === "edit" ? "Editing link copied." : "Public link copied."
    } catch { status.textContent = "Copy the link from its context menu." }
  })
}
const match = location.hash.match(/^#([a-f0-9]{24})\.([a-f0-9]{64})$/)
if (match) {
  busy(async () => {
    const edit = {id:match[1], key:match[2]}
    const page = await api("GET", edit)
    owner = edit
    title.value = page.title
    body.value = page.body
    theme.value = page.theme
    preview()
    publish.textContent = "Save changes"
    get("heading").textContent = "Edit your page."
    remove.hidden = false
    showLinks()
  })
}
