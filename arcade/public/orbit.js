import {get,copy,best,read,seeded,tone} from "./common.js"
import {width,height,floor,dock,courses,reset,step} from "./orbit-model.js"
const stage=get("stage")
stage.innerHTML=`
<div class="stats"><span id="course-name"></span><span id="fuel"></span><span id="gates"></span><span id="time"></span><span id="speed"></span></div>
<canvas id="flight" class="orbital" width="640" height="400" tabindex="0" aria-label="Orbit Courier flight deck. Use arrow keys to steer and Space to pause."></canvas>
<div class="actions"><label for="course">Course</label><select id="course">${courses.map((course,index)=>`<option value="${index}">${course.name}</option>`).join("")}</select>
<button id="launch">Launch</button><button id="pause" disabled>Pause</button><button id="restart">Restart</button><button id="share-flight" hidden>Share flight</button></div>
<div class="touch-control" aria-label="Flight controls"><button data-key="left" aria-label="Steer left">◀</button><button data-key="up" aria-label="Thrust up">▲</button><button data-key="down" aria-label="Brake">Brake</button><button data-key="right" aria-label="Steer right">▶</button></div>
<p class="status" role="status" id="flight-msg">Choose Launch when ready.</p>`
const canvas=get("flight")
const ctx=canvas.getContext("2d")
const status=get("flight-msg")
const selectors=get("course")
const courseFromUrl=parseInt(new URLSearchParams(location.search).get("course"),10)
let courseIndex=courses[courseFromUrl] ? courseFromUrl : 0
selectors.value=String(courseIndex)
let ship=reset(courses[courseIndex])
const keyboard=new Set()
const held=new Map()
const input=new Set()
let last=0
let accumulator=0
let lastPaint=""
let report=""
const pref=matchMedia("(prefers-reduced-motion: reduce)")
const starRandom=seeded("orbit-stars")
const stars=Array.from({length:115},()=>[starRandom()*width,starRandom()*floor,starRandom()])
const horizon=[0,0,47,68,98,113,154,204,250,269,320,373,400,437,482,515,551,605,640].map((x,i)=>[x,348+(i*19%23)])
function display() {
  const course=courses[courseIndex]
  const gradient=ctx.createLinearGradient(0,0,0,height)
  gradient.addColorStop(0,"#111b36")
  gradient.addColorStop(1,"#273459")
  ctx.fillStyle=gradient
  ctx.fillRect(0,0,width,height)
  for(const [x,y,s] of stars) {
    ctx.fillStyle=s>.82 ? "#cfcbff" : "#596991"
    ctx.fillRect(x,y,s>.87?2:1,s>.87?2:1)
  }
  ctx.fillStyle="#745dbc"
  ctx.beginPath()
  ctx.arc(554,76,39,0,Math.PI*2)
  ctx.fill()
  ctx.strokeStyle="#a793e3"
  ctx.lineWidth=4
  ctx.beginPath()
  ctx.ellipse(554,76,56,13,-.32,0,Math.PI*2)
  ctx.stroke()
  ctx.fillStyle="#202947"
  ctx.beginPath()
  ctx.moveTo(0,height)
  for (const [x,y] of horizon) ctx.lineTo(x,y)
  ctx.lineTo(width,height)
  ctx.fill()
  ctx.fillStyle="#101728"
  ctx.fillRect(0,floor,width,height-floor)
  ctx.fillStyle="#8ef0c5"
  ctx.fillRect(dock.x,floor-2,dock.width,6)
  ctx.font="bold 12px monospace"
  ctx.fillText("DOCK",dock.x+20,floor+20)
  for (const [i,[x,y]] of course.gates.entries()) {
    ctx.strokeStyle=i<ship.gates ? "#8ef0c5" : i===ship.gates ? "#c7adff" : "#786ca8"
    ctx.lineWidth=i===ship.gates?4:2
    ctx.beginPath()
    ctx.ellipse(x,y,18,44,0,0,Math.PI*2)
    ctx.stroke()
    ctx.fillStyle=ctx.strokeStyle
    ctx.fillText(i<ship.gates?"OK":String(i+1),x-(i<ship.gates?8:4),y+5)
  }
  for (const [x,y,r] of course.hazards) {
    ctx.fillStyle="#53516e"
    ctx.beginPath()
    for(let n=0;n<8;n++) {
      const angle=n*Math.PI/4
      const radius=r*(.83+(n%3)*.08)
      ctx.lineTo(x+Math.cos(angle)*radius,y+Math.sin(angle)*radius)
    }
    ctx.closePath()
    ctx.fill()
    ctx.strokeStyle="#ae9aa9"
    ctx.lineWidth=1.5
    ctx.stroke()
  }
  ctx.save()
  ctx.translate(ship.x,ship.y)
  ctx.rotate(Math.max(-.34,Math.min(.34,ship.vx*.0024)))
  if(input.has("up") && ship.phase==="flying" && ship.fuel>0) {
    ctx.fillStyle="#91f3c4"
    ctx.beginPath()
    ctx.moveTo(-4,7)
    ctx.lineTo(0,pref.matches ? 15 : 15+Math.sin(ship.time*20)*3)
    ctx.lineTo(4,7)
    ctx.fill()
  }
  ctx.fillStyle=ship.phase==="crashed" ? "#fba998" : "#effcff"
  ctx.beginPath()
  ctx.moveTo(0,-11)
  ctx.lineTo(9,9)
  ctx.lineTo(0,5)
  ctx.lineTo(-9,9)
  ctx.fill()
  ctx.fillStyle="#5b4d9d"
  ctx.fillRect(-2,-2,4,5)
  ctx.restore()
  const stats=[course.name,Math.ceil(ship.fuel)+" fuel",ship.gates+"/"+course.gates.length+" gates",ship.time.toFixed(1)+" s",`Speed ${Math.round(Math.abs(ship.vx))} across · ${Math.round(Math.max(0,ship.vy))} down`]
  const key=stats.join()
  if (lastPaint===key) return
  lastPaint=key
  for(const [i,id] of ["course-name","fuel","gates","time","speed"].entries()) get(id).textContent=stats[i]
}
function clearInput() {keyboard.clear();held.clear();input.clear()}
function refresh() {
  ship=reset(courses[courseIndex])
  accumulator=0
  clearInput()
  report=""
  status.textContent="Choose Launch when ready."
  get("launch").disabled=false
  get("pause").textContent="Pause"
  get("pause").disabled=true
  get("share-flight").hidden=true
  display()
}
function stop() {
  clearInput()
  get("launch").disabled=true
  get("pause").disabled=true
  const course=courses[courseIndex]
  if(ship.phase==="landed") {
    const hundredths=Math.round(ship.time*100)
    const personal=best("orbit."+courseIndex,hundredths,true)
    report=`Orbit Courier · ${course.name} · landed in ${(hundredths/100).toFixed(2)} s`
    status.textContent=report+". Personal best: "+(personal/100).toFixed(2)+" s."
    get("share-flight").hidden=false
    tone(true)
  } else {
    status.textContent=ship.gates<course.gates.length ? "Flight ended. Clear every gate before docking." : "Flight ended. Brake early and aim for the green dock."
    tone()
  }
}
function animate(now) {
  const delta=Math.min(.05,(now-last)/1000)
  last=now
  if(ship.phase==="flying") {
    accumulator+=delta
    input.clear()
    for (const key of keyboard) input.add(key)
    for (const key of held.values()) input.add(key)
    while(accumulator>=1/120 && ship.phase==="flying") {
      const before=ship.gates
      step(ship,courses[courseIndex],input,1/120)
      if(ship.gates>before) tone()
      accumulator-=1/120
    }
    if(ship.phase!=="flying") stop()
    display()
  }
  requestAnimationFrame(animate)
}
function togglePause() {
  if(ship.phase==="flying") {
    ship.phase="paused"
    clearInput()
    get("pause").textContent="Resume"
    status.textContent="Flight paused."
  } else if(ship.phase==="paused") {
    ship.phase="flying"
    get("pause").textContent="Pause"
    status.textContent="Flight resumed."
  }
}
const controls={ArrowLeft:"left",ArrowRight:"right",ArrowUp:"up",ArrowDown:"down",a:"left",d:"right",w:"up",s:"down"}
window.addEventListener("keydown",event=>{
  if(event.target.closest?.("input, select, button, a") || event.altKey || event.metaKey || event.ctrlKey) return
  if(event.code==="Space" && ["paused","flying"].includes(ship.phase)) {
    event.preventDefault()
    if(!event.repeat) togglePause()
  } else if (ship.phase==="flying" && Object.hasOwn(controls,event.key)) {
    event.preventDefault()
    keyboard.add(controls[event.key])
  }
})
window.addEventListener("keyup",event=>keyboard.delete(controls[event.key]))
window.addEventListener("blur",clearInput)
document.addEventListener("visibilitychange",()=>{if(document.hidden && ship.phase==="flying") togglePause()})
for (const control of stage.querySelectorAll("[data-key]")) {
  const key=control.dataset.key
  control.addEventListener("pointerdown",event=>{
    if(ship.phase!=="flying") return
    control.setPointerCapture(event.pointerId)
    held.set(event.pointerId,key)
  })
  for(const event of ["pointerup","pointercancel","lostpointercapture"]) control.addEventListener(event,e=>held.delete(e.pointerId))
  control.addEventListener("keydown",event=>{
    if(ship.phase==="flying" && ["Space","Enter"].includes(event.code)) {event.preventDefault();keyboard.add(key)}
  })
  control.addEventListener("keyup",event=>{
    if(["Space","Enter"].includes(event.code)) keyboard.delete(key)
  })
  control.addEventListener("blur",()=>keyboard.delete(key))
}
get("launch").onclick=()=>{
  ship.phase="flying"
  get("launch").disabled=true
  get("pause").disabled=false
  canvas.focus()
  const previous=read("best.orbit."+courseIndex,null)
  status.textContent=previous===null ? "Flight in progress." : "Flight in progress. Beat "+(previous/100).toFixed(2)+" seconds."
}
get("pause").onclick=()=>{togglePause();if(ship.phase==="flying") canvas.focus()}
get("restart").onclick=refresh
selectors.onchange=()=>{courseIndex=Number(selectors.value);refresh()}
get("share-flight").onclick=()=>copy(report+"\n"+location.origin+"/orbit/?course="+courseIndex,status,"Flight result copied.")
refresh()
requestAnimationFrame(animate)
