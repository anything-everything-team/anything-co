import {el,root,out,element,note,form,read,write} from "./ui.js"
root().innerHTML=`<form id="form"><label>Routine (write an activity and seconds separated by a comma)<textarea name="steps" id="steps" rows="6" maxlength="1400" required></textarea></label>
<button class="primary">Load routine</button></form>`
el("steps").value=read("routine","Warm up, 30\nPractice, 60\nRest, 15")
out().innerHTML=`<h2 id="activity">Load a routine to start</h2><p class="summary" id="clock">00:00</p>
<div class="buttons"><button id="start" disabled>Start</button><button id="skip" disabled>Skip interval</button><button id="reset" disabled>Reset</button></div><ol id="sequence"></ol>`
let steps=[],index=0,remaining=0,deadline=0,running=false
function render(){
 const step=steps[index]
 el("activity").textContent=step?.label??(steps.length?"Routine complete":"Load a routine to start")
 const seconds=Math.max(0,Math.ceil((running?deadline-Date.now():remaining)/1000))
 el("clock").textContent=String(Math.floor(seconds/60)).padStart(2,"0")+":"+String(seconds%60).padStart(2,"0")
 el("start").textContent=running?"Pause":remaining>0&&remaining<step?.time*1000?"Resume":"Start"
 el("start").disabled=el("skip").disabled=!step
 el("reset").disabled=!steps.length
}
function tick(){
 let advanced=false
 while(running&&Date.now()>=deadline){
   index++;advanced=true
   if(!steps[index]){running=false;remaining=0;break}
   deadline+=steps[index].time*1000
 }
 if(advanced)note(steps[index]?"Now: "+steps[index].label:"Routine complete.")
 render()
}
form((data)=>{
 const text=data.get("steps")
 const list=text.split(/\r?\n/).map(row=>row.trim()).filter(Boolean).map(line=>{
   const split=line.lastIndexOf(",")
   return {label:line.slice(0,split).trim(),time:Number(line.slice(split+1).trim())}
 })
 if(!list.length||list.length>24||list.some(step=>!step.label||step.label.length>65||!Number.isInteger(step.time)||step.time<1||step.time>3600))throw new Error("Use 1–24 lines with an activity name and 1–3600 seconds.")
 steps=list;write("routine",text)
 el("sequence").replaceChildren(...steps.map(step=>element("li",`${step.label} · ${step.time} sec`)))
 el("reset").click()
 note("Routine loaded.")
})
el("start").onclick=()=>{
 if(running){remaining=Math.max(0,deadline-Date.now());running=false}
 else{deadline=Date.now()+remaining;running=true}
 render()
}
el("reset").onclick=()=>{index=0;remaining=(steps[0]?.time??0)*1000;running=false;render()}
el("skip").onclick=()=>{index++;remaining=(steps[index]?.time??0)*1000;deadline=Date.now()+remaining;if(!steps[index])running=false;render()}
setInterval(tick,160)
