import {el,root,out,element,note,form,button,download} from "./ui.js"
const kind=location.pathname.startsWith("/checkin")?"checkin":location.pathname.startsWith("/appointments")?"appointments":"shifts"
const route=location.pathname.endsWith("/")?location.pathname:location.pathname+"/"
let match=location.hash.match(/^#event=([a-f0-9]{24})(?:\.([a-f0-9]{64}))?$/)
let ticket
async function api(action="",data) {
  const response=await fetch("/api/events"+(match?"/"+match[1]:"")+action,{
    method:data?"POST":"GET",headers:{"Content-Type":"application/json",...(match?.[2]?{"X-Event-Key":match[2]}:{})},
    body:data?JSON.stringify(data):undefined
  })
  const payload=await response.json()
  if(!response.ok)throw new Error(payload.error)
  return payload
}
async function copy(text,label){
  try{await navigator.clipboard.writeText(text);note(label)}
  catch{prompt("Copy this text",text)}
}
function create() {
  root().innerHTML=`<form id="form"><label>${kind==="appointments"?"Booking page title":"Event name"}<input name="title" required maxlength="90"></label>
  ${kind==="checkin"?'<label>Guest limit<input type="number" name="capacity" min="1" max="150" value="100" required></label>':
  '<label>One slot per line: name | date and time | capacity<textarea name="slots" rows="7" maxlength="13000" required placeholder="Setup | Saturday 9 AM | 5"></textarea></label>'}
  <button class="primary">Create ${kind==="appointments"?"booking page":"event"}</button></form>`
  form(async data=>{
    const slots=kind==="checkin"?[{label:"Guest roster",time:"",capacity:Number(data.get("capacity"))}]:
      data.get("slots").split(/\r?\n/).map(line=>line.trim()).filter(Boolean).map(line=>{
        const [label,time,capacity]=line.split("|").map(value=>value.trim())
        return {label,time,capacity:Number(capacity)}
      })
    const result=await api("",{title:data.get("title"),kind,slots})
    location.hash="event="+result.event+"."+result.owner
  })
}
function signup(info) {
  if(!info.owner&&info.kind==="checkin"){
    root().append(element("p","This roster is managed by the organizer. If you were invited, bring the ticket code they sent you."))
    return
  }
  const panel=element("form")
  panel.id="form"
  panel.innerHTML='<label>Name<input name="name" maxlength="90" required></label><label>Slot<select name="slot" required></select></label><button class="primary"></button>'
  const choose=panel.elements.slot
  for(const slot of info.slots){
    const option=new Option(slot.label+(slot.time?" · "+slot.time:"")+" · "+(slot.capacity-slot.used)+" left",slot.id)
    option.disabled=slot.used>=slot.capacity
    choose.append(option)
  }
  const submit=panel.querySelector("button")
  submit.textContent=info.owner?"Add to roster":"Reserve a spot"
  if(ticket&&!info.owner)submit.disabled=true
  root().append(panel)
  form(async data=>{
    const result=await api("/book",{name:data.get("name"),slot:data.get("slot")})
    ticket=result.ticket
    await show()
    note("Spot saved. Keep the ticket code for check-in.")
  })
}
async function roster() {
  const entries=await api("/roster")
  const list=element("ul")
  list.className="list"
  out().replaceChildren(element("h2","Roster"),element("p",`${entries.filter(entry=>entry.checked).length}/${entries.length} checked in`))
  const search=Object.assign(element("input"),{type:"search",placeholder:"Find a name or paste a ticket code",ariaLabel:"Find a name or ticket code"})
  search.oninput=()=>{
    const filter=search.value.trim().toLowerCase()
    for(const row of list.children)row.hidden=!row.dataset.match.includes(filter)
  }
  out().append(search,button("Download roster",()=>download(new Blob([JSON.stringify(entries,null,2)],{type:"application/json"}),"event-roster.json")),list)
  for(const entry of entries){
    const row=element("li")
    row.className="record"
    row.dataset.match=(entry.name+" "+entry.id).toLowerCase()
    row.append(element("strong",entry.name),element("p",entry.label+(entry.time?" · "+entry.time:"")+" · "+(entry.checked?"Checked in":"Expected")),
      button(entry.checked?"Undo check-in":"Check in",async()=>{await api("/check",{ticket:entry.id,checked:!entry.checked});await roster()}),
      button("Copy ticket",()=>copy(entry.id,"Ticket code copied.")),
      button("Cancel booking",async()=>{if(confirm("Cancel this booking?")){await api("/cancel",{ticket:entry.id});await show()}}))
    list.append(row)
  }
}
async function show() {
  if(!match){create();return}
  const info=await api()
  root().replaceChildren(element("h2",info.title))
  if(info.owner){
    const url=location.origin+route+"#event="+match[1]
    root().append(button("Copy public event link",()=>copy(url,"Public event link copied.")),
      button("Copy private organizer link",()=>copy(location.href,"Organizer link copied. Keep it private.")))
  }
  signup(info)
  if(ticket){
    const card=element("p","Latest ticket: "+ticket)
    card.className="record"
    root().append(card,button("Copy latest ticket",()=>copy(ticket,"Ticket code copied.")))
  }
  if(info.owner)await roster()
}
window.addEventListener("hashchange",()=>{match=location.hash.match(/^#event=([a-f0-9]{24})(?:\.([a-f0-9]{64}))?$/);show().catch(issue=>note(issue.message))})
show().catch(issue=>note(issue.message))
