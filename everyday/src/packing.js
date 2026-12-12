import {el,root,out,element,note,form,download,button,read,write} from "./ui.js"
const templates={
  "Weekend trip":["Travel ID","Phone charger","Change of clothes","Toiletries","Water bottle"],
  "School trip":["Permission slip","Lunch","Water bottle","Notebook","Jacket"],
  "Event kit":["Printed schedule","Extension cord","Name tags","Signs","First-aid kit"]
}
let lists=read("packing",[])
let active=lists[0]?.id
root().innerHTML=`<form id="form"><label for="name">List name</label><input id="name" name="name" maxlength="70" required>
<label for="template">Start from a template</label><select id="template" name="template"><option value="">Empty list</option>${Object.keys(templates).map(key=>'<option>'+key+'</option>').join("")}</select><button class="primary">Create packing list</button></form>
<div class="buttons"><label for="choose">Your lists</label><select id="choose"></select><button id="import" type="button">Import backup</button><input id="upload" type="file" accept=".json,application/json" hidden></div>`
function persist(next) {
  write("packing",next)
  lists=next
  render()
}
function selected() {return lists.find(list=>list.id===active)}
function edit(items) {persist(lists.map(list=>list.id===active?{...list,items}:list))}
function render() {
  el("choose").replaceChildren(...lists.map(list=>new Option(list.name,list.id)))
  el("choose").value=active??""
  const list=selected()
  out().replaceChildren()
  if(!list){out().textContent="Create a packing list to get started.";return}
  const count=list.items.filter(item=>item.packed).length
  const heading=element("h2",list.name)
  const summary=element("p",`${count}/${list.items.length} packed`)
  const controls=element("div")
  controls.className="buttons"
  controls.append(button("Duplicate for a new trip",()=>{
    if(lists.length>=40)throw new Error("You can keep up to 40 packing lists.")
    const copy={id:crypto.randomUUID(),name:(list.name+" copy").slice(0,70),items:list.items.map(item=>({...item,packed:false}))}
    active=copy.id;persist([...lists,copy])
  }),button("Download backup",()=>download(new Blob([JSON.stringify({format:"ac.packing.v1",name:list.name,items:list.items},null,2)],
    {type:"application/json"}),"packing-list.json")),button("Delete list",()=>{
      if(confirm("Delete this packing list?")){const next=lists.filter(row=>row.id!==active);active=next[0]?.id;persist(next)}
    }))
  const panel=element("form")
  const label=element("label","Item to pack")
  const item=Object.assign(element("input"),{maxLength:100,required:true})
  label.append(item)
  panel.append(label,element("button","Add item"))
  panel.onsubmit=event=>{
    event.preventDefault()
    const title=item.value.trim()
    if(!title)return
    try {
      if(list.items.length>=150)throw new Error("Use up to 150 items per list.")
      edit([...list.items,{id:crypto.randomUUID(),title,packed:false}])
      out().querySelector("form input").focus()
    }catch(error){note(error.message)}
  }
  const checklist=element("ul")
  checklist.className="list"
  for(const entry of list.items){
    const row=element("li")
    row.className="record"
    const label=element("label")
    const check=Object.assign(element("input"),{type:"checkbox",checked:entry.packed})
    label.append(check,document.createTextNode(entry.title))
    check.onchange=()=>{try{edit(list.items.map(item=>item.id===entry.id?{...item,packed:check.checked}:item))}catch(error){check.checked=entry.packed;note(error.message)}}
    row.append(label,button("Remove",()=>edit(list.items.filter(item=>item.id!==entry.id))))
    checklist.append(row)
  }
  out().append(heading,summary,controls,panel,checklist)
}
function add(name,items=[]) {
  name=name.trim()
  if(!name||name.length>70)throw new Error("Enter a list name up to 70 characters.")
  if(lists.length>=40)throw new Error("You can keep up to 40 packing lists.")
  const list={id:crypto.randomUUID(),name,items:items.map(item=>({...item,id:crypto.randomUUID()}))}
  active=list.id
  persist([...lists,list])
}
form(async(data,form)=>{
  add(data.get("name"),(templates[data.get("template")]??[]).map(title=>({title,packed:false})))
  form.reset()
})
el("choose").onchange=()=>{active=el("choose").value;render()}
el("import").onclick=()=>el("upload").click()
el("upload").onchange=async event=>{
  try {
    const file=event.target.files[0]
    if(!file)return
    if(file.size>120000)throw new Error("Choose a packing list backup under 120 KB.")
    const data=JSON.parse(await file.text())
    if(data.format!=="ac.packing.v1"||typeof data.name!=="string"||!Array.isArray(data.items)||data.items.length>150||
       data.items.some(item=>typeof item?.title!=="string"||!item.title.trim()||item.title.length>100||typeof item.packed!=="boolean")){
      throw new Error("Choose a valid Anything Co packing list backup.")
    }
    add(data.name,data.items.map(({title,packed})=>({title,packed})))
    note("Packing list imported.")
  }catch(error){note(error.message)}
  finally{event.target.value=""}
}
render()
