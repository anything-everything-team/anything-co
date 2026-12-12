import {node,request,control,copy} from "./comms-ui.js"
import {callDevices} from "./comms-devices.js"

const directServers=[{urls:"stun:stun.cloudflare.com:3478"}]
const pollEvery=1400
const dialTimeout=11000
const responseTimeout=4800

function initials(name) {
  return (name||"").trim().split(/\s+/).slice(0,2).map(part=>Array.from(part)[0]??"").join("").toUpperCase()||"?"
}
function sessionId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,"0")).join("")
}
function cameraTile(label,video,kind,name) {
  const avatar=node("span",{class:"meet-tile-avatar",text:initials(name),"aria-hidden":"true"})
  const title=node("strong",{text:label})
  const state=node("small")
  const tile=node("figure",{class:"meet-tile meet-tile-"+kind},video,avatar,node("figcaption",{},title,state))
  return {tile,avatar,title,state}
}

export function meetingCall(app,meeting) {
  const signal=app.controller.signal
  const base="/meetings/"+meeting.id
  const local=node("video",{autoplay:true,muted:true,playsInline:true,hidden:true,"aria-label":"Your video preview"})
  const remote=node("video",{autoplay:true,playsInline:true,"aria-label":"Other participant’s audio and video"})
  const you=cameraTile("You",local,"self",app.person?.name)
  const other=cameraTile("Other participant",remote,"other")
  other.tile.hidden=true
  const tiles=node("div",{class:"meet-stage"},other.tile,you.tile)
  const badge=node("span",{class:"meet-badge",text:"Preview","data-tone":"neutral"})
  const status=node("p",{class:"meet-status",role:"status"})
  const names=node("p",{class:"meet-participants",hidden:true})
  const shareStatus=node("p",{class:"comm-status",role:"status"})
  const device=callDevices({preview:local,signal,change:updateTracks})
  const join=control("Join call",()=>joinCall(),{class:"comm-button comm-primary"})
  const signIn=node("a",{class:"comm-button comm-primary",href:"/",text:"Sign in for calls",hidden:!app.demo})
  const invite=control("Copy call link",()=>copy(new URL(app.link("meetings",meeting.id),location.origin).href,"Call link copied.",shareStatus))
  const retry=control("Reconnect",reconnect,{hidden:true})
  const leave=control("Leave call",()=>leaveCall("You left the call."),{class:"comm-button meet-leave",hidden:true})
  const unmute=control("Play call audio",()=>playRemote(),{hidden:true})
  const controls=node("div",{class:"meet-controls"},
    node("div",{class:"meet-media-controls","aria-label":"Devices"},device.mute,device.camera,device.share,unmute),
    node("div",{class:"meet-call-actions"},invite,join,signIn,retry,leave))
  const panel=node("section",{class:"comm-card meet-call", "aria-label":"Browser call"},
    node("div",{class:"meet-call-header"},node("h2",{text:"Browser call"}),badge),tiles,controls,
    node("div",{class:"meet-call-feedback"},names,status,device.notice,shareStatus),device.settings)

  let client=null, transport=null, pollingTimer, since=0, run=0, failures=0, disposed=false, joining=false

  function notify(label,message,tone="neutral") {
    if(badge.textContent!==label)badge.textContent=label
    badge.dataset.tone=tone
    if(status.textContent!==message)status.textContent=message
  }
  function previewMessage() {
    const {audio,video}=device.getTracks()
    if(app.demo)return device.available?"Camera and microphone previews stay on this device. Sign in to try a call.":"Sign in on a device with accessible media controls to try a call."
    if(!device.available)return "You can join and listen. This browser cannot access a camera or microphone here."
    return audio||video ? "Your preview stays here until you join. Turn off any device you want muted when entering." :
      "Camera and microphone are off. Turn either on to check it before you join."
  }
  function activeUI(active) {
    panel.classList.toggle("meet-in-call",active)
    other.tile.hidden=!active
    names.hidden=!active
    join.hidden=active||app.demo
    invite.hidden=active||app.demo
    retry.hidden=true
    leave.hidden=!active
    device.setJoined(active)
    if(!active)unmute.hidden=true
  }
  function otherPerson(person) {
    other.title.textContent=person?.name||"Waiting for a teammate"
    other.avatar.textContent=initials(person?.name)
    other.tile.classList.toggle("meet-waiting",!person)
    names.textContent=person?"In call with "+person.name:"Only you are in this call."
  }
  async function api(path,data,options) {
    return request(app,base+path,data===undefined?"GET":"POST",data,options)
  }
  function requestSignal() {
    return AbortSignal.any?.([signal,AbortSignal.timeout(responseTimeout)])??signal
  }
  async function closeSeat(id) {
    if(!id)return
    try {await api("/leave",{client:id},{keepalive:true,signal:AbortSignal.timeout?.(responseTimeout)??new AbortController().signal})} catch {}
  }
  function closePeer() {
    if(transport){
      const {pc}=transport
      clearTimeout(transport.deadline)
      transport=null
      pc.onicecandidate=pc.ontrack=pc.onconnectionstatechange=null
      pc.close()
    }
    remote.srcObject=null
    other.tile.classList.remove("meet-live-video")
    other.state.textContent=""
    unmute.hidden=true
  }
  function clearCall() {
    const last=client
    client=null
    clearTimeout(pollingTimer)
    closePeer()
    return last
  }
  async function leaveCall(message,issue=false) {
    run++
    joining=false
    const last=clearCall()
    device.clear()
    join.textContent="Join again"
    activeUI(false)
    notify(issue?"Call interrupted":"Preview",message||previewMessage(),issue?"warn":"neutral")
    if(!disposed&&message)join.focus()
    await closeSeat(last)
  }

  async function joinCall(reconnecting=false) {
    if(app.demo)return false
    if(!globalThis.RTCPeerConnection){notify("Unavailable","This browser does not support browser calls.","warn");return false}
    if(joining||disposed)return false
    joining=true
    const attempt=++run, next=sessionId()
    notify(reconnecting?"Reconnecting":"Joining",reconnecting?"Setting up a fresh connection…":"Joining the meeting…")
    try {
      await api("/join",{client:next},{signal:requestSignal()})
      if(run!==attempt||disposed){void closeSeat(next);return false}
      client=next
      since=failures=0
      otherPerson()
      updateTracks(device.getTracks())
      activeUI(true)
      if(reconnecting)notify("Reconnecting","Waiting for a fresh connection…")
      else notify("Waiting","Waiting for another participant.")
      leave.focus()
      void poll()
      return true
    }catch(issue){
      void closeSeat(next)
      if(run!==attempt||disposed)return false
      notify("Could not join",issue.name==="TimeoutError"?"The meeting took too long to respond. Try joining again.":issue.message,"warn")
      if(reconnecting){device.clear();activeUI(false)}
      return false
    }finally{if(run===attempt)joining=false}
  }

  async function reconnect() {
    if(!client||joining)return
    const last=clearCall()
    const attempt=++run
    notify("Reconnecting","Rejoining this call with a fresh connection…")
    await closeSeat(last)
    if(attempt!==run||disposed)return
    await joinCall(true)
  }

  async function playRemote() {
    const current=transport
    if(!current)return
    try {
      await remote.play()
      if(current===transport)unmute.hidden=true
    }catch {
      if(current===transport){unmute.hidden=false;device.say("Allow media playback in your browser to hear the call.")}
    }
  }
  function updateTracks({audio,video,sharing}) {
    local.hidden=!video
    you.avatar.hidden=Boolean(video)
    you.state.textContent=sharing?"Sharing screen":video?(audio?"Camera and mic on":"Mic muted"):(audio?"Camera off":"Camera and mic off")
    if(!client&&!joining&&badge.textContent==="Preview")notify("Preview",previewMessage())
    const current=transport
    if(!current||disposed)return
    void syncTrack(current,"audio",audio)
    void syncTrack(current,"video",video)
  }
  async function syncTrack(current,kind,track) {
    try {await replace(current.pc,kind,track)}
    catch {
      if(current===transport)device.say("This device could not be shared. Turn it off and on again.")
    }
  }
  async function replace(pc,kind,track) {
    const sender=pc.getTransceivers().find(entry=>entry.receiver.track.kind===kind)?.sender
    if(sender&&sender.track!==track)await sender.replaceTrack(track)
  }
  async function syncTracks(current) {
    const {audio,video}=device.getTracks()
    await replace(current.pc,"audio",audio)
    await replace(current.pc,"video",video)
  }
  function connectionFailed(current) {
    if(current!==transport)return
    retry.hidden=false
    notify("Connection issue","Audio and video could not connect. Try Reconnect or switch networks.","warn")
  }
  function deadline(current,delay=dialTimeout) {
    clearTimeout(current.deadline)
    current.deadline=setTimeout(()=>{void recoverPeer(current)},delay)
  }
  async function recoverPeer(current) {
    if(current!==transport||current.pc.connectionState==="connected")return
    if(current.restarts||client>=current.peer||current.pc.signalingState!=="stable"){
      connectionFailed(current)
      return
    }
    current.restarts++
    notify("Reconnecting","Trying another route for audio and video…")
    try {
      await publish(current,"offer",await current.pc.createOffer({iceRestart:true}))
      if(current===transport&&current.pc.connectionState!=="connected")deadline(current,8000)
    }catch {connectionFailed(current)}
  }
  function connectionChanged(current) {
    if(current!==transport)return
    switch(current.pc.connectionState){
      case "connected":
        clearTimeout(current.deadline)
        current.restarts=0
        retry.hidden=true
        notify("Connected","Audio and video connection is ready.","ok")
        break
      case "disconnected":
        notify("Reconnecting","The connection dropped. Trying to get the call back…","warn")
        deadline(current,4000)
        break
      case "failed":
        deadline(current,600)
        break
    }
  }
  function relay(current,kind,data) {
    if(current!==transport||!client)return Promise.resolve()
    return api("/signals",{client,to:current.peer,kind,data},{signal:requestSignal()})
  }
  async function publish(current,kind,description) {
    if(current!==transport)return
    current.published=false
    current.outgoing=[]
    await current.pc.setLocalDescription(description)
    await relay(current,kind,current.pc.localDescription.toJSON())
    if(current!==transport)return
    current.published=true
    for(const candidate of current.outgoing)void relay(current,"candidate",candidate).catch(()=>{})
    current.outgoing=[]
  }
  async function startPeer(person) {
    closePeer()
    retry.hidden=true
    otherPerson(person)
    if(!person||!client){notify("Waiting","Waiting for another participant.");return}
    const pc=new RTCPeerConnection({iceServers:directServers})
    const incoming=new MediaStream()
    const current={pc,peer:person.client,published:false,outgoing:[],pending:[],restarts:0}
    transport=current
    remote.srcObject=incoming
    pc.ontrack=({track})=>{
      if(current!==transport)return
      if(!incoming.getTracks().some(input=>input.id===track.id))incoming.addTrack(track)
      if(track.kind==="video"){
        const draw=()=>{
          if(current===transport)other.tile.classList.toggle("meet-live-video",!track.muted&&track.readyState==="live")
        }
        track.onunmute=track.onmute=track.onended=draw
        draw()
      }
      void playRemote()
    }
    pc.onicecandidate=({candidate})=>{
      if(!candidate||current!==transport)return
      const value=candidate.toJSON()
      if(current.published)void relay(current,"candidate",value).catch(()=>{})
      else if(current.outgoing.length<80)current.outgoing.push(value)
    }
    pc.onconnectionstatechange=()=>connectionChanged(current)
    notify("Connecting","Connecting audio and video…")
    deadline(current)
    if(client<current.peer){
      pc.addTransceiver("audio",{direction:"sendrecv"})
      pc.addTransceiver("video",{direction:"sendrecv"})
      await syncTracks(current)
      await publish(current,"offer",await pc.createOffer())
    }
  }
  async function apply(current,update) {
    if(!current||current!==transport||update.sender!==current.peer)return
    const {pc}=current
    if(update.kind==="candidate"){
      if(pc.remoteDescription)await pc.addIceCandidate(update.payload).catch(()=>{})
      else if(current.pending.length<120)current.pending.push(update.payload)
      return
    }
    if(update.kind==="offer"&&client>current.peer&&pc.signalingState==="stable"){
      await pc.setRemoteDescription(update.payload)
      await syncTracks(current)
      await publish(current,"answer",await pc.createAnswer())
      if(pc.connectionState!=="connected"){
        retry.hidden=true
        notify("Connecting","Connecting audio and video…")
        deadline(current)
      }
    }else if(update.kind==="answer"&&pc.signalingState==="have-local-offer"){
      await pc.setRemoteDescription(update.payload)
    }
    if(pc.remoteDescription){
      for(const candidate of current.pending)await pc.addIceCandidate(candidate).catch(()=>{})
      current.pending=[]
    }
  }
  async function poll() {
    const seat=client
    if(!seat||disposed)return
    try {
      const result=await api("/presence?client="+seat+"&after="+since,undefined,{signal:requestSignal()})
      if(client!==seat||disposed)return
      if(failures&&transport?.pc.connectionState==="connected")connectionChanged(transport)
      failures=0
      const person=result.people.find(entry=>entry.client!==seat)
      if((person?.client??null)!==(transport?.peer??null))await startPeer(person)
      for(const update of result.signals){
        if(client!==seat||disposed)return
        try {await apply(transport,update)}
        catch {if(transport)connectionFailed(transport)}
        since=Math.max(since,update.number)
      }
    }catch(issue){
      if(client!==seat||disposed)return
      const revoked=[401,403,404].includes(issue.status)
      if(revoked||++failures>=5){
        void leaveCall(revoked?issue.message:"Could not reach the meeting. Check your connection and join again.",true)
        return
      }
      notify("Reconnecting","Checking the connection to this meeting…","warn")
    }
    if(client===seat&&!disposed)pollingTimer=setTimeout(poll,pollEvery)
  }

  activeUI(false)
  updateTracks(device.getTracks())
  signal.addEventListener("abort",dispose,{once:true})
  window.addEventListener("pagehide",()=>{void leaveCall()},{signal})
  function dispose(){
    if(disposed)return
    disposed=true
    run++
    device.dispose()
    void closeSeat(clearCall())
  }
  return {panel,disconnect:dispose}
}
