import {get,node,best,read,tone} from "./common.js"
const stations=["Market","Canal","Library","Harbor"]
const shifts=[
 {name:"Last Service",turns:10,goal:18,capacity:5,closed:[null,null,1,null,null,3,null,null,null,null],
   arrivals:[[4,2,0,1],[1,0,3,0],[0,0,2,2],[1,3,0,0],[0,1,0,4],[2,0,1,0],[0,0,3,0],[2,1,0,0],[0,0,0,0],[0,0,0,0]]},
 {name:"Fog Delay",turns:11,goal:25,capacity:6,closed:[null,0,null,2,null,1,null,3,null,null,null],
   arrivals:[[5,1,0,3],[0,1,3,0],[2,0,1,2],[0,4,0,0],[1,0,3,4],[1,2,0,0],[0,0,2,1],[3,2,0,0],[0,3,0,1],[0,0,0,0],[0,0,0,0]]}
]
get("stage").innerHTML=`<div class="stats"><span id="turn"></span><span id="shuttles"></span><span id="delivered"></span></div><div id="stations"></div>
<div class="actions"><label>Shift<select id="level"><option value="0">Last Service</option><option value="1">Fog Delay</option></select></label>
<button id="wait">Advance turn</button><button id="reset">Restart shift</button></div><p id="status" class="status" role="status"></p>`
let index=0,plan,day,queue,trips,done
function restart(){plan=shifts[index];day=0;queue=plan.arrivals[0].slice();trips=[];done=0;get("status").textContent="Choose a station to move passengers.";draw()}
function draw(){
 const ended=day>=plan.turns
 get("turn").textContent=`Turn ${Math.min(day+1,plan.turns)}/${plan.turns}`
 get("shuttles").textContent=(2-trips.length)+" shuttles ready"
 get("delivered").textContent=`${done}/${plan.goal} delivered`
 get("wait").disabled=ended
 get("stations").replaceChildren(...stations.map((name,i)=>{
   const card=node("div","");card.className="dispatch-stop"
   const blocked=!ended&&plan.closed[day]===i
   card.append(node("strong",name),node("p",blocked?`${queue[i]} waiting · Closed this turn`:`${queue[i]} waiting`))
   const send=node("button","Send shuttle")
   send.ariaLabel="Send shuttle to "+name
   send.disabled=ended||blocked||!queue[i]||trips.length>=2
   send.onclick=()=>{
     const riders=Math.min(queue[i],plan.capacity)
     queue[i]-=riders;trips.push({time:day+2,riders})
     get("status").textContent=`${riders} passengers picked up at ${name}. Advance the turn.`
     tone();draw()
   }
   card.append(send);return card
 }))
 if(ended){
   const success=done>=plan.goal
   if(success){best("dispatch."+index,done);tone(true)}
   get("status").textContent=success?`Shift complete. ${done} delivered. Best ${read("best.dispatch."+index,done)}.`:`Shift ended with ${done} delivered. Try dispatching earlier next time.`
 }
}
get("wait").onclick=()=>{
 day++
 const arrived=trips.filter(trip=>trip.time<=day)
 done+=arrived.reduce((sum,trip)=>sum+trip.riders,0)
 trips=trips.filter(trip=>trip.time>day)
 if(day<plan.turns)queue=queue.map((waiting,i)=>waiting+plan.arrivals[day][i])
 get("status").textContent=arrived.length?"A shuttle returned to the center.":"The next turn has started."
 draw()
}
get("level").onchange=()=>{index=Number(get("level").value);restart()}
get("reset").onclick=restart
restart()
