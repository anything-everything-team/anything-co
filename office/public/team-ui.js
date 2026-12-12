export function make(tag, options = {}, ...children) {
  const element = document.createElement(tag)
  for (const [key, value] of Object.entries(options)) {
    if (value === undefined || value === null) continue
    if (key === "text") element.textContent = value
    else if (key === "class") element.className = value
    else if (key.startsWith("aria-") || key.startsWith("data-")) element.setAttribute(key, value)
    else element[key] = value
  }
  element.append(...children.filter(child => child !== undefined && child !== null))
  return element
}

export function action(label, handler, variant = "", className = "") {
  const button = make("button", { type: "button", class: `tm-button ${variant} ${className}`, text: label })
  button.onclick = handler
  return button
}

export function select(options, value = "") {
  const control = make("select")
  for (const [option, label] of options) control.append(new Option(label, option))
  control.value = value
  return control
}

export function field(name, control, hint = "") {
  if (!control.hasAttribute("aria-label")) control.setAttribute("aria-label", name)
  return make("label", { class: "tm-field" }, make("span", { text: name }), control,
    hint ? make("small", { text: hint }) : null)
}

export const input = (value = "", options = {}) => make("input", { value, ...options })
export const textarea = (value = "", options = {}) => make("textarea", { value, rows: 3, ...options })
export const text = (element, value) => { element.textContent = value }
export const clean = control => control.value.trim()
export const asData = item => item?.data ?? {}
export const empty = (title, copy) => make("div", { class: "tm-empty" },
  make("strong", { text: title }), copy ? make("p", { text: copy }) : null)

export function titleBar(title, description, actions = []) {
  return make("div", { class: "tm-heading" },
    make("div", {}, make("h1", { text: title }), make("p", { text: description })),
    make("div", { class: "tm-actions" }, ...actions))
}

export function pill(label, variant = "") {
  return make("span", { class: `tm-pill ${variant}`, text: label })
}

export function dateKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
}

export function day(value) {
  const [year, month, day] = String(value).split("-").map(Number)
  const date = new Date(0)
  date.setFullYear(year, month - 1, day)
  date.setHours(0, 0, 0, 0)
  return date
}

export function addDays(date, days) {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next
}

export function formatDay(value, options = { month: "short", day: "numeric" }) {
  const date = value instanceof Date ? value : day(value)
  return Number.isNaN(date.getTime()) ? "No date" : new Intl.DateTimeFormat(undefined, options).format(date)
}

export function localDateTime(value = Date.now()) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  return `${dateKey(date)}T${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`
}

export function report(app, error) {
  app.notice(error instanceof Error ? error.message : String(error), true)
}

export async function saveAndRefresh(app, button, operation, success) {
  button.disabled = true
  try {
    await operation()
    if (!app.controller.signal.aborted && success) app.notice(success)
  } catch (error) {
    if (!app.controller.signal.aborted) report(app, error)
  } finally {
    button.disabled = false
  }
}

export function dialog(root, app, title, contents, options = {}) {
  const view = make("dialog", { class: "tm-dialog", "aria-label": title })
  const form = make("form", { class: "tm-form" })
  const submit = make("button", { type: "submit", class: "tm-button tm-primary", text: options.submitLabel || "Save" })
  const close = action(options.submit ? "Cancel" : "Close", () => view.close())
  const footer = make("div", { class: "tm-dialog-actions" }, close, options.submit ? submit : null)
  const error = make("p", { class: "tm-error", role: "alert", hidden: true })
  form.append(make("h2", { text: title }), ...contents, error, footer)
  view.append(form)
  form.onsubmit = async event => {
    event.preventDefault()
    if (!options.submit) return
    error.hidden = true
    close.disabled = submit.disabled = true
    submit.textContent = "Saving…"
    try {
      await options.submit()
      if (view.open) view.close()
    } catch (issue) {
      error.textContent = issue instanceof Error ? issue.message : String(issue)
      error.hidden = false
    } finally {
      close.disabled = submit.disabled = false
      submit.textContent = options.submitLabel || "Save"
    }
  }
  const abort = () => { if (view.open) view.close() }
  view.addEventListener("cancel", event => { if (submit.disabled) event.preventDefault() })
  view.addEventListener("close", () => {
    app.controller.signal.removeEventListener("abort", abort)
    view.remove()
  }, { once: true })
  root.append(view)
  app.controller.signal.addEventListener("abort", abort, { once: true })
  view.showModal()
  return view
}

export function fileDownload(name, parts, type) {
  const url = URL.createObjectURL(new Blob(parts, { type }))
  const link = make("a", { href: url, download: name })
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export function csvValue(value) {
  let safe = String(value ?? "")
  if (/^\s*[=+\-@\t\r\n]/.test(safe) || /^[\t\r\n]/.test(safe)) safe = "'" + safe
  return '"' + safe.replaceAll('"', '""') + '"'
}

export function noEdit(control, app) {
  control.disabled = !app.canEdit
  return control
}

export function mountScope(root, app) {
  root.classList.add("tm-module")
  app.controller.signal.addEventListener("abort", () => root.classList.remove("tm-module"), { once: true })
}
