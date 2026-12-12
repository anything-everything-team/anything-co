import {node,request,control,date,dialog} from "./comms-ui.js"
import {meetingCall} from "./comms-call.js"
import {mountMeetingChat} from "./meeting-chat.js"
import {meetingNotes} from "./meeting-notes.js"

export {mountChat} from "./comms-chat.js"

const hourMinute={hour:"numeric",minute:"2-digit"}
const longDay={weekday:"long",month:"long",day:"numeric"}

function icon(name) {
  return node("span",{class:"office-icon","aria-hidden":"true",text:name})
}

function withIcon(button,name) {
  button.prepend(icon(name))
  return button
}

function localDate(timestamp) {
  const time=new Date(timestamp)
  return new Date(time.getTime()-time.getTimezoneOffset()*60000).toISOString().slice(0,16)
}

function timeRange(start,duration) {
  const end=start+duration*60000
  const startDate=new Date(start)
  const endDate=new Date(end)
  const sameDay=startDate.toDateString()===endDate.toDateString()
  const timeFormat={...hourMinute,timeZoneName:"short"}
  return date(start,hourMinute)+" – "+date(end,sameDay?timeFormat:{...longDay,...timeFormat})
}

function meetingStatus(meeting,now=Date.now()) {
  if(meeting.ended)return {text:"Ended",type:"ended"}
  if(meeting.starts_at>now)return {text:"Scheduled",type:"upcoming"}
  if(meeting.starts_at+meeting.duration*60000>now)return {text:"Open now",type:"open"}
  return {text:"Past time",type:"past"}
}

function meetingBadge(meeting) {
  const state=meetingStatus(meeting)
  return node("span",{class:"meet-schedule-badge",text:state.text,"data-state":state.type})
}

function backLink(app) {
  return node("a",{href:app.link("meetings"),class:"comm-back meet-back"},node("span",{text:"←","aria-hidden":"true"}),"All meetings")
}

function calendarFile(meeting,link) {
  const esc=value=>value.replace(/\\/g,"\\\\").replace(/[,;]/g,"\\$&").replace(/\r?\n/g,"\\n")
  const stamp=value=>new Date(value).toISOString().replace(/[-:]/g,"").replace(/\.\d{3}/,"")
  const lines=[
    "BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Anything Co//Office//EN","BEGIN:VEVENT",
    "UID:"+meeting.id+"@anything-co","DTSTAMP:"+stamp(Date.now()),"DTSTART:"+stamp(meeting.starts_at),
    "DTEND:"+stamp(meeting.starts_at+meeting.duration*60000),"SUMMARY:"+esc(meeting.title),
    "DESCRIPTION:"+esc(meeting.agenda),"URL:"+link,"END:VEVENT","END:VCALENDAR"
  ]
  const encoder=new TextEncoder()
  const folded=lines.map(line=>{
    let count=0,text=""
    for(const char of line) {
      const size=encoder.encode(char).length
      if (count+size>75) {text+="\r\n ";count=1}
      text+=char;count+=size
    }
    return text
  })
  const url=URL.createObjectURL(new Blob([folded.join("\r\n")+"\r\n"],{type:"text/calendar;charset=utf-8"}))
  const name=meeting.title.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,65)
  node("a",{href:url,download:(name||"workspace-meeting")+".ics"}).click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}

