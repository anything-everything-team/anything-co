import {leaveDemo} from "./people-demo.js"

const categories=["Vacation","Personal","Other"]
const labels={pending:"Pending",approved:"Approved",declined:"Declined",cancelled:"Cancelled"}
const messages={approve:"Time off approved.",decline:"Request declined.",cancel:"Request cancelled."}
const dateFormat=new Intl.DateTimeFormat(undefined,{year:"numeric",month:"short",day:"numeric"})

function element(tag,text,properties={}) {
  const node=document.createElement(tag)
  if(text!==undefined)node.textContent=text
  return Object.assign(node,properties)
}

function label(caption,input) {
  const node=element("label",caption)
  node.append(input)
  return node
}

function panel(title,description,kind) {
  const section=element("section",undefined,{className:"panel leave-panel"})
  const heading=element("h2",title,{tabIndex:-1})
  const titleRow=element("div",undefined,{className:"leave-panel-title"})
  titleRow.append(heading)
  section.dataset.kind=kind
  section.append(titleRow,element("p",description,{className:"muted leave-subheading"}))
  return {section,heading,titleRow}
}

function localDate() {
  const now=new Date()
  return new Date(+now-now.getTimezoneOffset()*60000).toISOString().slice(0,10)
}

function dates({startDate,endDate}) {
  const start=new Date(startDate+"T12:00:00"),end=new Date(endDate+"T12:00:00")
  return startDate===endDate?dateFormat.format(start):dateFormat.formatRange(start,end)
}

function dateLine(request) {
  return element("p",dates(request),{className:"leave-date"})
}

function empty(message) {
  return element("li",message,{className:"muted leave-empty"})
}

function api(app) {
  if(app.demo)return leaveDemo(app.person)
  const base="/people/leave"
  async function write(path,method,data) {
    return app.request(base+path,{method,headers:{"Content-Type":"application/json"},body:JSON.stringify(data)})
  }
  return {
    load:()=>app.request(base),
    create:data=>write("","POST",data),
    change:(id,action)=>write("/"+encodeURIComponent(id),"PATCH",{action})
  }
}

