import {get,node,best,read,tone} from "./common.js"
const levels=[
 {size:4,route:[4,5,9,10,6,7],danger:[8,11],extra:{1:10,3:5,13:3}},
 {size:5,route:[10,11,6,7,12,13,18,19],danger:[9,15,24],extra:{1:6,4:5,8:3,16:10,22:12}},
 {size:5,route:[20,21,16,17,12,7,8,13,18,19],danger:[3,14,24],extra:{1:3,2:10,5:5,10:6,11:12,23:6}}
]
const glyphs={1:"╵",2:"╶",3:"└",4:"╷",5:"│",6:"┌",7:"├",8:"╴",9:"┘",10:"─",11:"┴",12:"┐",13:"┤",14:"┬",15:"┼"}
const vectors=[[0,-1],[1,0],[0,1],[-1,0]]
get("stage").innerHTML=`<div class="stats"><span id="moves"></span><span id="flow"></span><span id="best"></span></div>
<div id="water-board" class="board" role="group" aria-label="River tiles"></div><div class="actions"><label>Board
<select id="level">${levels.map((_,index)=>`<option value="${index}">River ${index+1}</option>`).join("")}</select></label><button id="reset">Restart</button><button id="next" hidden>Next river</button></div><p class="status" id="status" role="status"></p>`
const board=get("water-board"),status=get("status")
let index=0,tiles=[],level,moves=0,finished=false
const rotate=value=>((value<<1)&15)|(value>>3)
function neighbor(n,dir){
 const [dx,dy]=vectors[dir],x=n%level.size+dx,y=Math.floor(n/level.size)+dy
 return x<0||x>=level.size||y<0||y>=level.size ? -1:y*level.size+x
}
function dir(a,b){return vectors.findIndex((_,i)=>neighbor(a,i)===b)}
function start(){
 level=levels[index];moves=0;finished=false
 tiles=Array(level.size**2).fill(0)
 for(const [i,item] of level.route.entries()){
   const sides=[level.route[i-1],level.route[i+1]].filter(n=>n!==undefined)
   tiles[item]=sides.reduce((value,n)=>value|(1<<dir(item,n)),0)
 }
 for(const [tile,value] of Object.entries(level.extra))tiles[tile]=value
 tiles=tiles.map((value,n)=>{
   if(n===level.route[0]||n===level.route.at(-1))return value
   for(let count=0;count<(n%3)+1;count++)value=rotate(value)
   return value
 })
 board.style.setProperty("--side",level.size)
 status.textContent="Rotate the river tiles to connect the spring and the garden."
 draw()
}
function measure(){
 const wet=new Set([level.route[0]])
 const queue=[...wet]
 let flood=false
 while(queue.length){
   const n=queue.shift()
   for(let d=0;d<4;d++)if(tiles[n]&(1<<d)){
     const next=neighbor(n,d)
     if(level.danger.includes(next)){flood=true;continue}
     if(next<0||wet.has(next)||!(tiles[next]&(1<<((d+2)%4))))continue
     wet.add(next);queue.push(next)
   }
 }
 return {wet,flood,goal:wet.has(level.route.at(-1))}
}
function draw(focus){
 const {wet,flood,goal}=measure()
 const won=goal&&!flood
 if(won&&!finished){finished=true;best("paper."+index,moves,true);tone(true)}
 get("moves").textContent=moves+" rotations"
 get("flow").textContent=flood?"Road flooded":goal?"Garden watered":"Garden dry"
 const score=read("best.paper."+index,null);get("best").textContent=score===null?"No best yet":"Best "+score
 get("next").hidden=!finished||index===levels.length-1
 board.replaceChildren(...tiles.map((value,n)=>{
   const start=n===level.route[0],end=n===level.route.at(-1),road=level.danger.includes(n)
   const cell=node("button",start?"S":end?"G":road?"×":glyphs[value]??"")
   cell.className="cell"+(wet.has(n)?" path":"")+(road||!value?" wall":"")
   const sides=vectors.flatMap((_,i)=>value&(1<<i)?[["north","east","south","west"][i]]:[])
   cell.ariaLabel=`Row ${Math.floor(n/level.size)+1}, column ${n%level.size+1}: ${start?"Spring":end?"Garden":road?"Road":sides.join(" and ")||"Empty"}`
   cell.disabled=start||end||road||!value||finished
   cell.onclick=()=>{tiles[n]=rotate(tiles[n]);moves++;tone();draw(n)}
   return cell
 }))
 if(won)status.textContent="Garden watered and road dry. River complete!"
 else if(focus!==undefined)status.textContent=flood?"Water reached a road. Rotate a tile to block the leak.":"River tile rotated."
 board.children[focus]?.focus()
}
get("level").onchange=()=>{index=Number(get("level").value);start()}
get("reset").onclick=start
get("next").onclick=()=>{index++;get("level").value=index;start()}
start()
