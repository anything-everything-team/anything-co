const {fields,summary,hint,storageKey} = window.tool
const get = id => document.getElementById(id)
const form = document.querySelector("form")
const section = get("fields")
const status = get("status")
let records = []
let editing
try { records = JSON.parse(localStorage.getItem(storageKey) ?? "[]") }
catch { status.textContent = "The saved records could not be read." }

const controls = Object.fromEntries(fields.map(field => {
  const control = document.createElement(field.options ? "select" : "input")
  control.id = `field-${field.id}`
  if (field.options) {
    for (const option of field.options) control.append(new Option(option,option))
  } else {
    control.required = true
    control.type = field.type ?? "text"
    if (control.type === "number") {
      control.min = "0"
      control.max = "999999"
      control.step = "1"
    } else control.maxLength = 120
  }
  section.append(Object.assign(document.createElement("label"), {htmlFor:control.id,textContent:field.label}),control)
  return [field.id,control]
}))

function reset() {
  editing = undefined
  form.reset()
  get("form-title").textContent = "Add entry"
  get("cancel").hidden = true
}
function save(next) {
  try { localStorage.setItem(storageKey,JSON.stringify(next)) }
  catch { status.textContent = "The browser could not save the records."; return false }
  records = next
  render()
  return true
}
function button(text, action) {
  return Object.assign(document.createElement("button"),{textContent:text,onclick:action})
}
function render() {
  const list = get("records")
  list.replaceChildren()
  get("empty").hidden = Boolean(records.length)
  get("export").disabled = !records.length
  for (const entry of records) {
    const row = document.createElement("li")
    row.className = "record"
    row.append(Object.assign(document.createElement("strong"),{textContent:summary(entry)}))
    row.append(Object.assign(document.createElement("p"),{textContent:hint(entry)}))
    row.append(button("Edit",() => {
      editing = entry.id
      for (const [key,control] of Object.entries(controls)) control.value = entry[key]
      get("form-title").textContent = "Edit entry"
      get("cancel").hidden = false
      Object.values(controls)[0].focus()
    }),button("Delete",() => {
      if (confirm("Delete this entry?") && save(records.filter(record => record.id !== entry.id)) && editing === entry.id) reset()
    }))
    list.append(row)
  }
}
form.onsubmit = event => {
  event.preventDefault()
  const entry = Object.fromEntries(Object.entries(controls).map(([key,control]) => [key,control.value.trim()]))
  if (Object.values(entry).some(value => !value)) { status.textContent = "Fill in every field."; return }
  entry.id = editing ?? crypto.randomUUID()
  if (save(editing ? records.map(record => record.id === entry.id ? entry : record) : [entry,...records])) {
    reset()
    status.textContent = "Entry saved."
  }
}
get("cancel").onclick = reset
get("export").onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(records,null,2)],{type:"application/json"}))
  Object.assign(document.createElement("a"),{href:url,download:storageKey + ".json"}).click()
  setTimeout(() => URL.revokeObjectURL(url),1000)
}
render()
