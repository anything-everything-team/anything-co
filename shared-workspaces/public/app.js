import {types} from "./model.js"
const get = id => document.getElementById(id)
const status = get("status")
const root = get("rows")
const route = location.hash.match(/^#([a-f0-9]{24})\.([a-f0-9]{64})$/)
let info = route && {id:route[1],key:route[2]}
let state
let dirty = false
let version = 0
function node(tag, text) { return Object.assign(document.createElement(tag),{textContent:text}) }
async function api(method,data,suffix="") {
  const response = await fetch(info ? "/api/spaces/"+info.id+suffix : "/api/spaces",{
    method,headers:{"Content-Type":"application/json",...(info ? {"X-Workspace-Key":info.key} : {})},body:data ? JSON.stringify(data) : undefined
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error)
  return result
}
function updateBudget() {
  get("split").textContent = ""
  if (state.type !== "budget" || !root.children.length) return
  const rows = rowsFromForm()
  const paid = rows.map(row => Math.round(Number(row.amount || 0)*100))
  if (paid.some(value => !Number.isFinite(value))) return
  const total = paid.reduce((sum,value) => sum+value,0)
  const base = Math.floor(total/rows.length)
  const extra = total % rows.length
  const due = rows.map((row,i) => ({name:row.title || "Person "+(i+1),balance:paid[i]-base-Number(i<extra)}))
  const creditors = due.filter(row => row.balance>0)
  const debtors = due.filter(row => row.balance<0)
  const moves = []
  let i=0,j=0
  while (i<debtors.length && j<creditors.length) {
    const debit=debtors[i],credit=creditors[j]
    const amount=Math.min(-debit.balance,credit.balance)
    moves.push(`${debit.name} pays ${credit.name} ${(amount/100).toFixed(2)}.`)
    debit.balance+=amount
    credit.balance-=amount
    if (!debit.balance) i++
    if (!credit.balance) j++
  }
  get("split").textContent = moves.length ? moves.join(" ") : "Everyone is settled."
}
function changed() { dirty=true; version++; updateBudget() }
function addRow(row = {}) {
  const element = node("fieldset","")
  element.className="record"
  for (const [id,label,mode,choices] of types[state.type].fields) {
    const wrapper = node("label",label)
    const field = document.createElement(mode === "choice" ? "select" : "input")
    if (mode === "choice") field.append(...choices.map(value => new Option(value,value)))
    else if (mode === "money") { field.type="number"; field.step="0.01"; field.min="0"; field.max="9999999" }
    else { field.type=mode || "text"; field.maxLength=120 }
    field.value=row[id] ?? (mode === "choice" ? choices[0] : mode === "money" ? "0" : "")
    field.dataset.id=id
    field.disabled=!state.editable
    wrapper.append(field)
    element.append(wrapper)
  }
  if (state.editable) {
    const remove=node("button","Remove")
    remove.onclick=() => { element.remove(); changed() }
    element.append(remove)
  }
  root.append(element)
}
function rowsFromForm() {
  return Array.from(root.children,row => Object.fromEntries(Array.from(row.querySelectorAll("[data-id]"),input => [input.dataset.id,input.value])))
}
function render() {
  get("heading").textContent=state.title
  get("create").hidden=true
  get("room").hidden=false
  get("add").hidden=get("save").hidden=!state.editable
  root.replaceChildren()
  state.rows.forEach(addRow)
  updateBudget()
  get("access").hidden=!state.owner
  get("history").hidden=!state.editable
  get("legacy").hidden=!state.legacy
  const invites=get("invites")
  invites.replaceChildren()
  const button=node("button",state.owner ? "Copy private owner link" : "Copy this invitation")
  button.onclick=()=>copyLink(info.key,status)
  invites.append(button)
  if (get("history").open && state.editable) void displayHistory()
  if (get("access").open && state.owner) void displayInvites()
}
function link(key) { return location.origin+"/#"+info.id+"."+key }
async function copyLink(key,destination) {
  try { await navigator.clipboard.writeText(link(key)); destination.textContent="Link copied." }
  catch {
    const input=Object.assign(document.createElement("input"),{value:link(key),readOnly:true,ariaLabel:"Invitation link"})
    destination.replaceChildren(input)
    input.select()
  }
}
function makeButton(label,handler) {
  const button=node("button",label)
  button.type="button"
  button.onclick=async()=>{
    button.disabled=true
    try { await handler() } catch(error) { status.textContent=error.message }
    finally { button.disabled=false }
  }
  return button
}
async function displayInvites() {
  try {
    const invites=await api("GET",null,"/invites")
    get("invite-list").replaceChildren(...invites.map(invite=>{
      const item=node("li",invite.label+" · "+invite.role+(invite.used_at ? " · Last opened "+invite.used_at+" UTC" : " · Unopened"))
      item.className="record"
      const next=invite.role==="editor"?"viewer":"editor"
      item.append(makeButton("Make "+next,async()=>{await api("PUT",{role:next},"/invites/"+invite.id);await displayInvites()}),
        makeButton("Revoke",async()=>{if(confirm("Revoke this invitation?")){await api("DELETE",null,"/invites/"+invite.id);await displayInvites()}}))
      return item
    }))
  } catch(error) { status.textContent=error.message }
}
async function displayHistory() {
  try {
    const versions=await api("GET",null,"/history")
    get("versions").replaceChildren(...versions.map(version=>{
      const item=node("li",`Version ${version.revision} · ${version.rows} entries · ${version.saved_at} UTC`)
      item.className="record"
      item.append(makeButton("Preview",async()=>{
        const snapshot=await api("GET",null,"/history/"+version.revision)
        const preview=node("pre",snapshot.rows.map(row=>Object.values(row).join(" · ")).join("\n") || "No entries")
        item.querySelector("pre")?.remove()
        item.append(preview)
      }))
      if (version.revision!==state.revision) item.append(makeButton("Restore",async()=>{
        if(!confirm("Restore this version? This saves a new copy in history.")) return
        const before=await api("GET",null,"/history/"+version.revision)
        await api("PUT",{...before,revision:state.revision})
        await refresh(true)
        status.textContent="Version restored."
      }))
      return item
    }))
  } catch(error) { status.textContent=error.message }
}
get("access").addEventListener("toggle",()=>{if(get("access").open && state?.owner) void displayInvites()})
get("history").addEventListener("toggle",()=>{if(get("history").open && state?.editable) void displayHistory()})
get("invite-form").onsubmit=async event=>{
  event.preventDefault()
  event.submitter.disabled=true
  try {
    const result=await api("POST",{label:get("invite-label").value,role:get("invite-role").value},"/invites")
    const input=Object.assign(document.createElement("input"),{value:link(result.token),readOnly:true,ariaLabel:"New invitation link"})
    get("new-invite").replaceChildren(input,makeButton("Copy invitation",()=>copyLink(result.token,status)))
    get("invite-label").value=""
    await displayInvites()
  } catch(error) {status.textContent=error.message}
  finally {event.submitter.disabled=false}
}

async function refresh(force=false) {
  if (dirty && !force) return
  const initialVersion=version
  const updated=await api("GET")
  if ((!force && dirty) || version!==initialVersion ||
      (!force && state?.revision===updated.revision && state?.editable===updated.editable)) return
  state=updated
  dirty=false
  render()
}
get("kind").value=types[new URLSearchParams(location.search).get("type")] ? new URLSearchParams(location.search).get("type") : "calendar"
async function create(data) {
  const created=await api("POST",data)
  info={id:created.id,key:created.owner}
  history.replaceState(null,"",link(info.key))
  await refresh()
  startPolling()
}
document.querySelector("#create form").onsubmit=async event=>{
  event.preventDefault()
  event.submitter.disabled=true
  try { await create({title:get("name").value,type:get("kind").value,rows:[]}) }
  catch(error) {status.textContent=error.message}
  finally {event.submitter.disabled=false}
}
get("backup").onchange=async event=>{
  const file=event.target.files[0]
  if (!file) return
  try {
    if (file.size>65000) throw new Error("This workspace backup is too large.")
    const data=JSON.parse(await file.text())
    if (data.format!=="anything-co.workspace.v1") throw new Error("Choose an Anything Co workspace backup.")
    await create(data)
    status.textContent="Backup imported into a new workspace."
  } catch(error) {status.textContent=error.message}
  finally {event.target.value=""}
}
get("export").onclick=()=>{
  const payload={format:"anything-co.workspace.v1",title:state.title,type:state.type,rows:rowsFromForm()}
  const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:"application/json"}))
  Object.assign(document.createElement("a"),{href:url,download:"workspace-backup.json"}).click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}
function startPolling() { setInterval(() => {
  if (!document.hidden && !dirty) refresh().catch(error=>{status.textContent=error.message})
},5000) }
get("add").onclick=() => { if (root.children.length<120) { addRow(); changed(); root.lastElementChild.querySelector("input").focus() } }
root.addEventListener("input",changed)
get("save").onclick=async () => {
  const button=get("save")
  button.disabled=true
  const savedVersion=version
  try {
    const rows=rowsFromForm()
    const result=await api("PUT",{...state,rows})
    state={...state,...result,rows}
    dirty=version!==savedVersion
    status.textContent="Changes saved."
    if(get("history").open) void displayHistory()
  } catch (error) { status.textContent=error.message }
  finally { button.disabled=false }
}
get("refresh").onclick=() => {
  if (!dirty || confirm("Discard your unsaved edits and reload the latest version?")) refresh(true).catch(error => {status.textContent=error.message})
}
if (info) {
  get("create").hidden=true
  refresh().then(startPolling).catch(error => {status.textContent=error.message})
}
