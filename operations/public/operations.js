import {tools} from "./types.js"
import {el,root,out,element,note,form,button,table} from "./ui.js"
const kind=location.pathname.split("/")[1],tool=tools[kind]
const route="/"+kind+"/"
const publicBoard=["shifts","lending","shelf"].includes(kind)
const money=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"})
let host,detail
function routeState(){
 host=location.hash.match(/^#board=([a-f0-9]{24})(?:\.([a-f0-9]{64}))?$/)
 detail=location.hash.match(/^#item=([a-f0-9]{24})\.([a-f0-9]{24})$/)
}
async function api(path="",data,method=data?"POST":"GET"){
 const result=await fetch("/api/boards"+(host?"/"+host[1]:detail?"/"+detail[1]:"")+path,{
  method,headers:{"Content-Type":"application/json",...(host?.[2]?{"X-Board-Key":host[2]}:{})},body:data?JSON.stringify(data):undefined
 })
 const payload=await result.json()
 if(!result.ok)throw new Error(payload.error)
 return payload
}
async function copy(value,label){
 try{await navigator.clipboard.writeText(value);note(label)}
 catch{prompt("Copy this link",value)}
}
function publicItem(id) {return location.origin+route+"#item="+host[1]+"."+id}
function summary(entry,panel){
 panel.append(element("p",entry.notes),element("p","Status: "+entry.status))
 if(entry.items.length){
   panel.append(table(["Line item","Qty","Unit price","Subtotal"],entry.items.map(row=>[row.label,row.quantity,money.format(row.cents/100),money.format(row.cents*row.quantity/100)])))
   panel.append(element("p","Total: "+money.format(entry.items.reduce((sum,row)=>sum+row.cents*row.quantity,0)/100)))
 }
}
async function show(){
 routeState();root().replaceChildren();out().replaceChildren()
 if(detail){
  const path="/item/"+detail[2]
  const info=await api(path)
  if(info.kind!==kind)throw new Error("Open this tracking link in its original tool.")
  out().append(element("h2",info.title))
  summary(info,out())
  if(kind==="quote"&&info.status==="Awaiting approval")for(const status of ["Approved","Declined"]){
    out().append(button(status==="Approved"?"Approve quote":"Decline quote",async()=>{
      if(!confirm((status==="Approved"?"Approve":"Decline")+" this quote?"))return
      await api(path,{status});await show()
    }))
  }
  if(publicBoard&&info.status==="Open"){
    const panel=element("form");panel.id="form"
    panel.innerHTML=`<label>Your name<input name="name" maxlength="100" required></label>${kind==="lending"?
      '<label>Borrow from<input name="start" type="date" required></label><label>Return by<input name="end" type="date" required></label>':kind==="shifts"?
      '<label>Shift you’re offering<input name="offered" required maxlength="140"></label>':""}
      <button class="primary">${kind==="shelf"?"Reserve this item":"Request "+tool.label.toLowerCase()}</button>`
    out().append(panel)
    form(async data=>{await api(path,Object.fromEntries(data));await show();note("Request sent.")})
  }
  out().append(button("Refresh status",show))
  return
 }
 if(!host){
  root().innerHTML='<form id="form"><label>Board name<input name="title" maxlength="100" required></label><button class="primary">Create board</button></form>'
  form(async data=>{const result=await api("",{kind,title:data.get("title")});location.hash="board="+result.id+"."+result.owner})
  return
 }
 const info=await api()
 if(info.kind!==kind)throw new Error("Open the board in its original tool.")
 root().append(element("h2",info.title))
 if(info.owner){
  root().append(button("Copy private manager link",()=>copy(location.href,"Manager link copied. Keep it private.")))
  if(publicBoard)root().append(button("Copy public board link",()=>copy(location.origin+route+"#board="+host[1],"Public board link copied.")))
  const panel=element("form");panel.id="form"
  panel.innerHTML=`<label>${tool.label} title<input name="title" maxlength="100" required></label><label>Notes for the recipient<textarea name="notes" maxlength="850"></textarea></label>
  ${kind==="quote"?'<label>Items in USD (one item | quantity | unit price per line)<textarea name="items" maxlength="6000" required></textarea></label>':""}
  <button class="primary">Add ${tool.label.toLowerCase()}</button>`
  root().append(panel)
  form(async(data,form)=>{
   const items=kind==="quote"?data.get("items").split(/\r?\n/).filter(line=>line.trim()).map(line=>{
     const [label,quantity,price]=line.split("|").map(value=>value.trim())
     if(!/^\d+(\.\d{1,2})?$/.test(price??""))throw new Error("Use a valid price on each line.")
     return {label,quantity:Number(quantity),cents:Math.round(Number(price)*100)}
   }):[]
   await api("/entries",{title:data.get("title"),notes:data.get("notes"),items})
   form.reset();await entries(info.owner);note("Entry added.")
  })
 }
 await entries(info.owner)
}
async function entries(owner){
 const rows=await api("/entries")
 out().replaceChildren(element("h2","Entries"),button("Refresh entries",()=>entries(owner)))
 if(!rows.length)out().append(element("p","No entries yet."))
 for(const entry of rows){
  const card=element("article");card.className="record"
  card.append(element("h3",entry.title))
  summary(entry,card)
  const link=Object.assign(element("a",publicBoard&&!owner?"View listing":"Open recipient page"),{href:publicItem(entry.id)})
  card.append(link)
  if(owner){
   card.append(button("Copy recipient link",()=>copy(link.href,"Recipient link copied.")))
   if(entry.request)card.append(element("p","Requested by "+entry.request))
   if(kind!=="quote"){
    const select=element("select");select.ariaLabel="Status for "+entry.title
    select.append(...tool.statuses.map(value=>new Option(value,value)));select.value=entry.status
    select.onchange=async()=>{try{await api("/entries/"+entry.id,{status:select.value});await entries(owner)}catch(error){select.value=entry.status;note(error.message)}}
    card.append(select)
   }
   card.append(button("Remove",async()=>{if(confirm("Remove this entry and its public link?")){await api("/entries/"+entry.id,null,"DELETE");await entries(owner)}}))
  }
  out().append(card)
 }
}
window.addEventListener("hashchange",()=>show().catch(issue=>note(issue.message)))
show().catch(issue=>note(issue.message))
