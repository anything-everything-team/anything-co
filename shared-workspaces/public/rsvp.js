const get=id=>document.getElementById(id)
const status=get("status")
const keyPattern="[a-f0-9]{24}"
let match=location.hash.match(new RegExp("^#event=("+keyPattern+")(?:\\.([a-f0-9]{64}))?$"))
async function api(path,data,headers={}) {
  const result=await fetch("/api/rsvp"+path,{method:data ? "POST" : "GET",
    headers:{"Content-Type":"application/json",...headers},body:data ? JSON.stringify(data) : undefined})
  const payload=await result.json()
  if (!result.ok) throw new Error(payload.error)
  return payload
}
async function run(action,button) {
  if (button) button.disabled=true
  try { status.textContent=""; await action() } catch (error) { status.textContent=error.message }
  finally { if (button) button.disabled=false }
}
async function show(id,owner) {
  const event=await api("/"+id)
  get("heading").textContent=event.title
  get("details").textContent=`${event.start.replace("T"," at ")} (venue local time) · ${event.count}/${event.capacity} attending`
  get("create").hidden=true
  get("public").hidden=Boolean(owner)
  get("organizer").hidden=!owner
  get("reminder").hidden=false
  get("reminder").onclick=()=>{
    const start=event.start.replace(/[-:]/g,"")+"00"
    const title=event.title.replace(/\\/g,"\\\\").replace(/[;,]/g,"\\$&").replace(/\r?\n/g,"\\n")
    const stamp=new Date().toISOString().replace(/[-:]/g,"").replace(/\.\d+Z$/,"Z")
    const lines=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Anything Co//Event RSVPs//EN","BEGIN:VEVENT",
      "UID:"+id+"@workspaces.anything-co.workers.dev","DTSTAMP:"+stamp,"DTSTART:"+start,"SUMMARY:"+title,
      "BEGIN:VALARM","TRIGGER:-PT30M","ACTION:DISPLAY","DESCRIPTION:Event starts in 30 minutes","END:VALARM","END:VEVENT","END:VCALENDAR",""]
    const encoder=new TextEncoder()
    const folded=lines.map(line=>{
      let size=0,text=""
      for(const char of line) {
        const length=encoder.encode(char).length
        if(size+length>75) {text+="\r\n ";size=1}
        text+=char;size+=length
      }
      return text
    })
    const url=URL.createObjectURL(new Blob([folded.join("\r\n")],{type:"text/calendar"}))
    Object.assign(document.createElement("a"),{href:url,download:"event-reminder.ics"}).click()
    setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  if (owner) {
    const link=location.origin+"/rsvp.html#event="+id
    get("invitation").href=link
    get("copy").onclick=()=>run(async()=>{await navigator.clipboard.writeText(link);status.textContent="RSVP link copied."})
    async function reload() {
      const guests=await api("/"+id+"/guests",null,{"X-Organizer":owner})
      get("guests").replaceChildren(...guests.map(guest=>Object.assign(document.createElement("li"),
        {className:"record",textContent:guest.name+" · "+(guest.attending ? "Attending" : "Declined")})))
    }
    get("refresh").onclick=()=>run(async()=>{await reload()
      const latest=await api("/"+id)
      get("details").textContent=`${latest.start.replace("T"," at ")} (venue local time) · ${latest.count}/${latest.capacity} attending`
    })
    await reload()
  } else {
    get("public").onsubmit=event=>{
      event.preventDefault()
      run(async()=>{
        const slot="rsvp."+id
        let token=localStorage.getItem(slot)
        if (!token) {
          token=Array.from(crypto.getRandomValues(new Uint8Array(32)),byte=>byte.toString(16).padStart(2,"0")).join("")
          localStorage.setItem(slot,token)
        }
        await api("/"+id+"/reply",{name:get("guest-name").value,attending:get("attendance").value==="yes"},{"X-Guest":token})
        await show(id)
        status.textContent="RSVP saved."
      },event.submitter)
    }
  }
}
if (match) run(()=>show(match[1],match[2]))
else {
  const params=new URLSearchParams(location.search)
  get("title").value=params.get("title") ?? ""
  get("start").value=params.get("start") ?? ""
  get("create").hidden=false
  get("create").onsubmit=event=>{
    event.preventDefault()
    run(async()=>{
      const {event:id,owner}=await api("",{title:get("title").value,start:get("start").value,capacity:Number(get("capacity").value)})
      history.replaceState(null,"","/rsvp.html#event="+id+"."+owner)
      await show(id,owner)
      status.textContent="RSVP page created."
    },event.submitter)
  }
}
