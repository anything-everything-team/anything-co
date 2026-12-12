import {node,control} from "./comms-ui.js"

const maxActions=20
const maxActionLength=160
const initial={notes:"",actions:[],revision:0,updatedAt:null}
const draftStore=new WeakMap()

function transport(app,meeting){
  if(!app.demo){
    const path="/comms/meetings/"+encodeURIComponent(meeting.id)+"/notes"
    return {
      load:()=>app.request(path),
      save:value=>app.request(path,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(value)})
    }
  }
  const key="ac-office-meeting-notes:v1:"+app.space.id+":"+meeting.id
  const load=()=>JSON.parse(localStorage.getItem(key)??"null")??initial
  function save(value){
    const current=load()
    if(current.revision!==value.revision)throw Object.assign(new Error("The saved notes changed. Load the latest version before saving again."),{status:409})
    const record={...value,revision:value.revision+1,updatedAt:Date.now()}
    localStorage.setItem(key,JSON.stringify(record))
    return record
  }
  return {load,save:value=>navigator.locks?navigator.locks.request(key,()=>save(value)):save(value)}
}

export function readMeetingNotes(app,meeting){
  return transport(app,meeting).load()
}

export function notesText(meeting,record){
  return [meeting.title,meeting.agenda,record.notes,...record.actions.map(action=>
    (action.done?"Done — ":"Open — ")+action.text)].filter(Boolean).join("\n")
}

