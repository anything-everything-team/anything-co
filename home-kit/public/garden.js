import {el,root,out,element,note,form,button,read,write,download,isoToday} from "./ui.js"
let records=read("garden-notes",[]),editing
const fields=["plant","bed","date","stage","notes"]
root().innerHTML=`<form id="form"><label>Plant<input name="plant" maxlength="80" required></label><label>Bed or pot<input name="bed" maxlength="70" required></label>
<div class="field-pair"><label>Date<input name="date" type="date" required></label><label>Entry type<select name="stage"><option>Planted</option><option>Watered</option><option>Harvested</option><option>Observation</option></select></label></div>
<label>Notes<textarea name="notes" rows="3" maxlength="800"></textarea></label><button class="primary" id="save">Save journal entry</button><button type="button" id="cancel" hidden>Cancel edit</button></form>
<label>Filter by plant or bed<input id="filter" type="search"></label>`
function reset(){
 editing=null;el("form").reset();el("form").elements.date.value=isoToday();el("cancel").hidden=true;el("save").textContent="Save journal entry"
}
function save(next){write("garden-notes",next);records=next;draw()}
function draw(){
 const query=el("filter").value.trim().toLowerCase()
 const filtered=records.filter(record=>(record.plant+" "+record.bed).toLowerCase().includes(query)).sort((a,b)=>b.date.localeCompare(a.date))
 out().replaceChildren(element("h2","Journal"),button("Download journal",()=>download(new Blob([JSON.stringify(filtered,null,2)],{type:"application/json"}),"garden-journal.json")))
 for(const record of filtered){
  const row=element("article");row.className="record"
  row.append(element("h3",record.plant+" · "+record.bed),element("p",record.date+" · "+record.stage),element("p",record.notes),
    button("Edit",()=>{editing=record.id;for(const key of fields)el("form").elements[key].value=record[key];el("cancel").hidden=false;el("save").textContent="Update entry";el("form").elements.plant.focus()}),
    button("Remove",()=>{if(confirm("Remove this entry?")){save(records.filter(item=>item.id!==record.id));if(editing===record.id)reset()}}))
  out().append(row)
 }
 if(!filtered.length)out().append(element("p","No entries match."))
}
form(values=>{
 const entry=Object.fromEntries(fields.map(key=>[key,values.get(key).trim()]))
 if(!entry.plant||!entry.bed)throw new Error("Enter a plant and a bed.")
 save([{id:editing??crypto.randomUUID(),...entry},...records.filter(row=>row.id!==editing)])
 reset();note("Journal entry saved.")
})
el("filter").oninput=draw;el("cancel").onclick=reset
reset();draw()
