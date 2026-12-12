import { node, request } from "./comms-ui.js"
import { documentText } from "./editor-docs.js"
import { notesText, readMeetingNotes } from "./meeting-notes.js"
import { calendarOccurrences, eventDates } from "./team-recurrence.js"

// Only turn the chosen source into visible, editable text. No record IDs, hidden
// metadata, HTML, histories or unselected fields go into the AI request.
const day = (date = new Date()) => date.toLocaleDateString("en-CA")
const taskLines = tasks => tasks.map(({title,data}) => [
  title, data.stage, data.priority && data.priority + " priority", data.dueDate && "Due " + data.dueDate
].filter(Boolean).join(" · "))

const sources = {
  mine: ["My open tasks", async app => {
    const tasks = (await app.list("task")).filter(({data}) => data.assigneeId === app.person.id && data.stage !== "Done")
    return tasks.length ? "My open tasks as of " + day() + "\n" + taskLines(tasks).join("\n") : ""
  }],
  week: ["Next 7 days on the calendar", async app => {
    const now = new Date()
    const end = new Date(now)
    end.setDate(now.getDate()+7)
    return calendarOccurrences(await app.list("event"), now, end).map(({title,data}) => {
      const {start, end} = eventDates(data)
      return [title, data.allDay ? day(start) + " · All day" : start.toLocaleString() + " – " + end.toLocaleString()].join(" · ")
    }).join("\n")
  }],
  project: ["Project and its tasks", async app => {
    const projects = await app.list("project")
    return projects.map(({id,title,data}) => ({title, async read(){
      const tasks = (await app.list("task")).filter(task => task.data.projectId === id)
      return [title, data.description, data.status, data.dueDate && "Due " + data.dueDate, ...taskLines(tasks)].filter(Boolean).join("\n")
    }}))
  }],
  docs: ["Document", async app => (await app.list("docs")).map(item => ({
    title:item.title, read:() => documentText(item.data)
  }))],
  meeting: ["Meeting agenda and notes", async app => (await request(app, "/meetings")).map(meeting => ({
    title:meeting.title + " · " + day(new Date(meeting.starts_at)),
    read:async () => notesText(meeting, await readMeetingNotes(app, meeting))
  }))]
}

export function contextPicker(app, host, signal, setText) {
  const sheet = node("dialog",{class:"ai-sheet","aria-label":"Add workspace text"})
  const heading = node("h2",{text:"Add workspace text"})
  const description = node("p",{text:"Review and edit the text before adding it. The original stays unchanged."})
  const choices = node("select",{"aria-label":"Source"})
  for(const [id,[title]] of Object.entries(sources)) choices.append(new Option(title,id))
  const records = node("select",{"aria-label":"Workspace item",hidden:true})
  const preview = node("textarea",{"aria-label":"Review text",rows:8})
  const state = node("p",{role:"status"})
  const add = node("button",{type:"button",class:"primary",text:"Add text"})
  const cancel = node("button",{type:"button",text:"Cancel"})
  sheet.append(heading,description,choices,records,preview,state,node("div",{class:"ai-buttons"},cancel,add))
  host.append(sheet)
  let version = 0
  function count(){
    const over = preview.value.trim().length > 12000
    state.textContent = over ? "Shorten this to leave space for your question." :
      preview.value.length.toLocaleString() + " characters"
    add.disabled = over || !preview.value.trim()
  }
  async function select(loader){
    const ticket = ++version
    state.textContent = "Loading…"
    preview.value = ""
    preview.disabled = add.disabled = true
    try{
      const result = await loader()
      if(ticket!==version || signal.aborted)return
      if(Array.isArray(result)){
        records.replaceChildren(...result.map(({title},index)=>new Option(title,index)))
        records.hidden = !result.length
        if(result.length){
          records.onchange = () => select(result[records.value].read)
          return records.onchange()
        }
      }
      if(!result.length){
        state.textContent = "No text available. Try another source."
        return
      }
      preview.disabled = false
      preview.value = result
      count()
    }catch(error){
      if(ticket===version && !signal.aborted)state.textContent = error.message
    }
  }
  choices.onchange = () => {
    records.hidden = true
    select(() => sources[choices.value][1](app))
  }
  preview.oninput = count
  cancel.onclick = () => sheet.close()
  add.onclick = () => { sheet.close(); setText(preview.value.trim()) }
  sheet.onclose = () => { version++; preview.value = ""; records.onchange = null }
  return source => {
    choices.value = source || "mine"
    choices.onchange()
    sheet.showModal()
  }
}