export function meetingNotes(app,meeting){
  const signal=app.controller.signal
  const service=transport(app,meeting)
  const section=node("section",{class:"comm-card meeting-notes","aria-label":"Meeting notes"})
  const status=node("p",{class:"meeting-notes-message",role:"status"})
  const body=node("div",{class:"meeting-notes-body"})
  const reload=control("Load latest notes",()=>load(true),{hidden:true})
  const state=node("p",{class:"meeting-notes-state"})
  const footer=node("div",{class:"meeting-notes-footer"},reload,status)
  const ask=control("Ask AI",async()=>{
    const {openAI}=await import("./office-ai.js")
    if(!section.isConnected)return
    openAI(app,{
      prompt:"Write a short meeting recap with decisions, unanswered questions and next steps. Include owners only when named.",
      text:notesText(meeting,editor?makeDraft():saved),
      appendLabel:"Append to notes",
      append:value=>{
        const next=[editor.value,value].filter(Boolean).join("\n\n")
        if(next.length>editor.maxLength)throw new Error("These notes would exceed 8,000 characters. Copy the part you need instead.")
        editor.value=next
        refresh()
        feedback("Added to your draft. Save notes to keep the changes.")
      }
    })
  },{class:"comm-button ai-trigger",hidden:true})
  ask.prepend(node("span",{class:"office-icon ai-mark","aria-hidden":"true"}))
  section.append(node("header",{class:"meeting-notes-header"},node("div",{},node("h2",{text:"Meeting notes"}),
    node("p",{class:"comm-muted",text:app.demo?"Saved in this browser.":"Shared with this workspace."})),node("div",{class:"row"},state,ask)),body,footer)

  if(!draftStore.has(app))draftStore.set(app,new Map())
  const drafts=draftStore.get(app)
  let saved,draftRevision,editor,actionEntry,actionList,add,saveButton,fields,actionTotal
  let loaded=false,saving=false,stale=false,actions=[]

  function feedback(message,problem=false){
    status.textContent=message
    status.classList.toggle("comm-error",problem)
  }

  function makeDraft(){
    return {notes:editor.value,actions,entry:actionEntry.value,revision:draftRevision}
  }

  function hasChanges(){
    return Boolean(editor&&(editor.value!==saved.notes||actionEntry.value.trim()||
      JSON.stringify(actions)!==JSON.stringify(saved.actions)))
  }

  function refresh(){
    const changed=hasChanges()
    state.textContent=stale?"Newer version available":changed?"Unsaved changes":saved?.updatedAt?"Saved":""
    state.dataset.state=stale||changed?"draft":"saved"
    reload.hidden=!stale&&loaded
    ask.hidden=!loaded
    ask.disabled=saving
    if(!editor)return
    actionTotal.textContent=actions.length?`${actions.filter(action=>action.done).length} of ${actions.length} complete`:""
    fields.disabled=saving
    add.disabled=saving||actions.length>=maxActions||!actionEntry.value.trim()
    actionEntry.readOnly=actions.length>=maxActions
    actionEntry.placeholder=actions.length>=maxActions?"Action item limit reached":"Add an action item"
    saveButton.disabled=saving||stale||!changed
    saveButton.textContent=saving?"Saving…":"Save notes"
    if(changed)drafts.set(meeting.id,structuredClone(makeDraft()))
    else drafts.delete(meeting.id)
  }

  function drawReadOnly(record){
    const reader=node("div",{class:"meeting-notes-reader"})
    reader.append(node("div",{},node("h3",{text:"Notes"}),node("p",{
      class:record.notes?"meeting-notes-text":"comm-muted",text:record.notes||"No notes yet."
    })))
    const checklist=node("section",{},node("h3",{text:"Action items"}))
    if(record.actions.length){
      const list=node("ul",{class:"meeting-notes-list"})
      for(const action of record.actions)list.append(node("li",{class:"meeting-notes-read-item","data-done":action.done},
        node("span",{class:"meeting-notes-read-state",text:action.done?"Done":"Open"}),node("span",{text:action.text})))
      checklist.append(list)
    }else checklist.append(node("p",{class:"comm-muted",text:"No action items yet."}))
    reader.append(checklist)
    body.replaceChildren(reader)
  }

  function drawActions(){
    actionList.replaceChildren()
    for(const [index,item] of actions.entries()){
      const done=node("input",{type:"checkbox",checked:item.done,"aria-label":"Complete action item "+(index+1)})
      const title=node("input",{type:"text",value:item.text,maxLength:maxActionLength,required:true,"aria-label":"Action item "+(index+1)})
      const remove=control("Remove item",()=>{
        actions.splice(index,1)
        drawActions()
        refresh()
        const next=actionList.querySelectorAll('input[type="text"]')[index]??actionEntry
        next.focus()
      },{"aria-label":"Remove action item "+(index+1),class:"comm-button meeting-notes-remove"})
      const row=node("li",{class:"meeting-notes-action","data-done":item.done},done,title,remove)
      done.onchange=()=>{item.done=done.checked;row.dataset.done=String(item.done);refresh()}
      title.oninput=()=>{item.text=title.value;refresh()}
      actionList.append(row)
    }
  }

  function addAction(){
    const value=actionEntry.value.trim()
    if(!value||actions.length>=maxActions)return
    actions.push({id:crypto.randomUUID(),text:value,done:false})
    actionEntry.value=""
    drawActions()
    refresh()
    actionEntry.focus()
  }

  function drawEditor(record,draft){
    editor=node("textarea",{value:draft?.notes??record.notes,maxLength:8000,rows:6,placeholder:"Decisions, questions, and follow-ups"})
    actions=structuredClone(draft?.actions??record.actions)
    actionEntry=node("input",{type:"text",value:draft?.entry??"",maxLength:maxActionLength,"aria-label":"New action item"})
    add=node("button",{type:"button",class:"comm-button",text:"Add","aria-label":"Add action item"})
    add.onclick=addAction
    actionList=node("ul",{class:"meeting-notes-list"})
    actionTotal=node("p",{class:"comm-muted meeting-notes-count"})
    saveButton=node("button",{type:"submit",class:"comm-button comm-primary",text:"Save notes"})
    fields=node("fieldset",{class:"meeting-notes-fields"},
      node("label",{class:"meeting-notes-label"},"Notes",editor),
      node("div",{class:"meeting-notes-checklist"},node("div",{class:"meeting-notes-checklist-heading"},node("h3",{text:"Action items"}),actionTotal),
        actionList,node("div",{class:"meeting-notes-add"},actionEntry,add)))
    const form=node("form",{class:"meeting-notes-form"},fields,node("div",{class:"meeting-notes-actions"},saveButton))
    form.onsubmit=async event=>{
      event.preventDefault()
      if(saving||stale||!hasChanges())return
      if(actionEntry.value.trim())addAction()
      if(actions.some(action=>!action.text.trim())){feedback("Enter text for each action item.",true);return}
      const value={notes:editor.value,actions:actions.map(action=>({...action,text:action.text.trim()})),revision:saved.revision}
      saving=true
      feedback("")
      refresh()
      try{
        const result=await service.save(value)
        if(signal.aborted||!section.isConnected)return
        saved=result
        draftRevision=result.revision
        actions=structuredClone(saved.actions)
        drawActions()
        feedback("Meeting notes saved.")
      }catch(error){
        if(signal.aborted)return
        stale=error.status===409
        feedback(error.message||"Meeting notes could not be saved.",true)
      }finally{
        saving=false
        if(!signal.aborted&&section.isConnected)refresh()
      }
    }
    editor.oninput=refresh
    actionEntry.oninput=refresh
    actionEntry.onkeydown=event=>{
      if(event.key!=="Enter"||event.isComposing)return
      event.preventDefault()
      addAction()
    }
    drawActions()
    body.replaceChildren(form)
  }

  async function load(replaceDraft=false){
    if(replaceDraft&&hasChanges()&&!confirm("Load the latest notes and discard this unsaved draft?"))return
    feedback("Loading notes…")
    try{
      const record=await service.load()
      if(signal.aborted)return
      const draft=replaceDraft?null:drafts.get(meeting.id)
      saved=record
      draftRevision=draft?.revision??record.revision
      stale=Boolean(draft&&draft.revision!==record.revision)
      loaded=true
      if(app.canEdit)drawEditor(record,draft)
      else drawReadOnly(record)
      refresh()
      feedback(stale?"The saved notes changed. Your draft is still here.":"",stale)
    }catch(error){
      if(signal.aborted)return
      feedback(error.message||"Meeting notes could not be loaded.",true)
      reload.hidden=false
    }
  }

  void load()
  return section
}
