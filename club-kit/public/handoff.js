import {el,root,out,element,note,form,button,read,write,download} from "./ui.js"
import {readCopy,shareKey,shareCopy} from "./share.js"
const fields=[["name","Club or project",80],["tasks","Recurring tasks",1800],["contacts","Role contacts or public contact links",900],["links","Documents and useful links",1800],["notes","Notes for the next organizer",1600]]
const remote=location.hash.startsWith(shareKey)
let data=remote?null:read("handoff",{})
if(remote){
 try{data=await readCopy()}catch(error){note(error.message)}
 if(!data||fields.some(([key,,max])=>typeof data[key]!=="string"||data[key].length>max))data=null
 if(!data)note("This handoff link could not be read.")
 else root().append(element("p","Read-only handoff."))
} else {
 root().innerHTML=`<form id="form">${fields.map(([key,label,max])=>`<label>${label}${key==="name"?`<input name="${key}" maxlength="${max}" required>`:`<textarea name="${key}" rows="4" maxlength="${max}"></textarea>`}</label>`).join("")}<button class="primary">Save handoff</button></form>`
 for(const [key] of fields)el("form").elements[key].value=data[key]??""
 form(values=>{
   data=Object.fromEntries(fields.map(([key])=>[key,values.get(key).trim()]))
   if(!data.name)throw new Error("Enter a club or project name.")
   write("handoff",data);render();note("Handoff saved in this browser.")
 })
}
function render(){
 out().replaceChildren()
 if(!data?.name)return
 out().append(element("h2",data.name))
 for(const [key,label] of fields.slice(1))if(data[key]){
   out().append(element("h3",label))
   const section=element("p",data[key])
   section.style.whiteSpace="pre-wrap"
   out().append(section)
 }
 out().append(button("Download handoff",()=>download(new Blob([fields.map(([key,label])=>label+"\n"+data[key]).join("\n\n")],{type:"text/plain"}),"club-handoff.txt")))
 if(!remote)out().append(button("Copy handoff link",async()=>{await shareCopy(data);note("Anyone with the link can read this snapshot.")}))
}
render()
