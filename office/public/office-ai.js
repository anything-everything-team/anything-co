import { node } from "./comms-ui.js"
import { download, htmlEscape } from "./editor-ui.js"
import { contextPicker } from "./ai-context.js"

const maxChars = 12000
const starters = [
  ["Draft a message", "mail", "Write a warm, concise message to the team about "],
  ["Summarize", "description", "Summarize the main ideas in five bullets, then list any decisions and open questions."],
  ["Plan my week", "calendar_month", "Make a practical plan for my open tasks. Prioritize deadlines and call out anything I should clarify.", "mine"],
  ["Rewrite", "history", "Rewrite the following text for clarity and a friendly, professional tone. Keep all names, dates and facts intact."]
]

const mark = () => node("span",{class:"office-icon ai-mark","aria-hidden":"true"})
const glyph = name => node("span",{class:"office-icon","aria-hidden":"true",text:name})
const action = (text,onclick,style="") => node("button",{type:"button",class:style,text,onclick})
const external = (text,href) => node("a",{href,target:"_blank",rel:"noopener noreferrer"},text,glyph("arrow_outward"))

// A small presentation-only subset of Markdown. Even links and images are inert.
function renderReply(text) {
  const body = node("div",{class:"ai-text"})
  let code
  for(const line of text.split(/\r?\n/)){
    if(line.startsWith("```")){
      if(code)code = null
      else { code = node("pre"); body.append(code) }
      continue
    }
    if(code){ code.append(line + "\n"); continue }
    const heading = /^#{1,6}\s+/.test(line)
    const paragraph = node(heading ? "h3" : "p")
    const value = line.replace(/^#{1,6}\s+/,"").replace(/^(\s*)[-*] /,"$1• ")
    for(const part of value.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)){
      if(part.startsWith("**") && part.endsWith("**") && part.length > 4) paragraph.append(node("strong",{text:part.slice(2,-2)}))
      else if(part.startsWith("`") && part.endsWith("`") && part.length > 2) paragraph.append(node("code",{text:part.slice(1,-1)}))
      else paragraph.append(part)
    }
    body.append(paragraph)
  }
  return body
}

// Keep complete pairs only so each request starts and ends on a user turn.
function recentMessages(history,content) {
  const messages = [{role:"user",content}]
  let length = content.length
  for(let index=history.length-2; index>=0 && messages.length<11; index-=2){
    const [question,answer] = history.slice(index,index+2)
    length += question.content.length + answer.content.length
    if(length>maxChars)break
    messages.unshift(question,answer)
  }
  return messages
}

async function aiRequest(signal,messages,provider) {
  const options = {signal,cache:"no-store"}
  if(messages)Object.assign(options,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({messages,provider})})
  const response = await fetch("/api/ai",options)
  const result = await response.json().catch(()=>null)
  if(!response.ok || !result)throw Object.assign(
    new Error(result?.error || "Anything AI couldn’t connect. Try again shortly."), {status:response.status}
  )
  return result
}

