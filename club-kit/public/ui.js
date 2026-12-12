export const el = id => document.getElementById(id)
export const root = () => el("editor")
export const out = () => el("output")
export const note = message => {el("status").textContent=message}
export const element=(tag,text="")=>Object.assign(document.createElement(tag),{textContent:text})
export function button(label,action) {
  const control=element("button",label)
  control.type="button"
  control.onclick=async()=>{
    if(control.disabled) return
    control.disabled=true
    try {await action(control)} catch(error){note(error.message || "Something went wrong.")}
    finally {control.disabled=false}
  }
  return control
}
export function download(blob,name) {
  const url=URL.createObjectURL(blob)
  Object.assign(document.createElement("a"),{href:url,download:name}).click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}
export function read(key,fallback) {
  try {return JSON.parse(localStorage.getItem("ac.everyday."+key))??fallback}
  catch{return fallback}
}
export function write(key,value) {
  localStorage.setItem("ac.everyday."+key,JSON.stringify(value))
}
export function form(handler) {
  const form=el("form")
  form.addEventListener("submit",async event=>{
    event.preventDefault()
    const button=event.submitter
    button.disabled=true
    try {await handler(new FormData(form),form)}
    catch(error){note(error.message || "Something went wrong.")}
    finally {button.disabled=false}
  })
}
export function table(head,rows) {
  const scroll=element("div")
  scroll.className="table-wrap"
  const grid=document.createElement("table")
  const top=grid.createTHead().insertRow()
  head.forEach(label=>top.append(Object.assign(element("th",label),{scope:"col"})))
  const body=grid.createTBody()
  for(const row of rows) {
    const line=body.insertRow()
    row.forEach(value=>line.insertCell().textContent=String(value))
  }
  scroll.append(grid)
  return scroll
}
export const isoToday=()=>new Date().toLocaleDateString("sv-SE")
