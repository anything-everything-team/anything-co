import {get,read,save,copy,tone,node} from "./common.js"
const stage=get("stage")
stage.innerHTML=`
<div id="lobby"><h2>Start a private room</h2><p class="help">Rooms last for 24 hours. You’ll get a link for Player B.</p><button id="create-room">Create room</button></div>
<div id="relay" hidden>
<div class="stats"><span id="role"></span><span id="round"></span><span id="attempts"></span></div>
<div class="actions"><button id="copy-invite" hidden>Copy Player B invite</button><button id="copy-role">Copy this player’s link</button><a href="/signal/">New room</a></div>
<p id="waiting" class="help"></p><h2>Your clues</h2><ol id="clues" class="clue-list"></ol>
<form id="guess-form"><label for="guess">Three-digit code</label><input id="guess" required pattern="[0-9]{3}" maxlength="3" inputmode="numeric" autocomplete="off">
<div class="actions"><button id="transmit">Transmit guess</button></div></form>
<p id="feedback" class="help"></p><p id="outcome" class="status" role="status"></p>
<button id="next-round" hidden>Next round</button></div>
<p class="status" id="relay-status" role="status"></p>`
const status=get("relay-status")
const invite=get("copy-invite")
const guess=get("guess")
const match=location.hash.match(/^#room=([a-f0-9]{24})\.([a-f0-9]{64})$/)
let room=match && {id:match[1],key:match[2]}
let state
let requestVersion=0
let appliedVersion=0
let polling
let running=false
let busy=false
function roomLink(id,key) {return location.origin+"/signal/#room="+id+"."+key}
async function api(path="",data) {
  const response=await fetch("/api/relay"+(room?"/"+room.id:"")+path,{
    method:data===undefined?"GET":"POST",
    headers:{"Content-Type":"application/json",...(room?{"X-Room-Key":room.key}:{})},
    body:data===undefined?undefined:JSON.stringify(data)
  })
  const payload=await response.json()
  if(!response.ok) throw new Error(payload.error)
  return payload
}
function render(data,request=++requestVersion) {
  if(request<appliedVersion) return
  appliedVersion=request
  const previous=state
  state=data
  get("lobby").hidden=true
  get("relay").hidden=false
  get("role").textContent="Player "+data.role
  get("round").textContent=`Round ${data.round}/${data.rounds}`
  get("attempts").textContent=`${data.maxAttempts-data.attempts} attempts left`
  get("waiting").textContent=data.joined ? "Player B joined. Compare your clues." : "Waiting for Player B to join."
  if (!previous || previous.round!==data.round) get("clues").replaceChildren(...data.clues.map(clue=>node("li",clue)))
  const joined=data.joined && !data.finished
  guess.disabled=!joined || busy
  get("transmit").disabled=!joined || busy
  get("feedback").textContent=data.feedback
  if(data.finished!==previous?.finished || data.round!==previous?.round) {
    get("outcome").textContent=data.finished==="solved" ? "Code solved: "+data.answer+"." : data.finished==="missed" ? "Out of guesses. The code was "+data.answer+"." : ""
    if(data.finished==="solved") tone(true)
  }
  get("next-round").hidden=!data.finished || data.round>=data.rounds || data.role!=="A"
  if(data.finished && data.round===data.rounds) get("waiting").textContent="All three rounds are complete."
  const guest=read("relay."+room.id,null)
  invite.hidden=data.role!=="A" || !guest
}
async function run(action,button) {
  busy=true
  if(button) button.disabled=true
  try {status.textContent="";await action()}
  catch(error) {status.textContent=error.message}
  finally {
    busy=false
    if(button) button.disabled=false
    if(state) render(state)
  }
}
async function load(join=false) {
  const version=++requestVersion
  const data=await api(join?"/join":"",join?{}:undefined)
  render(data,version)
}
function startPolling() {
  clearInterval(polling)
  polling=setInterval(async()=>{
    if(document.hidden||running||busy) return
    running=true
    try {await load()}
    catch(error){status.textContent=error.message}
    finally {running=false}
  },2100)
}
get("create-room").onclick=event=>run(async()=>{
  const result=await api("",{})
  room={id:result.id,key:result.host}
  save("relay."+room.id,result.guest)
  history.replaceState(null,"",roomLink(room.id,room.key))
  await load()
  startPolling()
  status.textContent="Room created. Copy the Player B invite to begin."
},event.currentTarget)
invite.onclick=()=>{const guest=read("relay."+room.id,null);if(guest) void copy(roomLink(room.id,guest),status,"Player B invite copied.")}
get("copy-role").onclick=()=>copy(roomLink(room.id,room.key),status,"This player’s link copied.")
get("guess-form").onsubmit=event=>{
  event.preventDefault()
  const proposed=guess.value
  run(async()=>{
    const version=++requestVersion
    const next=await api("/guess",{guess:proposed,round:state.round})
    guess.value=""
    render(next,version)
  },event.submitter)
}
get("next-round").onclick=event=>run(async()=>{
  const version=++requestVersion
  render(await api("/next",{}),version)
},event.currentTarget)
if(room) {
  get("lobby").hidden=true
  run(async()=>{await load(true);startPolling()})
}
