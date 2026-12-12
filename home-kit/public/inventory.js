import {el,root,out,element,note,form,button,read,write,download} from "./ui.js"
let rows=read("home-inventory",[])
let editing
const fields=["item","room","serial","notes"]
root().innerHTML=`<form id="form"><div class="field-pair"><label>Item name<input name="item" maxlength="100" required></label><label>Room<input name="room" maxlength="70" required></label></div>
<label>Serial or model number<input name="serial" maxlength="100"></label><label>Notes<textarea name="notes" maxlength="900" rows="3"></textarea></label>
<label>Photo (optional)<input name="photo" type="file" accept="image/png,image/jpeg,image/webp"></label><div class="buttons"><button class="primary" id="save">Add item</button><button id="cancel" type="button" hidden>Cancel edit</button></div></form><label>Filter your inventory<input id="filter" type="search"></label>`
async function picture(file){
 if(file.size>12e6)throw new Error("Choose a photo no larger than 12 MB.")
 const bitmap=await createImageBitmap(file)
 const scale=Math.min(1,700/Math.max(bitmap.width,bitmap.height))
 const canvas=element("canvas")
 canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale))
 canvas.getContext("2d").drawImage(bitmap,0,0,canvas.width,canvas.height)
 bitmap.close()
 return canvas.toDataURL("image/jpeg",.62)
}
function reset(){editing=null;el("form").reset();el("cancel").hidden=true;el("save").textContent="Add item"}
function persist(next){write("home-inventory",next);rows=next;draw()}
function draw(){
 const filter=el("filter").value.trim().toLowerCase(),shown=rows.filter(row=>(row.item+" "+row.room+" "+row.serial).toLowerCase().includes(filter))
 out().replaceChildren(element("h2","Item inventory"),button("Export inventory with photos",()=>download(
   new Blob([JSON.stringify({format:"ac.home-inventory.v1",items:rows},null,2)],{type:"application/json"}),"home-inventory.json")))
 for(const row of shown){
  const card=element("article");card.className="record"
  card.append(element("h3",row.item),element("p",row.room+(row.serial?" · "+row.serial:"")),element("p",row.notes))
  if(/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(row.photo??"")){
    const image=Object.assign(element("img"),{src:row.photo,alt:"Photo of "+row.item,loading:"lazy",width:172})
    card.append(image)
  }
  card.append(button("Edit",()=>{
    editing=row.id
    for(const key of fields)el("form").elements[key].value=row[key]
    el("cancel").hidden=false;el("save").textContent="Save changes";el("form").elements.item.focus()
  }),button("Remove",()=>{if(confirm("Remove this item?")){persist(rows.filter(item=>item.id!==row.id));if(editing===row.id)reset()}}))
  out().append(card)
 }
 if(!shown.length)out().append(element("p","No items match."))
}
form(async values=>{
 const item=Object.fromEntries(fields.map(key=>[key,values.get(key).trim()]))
 if(!item.item||!item.room)throw new Error("Enter the item name and room.")
 if(!editing&&rows.length>=100)throw new Error("Keep up to 100 items in this browser.")
 const file=values.get("photo"),photo=file.size?await picture(file):rows.find(row=>row.id===editing)?.photo??""
 persist([{id:editing??crypto.randomUUID(),...item,photo},...rows.filter(row=>row.id!==editing)])
 reset();note("Inventory saved.")
})
el("filter").oninput=draw;el("cancel").onclick=reset;draw()
