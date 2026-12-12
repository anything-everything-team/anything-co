const get = id => document.getElementById(id)
const form = document.querySelector("form")
const [item, date, state, notes, filter, list, status] = ["item","date","state","notes","filter","list","status"].map(get)
const store = "anything-co.fix-log"
let editing
let entries = []
try { entries = JSON.parse(localStorage.getItem(store) ?? "[]") }
catch { status.textContent = "The saved repair log could not be read." }

function save(next) {
  try { localStorage.setItem(store, JSON.stringify(next)) }
  catch { status.textContent = "The browser could not save your repairs."; return false }
  entries = next
  render()
  return true
}

function reset() {
  editing = undefined
  form.reset()
  date.value = new Date().toLocaleDateString("sv-SE")
  get("form-title").textContent = "Add a repair"
  get("cancel").hidden = true
}

function edit(record) {
  editing = record.id
  item.value = record.item
  date.value = record.date
  state.value = record.state
  notes.value = record.notes
  get("form-title").textContent = "Edit repair"
  get("cancel").hidden = false
  item.focus()
}

function makeButton(label, action) {
  const button = document.createElement("button")
  button.textContent = label
  button.addEventListener("click", action)
  return button
}

function render() {
  const query=get("query").value.trim().toLowerCase()
  const shown = entries.filter(record => (filter.value === "All" || filter.value === record.state) &&
    (record.item+" "+record.notes).toLowerCase().includes(query))
  get("empty").hidden = Boolean(shown.length)
  list.replaceChildren()
  for (const record of shown) {
    const row = document.createElement("li")
    row.className = "record"
    const heading = document.createElement("strong")
    const details = document.createElement("small")
    const description = document.createElement("p")
    heading.textContent = record.item
    details.textContent = `${record.date} · ${record.state}`
    description.textContent = record.notes
    row.append(heading, details, description, makeButton("Edit", () => edit(record)), makeButton("Delete", () => {
      if (confirm("Delete this repair?") && save(entries.filter(entry => entry.id !== record.id)) && editing === record.id) reset()
    }))
    list.append(row)
  }
}

form.addEventListener("submit", event => {
  event.preventDefault()
  if (!item.value.trim()) { status.textContent = "Enter an item or issue."; return }
  const record = {id:editing ?? crypto.randomUUID(), item:item.value.trim(), date:date.value, state:state.value, notes:notes.value.trim()}
  const next = editing ? entries.map(entry => entry.id === editing ? record : entry) : [record, ...entries]
  if (save(next)) { reset(); status.textContent = "Repair saved." }
})
filter.addEventListener("change", render)
get("cancel").addEventListener("click", reset)
get("export").addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(entries, null, 2)], {type:"application/json"}))
  const link = Object.assign(document.createElement("a"), {href:url, download:"fix-log.json"})
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
})
get("query").addEventListener("input", render)
get("import").onclick=()=>get("backup").click()
get("backup").onchange=async event=>{
  const file=event.target.files[0]
  if(!file)return
  try {
    if(file.size>1500000)throw new Error("Choose a Fix Log export under 1.5 MB.")
    const rows=JSON.parse(await file.text())
    if(!Array.isArray(rows)||rows.length>2500||rows.some(row=>typeof row?.id!=="string"||!row.id||row.id.length>80||
      typeof row.item!=="string"||!row.item.trim()||row.item.length>100||typeof row.notes!=="string"||row.notes.length>3000||
      !/^\d{4}-\d{2}-\d{2}$/.test(row.date??"")||!["Open","In progress","Fixed"].includes(row.state))) {
      throw new Error("This file isn’t a valid Fix Log export.")
    }
    const ids=new Set(entries.map(row=>row.id)),extra=[]
    for (const {id,item,date,state,notes} of rows) if(!ids.has(id)){ids.add(id);extra.push({id,item,date,state,notes})}
    if(save([...entries,...extra]))status.textContent=`Added ${extra.length} repairs. Existing repairs kept.`
  }catch(error){status.textContent=error.message}
  finally{event.target.value=""}
}
reset()
render()
