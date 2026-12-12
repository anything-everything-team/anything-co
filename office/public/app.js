import { setupNavigator } from "./workspace-navigation.js"

const el=id=>document.getElementById(id)
const element=(tag,value="")=>Object.assign(document.createElement(tag),{textContent:value})
const groups=[
 ["Workspace",[["overview","Overview"],["my-work","My work"],["ai","Anything AI"],["activity","Activity"],["projects","Projects"],["tasks","Tasks"],["calendar","Calendar"],["time","Time tracking"]]],
 ["Office",[["drive","Drive"],["docs","Docs"],["sheets","Sheets"],["slides","Slides"]]],
 ["Team",[["chat","Chat"],["mail","Mail"],["meetings","Meetings"],["leave","Time off"],["people","People and access"]]],
 ["Business",[["crm","CRM"],["support","Support desk"],["forms","Forms"],["workflows","Workflows"],["knowledge","Knowledge base"]]]
]
const names=new Map(groups.flatMap(group=>group[1]))
const toolIcons={ai:"ai-mark",overview:"space_dashboard","my-work":"check_circle",activity:"history",projects:"view_kanban",tasks:"task_alt",
 calendar:"calendar_month",time:"timer",drive:"folder",docs:"description",sheets:"table_chart",slides:"slideshow",chat:"chat",
 mail:"mail",meetings:"video_call",leave:"event_available",people:"group",crm:"stacked_bar_chart",support:"support_agent",
 forms:"list_alt",workflows:"bolt",knowledge:"book"}
const toolKeywords={ai:"assistant writing chat summarize draft plan notes rewrite brainstorm","my-work":"assigned personal priorities",projects:"board progress milestones",tasks:"checklist todo deadline",
 calendar:"agenda events schedule week",time:"timesheet timer hours",drive:"files storage folders",docs:"documents notes write",
 sheets:"spreadsheets formulas csv",slides:"presentations deck",chat:"messages channels conversation",mail:"messages inbox drafts",
 meetings:"calls video audio rooms",leave:"vacation pto absence",people:"members invite roles directory",crm:"sales leads customers deals",
 support:"help tickets requests",forms:"surveys questions responses",workflows:"automations actions",knowledge:"wiki articles help"}
const modules={
 ai:["/office-ai.js","mountAI"],
 projects:["/team.js","mountProjects"],tasks:["/team.js","mountTasks"],calendar:["/team.js","mountCalendar"],time:["/team.js","mountTime"],
 docs:["/editors.js","mountDocs"],sheets:["/editors.js","mountSheets"],slides:["/editors.js","mountSlides"],
 drive:["/drive.js","mountDrive"],mail:["/drive.js","mountMail"],chat:["/comms.js","mountChat"],meetings:["/comms.js","mountMeetings"],
 crm:["/crm.js","mountCRM"],forms:["/automation.js","mountForms"],workflows:["/automation.js","mountWorkflows"],knowledge:["/automation.js","mountKnowledge"],
 leave:["/people.js","mountLeave"],support:["/support.js","mountSupport"]
}
const searchViews={project:"projects",task:"tasks",event:"calendar","time-entry":"time",docs:"docs",sheets:"sheets",slides:"slides",
  "crm-contact":"crm","crm-deal":"crm","crm-lead":"crm","crm-company":"crm","crm-activity":"crm","crm-quote":"crm","crm-product":"crm","crm-invoice":"crm",
  form:"forms",knowledge:"knowledge",article:"knowledge",workflow:"workflows",announcement:"activity"}
