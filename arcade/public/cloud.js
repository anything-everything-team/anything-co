import {get,node,best,read,tone} from "./common.js"
const maps=[
 {name:"Morning Route",size:6,base:30,stops:[14,28,5],wind:{8:1,16:1,22:-1,26:1},blocked:[9,15,21],lift:21},
 {name:"Crosswind Run",size:6,base:35,stops:[0,12,19,33],wind:{4:-1,10:-1,13:1,22:-1,27:1,31:-1},blocked:[8,14,20],lift:25}
]
const vector={north:[0,-1],south:[0,1],west:[-1,0],east:[1,0]}
get("stage").innerHTML=`<div class="stats"><span id="lift"></span><span id="cargo"></span><span id="delivered"></span></div><div id="islands" class="board" role="group" aria-label="Flight map"></div>
<div class="actions" id="fly"><button data-direction="west" aria-label="Fly west">← West</button><button data-direction="north" aria-label="Fly north">↑ North</button><button data-direction="south" aria-label="Fly south">↓ South</button><button data-direction="east" aria-label="Fly east">→ East</button></div>
<div class="actions"><label>Letters to load<select id="letters"><option>1</option><option>2</option><option>3</option></select></label>
<button id="land">Land and deliver</button><label>Route<select id="level"><option value="0">Morning Route</option><option value="1">Crosswind Run</option></select></label><button id="reset">Restart route</button></div>
<p class="status" id="status" role="status"></p>`
const map=get("islands"),status=get("status")
let index=0,plan,ship,fuel,cargo,delivered,phase,moves
function start(){
 plan=maps[index];ship=plan.base;fuel=plan.lift;cargo=Number(get("letters").value);delivered=new Set();phase="play";moves=0
 status.textContent="Carry letters to the numbered islands. Land at the post office to refill."
 draw()
}
function draw(){
 get("lift").textContent=fuel+" lift";get("cargo").textContent=cargo+" letters"
 get("delivered").textContent=`${delivered.size}/${plan.stops.length} delivered`
 get("land").disabled=phase!=="play"
 get("letters").disabled=ship!==plan.base||phase!=="play"
 for(const control of get("fly").querySelectorAll("button"))control.disabled=phase!=="play"
 map.replaceChildren(...Array.from({length:36},(_,i)=>{
   const stop=plan.stops.indexOf(i),wind=plan.wind[i],rock=plan.blocked.includes(i)
   const label=i===ship?"Ship":i===plan.base?"Post office":stop>=0?`Island ${stop+1}${delivered.has(i)?", delivered":""}`:wind?"Wind "+(wind>0?"east":"west"):rock?"Rock":"Open air"
   const cell=node("div",i===ship?"◆":i===plan.base?"P":stop>=0?(delivered.has(i)?"✓":String(stop+1)):wind?(wind>0?"→":"←"):rock?"×":"")
   cell.className="cell"+(i===ship?" current path":rock?" wall":stop>=0?" check":"")
   cell.setAttribute("aria-label",`Row ${Math.floor(i/6)+1}, column ${i%6+1}: ${label}`)
   return cell
 }))
}
function move(direction){
 if(phase!=="play")return
 const [dx,dy]=vector[direction],x=ship%6+dx,y=Math.floor(ship/6)+dy
 const next=y*6+x
 if(x<0||x>5||y<0||y>5||plan.blocked.includes(next)){status.textContent="That direction is blocked.";return}
 const cost=cargo>1?2:1
 if(fuel<cost){phase="lost";status.textContent="Out of lift. Restart and try carrying fewer letters or refilling sooner.";draw();return}
 fuel-=cost;ship=next;moves++
 const drift=plan.wind[ship]
 if(drift){
   const target=ship+drift
   if(Math.floor(target/6)===y&&!plan.blocked.includes(target)){ship=target;status.textContent="A gust carried the ship "+(drift>0?"east.":"west.")}
   else status.textContent="The ship held against the gust."
 }else status.textContent="Flight step complete."
 if(fuel===0&&ship!==plan.base){
   phase="lost";status.textContent="Out of lift before the return. Restart to try another route."
 }
 tone();draw()
}
get("land").onclick=()=>{
 if(ship===plan.base){
   if(delivered.size===plan.stops.length){
     phase="won";best("cloud."+index,moves,true);tone(true)
     status.textContent=`All mail delivered in ${moves} moves. Best: ${read("best.cloud."+index,moves)}.`
   }else{
     fuel=plan.lift;cargo=Number(get("letters").value);status.textContent="Refilled at the post office."
   }
 }else if(plan.stops.includes(ship)&&!delivered.has(ship)&&cargo){
   delivered.add(ship);cargo--;status.textContent="Mail delivered.";tone(true)
 }else status.textContent="Land at an undelivered island with mail, or at the post office to refill."
 draw()
}
for(const control of get("fly").querySelectorAll("[data-direction]"))control.onclick=()=>move(control.dataset.direction)
map.tabIndex=0
map.addEventListener("keydown",event=>{
 const key={ArrowUp:"north",ArrowDown:"south",ArrowLeft:"west",ArrowRight:"east"}[event.key]
 if(key){event.preventDefault();move(key)}
 if(event.code==="Space"){event.preventDefault();get("land").click()}
})
get("level").onchange=()=>{index=Number(get("level").value);start()}
get("reset").onclick=start
start()
