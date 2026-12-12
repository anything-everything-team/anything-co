import {el,root,out,element,note,form,download,button,isoToday} from "./ui.js"
root().innerHTML=`<form id="form"><label for="shop">Merchant</label><input id="shop" name="merchant" maxlength="80" required>
<div class="field-pair"><label>Purchase date<input id="date" name="date" type="date" required></label><label>Amount<input type="number" name="amount" min="0" max="999999" step="0.01" required></label>
<label>Currency<select name="currency"><option>USD</option><option>CAD</option><option>EUR</option><option>GBP</option><option>AUD</option></select></label></div>
<label>Tag<input name="tag" maxlength="40" placeholder="For example, travel"></label>
<label>Receipt file (optional)<input name="file" type="file" accept="application/pdf,image/png,image/jpeg,image/webp"></label><button class="primary">Save receipt</button></form>
<div class="buttons"><label for="month">Show month (optional)</label><input id="month" type="month"><label for="tag">Filter by tag</label><input id="tag" type="search"><button id="csv" type="button">Download summary CSV</button></div>`
el("date").value=isoToday()
const db=new Promise((resolve,reject)=>{
  const request=indexedDB.open("ac-everyday-receipts",1)
  request.onupgradeneeded=()=>request.result.createObjectStore("receipts",{keyPath:"id"})
  request.onsuccess=()=>resolve(request.result)
  request.onerror=()=>reject(new Error("This browser could not open receipt storage."))
})
async function perform(method,...args) {
  const database=await db
  return new Promise((resolve,reject)=>{
    const transaction=database.transaction("receipts",method==="getAll"?"readonly":"readwrite")
    const request=transaction.objectStore("receipts")[method](...args)
    transaction.oncomplete=()=>resolve(request.result)
    transaction.onerror=()=>reject(new Error("Could not save or read receipts. Check browser storage."))
    transaction.onabort=()=>reject(new Error("Receipt storage was interrupted."))
  })
}
let shown=[]
async function render() {
  const month=el("month").value,tag=el("tag").value.trim().toLowerCase()
  shown=(await perform("getAll")).filter(row=>(!month||row.date.startsWith(month))&&(!tag||row.tag.toLowerCase().includes(tag)))
    .sort((a,b)=>b.date.localeCompare(a.date))
  const top=element("p")
  const totals=new Map()
  for (const row of shown) totals.set(row.currency,(totals.get(row.currency)??0)+row.cents)
  top.textContent=shown.length ? `${shown.length} receipts · ${[...totals].map(([currency,cents])=>currency+" "+(cents/100).toFixed(2)).join(" · ")}` : "No receipts match."
  const list=element("ul")
  list.className="list"
  for(const receipt of shown){
    const row=element("li")
    row.className="record"
    row.append(element("strong",receipt.merchant),element("p",`${receipt.date} · ${receipt.currency} ${(receipt.cents/100).toFixed(2)}${receipt.tag?" · "+receipt.tag:""}`))
    if(receipt.file)row.append(button("Download receipt",()=>download(receipt.file,receipt.file.name)))
    row.append(button("Remove",async()=>{if(confirm("Remove this receipt?")){await perform("delete",receipt.id);await render()}}))
    list.append(row)
  }
  out().replaceChildren(top,list)
}
form(async(data,form)=>{
  const merchant=data.get("merchant").trim(),file=data.get("file")
  if(!merchant)throw new Error("Enter a merchant name.")
  if(file.size>8e6) throw new Error("Choose a receipt up to 8 MB.")
  const cents=Math.round(Number(data.get("amount"))*100)
  if(!Number.isSafeInteger(cents)||cents<0)throw new Error("Enter a valid amount.")
  await perform("put",{id:crypto.randomUUID(),merchant,cents,currency:data.get("currency"),date:data.get("date"),
    tag:data.get("tag").trim(),file:file.size?file:null})
  form.reset()
  el("date").value=isoToday()
  await render()
  note("Receipt saved in this browser.")
})
const update=()=>render().catch(error=>note(error.message))
el("month").onchange=update
el("tag").oninput=update
const csv=value=>{
  const text=String(value)
  const safe=/^\s*[=+@-]|^[\t\r\n]/.test(text)?"'"+text:text
  return '"'+safe.replaceAll('"','""')+'"'
}
el("csv").onclick=()=>{
  const rows=[["Date","Merchant","Currency","Amount","Tag"],...shown.map(row=>[row.date,row.merchant,row.currency,(row.cents/100).toFixed(2),row.tag])]
  download(new Blob([rows.map(row=>row.map(csv).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}),"receipt-summary.csv")
}
update()
