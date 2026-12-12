import {get,node,read,save} from "./common.js"
import {decode} from "./tile-model.js"
let visitor=read("gallery.visitor",null)
if(!visitor){visitor=Array.from(crypto.getRandomValues(new Uint8Array(32)),value=>value.toString(16).padStart(2,"0")).join("");save("gallery.visitor",visitor)}
let owned=read("gallery.owned",{})
get("stage").innerHTML=`<form id="publish"><label>Level name<input name="title" maxlength="70" required></label>
<label>Tile Trail share link<input name="link" type="url" required placeholder="Paste a level link from the workshop"></label><div class="actions"><button class="cta">Publish level</button><a href="/tile/?mode=workshop">Open the level workshop</a></div></form>
<p class="status" id="status" role="status"></p><h2>Community levels</h2><div id="levels"></div>`
const status=get("status")
function button(label,action){
 const control=node("button",label);control.type="button"
 control.onclick=async()=>{control.disabled=true;try{await action()}catch(error){status.textContent=error.message}finally{control.disabled=false}}
 return control
}
async function api(path="",method="GET",data,key){
 const response=await fetch("/api/gallery"+path,{method,headers:{"Content-Type":"application/json","X-Gallery-Visitor":visitor,...(key?{"X-Level-Key":key}:{})},body:data?JSON.stringify(data):undefined})
 const result=await response.json()
 if(!response.ok)throw new Error(result.error)
 return result
}
async function show(){
 const levels=await api()
 const area=get("levels")
 area.replaceChildren()
 if(!levels.length)area.append(node("p","No community levels yet."))
 for(const level of levels){
   const card=node("article","");card.className="result"
   const link=node("a","Play level");link.href="/tile/#board="+level.board
   const tools=node("div","");tools.className="actions"
   tools.append(link,button("Vote · "+level.votes,async()=>{await api("/"+level.id+"/vote","POST",{});status.textContent="Vote counted.";await show()}),
     button("Report",async()=>{if(confirm("Report a problem with this listing?")){await api("/"+level.id+"/report","POST",{});status.textContent="Report recorded."}}))
   if(owned[level.id])tools.append(button("Remove my listing",async()=>{if(confirm("Remove this level from the gallery?")){
     await api("/"+level.id,"DELETE",null,owned[level.id]);delete owned[level.id];save("gallery.owned",owned);await show()
   }}))
   card.append(node("h3",level.title),tools)
   area.append(card)
 }
}
get("publish").onsubmit=async event=>{
 event.preventDefault()
 event.submitter.disabled=true
 try {
   const data=new FormData(event.target)
   const source=new URL(data.get("link"))
   const match=source.hash.match(/^#board=([\w-]+)$/)
   if(source.origin!==location.origin||!/^\/tile\/?$/.test(source.pathname)||!match||!decode(match[1]))throw new Error("Paste a valid playable Tile Trail workshop link.")
   const result=await api("","POST",{title:data.get("title"),board:match[1]})
   owned[result.id]=result.key
   save("gallery.owned",owned);event.target.reset();status.textContent="Level published.";await show()
 }catch(error){status.textContent=error.message}
 finally{event.submitter.disabled=false}
}
show().catch(error=>{status.textContent=error.message})
