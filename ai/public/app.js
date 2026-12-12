import { action, icon, el, tools, format } from "./ui.js"
const $ = id => document.getElementById(id)
const input=$("input"),main=document.querySelector("main"),modal=$("modal"),body=$("content")
const narrow=matchMedia("(max-width:910px)")
const key="anything.ai.chats.v1"
const read=(key,otherwise)=>{try{return JSON.parse(localStorage.getItem(key))??otherwise}catch{return otherwise}}
const write=(key,data)=>{try{localStorage.setItem(key,JSON.stringify(data));return true}catch{return false}}
let chats=read(key,[]),thread,fresh,controller,tool,tone,provider,noticeTimer,pendingMessage
const clean=()=>({id:crypto.randomUUID(),messages:[],title:"New chat"})
const shorten=(s,n=48)=>s.length>n?s.slice(0,n-1)+"…":s
const mark=()=>Object.assign(el("img"),{src:"/mark.svg",alt:""})
const para=text=>el("p",text)
const option=(...args)=>body.append(action(...args))
const error=message=>{$("error").textContent=message;$("error").hidden=!message}
function tell(text){
  const toast=$("toast")
  clearTimeout(noticeTimer);toast.textContent=text;toast.hidden=false
  noticeTimer=setTimeout(()=>toast.hidden=true,3300)
}
function show(title,...items){
  $("heading").textContent=title
  body.replaceChildren(...items)
  if(!modal.open)modal.showModal()
  modal.scrollTop=0
}
const close=()=>modal.close()
function link(label,href,description=""){
  const a=el("a","","option")
  a.href=href;a.rel="noopener noreferrer";a.target="_blank"
  const text=el("span",label)
  if(description)text.append(el("small",description))
  a.append(icon("external"),text)
  body.append(a)
}
async function copy(text){
  try{await navigator.clipboard.writeText(text);tell("Copied to clipboard")}
  catch{
    const box=Object.assign(el("textarea"),{readOnly:true,value:text})
    show("Copy text",box);box.select()
  }
}
function download(text,name,extension="md"){
  const a=el("a")
  a.href=URL.createObjectURL(new Blob([text],{type:"text/plain;charset=utf-8"}))
  a.download=name+"."+extension;a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
function setTheme(dark){
  document.documentElement.dataset.theme=dark?"dark":"light"
  $("theme").replaceChildren(icon(dark?"sun":"moon"))
  write("anything.ai.dark",dark)
}
function sidebar(visible){
  document.body.classList.toggle("folded",!visible&&!narrow.matches)
  document.body.classList.toggle("expanded",visible&&narrow.matches)
  $("overlay").hidden=!(visible&&narrow.matches)
  main.inert=visible&&narrow.matches
  if(visible&&narrow.matches)$("closeNav").focus()
}
function hideMobile(){if(narrow.matches)sidebar(false)}
function privacy(){
  $("privacy").textContent=(fresh?"Temporary chat":"Saved on this device")+" · "+(provider?.available?provider.provider+" · ":"")+"Check important answers."
  $("temporary").setAttribute("aria-pressed",String(fresh))
  $("temporary").title=fresh?"Return to saved chats":"Start a temporary chat"
}
function providerInfo(){
  show("About Anything AI",
    para("Replies come from "+(provider?.available?provider.model+" via "+provider.provider:"the service shown in the header once connected")+". When you send, the provider receives your message, any selected tool instructions, and up to five recent turns from this chat."),
    para("Text files are inserted into your draft for review. This app has no automatic access to Office or the web. Review replies before using them."),
    para("Regular chats and bookmarks are saved in this browser. Temporary chats skip that history. Anyone using this browser profile can see saved chats. The service keeps an aggregate usage counter and applies rate limits."),
    para("Freebuff Chat opens separately. You decide what to copy and paste there."))
  if(provider?.provider==="Cloudflare Workers AI")link("Cloudflare data policy","https://developers.cloudflare.com/workers-ai/platform/data-usage/")
  else if(provider?.provider==="Codebuff SDK")link("Codebuff privacy policy","https://www.codebuff.com/privacy-policy")
  link("Open Freebuff Chat","https://freebuff.com/chat")
}
async function loadProvider(){
  try{
    const result=await fetch("/api/ai",{cache:"no-store"})
    if(!result.ok)throw Error()
    provider=await result.json()
  }catch{provider=null}
  $("provider").classList.toggle("offline",!provider?.available)
  $("model").textContent=provider?.available?provider.model:"AI unavailable"
  $("provider").title=provider?.provider||"AI unavailable"
  $("provider").setAttribute("aria-label",$("model").textContent+" · "+$("provider").title+" · Provider details")
  privacy()
}
function persist(){
  if(fresh)return
  chats=[thread,...chats.filter(item=>item.id!==thread.id)]
  if(!write(key,chats))tell("Browser storage full. Export the chat to keep a copy.")
  recent()
}
function recent(){
  const list=$("recent")
  list.replaceChildren()
  if(!chats.length)list.append(para("Your chats will appear here."))
  for(const chat of chats){
    const row=el("div","","row"+(chat===thread?" current":""))
    const label=el("button",chat.title)
    label.onclick=()=>openChat(chat)
    label.title=chat.title
    row.append(label,action("Chat options","dots",()=>options(chat),"","icon"))
    list.append(row)
  }
}
function openChat(chat=clean(),temporary=false){
  close();hideMobile();controller?.abort();controller=null;pendingMessage=null;thread=chat;fresh=temporary
  input.value="";error("");selectTool();recent();privacy();draw()
}
function options(chat){
  show("Chat options")
  const name=Object.assign(el("input"),{value:chat.title,maxLength:80})
  name.setAttribute("aria-label","Chat name")
  body.append(name)
  option("Rename","edit",()=>{
    if(!name.value.trim())return name.focus()
    chat.title=name.value.trim()
    if(!write(key,chats))tell("Could not save the new title.")
    recent();close()
  })
  option("Download chat","download",()=>{download(chat.messages.map(m=>"## "+(m.role==="user"?"You":"Anything AI")+"\n\n"+m.content).join("\n\n"),"anything-ai");close()})
  option("Delete chat","trash",()=>{
    show("Delete this chat?",para("This removes the chat and its saved answers from this browser."))
    option("Delete chat","trash",()=>{
      chats=chats.filter(c=>c!==chat);write(key,chats)
      if(thread===chat)openChat()
      else{recent();close()}
    },"","option danger")
  },"","option danger")
}
function search(){
  const query=Object.assign(el("input"),{placeholder:"Find a chat by name or message…",type:"search"})
  query.setAttribute("aria-label","Search chats")
  const results=el("div")
  show("Search chats",query,results)
  query.oninput=()=>{
    const term=query.value.trim().toLowerCase()
    const found=chats.filter(c=>c.title.toLowerCase().includes(term)||c.messages.some(m=>m.content.toLowerCase().includes(term)))
    results.replaceChildren()
    if(!found.length)results.append(para(chats.length?"No matching chats.":"Start a regular chat to see it here."))
    for(const chat of found){
      const row=el("div","","row")
      row.append(action(chat.title,"",()=>openChat(chat)),action("Chat options","dots",()=>options(chat),"","icon"))
      results.append(row)
    }
  }
  query.oninput();query.focus()
}
function saved(){
  show("Saved answers")
  for(const chat of chats)for(const msg of chat.messages.filter(m=>m.saved)){
    option(chat.title,"bookmark",()=>{
      openChat(chat)
      const bubble=$("messages").children[chat.messages.indexOf(msg)]
      bubble.scrollIntoView({block:"center"})
    },shorten(msg.content,170))
  }
  if(!body.childElementCount)body.append(para("Use the bookmark under an answer in a regular chat to save it here."))
}
function settings(){
  show("Settings")
  option("How your data is used","ghost",providerInfo)
  option("Switch color theme","sun",()=>{$("theme").click();close()})
  option("Export all chats","download",()=>{download(JSON.stringify(chats,null,2),"anything-ai-backup","json");close()})
  option("Clear saved chats","trash",()=>{
    show("Clear all saved chats?",para("All regular chats and bookmarked answers will be removed from this browser. This cannot be undone."))
    option("Clear all","trash",()=>{
      if(!write(key,[])){close();tell("Could not clear browser storage.");return}
      chats=[];openChat();tell("Saved chats cleared")
    },"","option danger")
  },"","option danger")
}
function adjust(){
  input.style.height="0"
  input.style.height=Math.max(main.classList.contains("active")?34:58,input.scrollHeight)+"px"
  const used=promptText().length
  $("count").textContent=used>=9500?used.toLocaleString()+" / 12,000":""
}
function promptText(){
  const text=input.value.trim()
  if(!tool)return text
  const formats={
    "One paragraph":"Output exactly one paragraph, without a list or headings.",
    "Bullet points":"Return the summary only as concise bullet points.",
    "Action items":"Only list the action items in the source, or say there are none."
  }
  const style=tone?(formats[tone]||"Use this option: "+tone+"."):""
  return [tool.instruction,style].filter(Boolean).join(" ")+"\n\n"+text
}
function selectTool(next,style=null){
  tool=next;tone=style
  input.placeholder=tool?.hint||(thread.messages.length?"Ask a follow-up…":"Ask anything, or paste text to get started…")
  $("mode").hidden=!tool
  $("details").hidden=!tool
  $("suggestions").hidden=!!tool||!!thread.messages.length
  if(tool){
    $("mode").replaceChildren(action(tool.name,"x",()=>{selectTool();input.focus()}))
    if(tone)$("mode").append(action(tone,"x",()=>{selectTool(tool);input.focus()}))
    $("details").replaceChildren(el("span",tone?tool.description:"Optional style"))
    if(!tone)for(const s of tool.styles)$("details").append(action(s,"",()=>{selectTool(tool,s);input.focus()}))
  }
  adjust()
}
function choose(t){
  close();hideMobile();selectTool(t);input.focus()
}
function handoff(){
  const text=input.value.trim()?promptText():thread.messages.at(-1)?.content||""
  show("Continue in Freebuff",para("Copy the text below, open Freebuff Chat, then paste it there. No chat data is sent automatically."))
  if(text){
    const box=Object.assign(el("textarea"),{value:text})
    box.setAttribute("aria-label","Text to copy")
    body.append(box)
    option("Copy text","copy",async()=>{await copy(box.value);if(body.contains(box))body.firstChild.textContent="You can paste the copied text into Freebuff Chat."})
  }
  link("Open Freebuff Chat","https://freebuff.com/chat")
}
function library(){
  show("Tools")
  for(const t of tools){
    option(t.name,t.icon,()=>choose(t),t.description)
    body.lastChild.style.setProperty("--color",t.color)
  }
  body.append(el("h3","Connected tools"))
  option("Continue in Freebuff","external",handoff,"Review and copy text into a separate Freebuff chat.")
  link("Text Desk","https://textdesk.anything-co.workers.dev/#redact","Clean a transcript, mask sensitive text, or build a prompt.")
  link("Anything Co Office","https://office.anything-co.workers.dev/","Use AI with your Office documents and meeting notes.")
}
function button(name,glyph,fn){
  return action(name,glyph,fn,"","icon")
}
function draw(){
  const active=thread.messages.length>0||!!controller
  main.classList.toggle("active",active)
  $("welcome").hidden=active
  $("conversation").hidden=!active
  $("suggestions").hidden=active||!!tool
  $("messages").replaceChildren()
  input.placeholder=tool?.hint||(active?"Ask a follow-up…":"Ask anything, or paste text to get started…")
  const visible=pendingMessage||thread.messages
  for(const [index,msg] of visible.entries()){
    const item=el("article","","bubble")
    const actions=el("div","","actions")
    actions.append(button("Copy","copy",()=>copy(msg.content)))
    if(msg.role==="user"){
      actions.classList.add("user")
      item.append(el("div",msg.content,"question"))
      actions.append(button("Reuse prompt","edit",()=>{selectTool();input.value=msg.content;adjust();input.focus()}))
    }else{
      const head=el("div","","bubble-head")
      head.append(mark(),"Anything AI")
      item.append(head,format(msg.content))
      if(!fresh){
        const save=button(msg.saved?"Remove bookmark":"Save answer","bookmark",()=>{
          msg.saved=!msg.saved;persist();save.classList.toggle("saved",msg.saved)
          save.title=msg.saved?"Remove bookmark":"Save answer";save.setAttribute("aria-label",save.title)
          tell(msg.saved?"Answer saved":"Bookmark removed")
        })
        if(msg.saved)save.classList.add("saved")
        actions.append(save)
      }
      actions.append(button("Download answer","download",()=>download(msg.content,"anything-ai-answer")))
      if(index===thread.messages.length-1&&!controller)actions.append(button("Try again","refresh",()=>ask(thread.messages[index-1].content,true)))
    }
    item.append(actions)
    $("messages").append(item)
  }
  if(controller){
    const thinking=el("div","","bubble-head waiting")
    thinking.setAttribute("role","status");thinking.append(mark(),"Working on it…")
    $("messages").append(thinking)
  }
  const send=$("send")
  send.title=controller?"Stop":"Send message"
  send.setAttribute("aria-label",send.title)
  send.replaceChildren(icon(controller?"stop":"up"))
  adjust()
  const conversation=$("conversation")
  const last=$("messages").lastElementChild
  conversation.scrollTop=conversation.scrollHeight
  if(!controller&&last&&last.offsetHeight>conversation.clientHeight){
    conversation.scrollTop+=last.getBoundingClientRect().top-conversation.getBoundingClientRect().top
  }
}
function withHistory(messages,text){
  let total=text.length
  const turns=[{role:"user",content:text}]
  for(let i=messages.length-2;i>=0&&turns.length<11;i-=2){
    const pair=messages.slice(i,i+2).map(({role,content})=>({role,content}))
    total+=pair[0].content.length+pair[1].content.length
    if(total>12000)break
    turns.unshift(...pair)
  }
  return turns
}
async function ask(text,retry=false){
  if(controller){controller.abort();return}
  if(!text||(!retry&&!input.value.trim())){input.focus();return}
  if(text.length>12000)return error("Shorten this request to 12,000 characters, including tool instructions.")
  if(!provider?.available){await loadProvider();return error(provider?.available?"AI is ready. Check the provider below and send again.":"AI couldn’t connect. Please try again, or open Freebuff from Tools.")}
  const history=retry?thread.messages.slice(0,-2):thread.messages.slice()
  const message={role:"user",content:text}
  const draft=input.value, mode=tool, preference=tone
  pendingMessage=[...history,message]
  const current=controller=new AbortController()
  if(!retry){input.value="";selectTool()}
  error("");draw()
  const timeout=setTimeout(()=>current.abort("timeout"),70000)
  try{
    const res=await fetch("/api/ai",{method:"POST",signal:current.signal,headers:{"Content-Type":"application/json"},body:JSON.stringify({provider:provider.provider,messages:withHistory(history,text)})})
    const data=await res.json()
    if(res.status===409)await loadProvider()
    if(!res.ok||!data.reply)throw Error(data.error||"The model didn’t return an answer. Try again.")
    if(controller!==current)return
    thread.messages=[...pendingMessage,{role:"assistant",content:data.reply}]
    if(!history.length&&!retry)thread.title=shorten((mode?mode.name+" · ":"")+draft.trim().replace(/\s+/g," "))
    persist()
  }catch(e){
    if(controller!==current)return
    if(!retry&&!input.value.trim()){input.value=draft;selectTool(mode,preference)}
    const note=current.signal.reason==="timeout"?"That took too long. Try a shorter message.":"Stopped."
    error(current.signal.aborted?note:e.message||"Connection lost. Please retry.")
  }finally{
    clearTimeout(timeout)
    if(controller===current){controller=null;pendingMessage=null;draw()}
  }
}
async function insert(){
  const file=$("file").files[0]
  $("file").value=""
  if(!file)return
  try{
    if(file.size>48000||!(/\.(txt|md|csv|json|log|srt|vtt)$/i.test(file.name)))throw Error("Choose a short TXT, Markdown, CSV, JSON, log, SRT, or VTT file.")
    const text=await file.text()
    if(text.includes("\0")||!text.trim())throw Error("Choose a non-empty text file.")
    const result=(input.value.trim()?input.value.trim()+"\n\n":"")+text
    if(result.length>12000)throw Error("The draft and file exceed 12,000 characters. Insert a shorter excerpt.")
    input.value=result
    error("");adjust();input.focus();tell("File text inserted for review")
  }catch(e){error(e.message)}
}

document.querySelectorAll("[data-icon]").forEach(node=>node.prepend(icon(node.dataset.icon)))
for(const t of tools.slice(0,5)){
  const b=action(t.name,t.icon,()=>choose(t),"","quick")
  b.style.setProperty("--color",t.color)
  $("suggestions").append(b)
}
$("closeNav").onclick=$("overlay").onclick=()=>sidebar(false)
$("openNav").onclick=()=>sidebar(true)
narrow.onchange=()=>sidebar(!narrow.matches)
$("new").onclick=()=>{openChat();input.focus()}
$("search").onclick=$("manage").onclick=search
$("settings").onclick=settings
$("favorites").onclick=saved
$("temporary").onclick=()=>openChat(clean(),!fresh)
$("library").onclick=$("tools").onclick=library
$("provider").onclick=$("about").onclick=providerInfo
$("theme").onclick=()=>setTheme(document.documentElement.dataset.theme!=="dark")
$("attach").onclick=()=>$("file").click()
$("file").onchange=insert
$("close").onclick=close
modal.onclick=e=>{
  const rect=modal.getBoundingClientRect()
  if(e.target===modal&&(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom))close()
}
$("composer").onsubmit=e=>{e.preventDefault();ask(promptText())}
input.oninput=()=>{adjust();error("")}
input.onkeydown=e=>{
  if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing&&(!narrow.matches||e.metaKey||e.ctrlKey)){
    e.preventDefault();if(!controller)ask(promptText())
  }
}
document.querySelector("kbd").textContent=/Mac/.test(navigator.platform)?"⌘ K":"Ctrl K"
document.addEventListener("keydown",e=>{
  if(e.key==="Escape"&&!modal.open)hideMobile()
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();$("new").click()}
})
function route(){
  const preset=tools.find(t=>"#"+t.id===location.hash)
  if(preset){selectTool(preset);history.replaceState(null,"",location.pathname)}
}
window.onhashchange=route
setTheme(read("anything.ai.dark",matchMedia("(prefers-color-scheme:dark)").matches))
openChat()
route()
loadProvider()