export async function mountMeetings(root,app) {
  const signal=app.controller.signal
  const status=node("p",{class:"comm-status meet-page-status",role:"status"})
  const meetingURL=id=>new URL(app.link("meetings",id),location.origin).href
  let room

  function notify(message,isError=false) {
    status.textContent=message
    status.classList.toggle("comm-error",isError)
  }

  function editable(meeting) {
    return app.role==="owner"||app.canEdit&&app.person.id===meeting.host
  }

  function schedule(meeting) {
    const title=node("input",{value:meeting?.title??"",required:true,maxLength:100,placeholder:"Weekly planning"})
    const nextQuarter=Math.ceil((Date.now()+60000)/900000)*900000
    const originalStart=localDate(meeting?.starts_at??nextQuarter)
    const starts=node("input",{type:"datetime-local",value:originalStart,required:true})
    const startTime=()=>meeting&&starts.value===originalStart?meeting.starts_at:Date.parse(starts.value)
    const duration=node("input",{type:"number",min:5,max:720,step:1,value:String(meeting?.duration??30),required:true})
    const range=node("p",{class:"meet-form-range","aria-live":"polite"})
    const agenda=node("textarea",{value:meeting?.agenda??"",maxLength:1500,rows:4,placeholder:"Topics to cover"})
    const submit=node("button",{type:"submit",class:"comm-button comm-primary",text:meeting?"Save changes":"Schedule meeting"})
    const error=node("p",{class:"comm-error",role:"status"})
    const form=node("form",{class:"comm-form meet-form"})
    const updateRange=()=>{
      const start=startTime(), minutes=Number(duration.value)
      range.textContent=Number.isFinite(start)&&Number.isInteger(minutes)&&minutes>=5&&minutes<=720
        ? date(start,longDay)+" · "+timeRange(start,minutes) : "Choose a start time and duration."
    }
    starts.addEventListener("input",updateRange)
    duration.addEventListener("input",updateRange)
    updateRange()
    let close
    form.append(node("label",{},"Meeting name",title),
      node("div",{class:"comm-form-two"},node("label",{},"Start time",starts),node("label",{},"Minutes",duration)),
      range,node("label",{},"Agenda",agenda),
      node("div",{class:"comm-actions meet-form-actions"},control("Cancel",()=>close()),submit),error)
    close=dialog(meeting?"Edit meeting":"Schedule a meeting",form,signal)
    form.onsubmit=async event=>{
      event.preventDefault()
      error.textContent=""
      submit.disabled=true
      try {
        const value={title:title.value,startsAt:startTime(),duration:Number(duration.value),agenda:agenda.value}
        const saved=await request(app,"/meetings"+(meeting?"/"+meeting.id:""),meeting?"PATCH":"POST",value)
        if(signal.aborted)return
        close()
        if(meeting){
          showMeeting(saved)
          room.heading.querySelector("h1").focus()
          notify("Meeting updated.")
        }else {
          app.navigate("meetings",saved.id)
        }
      } catch(issue) {error.textContent=issue.message}
      finally {submit.disabled=false}
    }
  }

  async function startInstant() {
    const startsAt=Date.now()
    try {
      const saved=await request(app,"/meetings","POST",{
        title:"Instant meeting at "+date(startsAt,hourMinute),startsAt,duration:30,agenda:""
      })
      if(!signal.aborted)app.navigate("meetings",saved.id)
    }catch(issue){if(!signal.aborted)notify(issue.message,true)}
  }

  function meetingCard(meeting) {
    const timestamp=new Date(meeting.starts_at).toISOString()
    const starts=node("time",{dateTime:timestamp,text:date(meeting.starts_at,hourMinute)})
    const day=node("time",{class:"meet-date",dateTime:timestamp,"aria-label":date(meeting.starts_at,longDay)},
      node("span",{text:date(meeting.starts_at,{month:"short"})}),node("strong",{text:date(meeting.starts_at,{day:"numeric"})}))
    const summary=node("div",{class:"meet-card-summary"},node("h3",{text:meeting.title}),
      node("p",{},starts,` · ${meeting.duration} min · ${meeting.host_name}`))
    if(meeting.agenda)summary.append(node("p",{class:"meet-card-agenda",text:meeting.agenda}))
    const open=node("a",{href:meetingURL(meeting.id),class:"comm-button meet-open",text:"Open meeting"})
    open.append(icon("chevron_right"))
    return node("article",{class:"meet-row"},day,summary,meetingBadge(meeting),open)
  }

  function roomHeading(meeting) {
    const when=node("time",{dateTime:new Date(meeting.starts_at).toISOString(),text:date(meeting.starts_at,{...longDay,year:"numeric"})})
    const openTool=tool=>{
      const target=room?.[tool]
      target?.focus({preventScroll:true})
      target?.scrollIntoView({block:"start"})
    }
    const tools=node("nav",{class:"meet-room-shortcuts","aria-label":"Meeting shortcuts"},
      withIcon(control("Room chat",()=>openTool("chatHost")),"chat"),
      withIcon(control("Notes",()=>openTool("notesHost")),"description"))
    const summary=node("p",{class:"meet-room-summary"},icon("calendar_month"),when,
      node("span",{class:"meet-separator",text:"·","aria-hidden":"true"}),node("span",{text:timeRange(meeting.starts_at,meeting.duration)}))
    return node("header",{class:"meet-room-heading"},backLink(app),
      node("div",{class:"meet-room-title"},node("h1",{text:meeting.title,tabIndex:-1}),meetingBadge(meeting)),
      node("div",{class:"meet-room-heading-meta"},summary,tools))
  }

  function roomSidebar(meeting) {
    const agenda=node("section",{class:"comm-card meet-room-card"},
      node("h2",{text:"Agenda"}),
      node("p",{class:meeting.agenda?"comm-agenda":"comm-muted",text:meeting.agenda||"No agenda added."}),
      node("p",{class:"meet-host"},icon("person"),node("span",{},"Hosted by ",node("strong",{text:meeting.host_name}))))
    const url=meetingURL(meeting.id)
    const input=node("input",{type:"url",readOnly:true,value:url,"aria-label":"Meeting link"})
    const copyStatus=node("p",{class:"meet-inline-status",role:"status"})
    const copyButton=withIcon(control("Copy meeting link",async()=>{
      try {
        await navigator.clipboard.writeText(url)
        copyStatus.textContent="Meeting link copied."
      } catch {
        input.focus()
        input.select()
        copyStatus.textContent="Meeting link selected. Copy it to share."
      }
    }),"arrow_outward")
    const calendar=withIcon(control("Add to calendar",()=>calendarFile(meeting,url)),"calendar_month")
    const invite=node("section",{class:"comm-card meet-room-card meet-room-invite"},node("h2",{text:app.demo?"Meeting link":"Invite your team"}),
      node("p",{class:"meet-invite-hint",text:app.demo?"Demo room changes stay in this browser.":"Share this link with people in your workspace."}),
      input,node("div",{class:"meet-room-actions"},copyButton,calendar),copyStatus)
    const sidebar=node("aside",{class:"meet-room-sidebar","aria-label":"Meeting information"},invite,agenda)
    if(editable(meeting)){
      const actions=node("div",{class:"meet-room-actions"})
      if(!meeting.ended){
        actions.append(control("Edit meeting",()=>schedule(meeting)),control("End meeting",async ()=>{
          if(!confirm("End this meeting for everyone?"))return
          try {
            await request(app,"/meetings/"+meeting.id+"/end","POST",{})
            if(signal.aborted)return
            showMeeting({...meeting,ended:1})
            room.heading.querySelector("h1").focus()
            notify("Meeting ended.")
          } catch(issue) {notify(issue.message,true)}
        },{class:"comm-button meet-danger"}))
      }
      actions.append(control("Remove meeting",async ()=>{
        if(!confirm("Remove this meeting, its chat, and its notes from the workspace?"))return
        try {
          await request(app,"/meetings/"+meeting.id,"DELETE")
          if(!signal.aborted)app.navigate("meetings")
        }catch(issue){notify(issue.message,true)}
      },{class:"comm-button meet-danger"}))
      sidebar.append(node("details",{class:"comm-card meet-host-actions"},node("summary",{text:"Host controls"}),actions))
    }
    return sidebar
  }

  function unavailableCall() {
    return node("section",{class:"comm-card meet-call-unavailable"},node("div",{class:"comm-call-symbol","aria-hidden":"true"}),
      node("h2",{text:"Meeting ended"}),node("p",{class:"comm-muted",text:"Chat, notes, and meeting details are available below."}))
  }

  function showMeeting(meeting) {
    const heading=roomHeading(meeting), sidebar=roomSidebar(meeting)
    if(room?.id===meeting.id){
      room.heading.replaceWith(heading)
      room.sidebar.replaceWith(sidebar)
      room.heading=heading
      room.sidebar=sidebar
      if(meeting.ended){
        room.live?.disconnect()
        room.stage.replaceChildren(unavailableCall())
        room.live=undefined
        room.chat?.setEnded()
      }
      return
    }
    room?.live?.disconnect()
    room?.chat?.dispose()
    const live=meeting.ended ? null : meetingCall(app,meeting)
    const stage=node("div",{class:"meet-room-stage"},live?.panel??unavailableCall())
    const chatHost=node("div",{class:"meet-room-tool",tabIndex:-1,"aria-label":"Meeting chat"})
    const notesHost=node("div",{class:"meet-room-tool",tabIndex:-1,"aria-label":"Meeting notes"},meetingNotes(app,meeting))
    root.replaceChildren(heading,node("div",{class:"meet-room-grid"},stage,sidebar),status,
      node("div",{class:"meet-room-tools"},chatHost,notesHost))
    const chat=mountMeetingChat(chatHost,app,meeting)
    room={id:meeting.id,heading,sidebar,stage,live,chat,chatHost,notesHost}
  }

  if(app.detail) {
    root.replaceChildren(node("p",{class:"comm-muted",text:"Opening meeting…",role:"status"}))
    try {
      const meeting=await request(app,"/meetings/"+encodeURIComponent(app.detail))
      if(!signal.aborted)showMeeting(meeting)
    }catch(issue){
      if(!signal.aborted)root.replaceChildren(backLink(app),node("p",{role:"status",class:"comm-error",text:issue.message}))
    }
    return
  }

  const heading=node("header",{class:"view-heading meet-home-heading"},node("div",{},node("h1",{text:"Meetings"}),
    node("p",{text:app.canEdit?"Open a room now or plan a meeting with your team.":"Find your team’s meetings and open their rooms."})))
  const launch=app.canEdit?node("div",{class:"meet-launch-grid"},
    node("section",{class:"meet-launch-card meet-launch-instant"},node("div",{class:"meet-launch-mark"},icon("video_call")),
      node("div",{},node("h2",{text:"Meet now"}),node("p",{text:"Open a room and share its link."})),
      withIcon(control("Start instant meeting",startInstant,{class:"comm-button comm-primary"}),"add")),
    node("section",{class:"meet-launch-card"},node("div",{class:"meet-launch-mark"},icon("event_available")),
      node("div",{},node("h2",{text:"Plan ahead"}),node("p",{text:"Choose a time and add an agenda."})),
      withIcon(control("Schedule meeting",()=>schedule()),"calendar_month"))):null
  const search=node("input",{type:"search",placeholder:"Find a meeting", "aria-label":"Search meetings",maxLength:100})
  const list=node("div",{class:"meet-list"})
  const filters=node("div",{class:"meet-filters",role:"group","aria-label":"Meeting filters"})
  const library=node("section",{class:"comm-card meet-library","aria-label":"Meeting library"},
    node("div",{class:"meet-library-header"},node("h2",{text:"Meeting rooms"}),node("div",{class:"meet-search"},icon("search"),search)),filters,list)
  root.replaceChildren(heading,...(launch?[launch]:[]),status,library)
  let meetings=[], selection="Upcoming"
  const views=["Upcoming","Past and ended","All"]
  const buttons=views.map(view=>control(view,()=>{selection=view;render()},{class:"meet-filter","aria-pressed":"false"}))
  filters.append(...buttons)
  list.append(node("p",{class:"comm-muted",text:"Loading meetings…"}))

  function render() {
    const query=search.value.trim().toLowerCase()
    const matching=meetings.filter(meeting=>[meeting.title,meeting.agenda,meeting.host_name].some(text=>text.toLowerCase().includes(query)))
    const now=Date.now()
    const upcoming=meeting=>["open","upcoming"].includes(meetingStatus(meeting,now).type)
    const ready=matching.filter(upcoming).sort((a,b)=>a.starts_at-b.starts_at)
    const past=matching.filter(meeting=>!upcoming(meeting)).sort((a,b)=>b.starts_at-a.starts_at)
    const groups=[["Upcoming",ready],["Past and ended",past]]
    const counts=[ready.length,past.length,matching.length]
    buttons.forEach((button,index)=>{
      button.replaceChildren(views[index],node("span",{class:"meet-filter-count",text:String(counts[index]),"aria-hidden":"true"}))
      button.setAttribute("aria-pressed",String(views[index]===selection))
    })
    const visible=groups.filter(([label,items])=>items.length&&(selection==="All"||selection===label))
    if(visible.length){
      list.replaceChildren(...visible.map(([label,items])=>node("section",{class:"meet-list-group"},
        node("h3",{class:"meet-list-label",text:label}),...items.map(meetingCard))))
    }else {
      const label=query?"No matching meetings":selection==="Upcoming"?"No upcoming meetings":
        selection==="Past and ended"?"No past meetings":"No meetings yet"
      const help=query?"Try another title, host, or agenda.":selection==="Past and ended"?"Ended rooms and meetings past their scheduled time appear here.":
        app.canEdit?"Start a room now or schedule your next meeting.":"Your team’s meetings will appear here."
      list.replaceChildren(node("div",{class:"meet-empty"},node("div",{class:"meet-launch-mark"},icon("calendar_month")),
        node("strong",{text:label}),node("p",{class:"comm-muted",text:help})))
    }
  }
  search.addEventListener("input",()=>{
    if(search.value.trim())selection="All"
    render()
  })
  try {
    meetings=await request(app,"/meetings")
    if(!signal.aborted)render()
  }catch(issue){if(!signal.aborted){list.replaceChildren();notify(issue.message,true)}}
}