function saveOutput(app,host,kind,content) {
  const doc = kind==="docs"
  const noun = doc ? "document" : "task"
  const sheet = node("dialog",{class:"ai-sheet","aria-label":"New "+noun})
  const title = node("input",{maxLength:120,required:true,placeholder:"Add a title",value:content.split("\n")[0].replace(/^[#* -]+/,"").slice(0,80)})
  const text = node("textarea",{rows:8,required:true,value:content})
  const state = node("p",{role:"status"})
  const save = node("button",{type:"submit",class:"primary",text:"Create "+noun})
  const cancel = action("Cancel",()=>sheet.close())
  const form = node("form",{},node("h2",{text:"New "+noun}),
    node("p",{text:app.demo ? "This saves a copy in the demo on this browser." : "Everyone in "+app.space.name+" can see the new "+noun+"."}),
    node("label",{},"Title",title),node("label",{},doc ? "Document text" : "Description",text),state,
    node("div",{class:"ai-buttons"},cancel,save))
  sheet.append(form)
  sheet.oncancel = event => { if(save.disabled)event.preventDefault() }
  sheet.onclose = () => sheet.remove()
  form.onsubmit = async event => {
    event.preventDefault()
    if(save.disabled)return
    const value = text.value.trim()
    if(!title.value.trim() || !value){ state.textContent="Enter a title and text."; return }
    if(!doc && value.length>3500){ state.textContent="Shorten the task description to 3,500 characters."; return }
    const data = doc ? {html:"<p>"+htmlEscape(value).replaceAll("\n","<br>")+"</p>"} :
      {description:value,stage:"To do",priority:"Normal",assigneeId:"",dueDate:"",projectId:"",checklist:[]}
    if(doc && new TextEncoder().encode(JSON.stringify(data)).length>110000){ state.textContent="Shorten this document before saving."; return }
    save.disabled = cancel.disabled = true
    state.textContent = "Saving…"
    try {
      const item = await app.create(kind,title.value.trim(),data)
      if(!sheet.isConnected)return
      sheet.close()
      const notice = node("div",{class:"ai-saved",role:"status"},"Created “"+item.title+"”. ",
        node("a",{href:app.link(kind,item.id),target:"_blank",rel:"noopener",text:"Open "+noun}))
      host.append(notice)
      notice.scrollIntoView({block:"nearest"})
    } catch(error){state.textContent=error.message}
    finally{save.disabled = cancel.disabled = false}
  }
  host.append(sheet)
  sheet.showModal()
  title.select()
}

export function openAI(app,options){
  if(app.controller.signal.aborted)return
  const dialog = node("dialog",{class:"ai-dialog","aria-label":"Anything AI"})
  const session = new AbortController()
  const close = () => { session.abort(); dialog.close(); dialog.remove() }
  app.controller.signal.addEventListener("abort",close,{once:true,signal:session.signal})
  dialog.addEventListener("close",close,{once:true})
  document.body.append(dialog)
  dialog.showModal()
  assistant(dialog,app,session.signal,{...options,close})
}

export function mountAI(root,app){
  assistant(root,app,app.controller.signal,{})
}

function assistant(root,app,signal,options) {
  const shell = node("div",{class:"ai-office"})
  const heading = node(options.close?"h2":"h1",{},mark(),"Anything AI")
  const reset = action("New chat",clear)
  reset.hidden = true
  const links = node("div",{class:"ai-buttons"},external("Open AI app","https://ai.anything-co.workers.dev/"),reset)
  if(options.close)links.append(action("Close",options.close))
  const header = node("header",{class:"ai-header"},heading,links)
  const welcome = node("div",{class:"ai-welcome"},node("div",{class:"ai-emblem"},mark()),
    node("h2",{text:"What are you working on?"}),
    node("p",{text:"Ask a question or add text from your workspace."}))
  const startersRow = node("div",{class:"ai-starters"})
  const log = node("div",{class:"ai-log",role:"log","aria-label":"Conversation",tabIndex:0})
  const form = node("form",{class:"ai-composer"})
  const prompt = node("textarea",{rows:2,"aria-label":"Message Anything AI",placeholder:"Ask anything, draft a reply or paste your notes…"})
  const attach = action("Add workspace text",()=>pick())
  attach.prepend(glyph("add"))
  const send = node("button",{type:"submit",class:"primary",disabled:true},"Send",glyph("arrow_forward"))
  const stop = action("Stop",()=>pending?.abort(),"danger")
  const meter = node("small")
  const privacy = node("p",{class:"ai-privacy"})
  const progress = node("div",{class:"ai-progress",role:"status"})
  const state = node("p",{role:"status",class:"ai-status"})
  const retry = action("Retry connection",connect)
  retry.hidden = true
  const freebuff = action("Copy prompt & open Freebuff",handoff,"ai-handoff")
  freebuff.append(glyph("arrow_outward"))
  freebuff.title = "Copy only the text in the box, then paste it into Freebuff Chat yourself."
  const pick = contextPicker(app,shell,signal,appendContext)
  const footer = node("div",{class:"ai-foot"},privacy,freebuff)
  form.append(prompt,node("div",{class:"ai-tools"},attach,meter,send,stop))
  shell.append(header,welcome,log,progress,form,footer,state,retry,startersRow)
  root.append(shell)
  const history = []
  let pending, provider
  for(const [label,icon,prefix,source] of starters){
    const button = action(label,()=>{
      const text = prompt.value.trim()
      prompt.value = [prefix,text].filter(Boolean).join("\n\n")
      resize()
      if(source)pick(source)
      else prompt.focus()
    })
    button.prepend(glyph(icon))
    startersRow.append(button)
  }

  function appendContext(value){
    prompt.value = [prompt.value.trim(),value].filter(Boolean).join("\n\n")
    resize()
    prompt.focus()
    prompt.setSelectionRange(0,0)
    prompt.scrollTop=0
  }

  function resize(){
    prompt.rows = shell.classList.contains("ai-active") ? 1 : 2
    prompt.style.height = "auto"
    prompt.style.height = prompt.scrollHeight+"px"
    update()
  }

  function update(){
    const content = prompt.value.trim()
    const used = content.length
    const over = used > maxChars
    const busy = Boolean(pending)
    const ready = provider?.available
    prompt.readOnly = busy
    send.disabled = !used || over || !ready
    send.hidden = busy
    stop.hidden = !busy
    freebuff.disabled = !used || busy
    attach.disabled = busy
    reset.hidden = !history.length || busy
    meter.textContent = over ? "Trim "+(used-maxChars).toLocaleString()+" characters" :
      used>9000 ? used.toLocaleString()+" / 12,000" : ""
    meter.classList.toggle("ai-error",over)
    startersRow.hidden = Boolean(history.length || busy || options.close)
    welcome.hidden = startersRow.hidden
    shell.classList.toggle("ai-active",Boolean(history.length || busy))
    const previous = (recentMessages(history,content).length-1)/2
    const turns = previous ? " and "+previous+" prior exchange"+(previous===1?"":"s") : ""
    privacy.textContent = ready ? "Send shares this text"+turns+" with "+provider.provider+". Verify replies. This chat clears when you leave." :
      provider ? "Direct replies are unavailable. You can still copy your prompt for Freebuff." : "Checking the AI connection…"
    privacy.title = provider?.model || ""
  }

  function status(message="",error=false){
    state.textContent = message
    state.classList.toggle("ai-error",error)
  }

  function clear(){
    if(!confirm("Clear this chat and start over? Saved workspace items will stay."))return
    history.length=0
    log.replaceChildren()
    prompt.value=""
    status()
    resize()
    prompt.focus()
  }

  async function connect(){
    retry.hidden = true
    provider = null
    status()
    update()
    try {
      provider=await aiRequest(signal)
    } catch(error){
      if(signal.aborted)return
      provider={available:false}
      status(error.message,true)
    }
    retry.hidden=Boolean(provider.available)
    update()
  }

  async function handoff(){
    // No prompt, workspace ID or chat content is included in the URL.
    const value = prompt.value.trim()
    if(!value)return
    try {
      await navigator.clipboard.writeText(value)
      status("Prompt copied. Paste it into Freebuff Chat when you’re ready.")
    } catch {
      prompt.focus()
      prompt.select()
      status("Copy the selected text and paste it into Freebuff Chat.",true)
    }
    if(signal.aborted)return
    const chat = external("Open Freebuff Chat","https://freebuff.com/chat")
    state.append(" ",chat)
    chat.click()
  }

  function responseCard(text){
    const card = node("article",{class:"ai-answer"})
    const copy = action("Copy",async()=>{
      try {await navigator.clipboard.writeText(text);status("Reply copied.")}
      catch {window.prompt("Copy this reply",text)}
    })
    const tools = node("div",{class:"ai-buttons"},copy,
      action("Download",()=>download("Anything AI.txt",text,"text/plain;charset=utf-8")))
    if(app.canEdit){
      tools.append(action("Save as Doc",()=>saveOutput(app,card,"docs",text)),
        action("Create task",()=>saveOutput(app,card,"task",text)))
      if(options.append)tools.append(action(options.appendLabel,()=>{
        try {options.append(text);options.close()}
        catch(error){status(error.message,true)}
      },"primary"))
    }
    card.append(node("strong",{},mark(),"Anything AI"),renderReply(text),tools)
    return card
  }

  form.onsubmit = async event => {
    event.preventDefault()
    if(send.disabled || pending)return
    const content = prompt.value.trim()
    const messages = recentMessages(history,content)
    pending = new AbortController()
    const abort = () => pending?.abort()
    signal.addEventListener("abort",abort,{once:true})
    const question = node("article",{class:"ai-question"},node("strong",{text:"You"}),node("p",{text:content}))
    log.append(question)
    prompt.value=""
    progress.textContent="Writing a reply…"
    status()
    resize()
    log.scrollTop=log.scrollHeight
    try {
      const {reply}=await aiRequest(pending.signal,messages,provider.provider)
      if(!reply?.trim())throw new Error("The service returned an empty reply. Try sending again.")
      if(pending.signal.aborted)throw new DOMException("Canceled","AbortError")
      const card = responseCard(reply)
      history.push({role:"user",content},{role:"assistant",content:reply})
      log.append(card)
      prompt.placeholder="Ask a follow-up…"
      log.scrollTop=card.offsetTop-8
    } catch(error) {
      question.remove()
      prompt.value=content
      if(error.status===409){
        provider={available:false}
        retry.hidden=false
      }
      status(pending.signal.aborted ? "Stopped. You can edit your prompt and resend." : error.message,!pending.signal.aborted)
    } finally {
      signal.removeEventListener("abort",abort)
      pending=null
      progress.textContent=""
      if(!signal.aborted){
        resize()
        if(!window.matchMedia("(pointer: coarse)").matches)prompt.focus({preventScroll:true})
      }
    }
  }
  prompt.oninput=resize
  prompt.onkeydown=event=>{
    if(event.key==="Enter" && !event.shiftKey && !event.isComposing && !window.matchMedia("(pointer: coarse)").matches){
      event.preventDefault()
      form.requestSubmit()
    }
  }
  prompt.value=options.prompt || ""
  if(options.text)appendContext(options.text)
  else resize()
  if(options.source)pick(options.source)
  connect()
}
