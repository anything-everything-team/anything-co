const get = id => document.getElementById(id)
const form = document.querySelector("form")
const fields = ["title","start","end","place"].map(get)
const key = "anything-co.club-calendar"
const status = get("status")
let events = []
let editing
try { events = JSON.parse(localStorage.getItem(key) ?? "[]") }
catch { status.textContent = "The saved calendar could not be read." }
const dateTime = new Intl.DateTimeFormat(undefined, {dateStyle:"medium",timeStyle:"short"})
function reset() {
  form.reset()
  editing = undefined
  get("heading").textContent = "Add an event"
  get("cancel").hidden = true
}
function save(next) {
  try { localStorage.setItem(key, JSON.stringify(next)) }
  catch { status.textContent = "The browser could not save the schedule."; return false }
  events = next
  render()
  return true
}
function render() {
  const list = get("events")
  list.replaceChildren()
  get("empty").hidden = Boolean(events.length)
  get("download").disabled = !events.length
  for (const event of events.slice().sort((a,b) => a.start.localeCompare(b.start))) {
    const entry = document.createElement("li")
    entry.className = "record"
    const title = Object.assign(document.createElement("strong"), {textContent:event.title})
    const time = Object.assign(document.createElement("p"), {textContent:dateTime.formatRange(new Date(event.start), new Date(event.end))})
    const place = Object.assign(document.createElement("p"), {textContent:event.place})
    const edit = Object.assign(document.createElement("button"), {textContent:"Edit", onclick:() => {
      editing = event.id
      fields.forEach(field => { field.value = event[field.id] })
      get("heading").textContent = "Edit event"
      get("cancel").hidden = false
      fields[0].focus()
    }})
    const remove = Object.assign(document.createElement("button"), {textContent:"Delete", onclick:() => {
      if (confirm("Delete this event?") && save(events.filter(row => row.id !== event.id)) && editing === event.id) reset()
    }})
    const rsvp = Object.assign(document.createElement("a"), {
      textContent:" Create RSVP page ↗",
      href:"https://workspaces.anything-co.workers.dev/rsvp.html?" + new URLSearchParams({title:event.title,start:event.start})
    })
    entry.append(title,time,place,edit,remove,rsvp)
    list.append(entry)
  }
}
form.addEventListener("submit", e => {
  e.preventDefault()
  const event = {id:editing ?? crypto.randomUUID(), ...Object.fromEntries(fields.map(field => [field.id,field.value.trim()]))}
  if (!event.title || new Date(event.end) <= new Date(event.start)) { status.textContent = "Enter a title and an end time after the start."; return }
  if (save(editing ? events.map(row => row.id === editing ? event : row) : [...events,event])) {
    reset()
    status.textContent = "Event saved."
  }
})
get("cancel").onclick = reset
const escapeText = value => value.replace(/\\/g,"\\\\").replace(/\r?\n/g,"\\n").replace(/[,;]/g,"\\$&")
const timestamp = value => new Date(value).toISOString().replace(/[-:]/g,"").replace(/\.\d+Z$/,"Z")
function fold(line) {
  const encoder = new TextEncoder()
  let result = ""
  let size = 0
  for (const char of line) {
    const bytes = encoder.encode(char).length
    if (size + bytes > 75) { result += "\r\n "; size = 1 }
    result += char
    size += bytes
  }
  return result
}
get("download").onclick = () => {
  const out = ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Anything Co//Club Calendar//EN"]
  for (const event of events) out.push("BEGIN:VEVENT",`UID:${event.id}@clubcalendar.anything-co.workers.dev`,
    `DTSTAMP:${timestamp(Date.now())}`,`DTSTART:${timestamp(event.start)}`,`DTEND:${timestamp(event.end)}`,
    `SUMMARY:${escapeText(event.title)}`,`LOCATION:${escapeText(event.place)}`,"END:VEVENT")
  const url = URL.createObjectURL(new Blob([out.concat("END:VCALENDAR","").map(fold).join("\r\n")], {type:"text/calendar"}))
  Object.assign(document.createElement("a"), {href:url, download:"club-calendar.ics"}).click()
  setTimeout(() => URL.revokeObjectURL(url),1000)
}
render()

anythingShare({
  title:"Shared club calendar", button:get("share"), status,
  makeSnapshot:() => ({
    rows:events.slice().sort((a,b) => a.start.localeCompare(b.start)).map(event => ({
      title:event.title,details:[dateTime.formatRange(new Date(event.start),new Date(event.end)),event.place]
    })),
    note:"Times are shown in the sender’s timezone (" + Intl.DateTimeFormat().resolvedOptions().timeZone + ")."
  })
})