const demoSpace={id:"demo",name:"Northstar Studio",role:"owner"}
const demoPerson={id:"demo-person",name:"Demo teammate",email:""}
const demoKey="ac.office.demo.v1"
const challengeKey="ac.office.pkce"
const inviteKey="ac.office.invitation"
const idPattern=/^[a-f0-9-]{36}$/
let account=null,spaces=[],progress=0,active
let bootDone=false,noticeTimer
const pending=location.hash.match(/^#join=([a-f0-9]{64})$/)
if(pending)sessionStorage.setItem(inviteKey,pending[1])

function showNotice(message,error=false){
 const toast=el("toast")
 toast.textContent=message
 toast.classList.toggle("error",error)
 toast.hidden=!message
 clearTimeout(noticeTimer)
 if(message)noticeTimer=setTimeout(()=>{toast.hidden=true},5300)
}
function icon(name){
 const symbol=element("span",name)
 symbol.className="office-icon"
 if(name==="ai-mark"){symbol.textContent="";symbol.classList.add("ai-mark")}
 symbol.setAttribute("aria-hidden","true")
 return symbol
}
function nodeButton(label,action,className="secondary"){
 const button=element("button",label);button.type="button";button.className=className
 button.onclick=async()=>{
   button.disabled=true
   try{await action()}catch(error){if(error.name!=="AbortError")showNotice(error.message||"Something went wrong.",true)}
   finally{button.disabled=false}
 }
 return button
}
function link(label,href,className){
 const anchor=element("a",label);anchor.href=href
 if(className)anchor.className=className
 return anchor
}
const workspaceNavigator=setupNavigator({
 tools:groups.flatMap(([group,views])=>views.map(([id,label])=>({id,label,group,glyph:toolIcons[id],keywords:toolKeywords[id]??""}))),
 icon,
 getApp:()=>active,
 async lookup(app,term,signal){
   const query=term.toLowerCase()
   const items=app.demo?demoItems().filter(item=>(item.title+" "+JSON.stringify(item.data)).toLowerCase().includes(query)):
     await app.request("/search?q="+encodeURIComponent(term),{signal})
   return items.sort((left,right)=>Number(right.title.toLowerCase().includes(query))-Number(left.title.toLowerCase().includes(query)))
     .slice(0,18).map(item=>{
       const view=searchViews[item.kind]
       return {label:item.title,detail:names.get(view)??item.kind,glyph:toolIcons[view]??"description",url:view?app.link(view,item.id):null}
     })
 },
 updatePins:app=>{
   const shortcuts=document.querySelector(".overview-shortcuts")
   if(shortcuts && app===active)drawPins(shortcuts,app)
 }
})
const post=data=>({method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)})
const put=data=>({...post(data),method:"PUT"})
async function request(path,init={}){
 const response=await fetch(path,init)
 const content=response.headers.get("Content-Type")??""
 if(!response.ok){
   const body=content.includes("json")?await response.json().catch(()=>null):null
   throw Object.assign(new Error(body?.error??"This request could not be completed."),{status:response.status})
 }
 return content.includes("json")?response.json():response
}
async function google(){
  const bytes=crypto.getRandomValues(new Uint8Array(32))
  const verifier=Array.from(bytes,byte=>byte.toString(16).padStart(2,"0")).join("")
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier))
  const challenge=Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,"0")).join("")
  sessionStorage.setItem(challengeKey,verifier)
  if(/^#[a-f0-9-]{36}\/[a-z]+(?:\/[^/]{1,160})?$/.test(location.hash))sessionStorage.setItem("ac.office.return",location.hash)
  else sessionStorage.removeItem("ac.office.return")
  location.assign("https://main.anything-co.workers.dev/dashboard?office="+challenge)
}
el("login").onclick=()=>google().catch(error=>{el("landing-status").textContent=error.message})
async function exchange(){
  const auth=location.hash.match(/^#auth=([A-Za-z0-9_-]{43})$/)
  if(!auth)return
  history.replaceState(null,"","/")
  const verifier=sessionStorage.getItem(challengeKey)
  sessionStorage.removeItem(challengeKey)
  if(!verifier)throw new Error("Open the workspace and start Google sign-in again in this tab.")
  await request("/api/session/exchange",post({ticket:auth[1],verifier}))
  const previous=sessionStorage.getItem("ac.office.return")
  sessionStorage.removeItem("ac.office.return")
  if(previous)history.replaceState(null,"","/"+previous)
}

function demoItems(){
 let data
 try{data=JSON.parse(localStorage.getItem(demoKey))}catch{}
 if(Array.isArray(data))return data
 const upcoming=offset=>{
   const date=new Date()
   date.setDate(date.getDate()+offset)
   return localDate(date)
 }
 const day=upcoming(2)
 const now=new Date().toISOString()
 const project="demo-project"
 const fields=(id,kind,title,data)=>({id,kind,title,data,rev:1,createdAt:now,updatedAt:now,author:demoPerson.id})
 return [
  fields(project,"project","Studio launch",{description:"Get the new studio site and client intake ready.",status:"Active",dueDate:day,color:"#609267"}),
  fields("demo-task-a","task","Review the first design",{description:"Collect feedback from the client team.",stage:"In progress",priority:"High",projectId:project,assigneeId:demoPerson.id,dueDate:day,checklist:[{id:"demo-check",text:"Send review notes",done:false}]}),
  fields("demo-task-b","task","Publish the launch checklist",{description:"Add the technical and content steps.",stage:"To do",priority:"Normal",projectId:project,assigneeId:"",dueDate:day,checklist:[]}),
  fields("demo-task-c","task","Prepare the meeting brief",{description:"Summarize feedback for the kickoff.",stage:"Review",priority:"Normal",projectId:project,assigneeId:"",checklist:[]}),
  fields("demo-task-d","task","Set up the workspace",{description:"Create the project and add its calendar.",stage:"Done",priority:"Normal",projectId:project,assigneeId:demoPerson.id,checklist:[]}),
  fields("demo-event-a","event","Studio launch review",{start:day+"T14:00:00",end:day+"T14:45:00",allDay:false,location:"Design room",notes:"Bring decisions and open questions.",category:"Work"}),
  fields("demo-event-b","event","Project planning",{start:upcoming(4)+"T10:00:00",end:upcoming(4)+"T10:30:00",allDay:false,location:"Studio",category:"Meeting"}),
  fields("demo-deal-a","crm-deal","Harbor design kickoff",{stage:"Proposal",amountCents:240000,currency:"USD",notes:"Proposal sent."}),
  fields("demo-deal-b","crm-deal","Fieldwork onboarding",{stage:"Qualified",amountCents:380000,currency:"USD",notes:"Discovery call complete."}),
  fields("demo-deal-c","crm-deal","Alder brand workshop",{stage:"Negotiation",amountCents:185000,currency:"USD",notes:"Reviewing the scope."}),
  fields("demo-followup-a","crm-activity","Send proposal to Harbor",{type:"Follow-up",date:upcoming(-1),dealId:"demo-deal-a",followupStatus:"Open"}),
  fields("demo-followup-b","crm-activity","Confirm the Fieldwork kickoff",{type:"Follow-up",date:upcoming(3),dealId:"demo-deal-b",followupStatus:"Open"})
 ]
}
function saveDemo(items){localStorage.setItem(demoKey,JSON.stringify(items))}
function appFor(space,view,detail,controller){
 const demo=space.id==="demo"
 const linkFor=(target,id)=>"/#"+space.id+"/"+target+(id?"/"+encodeURIComponent(id):"")
 const signal=controller.signal
 const send=(suffix,init={})=>demo?Promise.reject(new Error("Sign in to use this shared workspace service.")):
   request("/api/spaces/"+space.id+suffix,{...init,signal:init.signal??signal})
 const demoSave=(kind,title,data,existing)=>{
   const items=demoItems()
   const now=new Date().toISOString()
   const item=existing?{...existing,title,data,rev:existing.rev+1,updatedAt:now}:
     {id:crypto.randomUUID(),kind,title,data,rev:1,createdAt:now,updatedAt:now,author:demoPerson.id}
   if(existing && items.find(row=>row.id===item.id)?.rev!==existing.rev)throw new Error("The demo item changed. Reopen it.")
   saveDemo([item,...items.filter(row=>row.id!==item.id)])
   return item
 }
 return {
  space,role:space.role,canEdit:space.role!=="viewer",person:demo?demoPerson:account,view,detail,demo,controller,
  request:send,link:linkFor,navigate:(target,id)=>{location.hash=linkFor(target,id).slice(2)},
  notice:(message,error)=>{if(!signal.aborted)showNotice(message,error)},
  list:async kind=>demo?demoItems().filter(item=>item.kind===kind):send("/items?kind="+encodeURIComponent(kind)),
  get:async id=>demo?demoItems().find(item=>item.id===id):send("/items/"+encodeURIComponent(id)),
  create:async(kind,title,data)=>demo?demoSave(kind,title,data):send("/items",post({kind,title,data})),
  update:async(item,title,data)=>demo?demoSave(item.kind,title,data,item):send("/items/"+encodeURIComponent(item.id),put({title,data,rev:item.rev})),
  remove:async item=>{
   if(demo){saveDemo(demoItems().filter(row=>row.id!==item.id));return}
   await send("/items/"+encodeURIComponent(item.id),{...post({rev:item.rev}),method:"DELETE"})
  },
  members:async()=>demo?[{...demoPerson,role:"owner"}]:send("/members")
 }
}
function title(root,name,sub){
 const header=element("header");header.className="view-heading"
 const text=element("div");text.append(element("h1",name))
 if(sub)text.append(element("p",sub))
 header.append(text);root.append(header);return header
}
function panel(name){
 const card=element("section");card.className="panel";card.append(element("h2",name));return card
}
function formattedDate(value){
 const date=new Date(value?.length===10?value+"T12:00:00":value??"")
 return Number.isFinite(+date)?Intl.DateTimeFormat(undefined,{month:"short",day:"numeric"}).format(date):"No date"
}
function localDate(date){
 return [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-")
}
function entry(label,detail,url){
 const row=element("li")
 row.append(url?link(label,url):element("strong",label))
 if(detail){const meta=element("p",detail);meta.className="entry-meta";row.append(meta)}
 return row
}
async function overview(root,app){
 root.className="workspace-overview"
 const header=title(root,app.space.name)
 header.classList.add("workspace-hero")
 const dateLabel=element("p",new Intl.DateTimeFormat(undefined,{weekday:"long",month:"long",day:"numeric"}).format(new Date()))
 dateLabel.className="workspace-today"
 dateLabel.prepend(icon("calendar_month"))
 header.firstElementChild.prepend(dateLabel)
 const action=link("Open my work",app.link("my-work"),"link-button hero-action")
 action.append(icon("arrow_forward"))
 const ask=link("Ask AI",app.link("ai"),"link-button hero-action hero-ai")
 ask.prepend(icon("ai-mark"))
 const actions=element("div");actions.className="row"
 actions.append(ask,action)
 header.firstElementChild.append(actions)
 const [projects,tasks,events,deals,calendar]=await Promise.all([
   ...["project","task","event","crm-deal"].map(app.list),import("/team-recurrence.js")
 ])
 const unfinished=tasks.filter(task=>task.data.stage!=="Done")
 const activeProjects=projects.filter(project=>project.data.status!=="Complete")
 const openDeals=deals.filter(deal=>!/(won|lost|closed)/i.test(String(deal.data.stage)))
 const now=new Date(), horizon=new Date(now)
 horizon.setDate(horizon.getDate()+30)
 const future=calendar.calendarOccurrences(events,now,horizon)
 const cards=element("div");cards.className="metrics"
 for(const [label,number,view] of [["Active projects",activeProjects.length,"projects"],["Open tasks",unfinished.length,"tasks"],
   ["Events in 30 days",future.length,"calendar"],["Open deals",openDeals.length,"crm"]]){
   const card=link("",app.link(view),"metric")
   card.dataset.tool=view
   const metricIcon=icon(toolIcons[view]);metricIcon.classList.add("metric-icon")
   const arrow=icon("arrow_outward");arrow.classList.add("metric-arrow")
   card.append(metricIcon,arrow,element("strong",String(number)),element("span",label))
   cards.append(card)
 }
 const grid=element("div");grid.className="home-grid"
 const work=overviewPanel("Work to do","tasks","Task board",app),workList=element("ul");workList.className="overview-list"
 const tally=element("div");tally.className="overview-tally"
 const completed=tasks.length-unfinished.length
 const track=element("progress")
 track.max=tasks.length||1;track.value=completed
 track.setAttribute("aria-label","All workspace tasks completed")
 tally.append(element("span",completed+" of "+tasks.length+" complete"),track)
 if(tasks.length)work.append(tally)
 const ordered=unfinished.slice().sort((a,b)=>String(a.data.dueDate||"9999").localeCompare(String(b.data.dueDate||"9999")))
 const projectNames=new Map(projects.map(project=>[project.id,project.title]))
 for(const task of ordered.slice(0,5)){
   const row=element("li"), detail=element("span")
   const route=link("",app.link("tasks",task.id),"overview-row")
   const project=projectNames.get(task.data.projectId),due=task.data.dueDate?formattedDate(task.data.dueDate):""
   detail.append(element("strong",task.title),element("small",[project,due?"Due "+due:""].filter(Boolean).join(" · ")))
   const stage=element("span",task.data.stage||"To do");stage.className="task-stage"
   stage.dataset.stage=task.data.stage||"To do"
   if(app.canEdit){
     const done=nodeButton("",async()=>{
       await app.update(task,task.title,{...task.data,stage:"Done"})
       if(app.controller.signal.aborted)return
       const scroll=window.scrollY
       await renderCurrent()
       if(active?.space.id===app.space.id&&active.view==="overview"){
         window.scrollTo(0,scroll)
         const next=el("content").querySelector(".task-tick")??el("content").querySelector(".overview-panel-heading a")
         next?.focus({preventScroll:true})
         showNotice("Task marked done.")
       }
     },"task-tick")
     done.title="Mark done: "+task.title
     done.setAttribute("aria-label",done.title)
     done.append(icon("check_circle"))
     row.append(done)
   }
   route.append(detail,stage);row.append(route);workList.append(row)
 }
 work.append(ordered.length?workList:overviewEmpty("No open tasks yet.","task_alt"))
 work.classList.add("overview-tasks")
 grid.append(work,calendarPanel(app,calendar,events,future,now),projectsPanel(app,activeProjects,tasks),pinsPanel(app))
 root.append(cards,grid)
}

function drawPins(container,app){
 const pins=workspaceNavigator.pins(app)
 container.replaceChildren(...pins.map(id=>{
   const jump=link(names.get(id),app.link(id),"pinned-tool")
   jump.dataset.tool=id
   const mark=icon(toolIcons[id]);mark.classList.add("pinned-icon")
   jump.prepend(mark)
   jump.append(icon("chevron_right"))
   return jump
 }))
 container.hidden=!pins.length
 container.nextElementSibling.hidden=Boolean(pins.length)
}

function pinsPanel(app){
 const pinned=panel("Pinned tools"), header=element("header"), shortcuts=element("div")
 pinned.classList.add("overview-tools","pinned-tools")
 header.className="overview-panel-heading"
 const customize=nodeButton("Customize",()=>workspaceNavigator.open(customize),"pin-customize")
 customize.setAttribute("aria-haspopup","dialog")
 customize.prepend(icon("tune"))
 header.append(pinned.firstElementChild,customize)
 shortcuts.className="overview-shortcuts"
 pinned.append(header,shortcuts,element("p","Pin your favorite tools from the tool finder."))
 drawPins(shortcuts,app)
 return pinned
}

function calendarPanel(app,calendar,events,future,now){
 const panel=overviewPanel("Coming up","calendar","Calendar",app), week=element("div"), agenda=element("div")
 panel.classList.add("overview-calendar")
 week.className="week-strip"
 week.setAttribute("role","group")
 week.setAttribute("aria-label","Filter upcoming events by day")
 const startOfDay=offset=>new Date(now.getFullYear(),now.getMonth(),now.getDate()+offset)
 const weekEvents=calendar.calendarOccurrences(events,startOfDay(0),startOfDay(7))
   .map(item=>({item,period:calendar.eventDates(item.data)}))
 const days=Array.from({length:7},(_,index)=>{
   const start=startOfDay(index),end=startOfDay(index+1)
   return {start,events:weekEvents.filter(({period})=>period.start<end && period.end>start).map(({item})=>item)}
 })
 let selected
 const buttons=days.map(({start,events},index)=>{
   const button=nodeButton("",()=>{
     selected=selected===index?undefined:index
     draw()
   },"week-day")
   const label=new Intl.DateTimeFormat(undefined,{weekday:"long",month:"long",day:"numeric"}).format(start)
   button.setAttribute("aria-label",label+(index===0?", today":"")+", "+events.length+(events.length===1?" event":" events"))
   button.dataset.today=String(index===0)
   button.dataset.events=String(Boolean(events.length))
   button.append(element("span",new Intl.DateTimeFormat(undefined,{weekday:"short"}).format(start)),element("strong",String(start.getDate())))
   return button
 })
 week.append(...buttons)
 panel.append(week,agenda)
 function draw(){
   buttons.forEach((button,index)=>button.setAttribute("aria-pressed",String(selected===index)))
   const matches=days[selected]?.events??future
   const summary=element("p",selected===undefined?"Next events":formattedDate(localDate(days[selected].start)))
   summary.className="agenda-date"
   summary.setAttribute("role","status")
   const upcoming=element("ul");upcoming.className="overview-list"
   for(const event of matches.slice(0,4)){
     const row=element("li"), marker=element("span"), detail=element("span")
     const route=link("",app.link("calendar",event.id),"overview-row")
     const day=calendar.eventStartDay(event.data)
     const start=new Date(day+"T12:00:00")
     marker.className="date-marker";marker.setAttribute("aria-hidden","true")
     marker.append(element("small",new Intl.DateTimeFormat(undefined,{month:"short"}).format(start)),element("strong",String(start.getDate())))
     const when=event.data.allDay?"All day":new Intl.DateTimeFormat(undefined,{hour:"numeric",minute:"2-digit"}).format(new Date(event.data.start))
     detail.append(element("strong",event.title),element("small",[formattedDate(day),when,event.data.location].filter(Boolean).join(" · ")))
     route.append(marker,detail,icon("chevron_right"));row.append(route);upcoming.append(row)
   }
   const empty=selected===undefined?"No upcoming events yet.":"No events on this day."
   agenda.replaceChildren(summary,upcoming.children.length?upcoming:overviewEmpty(empty,"calendar_month"))
 }
 draw()
 return panel
}

function projectsPanel(app,projects,tasks){
 const progress=overviewPanel("Project progress","projects","All projects",app)
 progress.classList.add("project-progress")
 if(!projects.length){progress.append(overviewEmpty("No active projects yet.","view_kanban"));return progress}
 const rows=element("div");rows.className="project-progress-grid"
 for(const project of projects.slice(0,4)){
   const list=tasks.filter(task=>task.data.projectId===project.id)
   const finished=list.filter(task=>task.data.stage==="Done").length
   const row=link("",app.link("projects",project.id),"project-progress-card")
   const heading=element("span",project.title);heading.className="project-progress-name"
   const indicator=element("progress")
   indicator.max=list.length||1
   indicator.value=finished
   indicator.setAttribute("aria-label",project.title+" task completion")
   const state=element("span",list.length?`${finished} of ${list.length} tasks finished`:"No tasks yet")
   row.append(heading,indicator,state,icon("arrow_outward"))
   rows.append(row)
 }
 progress.append(rows)
 return progress
}

function overviewPanel(name,tool,action,app){
 const section=panel(name),heading=element("header")
 heading.className="overview-panel-heading"
 const jump=link(action,app.link(tool))
 jump.append(icon("arrow_forward"))
 heading.append(section.firstElementChild,jump);section.append(heading)
 return section
}
function overviewEmpty(message,glyph){
 const placeholder=element("div");placeholder.className="overview-empty"
 placeholder.append(icon(glyph),element("p",message))
 return placeholder
}

async function myWork(root,app){
 root.className="personal-view"
 const header=title(root,"My work","See your assigned tasks and take care of what’s due next.")
 const actions=element("div");actions.className="row"
 const plan=nodeButton("Plan with AI",async()=>{
   const {openAI}=await import("/office-ai.js")
   openAI(app,{source:"mine",prompt:"Plan my work in priority order. Flag overdue tasks and suggest a first step for each."})
 },"secondary ai-trigger")
 plan.prepend(icon("ai-mark"))
 actions.append(plan,link("Open team task board",app.link("tasks"),"secondary link-button"))
 header.append(actions)
 const [tasks,projects]=await Promise.all([app.list("task"),app.list("project")])
 const namesById=new Map(projects.map(project=>[project.id,project.title]))
 const assigned=tasks.filter(task=>task.data.assigneeId===app.person.id)
 const today=new Date(), weekEnd=new Date(today)
 weekEnd.setDate(today.getDate()+6)
 const date=localDate(today),limit=localDate(weekEnd)
 const pending=task=>task.data.stage!=="Done"
 const overdue=task=>pending(task)&&task.data.dueDate&&task.data.dueDate<date
 const thisWeek=task=>pending(task)&&task.data.dueDate>=date&&task.data.dueDate<=limit
 const filters=[
   ["Open",pending,"No open tasks are assigned to you."],
   ["Overdue",overdue,"You’re caught up on overdue tasks."],
   ["Next 7 days",thisWeek,"You have no tasks due in the next seven days."],
   ["Completed",task=>!pending(task),"Completed tasks will appear here."]
 ]
 const card=panel("Assigned to me")
 card.classList.add("my-work-panel")
 const filterBar=element("div");filterBar.className="my-work-filters";filterBar.setAttribute("role","group");filterBar.setAttribute("aria-label","Filter assigned tasks")
 const list=element("ul");list.className="my-work-list"
 const empty=element("p");empty.className="empty";empty.setAttribute("role","status")
 const ordered=assigned.sort((a,b)=>(a.data.dueDate||"9999").localeCompare(b.data.dueDate||"9999")||a.title.localeCompare(b.title))
 const buttons=filters.map(([label],index)=>nodeButton(label,()=>draw(index)))
 filterBar.append(...buttons)
 card.append(filterBar,list,empty);root.append(card)
 function draw(index){
   const [,,message]=filters[index]
   for(const [position,[label,test]] of filters.entries()){
     buttons[position].textContent=`${label} (${assigned.filter(test).length})`
     buttons[position].setAttribute("aria-pressed",String(position===index))
   }
   const visible=ordered.filter(filters[index][1])
   empty.hidden=visible.length>0
   empty.textContent=message
   list.replaceChildren(...visible.map(task=>{
     const row=element("li"), main=element("div"), actions=element("div")
     main.append(link(task.title,app.link("tasks",task.id)))
     const details=[namesById.get(task.data.projectId),task.data.stage,task.data.priority&&task.data.priority!=="Normal"?task.data.priority+" priority":null]
     const meta=element("p",details.filter(Boolean).join(" · "));meta.className="entry-meta";main.append(meta)
     const due=element("span",task.data.dueDate?formattedDate(task.data.dueDate):"No due date")
     due.className=overdue(task)?"work-due late":"work-due"
     actions.className="my-work-actions";actions.append(due)
     if(app.canEdit&&pending(task)){
       const done=nodeButton("Mark done",async()=>{
         const saved=await app.update(task,task.title,{...task.data,stage:"Done"})
         task.data=saved.data;task.rev=saved.rev
         draw(index)
         const focusTarget=list.querySelector("button, a")??buttons[index]
         focusTarget.focus({preventScroll:true})
         app.notice("Task marked done.")
       })
       done.setAttribute("aria-label",`Mark done: ${task.title}`)
       actions.append(done)
     }
     row.append(main,actions)
     return row
   }))
 }
 draw(0)
}

async function activity(root,app){
 root.className="activity-view"
 const header=title(root,"Activity","Share an announcement and see what changed across your workspace.")
 const announcements=panel("Announcements")
 const latest=panel("Recent changes"),feed=element("ul")
 feed.className="entry-list"
 const layout=element("div")
 layout.className="home-grid"
 const [posts,changes]=await Promise.all([app.list("announcement"),app.demo?Promise.resolve([]):app.request("/activity")])
 if(app.canEdit)header.append(nodeButton("Post announcement",()=>formDialog("Post an announcement",[
   {name:"title",label:"Title",limit:120},{name:"body",label:"Message",limit:1400,multiline:true}],async data=>{
     await app.create("announcement",data.title,{body:data.body})
     await renderCurrent()
     showNotice("Announcement posted.")
 }),"primary"))
 for(const post of posts.slice(0,30)){
   const card=element("article")
   card.className="announcement"
   card.append(element("h3",post.title),element("p",String(post.data.body??"")))
   if(app.canEdit) card.append(nodeButton("Remove announcement",async()=>{
     if(confirm("Remove this announcement?")){await app.remove(post);await renderCurrent()}
   },"danger"))
   announcements.append(card)
 }
 if(!posts.length)announcements.append(element("p","No announcements yet."))
 for(const change of changes){
   const view=searchViews[change.kind]
   feed.append(entry(change.title,change.action+" · "+change.happened+" UTC",
     view&&change.action!=="removed"?app.link(view,change.itemId):null))
 }
 latest.append(changes.length?feed:element("p","New workspace activity will show here."))
 layout.append(announcements,latest)
 root.append(layout)
}

function formDialog(heading,fields,onSave){
 const box=el("office-dialog"),body=el("dialog-body"),form=element("form"),message=el("dialog-message")
 el("dialog-title").textContent=heading;message.textContent="";body.replaceChildren(form)
 for(const {name,label,value,limit,multiline} of fields){
   const wrapper=element("label",label),input=element(multiline?"textarea":"input")
   if(multiline)input.rows=4
   Object.assign(input,{name,value:value??"",maxLength:limit??90,required:true});wrapper.append(input);form.append(wrapper)
 }
 const button=element("button","Save");button.className="primary";form.append(button)
 form.onsubmit=async event=>{
   event.preventDefault();button.disabled=true
   try{await onSave(Object.fromEntries(new FormData(form)));box.close()}
   catch(error){message.textContent=error.message}
   finally{button.disabled=false}
 }
 if(!box.open)box.showModal()
 return box
}
el("dialog-close").onclick=()=>el("office-dialog").close()

function setName(next){
 formDialog("Your display name",[{name:"name",label:"Name",value:account?.name,limit:90}],async data=>{
   account=await request("/api/profile",put(data))
   await next()
 })
}
async function reloadSpaces(){spaces=account?await request("/api/spaces"):[]}
function createWorkspace(){
 if(!account){void google();return}
 if(!account.name){setName(()=>{setTimeout(createWorkspace,0)});return}
 formDialog("Create a workspace",[{name:"name",label:"Workspace name",limit:80}],async data=>{
   const space=await request("/api/spaces",post(data))
   await reloadSpaces()
   location.hash=space.id+"/overview"
   showNotice("Workspace created.")
 })
}
async function acceptInvitation(){
 if(!account){await google();return}
 if(!account.name){setName(()=>{setTimeout(()=>acceptInvitation().catch(error=>showNotice(error.message,true)),0)});return}
 const token=sessionStorage.getItem(inviteKey)
 if(!token)return
 const space=await request("/api/accept",post({token}))
 sessionStorage.removeItem(inviteKey)
 await reloadSpaces()
 location.hash=space.id+"/overview"
 showNotice("Invitation accepted.")
}
function officeProfile(){
 if(account){setName(async()=>{el("profile").textContent=initials(account.name);showNotice("Profile updated.")})}
 else void google()
}
function initials(name){return name?.split(/\s+/).slice(0,2).map(part=>part[0]?.toUpperCase()).join("")||"?"}
function clipboard(value){
 return navigator.clipboard.writeText(value).then(()=>showNotice("Invitation link copied.")).catch(()=>prompt("Copy the invitation link",value))
}
async function people(root,app){
 root.className="members-view"
 const heading=title(root,"People and access","Invite teammates and manage what they can open or edit.")
 heading.append(link("Open time off",app.link("leave"),"secondary link-button"))
 const layout=element("div");layout.className="access-stack"
 const list=panel("Members")
 const users=await app.members()
 const rows=element("ul");rows.className="mini-list"
 for(const user of users){
   const row=entry(user.name||"Unnamed member",user.role+(user.email?" · "+user.email:""))
   if(app.role==="owner" && user.role!=="owner" && !app.demo){
     const controls=element("div");controls.className="row"
     controls.append(nodeButton(user.role==="viewer"?"Make editor":"Make viewer",async()=>{
       await app.request("/members/"+user.id,put({role:user.role==="viewer"?"editor":"viewer"}));await renderCurrent()
     }),nodeButton("Remove access",async()=>{
       if(!confirm("Remove this member’s access?"))return
       await app.request("/members/"+user.id,{method:"DELETE"});await renderCurrent()
     },"danger"))
     row.append(controls)
   }
   rows.append(row)
 }
 list.append(rows);layout.append(list)
 if(app.role==="owner"&&!app.demo){
   const controls=panel("Invitation links")
   const form=element("form");form.className="stack"
   form.innerHTML='<label>Invitation label<input name="label" required maxlength="80"></label><label>Role<select name="role"><option value="editor">Editor</option><option value="viewer">Viewer</option></select></label><label>Maximum uses<input type="number" name="maxUses" value="1" min="1" max="15" required></label><div><button class="primary">Create invite</button></div>'
   const result=element("div"),links=element("ul");links.className="mini-list"
   async function listLinks(){
     const all=await app.request("/invites")
     links.replaceChildren(...all.map(item=>{
       const row=entry(item.label,item.role+" · "+item.uses+"/"+item.maxUses+" used"+(item.revoked?" · Revoked":""))
       if(!item.revoked&&item.expires>Date.now()) row.append(nodeButton("Revoke",async()=>{
         if(confirm("Revoke this link? Current members keep their access.")){await app.request("/invites/"+item.id,{method:"DELETE"});await listLinks()}
       },"danger"))
       return row
     }))
   }
   form.onsubmit=async event=>{
     event.preventDefault();event.submitter.disabled=true
     try{
       const data=Object.fromEntries(new FormData(form))
       const {token}=await app.request("/invites",post(data))
       const url=location.origin+"/#join="+token
       const input=Object.assign(element("input"),{value:url,readOnly:true,ariaLabel:"Invitation link"})
       result.replaceChildren(input,nodeButton("Copy invite",()=>clipboard(url)))
       form.reset();await listLinks()
     }catch(error){app.notice(error.message,true)}
     finally{event.submitter.disabled=false}
   }
   controls.append(form,result,links);layout.append(controls)
   await listLinks()
   list.append(nodeButton("Rename workspace",()=>formDialog("Rename workspace",[{name:"name",label:"Workspace name",value:app.space.name,limit:80}],async data=>{
     await app.request("",put(data));await reloadSpaces();await renderCurrent()
   })))
 }
 root.append(layout)
}

function currentRoute(){
 const hash=location.hash.slice(1)
 const [id,view,detail]=hash.split("/")
 if(id==="demo"||idPattern.test(id)){
   let decoded
   if(detail&&detail.length<=150){try{decoded=decodeURIComponent(detail)}catch{}}
   return {id,view:names.has(view)?view:"overview",detail:decoded}
 }
 if(account&&spaces.length)return {id:spaces[0].id,view:"overview"}
 return {}
}
// Keep the landing page's direct demo links in sync with workspace navigation.
for(const [group,views] of groups){
 const section=element("section")
 section.append(element("h3",group))
 for(const [id,label] of views){
   const anchor=link(label,"/#demo/"+id)
   anchor.dataset.tool=id
   anchor.prepend(icon(toolIcons[id]))
   anchor.onclick=()=>el("office-directory").close()
   section.append(anchor)
 }
 el("directory-grid").append(section)
}
el("open-directory").onclick=()=>el("office-directory").showModal()

function showLanding(message=""){
 el("office-directory").close()
 workspaceNavigator.close(false)
 document.title="Anything Co Office"
 el("landing").hidden=false
 setMenu(false)
 el("shell").hidden=true
 el("landing-status").textContent=message
}
function setMenu(open){
 el("rail").classList.toggle("open",open)
 document.querySelector(".workspace").inert=open
 el("workspace-dock").inert=open
 el("rail-backdrop").hidden=!open
 el("menu").setAttribute("aria-expanded",String(open))
}
const foldedGroups=new Set()
const desktop=matchMedia("(min-width: 781px)")
let compact=false
try{compact=localStorage.getItem("ac.office.compact")==="1"}catch{}
function applySidebar(){
 const small=desktop.matches&&compact
 el("shell").classList.toggle("is-compact",small)
 for(const section of el("navigation").querySelectorAll(".nav-stack")){
   section.hidden=!small&&section.previousElementSibling.getAttribute("aria-expanded")==="false"
 }
 const toggle=el("collapse-nav")
 toggle.setAttribute("aria-expanded",String(!small))
 toggle.title=small?"Expand sidebar":"Collapse sidebar"
 toggle.setAttribute("aria-label",toggle.title)
}
el("collapse-nav").onclick=()=>{
 compact=!compact
 try{localStorage.setItem("ac.office.compact",compact?"1":"0")}catch{}
 applySidebar()
}
desktop.addEventListener("change",applySidebar)
applySidebar()
function workspaceShell(space,view,demo){
 el("shell").hidden=false;el("landing").hidden=true
 const nav=el("navigation")
 const before=nav.scrollTop
 nav.replaceChildren()
 el("workspace-initial").textContent=space?initials(space.name):"+"
 el("quick-ai").hidden=!space||view==="ai"
 if(space)el("quick-ai").href="/#"+space.id+"/ai"
 el("shell").dataset.view=view||""
 document.title=(names.get(view)??"Workspaces")+" · Anything Co Office"
 if(space){
  for(const [heading,views] of groups){
   const label=element("button",heading);label.className="group";label.type="button"
   const stack=element("div");stack.className="nav-stack"
   stack.id="section-"+heading.toLowerCase()
   label.setAttribute("aria-controls",stack.id)
   label.append(icon("chevron_right"))
   function unfold(){
     stack.hidden=!el("shell").classList.contains("is-compact")&&foldedGroups.has(heading)
     label.setAttribute("aria-expanded",String(!foldedGroups.has(heading)))
   }
   if(views.some(([id])=>id===view))foldedGroups.delete(heading)
   label.onclick=()=>{
     if(stack.hidden)foldedGroups.delete(heading)
     else foldedGroups.add(heading)
     unfold()
   }
   unfold()
   nav.append(label,stack)
   for(const [id,name] of views){
     const anchor=link(name,"/#"+space.id+"/"+id)
     anchor.prepend(icon(toolIcons[id]))
     anchor.setAttribute("aria-label",name)
     if(id===view)anchor.setAttribute("aria-current","page")
     anchor.dataset.tool=id
     anchor.title=name
     stack.append(anchor)
   }
  }
 }
 nav.scrollTop=before
 const current=nav.querySelector('[aria-current=page]')
 if(current&&nav.offsetHeight){
   const rect=current.getBoundingClientRect(), bounds=nav.getBoundingClientRect()
   if(rect.bottom>bounds.bottom)nav.scrollTop+=rect.bottom-bounds.bottom+15
   if(rect.top<bounds.top)nav.scrollTop+=rect.top-bounds.top-34
 }
 const select=el("space-switch")
 select.replaceChildren(...(spaces.length?spaces:[{id:"",name:"Choose a workspace"}]).map(item=>new Option(item.name,item.id)),new Option("Explore demo","demo"))
 select.value=space?.id??""
 el("breadcrumb").textContent=space?.name??"Your workspaces"
 el("view-name").textContent=names.get(view)??"Workspaces"
 el("breadcrumb-divider").hidden=!space
 el("rail-role").textContent=demo?"Demo workspace":space?.role??""
 el("profile").textContent=initials(demo?demoPerson.name:account?.name)
 el("logout").textContent=demo?"Exit demo":"Sign out"
 el("logout").hidden=!account&&!demo
 el("workspace-launcher").hidden=!space
 el("workspace-main").setAttribute("aria-label",names.get(view)??"Workspaces")
 const dock=el("workspace-dock")
 dock.hidden=!space
 if(space){
   dock.replaceChildren(...["overview","tasks","calendar","chat"].map(id=>{
     const entry=link(names.get(id),"/#"+space.id+"/"+id)
     entry.prepend(icon(toolIcons[id]))
     if(id===view)entry.setAttribute("aria-current","page")
     return entry
   }))
   const tools=nodeButton("Tools",()=>workspaceNavigator.open(dock.lastElementChild))
   tools.setAttribute("aria-haspopup","dialog")
   tools.prepend(icon("apps"))
   dock.append(tools)
 }
 setMenu(false)
 el("rail-create").textContent=account?"New workspace":"Sign in to create a workspace"
}
async function renderCurrent(){
 if(!bootDone)return
 workspaceNavigator.close(false)
 const sequence=++progress
 if(active)active.controller.abort()
 active=null
 const route=currentRoute(),demo=route.id==="demo"
 if(!account&&!demo){showLanding(sessionStorage.getItem(inviteKey)?"Sign in to accept your workspace invitation.":"");return}
 const space=demo?demoSpace:spaces.find(item=>item.id===route.id)
 workspaceShell(space,route.view,demo)
 const root=element("section")
 el("content").replaceChildren(root)
 if(account && sessionStorage.getItem(inviteKey) && !demo){
   const banner=element("div");banner.className="banner row"
   banner.append(element("span","You have a workspace invitation."),nodeButton("Accept invitation",acceptInvitation,"primary"),
     nodeButton("Dismiss",()=>{sessionStorage.removeItem(inviteKey);history.replaceState(null,"","/");void renderCurrent()}))
   el("content").prepend(banner)
 }
 if(!space){
   title(root,"Your workspaces","Create a private workspace or ask a teammate for an invitation.")
   root.append(nodeButton("Create a workspace",createWorkspace,"primary"),link("Explore the demo","/#demo/overview","secondary link-button"))
   return
 }
 const app=appFor(space,route.view,route.detail,new AbortController())
 active=app
 workspaceNavigator.remember(app)
 if(demo){
   const banner=element("div",route.view==="ai"?"Demo workspace. AI requests use the live service.":"Demo workspace. Changes stay in this browser.")
   banner.className="banner demo-banner"
   banner.prepend(icon("space_dashboard"))
   el("content").prepend(banner)
 }
 try{
  if(route.view==="overview"){await overview(root,app);return}
  if(route.view==="my-work"){await myWork(root,app);return}
  if(route.view==="activity"){await activity(root,app);return}
  if(route.view==="people"){await people(root,app);return}
  const [path,mount]=modules[route.view]
  const feature=await import(path)
  if(progress!==sequence)return
  await feature[mount](root,app)
 }catch(error){
   if(error.name==="AbortError"||progress!==sequence)return
   root.replaceChildren()
   title(root,names.get(route.view)??"Workspace",error.message)
   root.append(nodeButton("Try again",renderCurrent))
 }
}

document.querySelector(".skip-link").addEventListener("click",event=>{
 event.preventDefault()
 const destination=el("shell").hidden?el("main-content"):el("workspace-main")
 destination.tabIndex=-1
 destination.focus()
})
el("space-switch").onchange=event=>{if(event.target.value)location.hash=event.target.value+"/overview"}
el("profile").onclick=officeProfile
el("rail-create").onclick=createWorkspace
function closeMenu(){
 setMenu(false)
 el("menu").focus({preventScroll:true})
}
el("menu").onclick=()=>{
 setMenu(true)
 const selected=el("navigation").querySelector('.nav-stack:not([hidden]) [aria-current="page"]')??el("space-switch")
 selected.focus()
}
el("rail-backdrop").onclick=closeMenu
window.matchMedia("(max-width: 780px)").addEventListener("change",event=>{if(!event.matches)setMenu(false)})
el("navigation").addEventListener("click",event=>{
 if(!el("rail").classList.contains("open")||!event.target.closest("a")||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return
 closeMenu()
})
el("logout").onclick=async()=>{
 const demo=location.hash.startsWith("#demo/")
 try{
   if(!demo){await request("/api/session/sign-out",post({}));account=null;spaces=[]}
   history.replaceState(null,"","/")
   await renderCurrent()
 }catch(error){showNotice(error.message,true)}
}
el("workspace-launcher").onclick=event=>workspaceNavigator.open(event.currentTarget)
document.addEventListener("keydown",event=>{
 if(event.defaultPrevented)return
 if(event.key==="Escape"&&el("rail").classList.contains("open")){
   closeMenu()
   return
 }
 if(event.key.toLowerCase()!=="k"||!(event.ctrlKey||event.metaKey)||event.altKey||!active||document.querySelector("dialog[open]"))return
 event.preventDefault()
 if(el("rail").classList.contains("open"))closeMenu()
 const focused=document.activeElement
 workspaceNavigator.open(focused===document.body?el("workspace-launcher"):focused)
})
window.addEventListener("hashchange",()=>{
 window.scrollTo(0,0)
 const join=location.hash.match(/^#join=([a-f0-9]{64})$/)
 if(join)sessionStorage.setItem(inviteKey,join[1])
 void renderCurrent()
})

try{
 await exchange()
 const data=await request("/api/session")
 account=data.person
 await reloadSpaces()
 bootDone=true
 await renderCurrent()
}catch(error){
 bootDone=true
 if(location.hash.startsWith("#demo/"))await renderCurrent()
 else showLanding(error.message||"Could not open this workspace.")
}
