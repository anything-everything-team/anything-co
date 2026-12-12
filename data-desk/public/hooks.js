import {root,out,element,note,button,download} from "./ui.js"
let match=location.hash.match(/^#inbox=([a-f0-9]{40})\.([a-f0-9]{64})$/)
async function api(method="GET"){
 const response=await fetch("/api/inboxes"+(match?"/"+match[1]:""),{method,headers:match?{"X-Inbox-Key":match[2]}:{}})
 const value=await response.json()
 if(!response.ok)throw new Error(value.error)
 return value
}
async function copy(value){try{await navigator.clipboard.writeText(value);note("Link copied.")}catch{prompt("Copy this link",value)}}
async function show(){
 root().replaceChildren();out().replaceChildren()
 if(!match){
   root().append(element("p","Inboxes expire after 24 hours and hold up to 40 test events."),button("Create test inbox",async()=>{
     const {id,owner}=await api("POST")
     history.replaceState(null,"","#inbox="+id+"."+owner)
     match=location.hash.match(/^#inbox=([a-f0-9]{40})\.([a-f0-9]{64})$/)
     await show()
   }))
   return
 }
 const url=location.origin+"/receive/"+match[1]
 root().append(element("h2","Send a POST request to this URL"),Object.assign(element("input"),{readOnly:true,value:url,ariaLabel:"Webhook URL"}),
   button("Copy webhook URL",()=>copy(url)),button("Copy private inbox link",()=>copy(location.href)),button("Refresh events",show),
   button("Delete inbox",async()=>{if(confirm("Delete this inbox and its events?")){await api("DELETE");location.href="/hooks/"}}))
 const {expires,events}=await api()
 out().append(element("h2","Captured events"),element("p","Expires "+new Date(expires).toLocaleString()))
 if(!events.length)out().append(element("p","No events received yet."))
 for(const event of events){
   const card=element("details")
   card.className="record"
   const pre=element("pre",event.body)
   pre.style.whiteSpace="pre-wrap";pre.style.overflowWrap="anywhere"
   card.append(element("summary",event.received+" UTC · "+(event.type||"No content type")),pre)
   out().append(card)
 }
 if(events.length)out().append(button("Download events",()=>download(new Blob([JSON.stringify(events,null,2)],{type:"application/json"}),"hook-events.json")))
}
show().catch(error=>note(error.message))
