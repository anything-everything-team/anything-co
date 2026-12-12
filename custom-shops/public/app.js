const get = id => document.getElementById(id)
const form = get("shop-form")
const list = get("products")
const status = get("status")
let owner
let revision
let slugEdited = false
const draftKey = "anything-co.shop-draft"
const detailFields = ["name","description","theme","currency"]

function numbering() {
  const items = Array.from(list.children)
  items.forEach((item,index) => {
    item.querySelector("legend").textContent = `Product ${index + 1}`
    item.querySelector(".remove").disabled = items.length === 1
  })
  get("add").disabled = items.length >= 24
}
function addProduct(product = {}) {
  const item = get("product-template").content.firstElementChild.cloneNode(true)
  for (const input of item.querySelectorAll("[data-field]")) {
    const key = input.dataset.field
    if (key === "available") input.checked = product.available ?? true
    else if (key === "price") input.value = product.price == null ? "" : (product.price/100).toFixed(2)
    else input.value = product[key] ?? ""
  }
  item.querySelector(".remove").onclick = () => { item.remove(); numbering(); saveDraft() }
  list.append(item)
  numbering()
  return item
}
async function api(method,data) {
  const headers = owner ? {"X-Shop-Key":owner.key} : {"X-Shop-Slug":get("slug").value}
  if (data) headers["Content-Type"] = "application/json"
  const result = await fetch("/api/shops" + (owner ? "/" + owner.slug : ""),{method,headers,body:data ? JSON.stringify(data) : undefined})
  const payload = await result.json()
  if (!result.ok) throw new Error(payload.error)
  return payload
}
function showOwner() {
  get("heading").textContent = "Edit your shop."
  get("slug").value = owner.slug
  get("slug").readOnly = true
  get("publish").textContent = "Save shop"
  get("delete").hidden = false
  get("links").hidden = false
  get("open").href = "/s/" + owner.slug
  get("dashboard").href = "https://main.anything-co.workers.dev/dashboard#" + new URLSearchParams({url:get("open").href,label:get("name").value})
  get("inbox").hidden = false
  loadOrders().catch(() => { get("orders").textContent = "Could not load inquiries. Try refreshing the inbox." })
}
async function busy(action) {
  get("publish").disabled = get("delete").disabled = true
  try { status.textContent = ""; await action() }
  catch (error) { status.textContent = error.message || "Try again." }
  finally { get("publish").disabled = get("delete").disabled = false }
}
function shopDetails() {
  const data = Object.fromEntries(detailFields.map(id => [id,get(id).value]))
  data.logo = get("logo-url").value
  data.revision = revision
  data.products = Array.from(list.children,item => Object.fromEntries(
    Array.from(item.querySelectorAll("[data-field]"), input => [
      input.dataset.field,input.type === "checkbox" ? input.checked : input.dataset.field === "price" ?
        (input.value ? Math.round(Number(input.value)*100) : null) : input.value
    ])
  ))
  return data
}
function saveDraft() {
  if (owner) return
  try { sessionStorage.setItem(draftKey,JSON.stringify({...shopDetails(),slug:get("slug").value,slugEdited})) } catch {}
}
function loadDraft() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(draftKey))
    if (saved) {
      for (const id of detailFields) get(id).value = saved[id]
      get("logo-url").value = saved.logo
      get("slug").value = saved.slug
      slugEdited = saved.slugEdited
      saved.products.forEach(addProduct)
    }
  } catch {}
  if (!list.children.length) addProduct()
}
form.addEventListener("submit",event => {
  event.preventDefault()
  busy(async () => {
    const data = shopDetails()
    const updating = Boolean(owner)
    const result = await api(updating ? "PUT" : "POST",data)
    revision = result.revision
    if (!updating) {
      owner = result
      try { sessionStorage.removeItem(draftKey) } catch {}
      history.replaceState(null,"",`/#edit=${owner.slug}.${owner.key}`)
      showOwner()
      get("links").scrollIntoView({block:"nearest"})
    }
    status.textContent = updating ? "Changes published." : "Your shop is live."
  })
})
get("name").addEventListener("input", () => {
  if (!slugEdited && !owner) get("slug").value = get("name").value.normalize("NFKD").toLowerCase().replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").slice(0,40).replace(/^-+|-+$/g,"")
})
get("slug").addEventListener("input",() => { slugEdited = true })
form.addEventListener("input",saveDraft)
get("add").onclick = () => { addProduct().querySelector("input").focus(); saveDraft() }
get("delete").onclick = () => {
  if (!confirm("Permanently delete this shop and its listings?")) return
  busy(async () => { await api("DELETE"); location.replace("/") })
}
for (const [id,link] of [["copy-shop",() => get("open").href],["copy-editor",() => location.href]]) {
  get(id).onclick = async () => {
    try { await navigator.clipboard.writeText(link()); status.textContent = id === "copy-editor" ? "Private editing link copied." : "Storefront link copied." }
    catch { status.textContent = id === "copy-editor" ? "Copy the editing link from your address bar." : "Copy the storefront link from its context menu." }
  }
}
const matched = location.hash.match(/^#edit=([a-z0-9-]{3,40})\.([a-f0-9]{64})$/)
if (!matched) loadDraft()
else {
  owner = {slug:matched[1],key:matched[2]}
  form.hidden = true
  busy(async () => {
    const saved = await api("GET")
    for (const id of detailFields) get(id).value = saved[id]
    get("logo-url").value = saved.logo
    saved.products.forEach(addProduct)
    revision = saved.revision
    showOwner()
    form.hidden = false
  })
}

async function orderApi(method,data) {
  const response=await fetch("/api/shops/"+owner.slug+"/inquiries",{
    method,headers:{"Content-Type":"application/json","X-Shop-Key":owner.key},body:data ? JSON.stringify(data) : undefined
  })
  const result=await response.json()
  if (!response.ok) throw new Error(result.error)
  return result
}
async function loadOrders() {
  const orders=await orderApi("GET")
  const root=get("orders")
  root.replaceChildren()
  if (!orders.length) root.textContent="No inquiries yet."
  for (const order of orders) {
    const row=Object.assign(document.createElement("article"),{className:"record"})
    const heading=Object.assign(document.createElement("strong"),{textContent:order.item})
    const message=Object.assign(document.createElement("p"),{textContent:order.message})
    const contact=Object.assign(document.createElement("p"),{textContent:order.contact})
    const state=document.createElement("select")
    state.ariaLabel="Order inquiry status"
    for (const label of ["New","In progress","Complete"]) state.append(new Option(label,label))
    state.value=order.state
    state.onchange=async ()=>{
      try { await orderApi("PUT",{id:order.id,state:state.value}); order.state=state.value; status.textContent="Inquiry status saved." }
      catch (error) { state.value=order.state; status.textContent=error.message }
    }
    row.append(heading,message,contact,state)
    root.append(row)
  }
}
get("refresh-inbox").onclick=()=>loadOrders().catch(error=>{status.textContent=error.message})
