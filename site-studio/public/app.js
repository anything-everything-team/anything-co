const get = id => document.getElementById(id)
const form = get("site-form")
const pages = get("pages")
const status = get("status")
const fields = ["name","description","theme","logo"]
const draftKey = "anything-co.sitestudio.draft"
let owner
let revision
let customSlug = false

function makeSlug(value) {
  return value.normalize("NFKD").toLowerCase().replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").slice(0,40).replace(/^-+|-+$/g,"")
}
function renumber() {
  const items = Array.from(pages.children)
  items.forEach((item,index) => {
    item.querySelector("legend").textContent = index ? `Page ${index+1}` : "Homepage"
    item.querySelector('[data-action="up"]').disabled = index === 0
    item.querySelector('[data-action="down"]').disabled = index === items.length-1
    item.querySelector('[data-action="remove"]').disabled = items.length === 1
  })
  get("add").disabled = items.length >= 8
}
function addPage(data = {}) {
  const item = get("page-template").content.firstElementChild.cloneNode(true)
  const entries = Object.fromEntries(Array.from(item.querySelectorAll("[data-field]"),input => [input.dataset.field,input]))
  for (const [key,input] of Object.entries(entries)) input.value = data[key] ?? ""
  if(Array.isArray(data.gallery)) entries.gallery.value=data.gallery.map(item=>item.image+" | "+item.caption).join("\n")
  if(Array.isArray(data.schedule)) entries.schedule.value=data.schedule.map(item=>item.date+" | "+item.event).join("\n")
  const labels={text:"Page text",photo:"Cover image",gallery:"Photo gallery",schedule:"Schedule",button:"Action button"}
  const order=Array.isArray(data.blockOrder) ? data.blockOrder.slice() :
    typeof data.blockOrder==="string"&&data.blockOrder ? data.blockOrder.split(",") : ["photo","text","gallery","schedule","button"]
  const renderOrder=()=>{
    entries.blockOrder.value=order.join(",")
    const list=item.querySelector(".block-order")
    list.replaceChildren(...order.map((key,index)=>{
      const row=Object.assign(document.createElement("li"),{textContent:labels[key]})
      for (const [title,step] of [["Earlier",-1],["Later",1]]) {
        const adjacent=index+step
        const control=Object.assign(document.createElement("button"),{type:"button",textContent:title,disabled:adjacent<0||adjacent>=order.length})
        control.ariaLabel=title+": "+labels[key]
        control.onclick=()=>{[order[index],order[adjacent]]=[order[adjacent],order[index]];renderOrder();saveDraft()}
        row.append(control)
      }
      return row
    }))
  }
  renderOrder()
  let edited = data.slugEdited ?? Boolean(data.slug)
  entries.title.addEventListener("input",() => { if (!edited) entries.slug.value = makeSlug(entries.title.value) })
  entries.slug.addEventListener("input",() => { edited = true })
  Object.defineProperty(item,"slugEdited",{get:() => edited})
  for (const [action,change] of [
    ["up",() => item.previousElementSibling?.before(item)],
    ["down",() => item.nextElementSibling?.after(item)],
    ["remove",() => item.remove()]
  ]) {
    item.querySelector(`[data-action="${action}"]`).onclick = () => { change(); renumber(); saveDraft() }
  }
  pages.append(item)
  renumber()
  return entries.title
}
function current() {
  return {
    ...Object.fromEntries(fields.map(id => [id,get(id).value])),
    revision,
    pages:Array.from(pages.children,item => ({
      slugEdited:item.slugEdited,
      ...Object.fromEntries(Array.from(item.querySelectorAll("[data-field]"),input => [input.dataset.field,input.value]))
    }))
  }
}
function saveDraft() {
  if (owner) return
  try { sessionStorage.setItem(draftKey,JSON.stringify({...current(),slug:get("slug").value,customSlug})) } catch {}
}
function restoreDraft() {
  try {
    const draft = JSON.parse(sessionStorage.getItem(draftKey))
    if (draft) {
      for (const field of fields) get(field).value = draft[field]
      get("slug").value = draft.slug
      customSlug = draft.customSlug
      draft.pages.forEach(addPage)
    }
  } catch {}
  if (!pages.children.length) addPage()
}
async function api(method,data) {
  const headers = owner ? {"X-Site-Key":owner.key} : {"X-Site-Slug":get("slug").value}
  if (data) headers["Content-Type"] = "application/json"
  const response = await fetch("/api/sites" + (owner ? "/" + owner.slug : ""),{method,headers,body:data ? JSON.stringify(data) : undefined})
  const result = await response.json()
  if (!response.ok) throw new Error(result.error)
  return result
}
function showOwner() {
  get("heading").textContent = "Edit your website."
  get("slug").value = owner.slug
  get("slug").readOnly = true
  get("starter").disabled = true
  get("publish").textContent = "Save website"
  get("delete").hidden = false
  get("links").hidden = false
  get("visit").href = "/s/" + owner.slug
  get("dashboard").href = "https://main.anything-co.workers.dev/dashboard#" + new URLSearchParams({url:get("visit").href,label:get("name").value})
}
async function busy(action) {
  get("publish").disabled = get("delete").disabled = true
  try { status.textContent = ""; await action() }
  catch (error) { status.textContent = error.message || "Try again." }
  finally { get("publish").disabled = get("delete").disabled = false }
}
form.onsubmit = event => {
  event.preventDefault()
  busy(async () => {
    const updating = Boolean(owner)
    const result = await api(updating ? "PUT" : "POST",current())
    revision = result.revision
    if (!updating) {
      owner = result
      try { sessionStorage.removeItem(draftKey) } catch {}
      history.replaceState(null,"",`/#edit=${owner.slug}.${owner.key}`)
      showOwner()
      get("links").scrollIntoView({block:"nearest"})
    }
    status.textContent = updating ? "Changes published." : "Your website is live."
  })
}
form.addEventListener("input",saveDraft)
get("name").addEventListener("input",() => { if (!customSlug && !owner) get("slug").value = makeSlug(get("name").value) })
get("slug").addEventListener("input",() => { customSlug = true })
get("add").onclick = () => { addPage().focus(); saveDraft() }
get("delete").onclick = () => {
  if (!confirm("Permanently delete this site and its pages?")) return
  busy(async () => { await api("DELETE"); location.replace("/") })
}
for (const [id,link] of [["copy-site",() => get("visit").href],["copy-edits",() => location.href]]) {
  get(id).onclick = async () => {
    try { await navigator.clipboard.writeText(link()); status.textContent = id === "copy-edits" ? "Private editing link copied." : "Website link copied." }
    catch { status.textContent = "Copy the address from its link or the address bar." }
  }
}
const templates={
  club:[["Welcome","Introduce your club and tell visitors how to get involved."],["Events","List upcoming meetings and where they take place."],["Contact","Tell visitors how to contact your club."]],
  portfolio:[["About","Introduce yourself and describe the work you do."],["Projects","Describe your featured projects and your role in each."],["Contact","Tell visitors how to reach you."]],
  event:[["Event details","Tell visitors what the event is, when it starts, and where it takes place."],["Schedule","Add times, speakers, and activities."],["Getting there","List directions, parking, and accessibility information."]],
  business:[["Welcome","Explain what your business does and who it serves."],["Services","List services and how customers can book."],["Hours and location","Add your opening hours, location, and contact details."]]
}
get("starter").addEventListener("change",event=>{
  const key=event.target.value
  if (!Object.hasOwn(templates,key)) return
  const populated=Array.from(pages.querySelectorAll("[data-field]:not([type=hidden])")).some(field=>Boolean(field.value))
  if (populated && !confirm("Replace the pages in this draft with the template?")) {event.target.value="";return}
  pages.replaceChildren()
  for (const [title,body] of templates[key]) addPage({title,slug:makeSlug(title),body})
  saveDraft()
})
const matched = location.hash.match(/^#edit=([a-z0-9-]{3,40})\.([a-f0-9]{64})$/)
if (!matched) restoreDraft()
else {
  owner = {slug:matched[1],key:matched[2]}
  form.hidden = true
  busy(async () => {
    const saved = await api("GET")
    for (const field of fields) get(field).value = saved[field]
    saved.pages.forEach(addPage)
    revision = saved.revision
    showOwner()
    form.hidden = false
  })
}
