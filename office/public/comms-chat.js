import {node,request,control,date,dialog} from "./comms-ui.js"

export async function mountChat(root,app) {
  const signal=app.controller.signal
  const key="ac.office.chat-read."+app.space.id+"."+app.person.id
  const draftKey=channel=>"ac.office.chat-draft."+app.space.id+"."+app.person.id+"."+channel
  let read={}
  try {
    const stored=JSON.parse(localStorage.getItem(key))
    if(stored&&typeof stored==="object"&&!Array.isArray(stored)) read=stored
  } catch {}
  function mark(channel,latest) {
    if (latest<=lastRead(channel)) return
    read[channel]=latest
    try { localStorage.setItem(key,JSON.stringify(read)) } catch {}
  }
  const lastRead=channel=>Number.isSafeInteger(read[channel])?read[channel]:0

  const status=node("p",{class:"comm-status",role:"status"})
  const channelList=node("nav",{class:"comm-channels","aria-label":"Chat channels"})
  const channelTitle=node("h2")
  const purpose=node("p",{class:"comm-muted"})
  const search=node("input",{id:"channel-search",type:"search",placeholder:"Search messages","aria-label":"Search this channel",maxLength:100})
  const searchToggle=node("button",{type:"button",text:"Search",class:"comm-button comm-search-toggle",
    "aria-expanded":"false","aria-controls":"channel-search"})
  function showSearch(open) {
    searchToggle.setAttribute("aria-expanded",String(open))
    searchToggle.textContent=open?"Close search":"Search"
    search.closest(".comm-chat-head").classList.toggle("comm-search-open",open)
  }
  searchToggle.onclick=()=>{
    const open=searchToggle.getAttribute("aria-expanded")!=="true"
    showSearch(open)
    if(open) {search.focus();return}
    clearTimeout(searchTimer)
    search.value=""
    if(query) {query="";void load({scroll:true})}
    searchToggle.focus({preventScroll:true})
  }
  const thread=node("ol",{class:"comm-thread","aria-label":"Channel messages",tabIndex:0})
  const empty=node("div",{class:"comm-empty"})
  const emptyTitle=node("strong",{text:"Loading messages…"})
  const emptyDetail=node("p",{class:"comm-muted"})
  empty.append(emptyTitle,emptyDetail)
  const older=control("Show older messages",async ()=>{if(!navigating)await load({older:true})},{hidden:true})
  const jumpLabel=node("span",{text:"Jump to latest"})
  const jump=control("",()=>{
    highlighted=undefined
    thread.querySelector(".comm-highlighted")?.classList.remove("comm-highlighted")
    thread.focus({preventScroll:true})
    thread.scrollTop=thread.scrollHeight
    updateLatestPosition()
  },{class:"comm-button comm-jump",hidden:true})
  jump.append(node("span",{text:"↓","aria-hidden":"true"}),jumpLabel)
  const unreadNotice=node("span",{class:"visually-hidden",role:"status"})
  const composer=node("form",{class:"comm-compose"})
  const textbox=node("textarea",{
    rows:2,maxLength:2000,placeholder:"Write a message…",required:true,"aria-label":"Write a message"
  })
  const send=node("button",{class:"comm-button comm-primary",text:"Send",type:"submit"})
  const cancel=control("Cancel edit",()=>clearComposer(),{hidden:true})
  const replyContent=node("span")
  const replyBar=node("div",{class:"comm-reply-composer",hidden:true},replyContent,
    control("Clear reply",()=>setReply(null)))
  const modifier=/Mac|iPhone|iPad/i.test(navigator.platform)?"⌘":"Ctrl"
  const shortcut=node("span",{class:"comm-compose-shortcut",text:`${modifier} + Enter to send`})
  const writeActions=node("div",{class:"comm-compose-controls"},shortcut,node("div",{class:"comm-actions"},cancel,send))
  composer.append(replyBar,textbox,writeActions)
  const aside=node("aside",{class:"comm-chat-sidebar"},
    node("h2",{class:"comm-sidebar-title",text:"Channels"}),channelList)
  const chat=node("section",{class:"comm-chat-main"},
    node("header",{class:"comm-row comm-chat-head"},node("div",{class:"comm-channel-heading"},
      node("span",{class:"comm-channel-symbol",text:"#","aria-hidden":"true"}),node("div",{},channelTitle,purpose)),searchToggle,search),
    node("div",{class:"comm-message-area"},older,empty,thread,jump,unreadNotice),
    app.canEdit?composer:node("p",{class:"comm-readonly comm-muted",text:"You can read messages with your current workspace role."}),status)
  const heading=node("header",{class:"view-heading comm-page-heading"},node("h1",{text:"Chat"}))
  if (app.canEdit) heading.append(control("New channel",()=>newChannel(),{class:"comm-button comm-primary"}))
  root.replaceChildren(heading,node("div",{class:"comm-grid comm-card comm-chat"},aside,chat))

  let channels=[]
  let current
  let rows=new Map()
  let editNumber
  let replyTo
  let draftText=""
  let query=""
  let hasOlder=false
  let loadVersion=0
  let loadedLatest=0
  let highlighted
  let navigating=false
  let channelsPainted=false
  let searchTimer
  let busy=false

  function notify(message,isError=false,source="") {
    status.textContent=message
    status.dataset.source=source
    status.classList.toggle("comm-error",isError)
  }
  function saveDraft(value) {
    draftText=value
    try {
      if(value)sessionStorage.setItem(draftKey(current),value)
      else sessionStorage.removeItem(draftKey(current))
    }catch{}
  }
  function setReply(row) {
    replyTo=row?.number
    replyBar.hidden=!row
    replyContent.textContent=row?`Replying to ${row.author_name}: ${row.body.slice(0,120)}`:""
  }
  function clearComposer() {
    editNumber=undefined
    textbox.value=draftText
    textbox.placeholder="Write a message…"
    send.textContent="Send"
    cancel.hidden=true
  }
  function beginEdit(row) {
    if(busy)return
    if(editNumber&&editNumber!==row.number&&!confirm("Discard the current edit?"))return
    setReply(null)
    editNumber=row.number
    textbox.value=row.body
    textbox.placeholder="Edit your message"
    send.textContent="Save edit"
    cancel.hidden=false
    textbox.focus()
  }
  function channelButtons() {
    const previousFocus=document.activeElement?.dataset.channel
    const offset=channelList.scrollLeft
    channelList.replaceChildren(...channels.map(channel=>{
      const latest=Math.max(Number(channel.latest),0)
      const count=Math.max(0,latest-lastRead(channel.id))
      const channelLink=node("a",{
        class:"comm-channel"+(channel.id===current?" comm-channel-current":""),
        href:app.link("chat",channel.id),
        "data-channel":channel.id
      },node("span",{class:"comm-channel-label"},node("span",{class:"comm-channel-hash",text:"#","aria-hidden":"true"}),node("span",{text:channel.label})))
      if (channel.id===current) channelLink.setAttribute("aria-current","page")
      if (count && channel.id!==current) channelLink.append(node("span",{class:"comm-count",text:count>99?"99+":String(count),"aria-label":count+" unread"}))
      channelLink.addEventListener("click",event=>{
        if (event.metaKey||event.ctrlKey||event.shiftKey||event.altKey) return
        event.preventDefault()
        app.navigate("chat",channel.id)
      })
      return channelLink
    }))
    channelList.scrollLeft=offset
    if(!channelsPainted) {
      const selected=channelList.querySelector("[aria-current=page]")
      if(selected) {
        channelList.scrollLeft+=Math.max(0,selected.getBoundingClientRect().right-channelList.getBoundingClientRect().right)
        channelsPainted=true
      }
    }
    if(previousFocus) Array.from(channelList.children).find(link=>link.dataset.channel===previousFocus)?.focus({preventScroll:true})
  }
  function newChannel() {
    const form=node("form",{class:"comm-form"})
    const label=node("input",{required:true,maxLength:60,placeholder:"Project updates"})
    const description=node("input",{maxLength:180,placeholder:"What is this channel for?"})
    const submit=node("button",{type:"submit",class:"comm-button comm-primary",text:"Create channel"})
    const message=node("p",{role:"status",class:"comm-error"})
    let close
    form.append(node("label",{},"Channel name",label),node("label",{},"Description",description),
      node("div",{class:"comm-actions"},control("Cancel",()=>close()),submit),message)
    close=dialog("New chat channel",form,signal)
    form.onsubmit=async event=>{
      event.preventDefault()
      submit.disabled=true
      message.textContent=""
      try {
        const created=await request(app,"/channels","POST",{label:label.value,purpose:description.value})
        close()
        app.navigate("chat",created.id)
      } catch (issue) {message.textContent=issue.message}
      finally {submit.disabled=false}
    }
  }
  function messageRow(row) {
    const header=node("div",{class:"comm-message-head"},
      node("strong",{text:row.author_name}),
      node("time",{dateTime:row.created_at.replace(" ","T")+"Z",text:date(row.created_at,{hour:"numeric",minute:"2-digit"}),title:date(row.created_at)}))
    const removed=Boolean(row.removed)
    if (row.edited_at&&!removed) header.append(node("span",{class:"comm-muted",text:"Edited"}))
    const controls=node("div",{class:"comm-message-tools"})
    const own=row.author===app.person.id
    if(!removed&&app.canEdit) controls.append(control("Reply",()=>{
      if(busy||editNumber&&!confirm("Discard the current edit?"))return
      if(editNumber)clearComposer()
      setReply(row)
      textbox.focus()
    }))
    if (!removed&&own&&app.canEdit) controls.append(control("Edit",()=>beginEdit(row)))
    if (!removed&&(own&&app.canEdit||app.role==="owner")) {
      controls.append(control("Remove",async ()=>{
        if (!confirm("Remove this message from the channel?")) return
        try {
          await request(app,"/channels/"+current+"/messages/"+row.number,"DELETE")
          ++loadVersion
          if(editNumber===row.number)clearComposer()
          if(replyTo===row.number)setReply(null)
          if(query)rows.delete(row.number)
          else reflectMessage(row.number,{body:"",removed:1})
          draw({preserve:true})
          if(query)await load()
          notify("Message removed.")
        } catch(issue) {notify(issue.message,true)}
      }))
    }
    const initials=row.author_name.trim().split(/\s+/).slice(0,2).map(name=>Array.from(name)[0]).join("").toUpperCase()
    const message=node("div",{class:"comm-message-main"},header)
    if(!removed&&row.reply_to) {
      const quoteText=row.reply_author?`${row.reply_author}: ${row.reply_preview}`:"Original message unavailable"
      if(row.reply_author) message.append(control(quoteText,()=>jumpToReply(row.reply_to),{
        class:"comm-quote comm-quote-link","aria-label":`Go to original message from ${row.reply_author}`,"data-quote":row.reply_to,title:quoteText
      }))
      else message.append(node("p",{class:"comm-quote",text:quoteText}))
    }
    message.append(node("p",{class:"comm-message-text",text:removed?"Message removed":row.body}))
    return node("li",{class:"comm-message"+(removed?" comm-removed":"")+(own?" comm-own":"")+
      (highlighted===row.number?" comm-highlighted":""),"data-message":row.number,tabIndex:-1},
      node("div",{class:"comm-avatar","data-tone":(initials.charCodeAt(0)||0)%3,text:initials||"?", "aria-hidden":"true"}),
      message,
      controls)
  }

  const findMessage=number=>thread.querySelector(`[data-message="${number}"]`)
  const nearLatest=()=>thread.scrollHeight-thread.clientHeight-thread.scrollTop<35

  function reflectMessage(number,changes) {
    for(const [id,row] of rows) {
      if(id===number)rows.set(id,{...row,...changes})
      if(row.reply_to===number)rows.set(id,{...row,reply_author:changes.removed?null:row.reply_author,
        reply_preview:changes.removed?null:changes.body.slice(0,160)})
    }
  }

  function updateLatestPosition() {
    if (query||!rows.size) {jump.hidden=true;unreadNotice.textContent="";return}
    const following=nearLatest()
    if(following&&!document.hidden&&!navigating)mark(current,loadedLatest)
    const count=Math.max(0,loadedLatest-lastRead(current))
    const label=count?`${count} new ${count===1?"message":"messages"}`:"Jump to latest"
    if(jumpLabel.textContent!==label)jumpLabel.textContent=label
    if(unreadNotice.textContent!==(count?label:""))unreadNotice.textContent=count?label:""
    jump.hidden=following
  }

  function draw({preserve=false,scroll=false}={}) {
    const active=document.activeElement
    const key=active?.closest?.("[data-message]")?.dataset.message
    const top=thread.getBoundingClientRect().top
    const first=preserve?Array.from(thread.querySelectorAll("[data-message]"))
      .find(item=>item.getBoundingClientRect().bottom>top):null
    const firstOffset=first?first.getBoundingClientRect().top-top:0
    const data=[...rows.values()].sort((a,b)=>a.number-b.number)
    let previousDay
    const messages=[]
    for(const row of data) {
      const day=date(row.created_at,{dateStyle:"full"})
      if(day && previousDay!==day) messages.push(node("li",{class:"comm-day"},node("span",{text:day})))
      messages.push(messageRow(row))
      previousDay=day
    }
    thread.replaceChildren(...messages)
    if(key) {
      const message=findMessage(key)
      const restored=active.dataset.message?message:Array.from(message?.querySelectorAll("button")??[])
        .find(button=>active.dataset.quote?active.dataset.quote===button.dataset.quote:button.textContent===active.textContent)
      restored?.focus({preventScroll:true})
    }
    empty.hidden=Boolean(rows.size)
    emptyTitle.textContent=query ? "No matching messages" : "No messages yet"
    emptyDetail.textContent=query ? "Try a different search." : app.canEdit ? "Send the first message to start the conversation." : "Messages will appear here when teammates post."
    older.hidden=!hasOlder
    if(scroll)thread.scrollTop=thread.scrollHeight
    else if(first) {
      const next=findMessage(first.dataset.message)
      if(next)thread.scrollTop+=next.getBoundingClientRect().top-thread.getBoundingClientRect().top-firstOffset
    } else if(!preserve)thread.scrollTop=0
    updateLatestPosition()
  }

  function showQuoted(number) {
    const message=findMessage(number)
    if(!message)return
    highlighted=number
    thread.querySelector(".comm-highlighted")?.classList.remove("comm-highlighted")
    message.classList.add("comm-highlighted")
    const bounds=message.getBoundingClientRect()
    const inset=Math.max(12,(thread.clientHeight-bounds.height)/2)
    thread.scrollTop+=bounds.top-thread.getBoundingClientRect().top-inset
    message.focus({preventScroll:true})
    updateLatestPosition()
  }

  const messagesPath=()=>`/channels/${current}/messages`

  async function jumpToReply(number) {
    if(navigating)return
    const cached=rows.get(number)
    if(!query&&cached&&!cached.removed) {showQuoted(number);return}
    navigating=true
    const version=++loadVersion
    const canceled=()=>signal.aborted||version!==loadVersion
    try {
      let found=new Map(rows)
      let more=hasOlder
      let newest=loadedLatest
      if(query) {
        const result=await request(app,messagesPath())
        if(canceled())return
        found=new Map(result.messages.map(row=>[row.number,row]))
        more=result.more
        newest=result.messages.at(-1)?.number??0
      }
      let before=Math.min(...found.keys())
      while(more&&number<before&&Number.isSafeInteger(before)) {
        const result=await request(app,`${messagesPath()}?before=${before}`)
        if(canceled())return
        for(const row of result.messages)found.set(row.number,row)
        if(!result.messages.length)break
        more=result.more
        before=result.messages[0].number
      }
      const original=found.get(number)
      if(!original||original.removed) {notify("The original message is unavailable.",true);return}
      clearTimeout(searchTimer)
      query=search.value=""
      showSearch(false)
      loadedLatest=newest
      rows=found
      hasOlder=more
      highlighted=number
      draw({preserve:true})
      showQuoted(number)
      if(status.dataset.source==="search")notify("")
    } catch(issue) {
      if(!canceled())notify(issue.message||"Could not find the original message.",true)
    } finally {navigating=false}
  }

  const sameMessage=(previous,row)=>previous&&previous.body===row.body&&previous.removed===row.removed&&
    previous.edited_at===row.edited_at&&previous.reply_author===row.reply_author&&previous.reply_preview===row.reply_preview

  async function load({older:append=false,poll=false,scroll=false}={}) {
    const version=++loadVersion
    const before=append ? Math.min(...rows.keys()) : 0
    const params=new URLSearchParams()
    if (query) params.set("q",query)
    if (append&&Number.isSafeInteger(before)) params.set("before",before)
    try {
      const result=await request(app,messagesPath()+"?"+params)
      if (signal.aborted||version!==loadVersion) return
      const wasFollowing=nearLatest()
      const earlierPages=hasOlder
      let changed=!poll||scroll
      if (append) {
        for (const row of result.messages) rows.set(row.number,row)
        hasOlder=result.more
      } else if (poll&&!query) {
        const newest=result.messages.at(-1)?.number
        if (newest===undefined) {
          changed=changed||rows.size>0
          rows.clear()
          hasOlder=false
        } else {
          for (const id of rows.keys()) if (id<=newest-500) {rows.delete(id);changed=true}
          for (const row of result.messages) if(!sameMessage(rows.get(row.number),row)) {rows.set(row.number,row);changed=true}
          hasOlder=hasOlder||result.more
        }
      } else {
        rows=new Map(result.messages.map(row=>[row.number,row]))
        hasOlder=result.more
      }
      if (!query&&!append) {
        loadedLatest=result.messages.at(-1)?.number??0
        const channel=channels.find(row=>row.id===current)
        if(channel)channel.latest=Math.max(channel.latest,loadedLatest)
      }
      if(changed||earlierPages!==hasOlder) {
        draw({preserve:append||poll&&!wasFollowing,scroll:scroll||poll&&wasFollowing&&!query})
      } else updateLatestPosition()
      if (!poll&&query) notify(`${rows.size} matching messages loaded.`,false,"search")
      if (!query&&status.dataset.source==="search") notify("")
    } catch (issue) {
      if (!signal.aborted) notify(issue.message||"Could not load the channel.",true)
    }
  }
  async function pollChannels() {
    try {
      const list=await request(app,"/channels")
      if (!signal.aborted) {channels=list;channelButtons()}
    } catch {}
  }

  try {
    channels=await request(app,"/channels")
    if(signal.aborted)return
    current=channels.find(channel=>channel.id===app.detail)?.id ?? channels[0]?.id
    if (!current) {emptyTitle.textContent="No channels available";return}
    if(app.canEdit){
      try {draftText=sessionStorage.getItem(draftKey(current))?.slice(0,2000)??""}catch{}
      textbox.value=draftText
    }
    const selected=channels.find(channel=>channel.id===current)
    channelTitle.textContent=selected.label
    purpose.textContent=selected.purpose
    purpose.hidden=!selected.purpose
    channelButtons()
    await load({scroll:true})
  } catch(issue) {
    if(!signal.aborted){emptyTitle.textContent="Could not load chat";notify(issue.message,true)}
    return
  }

  search.addEventListener("input",()=>{
    clearTimeout(searchTimer)
    searchTimer=setTimeout(()=>{query=search.value.trim();highlighted=undefined;void load({scroll:!query})},250)
  })
  search.addEventListener("keydown",event=>{
    if(event.key==="Escape"&&searchToggle.getBoundingClientRect().width&&searchToggle.getAttribute("aria-expanded")==="true") {
      event.preventDefault()
      searchToggle.click()
    }
  })
  thread.addEventListener("scroll",updateLatestPosition,{passive:true})
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)updateLatestPosition()},{signal})
  textbox.addEventListener("input",()=>{if(!editNumber)saveDraft(textbox.value)})
  composer.addEventListener("submit",async event=>{
    event.preventDefault()
    if (busy) return
    const text=textbox.value.trim()
    if(!text)return
    busy=true
    send.disabled=true
    const number=editNumber
    try {
      await request(app,"/channels/"+current+"/messages"+(number?"/"+number:""),number?"PATCH":"POST",number?{text}:{text,replyTo})
      if(!number&&textbox.value.trim()===text)saveDraft("")
      setReply(null)
      clearComposer()
      const fromSearch=Boolean(query)
      clearTimeout(searchTimer)
      query=search.value=""
      if(!number||fromSearch)highlighted=undefined
      if(number&&!fromSearch) {
        reflectMessage(number,{body:text,edited_at:new Date().toISOString()})
        draw({preserve:true})
      }
      await load({poll:!fromSearch,scroll:!number||fromSearch})
      notify(number?"Edit saved.":"Message sent.")
    } catch (issue) {notify(issue.message,true)}
    finally {busy=false;send.disabled=false}
  })
  textbox.addEventListener("keydown",event=>{
    if (event.code==="Enter"&&(event.ctrlKey||event.metaKey)&&!event.isComposing) {
      event.preventDefault()
      if(!send.disabled) composer.requestSubmit(send)
    }
  })
  let activePoll=false
  const timer=setInterval(async ()=>{
    if(document.hidden||query||busy||activePoll||navigating||older.disabled)return
    activePoll=true
    try {await load({poll:true})}
    finally {activePoll=false}
  },4000)
  const listTimer=setInterval(()=>{if(!document.hidden)void pollChannels()},24000)
  signal.addEventListener("abort",()=>{clearTimeout(searchTimer);clearInterval(timer);clearInterval(listTimer)},{once:true})
}
