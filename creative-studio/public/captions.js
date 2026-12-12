import {el,root,out,element,note,form,button,download,read,write} from "./ui.js"
root().innerHTML=`<label>Video (optional)<input id="media" type="file" accept="video/*"></label>
<video id="video" controls hidden></video><div id="playing-caption" aria-live="off"></div>
<form id="form"><div class="field-pair"><label>Start seconds<input name="start" id="start" type="number" min="0" max="86400" step="0.001" required></label>
<label>End seconds<input name="end" type="number" min="0" max="86400" step="0.001" required></label></div>
<label>Caption text<textarea name="text" maxlength="500" rows="3" required></textarea></label><div class="buttons"><button class="primary" id="save-cue">Add caption</button><button id="timestamp" type="button" disabled>Use current video time</button></div></form>`
let cues=read("captions",[])
let media
let selected
const video=el("video")
el("media").onchange=event=>{
 if(media)URL.revokeObjectURL(media)
 const file=event.target.files[0]
 media=file?URL.createObjectURL(file):null
 if(media)video.src=media
 else video.removeAttribute("src")
 video.hidden=!media
 el("timestamp").disabled=!media
}
el("timestamp").onclick=()=>{
 el("start").value=video.currentTime.toFixed(3)
 if(!el("form").elements.end.value)el("form").elements.end.value=(video.currentTime+2).toFixed(3)
}
video.ontimeupdate=()=>{el("playing-caption").textContent=cues.find(cue=>cue.start<=video.currentTime*1000&&cue.end>video.currentTime*1000)?.text??""}
const mark=(ms,sep=".")=>{
 const hours=Math.floor(ms/3600000),minutes=Math.floor(ms/60000)%60,seconds=Math.floor(ms/1000)%60
 return [hours,minutes,seconds].map(part=>String(part).padStart(2,"0")).join(":")+sep+String(ms%1000).padStart(3,"0")
}
function exportFile(vtt){
 const rows=cues.map((cue,index)=>`${vtt?"":index+1+"\n"}${mark(cue.start,vtt?".":",")} --> ${mark(cue.end,vtt?".":",")}\n${cue.text.replaceAll("-->","→").replace(/\n{2,}/g,"\n")}`)
 download(new Blob([vtt?"WEBVTT\n\n":"",rows.join("\n\n"),"\n"],{type:"text/plain;charset=utf-8"}),vtt?"captions.vtt":"captions.srt")
}
function render(){
 const tools=element("div");tools.className="buttons"
 if(cues.length)tools.append(button("Download SRT",()=>exportFile(false)),button("Download WebVTT",()=>exportFile(true)))
 const list=element("ol")
 for(const cue of cues){
  const row=element("li");row.className="record"
  row.append(element("strong",mark(cue.start)+" to "+mark(cue.end)),element("p",cue.text),button("Edit",()=>{
    selected=cue.id
    const form=el("form")
    form.elements.start.value=cue.start/1000;form.elements.end.value=cue.end/1000;form.elements.text.value=cue.text
    el("save-cue").textContent="Save caption";form.elements.text.focus()
  }),button("Remove",()=>{if(selected===cue.id){selected=null;el("form").reset();el("save-cue").textContent="Add caption"};save(cues.filter(row=>row.id!==cue.id))}))
  if(media)row.append(button("Jump to caption",()=>{video.currentTime=cue.start/1000;video.scrollIntoView({block:"nearest"})}))
  list.append(row)
 }
 out().replaceChildren(tools,list)
}
function save(next){write("captions",next);cues=next;render()}
form((data,form)=>{
 const start=Math.round(Number(data.get("start"))*1000),end=Math.round(Number(data.get("end"))*1000),text=data.get("text").trim()
 if(!text||start>=end)throw new Error("Enter text and an end time after the start.")
 if(!selected&&cues.length>=500)throw new Error("A project can contain up to 500 captions.")
 const next={id:selected??crypto.randomUUID(),start,end,text}
 save([...cues.filter(cue=>cue.id!==selected),next].sort((a,b)=>a.start-b.start))
 form.reset();selected=null;el("save-cue").textContent="Add caption";note("Caption saved.")
})
el("media").addEventListener("change",render)
render()
