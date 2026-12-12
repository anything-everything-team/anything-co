import {definitions} from "./templates.js"
import {el,root,out,element,note,button,form} from "./ui.js"
const kind=location.pathname.split("/")[1]
const {fields}=definitions[kind]
let match=location.hash.match(/^#edit=([0-9a-f]{24})\.([0-9a-f]{64})$/)
let revision
async function api(data){
 const response=await fetch("/api/publications"+(match?"/"+match[1]:""),{
  method:data?match?"PUT":"POST":"GET",headers:{"Content-Type":"application/json",...(match?{"X-Editor-Key":match[2]}:{})},
  body:data?JSON.stringify(data):undefined
 })
 const result=await response.json()
 if(!response.ok)throw new Error(result.error)
 return result
}
root().innerHTML=`<form id="form"><label>Title<input name="title" maxlength="100" required></label><div id="entries"></div>
<div class="buttons"><button id="add" type="button">Add entry</button><button class="primary" id="publish">Publish</button></div></form>`
function add(values={}){
 if(el("entries").children.length>=35)return
 const row=element("fieldset")
 row.className="record"
 row.append(element("legend","Entry"))
 for(const [id,label,type,options] of fields){
   const field=element(type==="select"?"select":id==="detail"?"textarea":"input")
   field.dataset.field=id
   if(type==="select")field.append(...options.map(option=>new Option(option,option)))
   else if(id!=="detail")field.type=type??"text"
   if(type==="number"){field.step="any";field.min=id==="lat"?"-90":"-180";field.max=id==="lat"?"90":"180"}
   field.maxLength=id==="detail"?1800:type==="url"?500:100
   field.required=id==="name"||type==="number"||type==="date"
   field.value=values[id]??(options?.[0]??"")
   const wrapper=element("label",label)
   wrapper.append(field);row.append(wrapper)
 }
 row.append(button("Remove entry",()=>{if(el("entries").children.length>1)row.remove()}))
 el("entries").append(row)
}
el("add").onclick=()=>add()
function links(id){
 out().replaceChildren()
 const published=Object.assign(element("a","Open published page"),{href:"/p/"+id,target:"_blank",rel:"noopener noreferrer"})
 out().append(published,button("Copy public link",()=>navigator.clipboard.writeText(published.href)),button("Copy private editing link",()=>navigator.clipboard.writeText(location.href)))
}
form(async data=>{
 const entries=Array.from(el("entries").children,row=>Object.fromEntries(Array.from(row.querySelectorAll("[data-field]"),field=>[field.dataset.field,field.value])))
 const result=await api({title:data.get("title"),kind,entries,revision})
 revision=result.revision
 if(!match){
   history.replaceState(null,"","#edit="+result.id+"."+result.owner)
   match=location.hash.match(/^#edit=([0-9a-f]{24})\.([0-9a-f]{64})$/)
 }
 links(match[1])
 note("Published.")
})
if(!match)add()
else{
 el("form").hidden=true
 try {
   const data=await api()
   if(data.kind!==kind)throw new Error("Open this editing link from its original tool.")
   el("form").elements.title.value=data.title
   data.entries.forEach(add)
   revision=data.revision;links(match[1]);el("form").hidden=false
 }catch(error){note(error.message)}
}