export async function mountLeave(root,app) {
  if(!document.querySelector('link[href="/people.css"]'))
    document.head.append(element("link",undefined,{rel:"stylesheet",href:"/people.css"}))
  root.classList.add("office-leave")
  const transport=api(app)
  const heading=element("header",undefined,{className:"view-heading"})
  const title=element("div")
  title.append(element("h1","Time off"),element("p","Request days away, review approvals, and see when teammates will be out."))
  heading.append(title,element("a","People and access",{href:app.link("people"),className:"secondary link-button"}))
  const notice=element("p","",{className:"leave-notice",role:"status",hidden:true})
  const layout=element("div",undefined,{className:"leave-layout"})
  const primary=element("div",undefined,{className:"leave-column"})
  const side=element("div",undefined,{className:"leave-column"})
  const form=panel("Request time off","Choose the first and last days you’ll be away.","form")
  const review=panel("Review requests","Review the dates and any coverage notes before deciding.","review")
  const reviewCount=element("span","",{className:"leave-count",hidden:true})
  review.titleRow.append(reviewCount)
  const mine=panel("My requests","Track decisions and cancel if your plans change.","mine")
  const team=panel("Team availability","Upcoming approved time off.","team")
  const reviewList=element("ul",undefined,{className:"leave-list"})
  const myList=element("ul",undefined,{className:"leave-list"})
  const teamList=element("ul",undefined,{className:"leave-list"})
  review.section.append(reviewList)
  mine.section.append(myList)
  team.section.append(teamList)

  let sequence=0
  function announce(message="",error=false) {
    notice.classList.toggle("is-error",error)
    notice.textContent=message
    notice.hidden=message===""
  }
  function control(text,action,request,focus) {
    const button=element("button",text,{type:"button",className:action==="approve"?"primary":"secondary"})
    button.onclick=async()=>{
      if(action==="cancel"&&!confirm("Cancel this time-off request?"))return
      const controls=Array.from(button.parentElement.children)
      controls.forEach(item=>{item.disabled=true})
      announce()
      try{
        await transport.change(request.id,action)
        announce(messages[action])
        await refresh()
        focus.focus()
      }catch(error){
        if(error.name==="AbortError")return
        const stale=error.status===409
        announce(error.message,true)
        if(stale){
          try{await refresh();focus.focus()}catch{}
        }
      }finally{
        controls.forEach(item=>{item.disabled=false})
      }
    }
    return button
  }
  function privateRow(request,reviewing) {
    const wrapper=element("li",undefined,{className:"leave-request"})
    const description=element("div",undefined,{className:"leave-request-title"})
    const status=element("span",labels[request.status],{className:"leave-status",title:"Request status"})
    status.dataset.status=request.status
    description.append(element("strong",reviewing?(request.name||"Workspace member"):request.category),status)
    if(reviewing)wrapper.append(description,element("p",request.category,{className:"muted"}))
    else wrapper.append(description)
    wrapper.append(dateLine(request))
    if(request.note)wrapper.append(element("p",request.note,{className:"leave-note"}))
    const actions=element("div",undefined,{className:"row leave-actions"})
    if(reviewing)actions.append(control("Approve","approve",request,review.heading),
      control("Decline","decline",request,review.heading))
    else if(app.canEdit&&["pending","approved"].includes(request.status))
      actions.append(control("Cancel request","cancel",request,mine.heading))
    if(actions.childElementCount)wrapper.append(actions)
    return wrapper
  }

  async function refresh() {
    const change=++sequence
    const {mine:personal,team:shared,review:pending}=await transport.load()
    if(change!==sequence||app.controller.signal.aborted)return
    myList.replaceChildren(...(personal.length?personal.map(request=>privateRow(request,false)):[empty("You haven’t requested time off yet.")]))
    reviewList.replaceChildren(...(pending.length?pending.map(request=>privateRow(request,true)):[empty("No pending requests.")]))
    reviewCount.hidden=pending.length===0
    reviewCount.textContent=pending.length+" awaiting review"
    const today=localDate()
    const upcoming=shared.filter(request=>request.endDate>=today)
    teamList.replaceChildren(...(upcoming.length?upcoming.map(request=>{
      const row=element("li",undefined,{className:"leave-request leave-availability"})
      row.append(element("strong",request.name||"Workspace member"),dateLine(request))
      return row
    }):[empty("No upcoming time off is scheduled.")]))
  }

  if(app.canEdit){
    const editor=element("form",undefined,{className:"leave-form"})
    const first=element("input",undefined,{name:"startDate",type:"date",value:localDate(),required:true})
    const last=element("input",undefined,{name:"endDate",type:"date",value:localDate(),required:true})
    const category=element("select",undefined,{name:"category",required:true})
    category.append(...categories.map(category=>new Option(category,category)))
    const coverage=element("textarea",undefined,{name:"note",rows:3,maxLength:500})
    coverage.setAttribute("aria-describedby","leave-note-privacy")
    const privacy=element("p","Your category and note are visible to the workspace owner. Teammates see your name and approved dates.",{id:"leave-note-privacy",className:"muted leave-privacy"})
    const submit=element("button","Submit request",{type:"submit",className:"primary"})
    const dateFields=element("div",undefined,{className:"leave-date-fields"})
    dateFields.append(label("First day",first),label("Last day",last))
    first.onchange=()=>{
      last.min=first.value
      if(last.value<first.value)last.value=first.value
    }
    editor.append(dateFields,label("Category",category),label("Work coverage note (optional)",coverage),privacy,submit)
    editor.onsubmit=async event=>{
      event.preventDefault()
      submit.disabled=true
      announce()
      try{
        await transport.create(Object.fromEntries(new FormData(editor)))
        editor.reset()
        last.min=first.value
        announce("Time-off request sent.")
        await refresh()
      }catch(error){
        if(error.name!=="AbortError")announce(error.message,true)
      }finally{submit.disabled=false}
    }
    last.min=first.value
    form.section.append(editor)
    primary.append(form.section)
  }
  primary.append(mine.section)
  if(app.role==="owner")side.append(review.section)
  side.append(team.section)
  layout.append(primary,side)
  root.append(heading,notice,layout)
  await refresh()
}
