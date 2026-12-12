import {control,node} from "./comms-ui.js"

function settingsField(label,select) {
  return node("label",{class:"meet-device-field"},node("span",{text:label}),select)
}

export function callDevices({preview,signal,change}) {
  const devices=navigator.mediaDevices
  const available=Boolean(devices?.getUserMedia)
  const canShare=Boolean(devices?.getDisplayMedia)
  const track={audio:null,video:null}
  const tickets={audio:0,video:0}
  let sharing=false, destroyed=false
  let analyser, audioContext, samples, meterTimer
  const notice=node("p",{class:"meet-device-note",role:"status",hidden:true})
  const microphone=node("select",{"aria-label":"Microphone device"},new Option("System default",""))
  const webcam=node("select",{"aria-label":"Camera device"},new Option("System default",""))
  const picked={audio:microphone,video:webcam}
  const meter=node("meter",{min:0,max:100,value:0,"aria-label":"Local microphone level"})
  const meterValue=node("span",{text:"Microphone level"})
  const meterArea=node("div",{class:"meet-meter",hidden:true},meterValue,meter)

  const mute=control("Turn microphone on",()=>toggle("audio"),{"aria-pressed":"false",hidden:!available})
  const camera=control("Turn camera on",()=>toggle("video"),{"aria-pressed":"false",hidden:!available})
  const share=control("Share screen",shareScreen,{"aria-pressed":"false",hidden:true})
  const settings=node("details",{class:"meet-device-settings",hidden:!available},
    node("summary",{text:"Camera and microphone"}),
    node("div",{class:"meet-device-fields"},settingsField("Microphone",microphone),settingsField("Camera",webcam),meterArea))
  microphone.onchange=()=>{if(track.audio)void capture("audio")}
  webcam.onchange=()=>{if(track.video&&!sharing)void capture("video")}
  settings.addEventListener("toggle",()=>{if(settings.open)void listDevices()})

  function say(message) {
    notice.textContent=message
    notice.hidden=!message
  }
  function getTracks() {return {...track,sharing}}
  function endMeter() {
    clearInterval(meterTimer)
    meterTimer=undefined
    if(audioContext)void audioContext.close().catch(()=>{})
    audioContext=analyser=samples=undefined
    meterArea.hidden=true
    meter.value=0
  }
  function monitor(input) {
    endMeter()
    const AudioContext=globalThis.AudioContext??globalThis.webkitAudioContext
    if(!AudioContext||!input)return
    try {
      audioContext=new AudioContext()
      analyser=audioContext.createAnalyser()
      analyser.fftSize=512
      samples=new Uint8Array(analyser.fftSize)
      audioContext.createMediaStreamSource(new MediaStream([input])).connect(analyser)
      meterArea.hidden=false
      void audioContext.resume().catch(()=>{})
      meterTimer=setInterval(()=>{
        analyser.getByteTimeDomainData(samples)
        let energy=0
        for(const sample of samples)energy+=((sample-128)/128)**2
        meter.value=Math.min(100,Math.round(Math.sqrt(energy/samples.length)*310))
      },100)
    }catch {endMeter()}
  }
  function states() {
    mute.textContent=track.audio?"Mute microphone":"Turn microphone on"
    camera.textContent=track.video&&!sharing?"Turn camera off":"Turn camera on"
    share.textContent=sharing?"Stop sharing screen":"Share screen"
    mute.setAttribute("aria-pressed",String(Boolean(track.audio)))
    camera.setAttribute("aria-pressed",String(Boolean(track.video)&&!sharing))
    share.setAttribute("aria-pressed",String(sharing))
    preview.classList.toggle("meet-screen-preview",sharing)
  }
  function attach(kind,input,source="camera") {
    const previous=track[kind]
    track[kind]=input
    if(kind==="video"){
      sharing=Boolean(input&&source==="screen")
      preview.srcObject=input?new MediaStream([input]):null
    }else monitor(input)
    if(previous!==input)previous?.stop()
    if(input)input.onended=()=>{
      if(track[kind]!==input)return
      attach(kind,null)
      say(kind==="audio"?"Your microphone stopped.":source==="screen"?"Screen sharing stopped.":"Your camera stopped.")
    }
    states()
    change(getTracks())
  }
  async function listDevices(){
    if(!devices?.enumerateDevices)return
    try {
      const list=await devices.enumerateDevices()
      if(destroyed)return
      for(const [kind,picker] of Object.entries(picked)){
        const current=picker.value
        const options=list.filter(device=>device.kind===kind+"input"&&device.deviceId&&device.deviceId!=="default")
        picker.replaceChildren(new Option("System default",""),...options.map((device,index)=>
          new Option(device.label||(kind==="audio"?"Microphone ":"Camera ")+(index+1),device.deviceId)))
        if(options.some(device=>device.deviceId===current))picker.value=current
      }
    }catch {}
  }
  function issueMessage(issue,kind) {
    const name=kind==="audio"?"microphone":"camera"
    if(issue.name==="NotAllowedError"||issue.name==="SecurityError")return "Allow access to your "+name+" in your browser, then try again."
    if(["NotFoundError","OverconstrainedError","DevicesNotFoundError"].includes(issue.name))return "Choose an available "+name+" in Camera and microphone."
    if(issue.name==="NotReadableError")return "Your "+name+" is busy. Close other apps using it and try again."
    return "The "+name+" could not start. Try a different device."
  }
  async function capture(kind) {
    const ticket=++tickets[kind]
    const current=()=>!destroyed&&tickets[kind]===ticket
    try {
      const deviceId=picked[kind].value
      const constraints=kind==="audio"?{echoCancellation:true,noiseSuppression:true}:{
        width:{ideal:960,max:1280},height:{ideal:540,max:720},frameRate:{ideal:24,max:30}
      }
      if(deviceId)constraints.deviceId={exact:deviceId}
      say("")
      const stream=await devices.getUserMedia({[kind]:constraints})
      const input=stream.getTracks()[0]
      if(!input)throw new DOMException("", "NotFoundError")
      if(!current()){stream.getTracks().forEach(extra=>extra.stop());return}
      attach(kind,input)
      void listDevices()
    }catch(issue){if(current())say(issueMessage(issue,kind))}
  }
  async function toggle(kind) {
    if(track[kind]&&(kind==="audio"||!sharing)){
      tickets[kind]++
      attach(kind,null)
      say("")
      return
    }
    await capture(kind)
  }
  async function shareScreen() {
    const ticket=++tickets.video
    if(sharing){attach("video",null);say("");return}
    try {
      const stream=await devices.getDisplayMedia({video:true,audio:false})
      if(destroyed||tickets.video!==ticket){stream.getTracks().forEach(input=>input.stop());return}
      const input=stream.getVideoTracks()[0]
      if(input)attach("video",input,"screen")
      say("")
    }catch(issue){
      if(!destroyed&&tickets.video===ticket&&issue.name!=="NotAllowedError")say("Your screen could not be shared. Try selecting a different window.")
    }
  }
  function clear(){
    for(const kind of ["audio","video"]){
      tickets[kind]++
      attach(kind,null)
    }
    say("")
  }
  function dispose(){
    if(destroyed)return
    destroyed=true
    clear()
  }
  devices?.addEventListener?.("devicechange",()=>{void listDevices()},{signal})
  return {mute,camera,share,settings,notice,available,getTracks,clear,dispose,say,setJoined(joined){share.hidden=!(joined&&canShare)}}
}
