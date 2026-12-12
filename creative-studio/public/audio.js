import {el,root,out,element,note,button,download} from "./ui.js"
root().innerHTML=`<label>Audio files<input id="sounds" type="file" accept="audio/*,.mp3,.wav,.ogg,.m4a" multiple></label>
<div class="buttons"><button id="play" type="button" class="primary" disabled>Preview loop</button><button id="stop" type="button" disabled>Stop</button><button id="wav" type="button" disabled>Download WAV</button></div><p>Clips play in list order. Trim each clip by entering start and end times in seconds.</p>`
let context
let clips=[]
let source
let run=0
function draw(){
 const rows=element("ol")
 for(const [index,clip] of clips.entries()){
  const row=element("li");row.className="record"
  const area=element("div");area.className="field-pair"
  for(const [key,label] of [["start","Start (seconds)"],["end","End (seconds)"]]){
    const wrapper=element("label",label)
    const input=Object.assign(element("input"),{type:"number",min:"0",step:".01",max:clip.buffer.duration,value:clip[key]})
    input.onchange=()=>{clip[key]=input.valueAsNumber}
    wrapper.append(input);area.append(wrapper)
  }
  row.append(element("strong",clip.name),area)
  for(const [label,direction] of [["Move up",-1],["Move down",1]]){
    const control=button(label,()=>{[clips[index],clips[index+direction]]=[clips[index+direction],clips[index]];draw()})
    control.disabled=index+direction<0||index+direction>=clips.length
    row.append(control)
  }
  row.append(button("Remove",()=>{clips.splice(index,1);draw()}))
  rows.append(row)
 }
 out().replaceChildren(rows)
 el("play").disabled=el("wav").disabled=!clips.length
 el("stop").disabled=!source
}
function tracks(){
 const result=clips.map(clip=>{
  const end=Math.min(clip.end,clip.buffer.duration)
  const duration=end-clip.start
  if(!Number.isFinite(duration)||duration<=0||clip.start<0)throw new Error("Check trim times for "+clip.name)
  return {...clip,duration}
 })
 const total=result.reduce((sum,clip)=>sum+clip.duration,0)
 if(!total||total>180)throw new Error("Make a sequence between 0 and 180 seconds.")
 return {result,total}
}
function stop(){if(source){try{source.stop()}catch{}source=null}el("stop").disabled=true}
el("sounds").onchange=async event=>{
 const files=[...event.target.files]
 if(!files.length)return
 const current=++run
 try {
  if(files.length>12||files.reduce((sum,file)=>sum+file.size,0)>35e6)throw new Error("Choose up to 12 audio files totaling 35 MB or less.")
  context??=new AudioContext()
  const next=[]
  for(const file of files){
    const buffer=await context.decodeAudioData(await file.arrayBuffer()).catch(()=>{throw new Error("Could not read "+file.name)})
    next.push({buffer,name:file.name,start:0,end:Math.floor(buffer.duration*100)/100||buffer.duration})
  }
  if(current!==run)return
  stop();clips=next;draw();note("Audio clips ready.")
 }catch(error){if(current===run)note(error.message)}
}
async function mix(){
 const {result,total}=tracks()
 const sampleRate=44100
 const mix=new OfflineAudioContext(2,Math.ceil(total*sampleRate),sampleRate)
 let position=0
 for(const clip of result){
  const node=mix.createBufferSource()
  node.buffer=clip.buffer;node.connect(mix.destination);node.start(position,clip.start,clip.duration)
  position+=clip.duration
 }
 return mix.startRendering()
}
function wav(buffer){
 const header=44,channels=2,length=buffer.length*channels*2
 const bytes=new ArrayBuffer(header+length),view=new DataView(bytes)
 for(const [offset,tag] of [[0,"RIFF"],[8,"WAVE"],[12,"fmt "],[36,"data"]])for(const [index,char] of [...tag].entries())view.setUint8(offset+index,char.charCodeAt(0))
 for(const [offset,value] of [[4,length+36],[16,16],[24,buffer.sampleRate],[28,buffer.sampleRate*channels*2],[40,length]])view.setUint32(offset,value,true)
 for(const [offset,value] of [[20,1],[22,channels],[32,channels*2],[34,16]])view.setUint16(offset,value,true)
 const left=buffer.getChannelData(0),right=buffer.getChannelData(1)
 for(let i=0;i<buffer.length;i++){
  view.setInt16(header+i*4,Math.round(Math.max(-1,Math.min(1,left[i]))*32767),true)
  view.setInt16(header+i*4+2,Math.round(Math.max(-1,Math.min(1,right[i]))*32767),true)
 }
 return new Blob([bytes],{type:"audio/wav"})
}
async function process(preview){
 const id=++run
 el("play").disabled=el("wav").disabled=true
 try{
  if(preview)await context.resume()
  const buffer=await mix()
  if(id!==run)return
  if(!preview){download(wav(buffer),"audio-loop.wav");note("WAV ready.");return}
  stop()
  source=context.createBufferSource()
  source.buffer=buffer;source.loop=true;source.connect(context.destination);source.start()
  el("stop").disabled=false;note("Loop playing.")
 }catch(error){note(error.message)}
 finally{if(id===run){el("play").disabled=el("wav").disabled=!clips.length}}
}
el("play").onclick=()=>process(true)
el("wav").onclick=()=>process(false)
el("stop").onclick=()=>{stop();note("Playback stopped.")}
