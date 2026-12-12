export function find(selector, within = document) {
  return within.querySelector(selector)
}

export function message(element, text = "", error = false) {
  element.textContent = text
  element.classList.toggle("is-error", error)
}

export async function request(path, data) {
  const options = data === undefined ? {} : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data)
  }
  let response
  try {
    response = await fetch(path, options)
  } catch {
    throw new Error("LinkDesk could not connect. Try again.")
  }

  const result = await response.json().catch(() => null)
  if (!response.ok || !result) {
    const error = new Error(result?.error ?? "LinkDesk could not complete the request. Try again.")
    error.status = response.status
    throw error
  }
  return result
}

export function heading(title, intro) {
  return `
    <div class="page-heading">
      <h1>${title}</h1>
      <p>${intro}</p>
    </div>
  `
}

export function layout(title, intro, left, right = "") {
  return `
    ${heading(title, intro)}
    <div class="workspace${right ? "" : " workspace-single"}">
      <section class="form-panel">${left}</section>
      ${right}
    </div>
  `
}

export function linkPanel(title, description, details = "") {
  return `
    <aside class="result-panel" aria-label="${title}">
      <div class="result-mark" aria-hidden="true"></div>
      <div class="result-content">
        <h2>${title}</h2>
        <p class="result-description">${description}</p>
        <label class="sr-only" for="output-link">${title}</label>
        <input id="output-link" class="output-link" type="text" readonly placeholder="Your link will appear here">
        <button class="copy-button" id="copy-link" type="button" disabled>Copy link</button>
        <p class="helper result-status" id="copy-status" aria-live="polite"></p>
        ${details}
      </div>
    </aside>
  `
}

export function fillShareLink(path) {
  const output = find("#output-link")
  const copy = find("#copy-link")
  const status = find("#copy-status")
  output.value = new URL(path, location.origin).href
  copy.disabled = false
  copy.textContent = "Copy link"
  message(status)
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(output.value)
      copy.textContent = "Copied"
      message(status, "Link copied.")
    } catch {
      output.select()
      message(status, "Use your device’s copy shortcut to copy the selected link.")
    }
  }
}

export function expiryLabel(expiresAt) {
  if (expiresAt === null) return "No expiration"
  const date = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(expiresAt)
  return expiresAt <= Date.now() ? `Expired ${date}` : `Expires ${date}`
}

export function managementActions() {
  return `
    <div class="management-actions" hidden>
      <p>Keep the management link private. It can delete what you shared.</p>
      <div class="inline-actions">
        <a class="result-action" id="management-link">Manage</a>
        <button class="result-action" type="button" id="copy-management">Copy management link</button>
      </div>
      <p id="management-status" class="helper result-status" role="status"></p>
    </div>
  `
}

export function fillManagementLink(path, label) {
  const link = find("#management-link")
  link.href = new URL(path, location.origin).href
  link.textContent = label
  find(".management-actions").hidden = false
  const status = find("#management-status")
  message(status)
  find("#copy-management").onclick = () => copyAddress(link.href, status, "Management link copied.")
}

export async function copyAddress(address, status, success = "Link copied.") {
  try {
    await navigator.clipboard.writeText(address)
    message(status, success)
  } catch {
    message(status, "Copy this address from the link or your browser’s address bar.", true)
  }
}

export async function confirmDeletion(kind) {
  const dialog = document.createElement("dialog")
  dialog.className = "delete-dialog"
  dialog.setAttribute("aria-labelledby", "delete-title")
  dialog.innerHTML = `
    <form method="dialog">
      <h2 id="delete-title"></h2>
      <p class="helper"></p>
      <div class="inline-actions">
        <button class="secondary" value="cancel" autofocus>Cancel</button>
        <button class="danger" value="delete"></button>
      </div>
    </form>`
  find("h2", dialog).textContent = `Delete this ${kind}?`
  find("p", dialog).textContent = `Anyone who has the link will lose access to this ${kind}.`
  find(".danger", dialog).textContent = `Delete ${kind}`
  document.body.append(dialog)
  return new Promise(resolve => {
    dialog.addEventListener("close", () => {
      resolve(dialog.returnValue === "delete")
      dialog.remove()
    }, { once: true })
    dialog.showModal()
  })
}
