const get = id => document.getElementById(id)
const status=get("status")
const voterKey="anything-co.idea-voter"
let voter
try {
  voter=localStorage.getItem(voterKey)
  if (!voter) {
    voter=Array.from(crypto.getRandomValues(new Uint8Array(32)),byte=>byte.toString(16).padStart(2,"0")).join("")
    localStorage.setItem(voterKey,voter)
  }
} catch {}
async function request(path, data) {
  const response=await fetch("/api/ideas"+path,data ? {method:"POST",headers:{"Content-Type":"application/json","X-Voter":voter ?? ""},body:JSON.stringify(data)} : undefined)
  const result=await response.json()
  if (!response.ok) throw new Error(result.error)
  return result
}
function text(tag,value) { return Object.assign(document.createElement(tag),{textContent:value}) }
async function load() {
  const ideas=await request("")
  get("ideas").replaceChildren()
  if (!ideas.length) get("ideas").append(text("p","No ideas have been posted yet."))
  for (const idea of ideas) {
    const row=text("article","")
    row.className="record"
    const vote=text("button",`Vote · ${idea.votes}`)
    vote.onclick=async () => {
      vote.disabled=true
      try { await request("/"+idea.id+"/vote",{}); await load(); status.textContent="Vote recorded." }
      catch (error) { status.textContent=error.message }
      finally { vote.disabled=false }
    }
    row.append(text("h3",idea.title),text("p",idea.detail),vote)
    get("ideas").append(row)
  }
}
document.querySelector("form").onsubmit=async event => {
  event.preventDefault()
  event.submitter.disabled=true
  try { await request("",{title:get("title").value,detail:get("detail").value}); event.target.reset(); await load(); status.textContent="Idea posted." }
  catch (error) { status.textContent=error.message }
  finally { event.submitter.disabled=false }
}
load().catch(error=>{status.textContent=error.message})
