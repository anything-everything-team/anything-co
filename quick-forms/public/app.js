const get = id => document.getElementById(id)
const status = get("status")
const heading = get("heading")
const intro = get("intro")
const [builder,answer,results] = ["builder","answer","results"].map(get)
let dashboard
const details = question => typeof question === "string" ? {label:question,required:true,choices:[]} : question
function addQuestion() {
  const root=get("questions")
  if (root.children.length>=12) return
  const row=document.createElement("fieldset")
  row.className="record"
  const label=Object.assign(document.createElement("label"),{textContent:"Question"})
  label.append(Object.assign(document.createElement("input"),{required:true,maxLength:150,placeholder:"What would you like to ask?"}))
  const options=Object.assign(document.createElement("label"),{textContent:"Choices, one per line (leave blank for a text question)"})
  options.append(Object.assign(document.createElement("textarea"),{rows:3,maxLength:900}))
  const required=Object.assign(document.createElement("label"),{textContent:"Required"})
  required.append(Object.assign(document.createElement("input"),{type:"checkbox",checked:true}))
  const remove=Object.assign(document.createElement("button"),{type:"button",textContent:"Remove question",onclick:() => {
    if (root.children.length>1) row.remove()
  }})
  const rule=document.createElement("details")
  const title=Object.assign(document.createElement("summary"),{textContent:"Show this question conditionally"})
  const earlier=Object.assign(document.createElement("label"),{textContent:"Earlier question number (leave blank to always show)"})
  earlier.append(Object.assign(document.createElement("input"),{type:"number",min:"1",max:"11"}))
  earlier.lastElementChild.dataset.rule="question"
  const answer=Object.assign(document.createElement("label"),{textContent:"Show when the earlier answer exactly matches"})
  answer.append(Object.assign(document.createElement("input"),{maxLength:160}))
  answer.lastElementChild.dataset.rule="answer"
  rule.append(title,earlier,answer)
  row.append(label,options,required,rule,remove)
  root.append(row)
}
get("add-question").onclick=addQuestion
addQuestion()
async function api(path, method = "GET", data, key) {
  const headers = {}
  if (data) headers["Content-Type"] = "application/json"
  if (key) headers["X-Form-Key"] = key
  const response = await fetch("/api" + path,{method,headers,body:data ? JSON.stringify(data) : undefined})
  const result = await response.json()
  if (!response.ok) throw new Error(result.error)
  return result
}
async function run(action, button) {
  if (button) button.disabled = true
  try {
    status.textContent = ""
    await action()
  } catch (error) { status.textContent = error.message || "Try again." }
  finally { if (button) button.disabled = false }
}
async function showResults(id,key) {
  dashboard = await api(`/${id}/results`,"GET",undefined,key)
  builder.hidden = answer.hidden = true
  results.hidden = false
  heading.textContent = dashboard.title
  intro.textContent = "Form results"
  get("share").href = "/#form=" + id
  get("dashboard").href = "https://main.anything-co.workers.dev/dashboard#" + new URLSearchParams({url:get("share").href,label:dashboard.title})
  get("count").textContent = `${dashboard.responses.length} responses · ${dashboard.open ? "Open" : "Closed"}`
  get("toggle").textContent = dashboard.open ? "Close form" : "Reopen form"
  get("toggle").onclick = event => run(async () => {
    await api(`/${id}/results`,"PUT",{open:!dashboard.open},key)
    await showResults(id,key)
  },event.currentTarget)
  const entries = document.createDocumentFragment()
  for (const response of dashboard.responses) {
    const row = document.createElement("div")
    row.className = "record"
    row.append(Object.assign(document.createElement("small"),{textContent:response.submittedAt + " UTC"}))
    response.answers.forEach((value,index) => {
      const question = Object.assign(document.createElement("strong"),{textContent:details(dashboard.questions[index]).label})
      const text = Object.assign(document.createElement("p"),{textContent:value})
      row.append(question,text)
    })
    entries.append(row)
  }
  get("list").replaceChildren(entries)
}
async function showForm(id) {
  const form = await api("/" + id)
  heading.textContent = form.title
  intro.textContent = ""
  if (!form.open) { status.textContent = "This form is closed."; return }
  answer.hidden = false
  const questions=form.questions.map(details)
  for (const [index,question] of questions.entries()) {
    const {label:title,required,choices}=details(question)
    const field = Object.assign(document.createElement(choices.length ? "select" : "textarea"),{required,id:`answer-${index}`})
    if (choices.length) field.append(new Option("Choose an answer",""),...choices.map(choice=>new Option(choice,choice)))
    else Object.assign(field,{rows:2,maxLength:500})
    const label = Object.assign(document.createElement("label"),{htmlFor:field.id,textContent:title + (required ? "" : " (optional)")})
    const group=document.createElement("div")
    group.append(label,field)
    get("fields").append(group)
  }
  const controls=Array.from(answer.querySelectorAll("textarea,select"))
  function visibility(){
    for(const [index,question] of questions.entries()){
      const parent=question.depends && controls[question.depends.index]
      const hidden=Boolean(question.depends && (!parent||parent.disabled||parent.value.trim()!==question.depends.value))
      controls[index].disabled=hidden
      controls[index].parentElement.hidden=hidden
    }
  }
  answer.addEventListener("input",visibility)
  visibility()
  answer.onsubmit = event => {
    event.preventDefault()
    run(async () => {
      const answers = controls.map(input => input.disabled ? "" : input.value)
      await api(`/${id}/answer`,"POST",{answers})
      answer.hidden = true
      status.textContent = "Response submitted."
    },event.submitter)
  }
}
builder.onsubmit = event => {
  event.preventDefault()
  run(async () => {
    const questions=Array.from(get("questions").children,row => {
      const source=row.querySelector('[data-rule="question"]').value
      const value=row.querySelector('[data-rule="answer"]').value.trim()
      if(Boolean(source)!==Boolean(value))throw new Error("Set both parts of the condition or leave both blank.")
      return {label:row.querySelector('input:not([type])').value,required:row.querySelector('[type="checkbox"]').checked,
        choices:row.querySelector("textarea").value.split(/\r?\n/).map(value=>value.trim()).filter(Boolean),
        ...(source?{depends:{index:Number(source)-1,value}}:{})}
    })
    const {id,key} = await api("","POST",{title:get("title").value,questions})
    history.replaceState(null,"",`/#results=${id}.${key}`)
    await showResults(id,key)
    status.textContent = "Form published. Bookmark this page to find your results."
  },event.submitter)
}
get("copy").onclick = event => run(async () => {
  await navigator.clipboard.writeText(get("share").href)
  status.textContent = "Public link copied."
},event.currentTarget)
function download(content,type,name) {
  const url=URL.createObjectURL(new Blob([content],{type}))
  Object.assign(document.createElement("a"),{href:url,download:name}).click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}
get("download-json").onclick=()=>download(JSON.stringify(dashboard,null,2),"application/json","quick-forms-responses.json")
get("download").onclick=()=>{
  const quote=value=>{
    const safe=/^\s*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value
    return '"' + safe.replaceAll('"','""') + '"'
  }
  const rows=[["Submitted at (UTC)",...dashboard.questions.map(question=>details(question).label)],
    ...dashboard.responses.map(row=>[row.submittedAt,...row.answers])]
  download(rows.map(row=>row.map(quote).join(",")).join("\r\n"),"text/csv;charset=utf-8","quick-forms-responses.csv")
}
function route() {
  const publicLink = location.hash.match(/^#form=([a-f0-9]{24})$/)
  const privateLink = location.hash.match(/^#results=([a-f0-9]{24})\.([a-f0-9]{64})$/)
  if (publicLink) run(() => showForm(publicLink[1]))
  else if (privateLink) run(() => showResults(privateLink[1],privateLink[2]))
  else builder.hidden = false
}
route()
window.addEventListener("hashchange", () => location.reload())
