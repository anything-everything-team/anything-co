import {get,node,read,save,best,copy,tone} from "./common.js"
const kinds={
  sun:{label:"Sunbell",glyph:"✿"},
  mint:{label:"Mintleaf",glyph:"✦"},
  violet:{label:"Violet",glyph:"✤"}
}
const levels=[
  {name:"Window Box",seeds:{sun:2,mint:2,violet:0},target:{sun:1,mint:1,violet:0},rocks:[7,17],water:4,days:2},
  {name:"Rain Garden",seeds:{sun:4,mint:2,violet:2},target:{sun:2,mint:1,violet:1},rocks:[3,6,10,14,16,21],water:4,days:3},
  {name:"Twilight Patch",seeds:{sun:2,mint:4,violet:4},target:{sun:1,mint:2,violet:2},rocks:[1,5,8,12,16,19,22],water:4,days:3}
]
const keys=Object.keys(kinds)
const candidate=Number(new URLSearchParams(location.search).get("level"))-1
let level=levels[candidate] ? candidate : 0
const fresh=()=>({tiles:Array(25).fill(null),remaining:{...levels[level].seeds},picked:{sun:0,mint:0,violet:0},day:0,water:levels[level].water,phase:"play"})
let state=read("garden.save."+level,fresh())
let selected="sun"
let action="plant"
let focused=0
const stage=get("stage")
stage.innerHTML=`
<div class="stats"><span id="patch"></span><span id="garden-day"></span><span id="water"></span><span id="harvested"></span></div>
<div id="garden-board" class="board" role="group" aria-label="Five by five garden"></div>
<p class="inventory" id="inventory"></p><div class="actions seeds" id="seed-picker"></div>
<div class="actions" id="garden-actions"><button id="water-mode">Water</button><button id="harvest-mode">Harvest</button><button id="sleep">End day</button>
<button id="garden-reset">Restart garden</button><button id="garden-next" hidden>Next garden</button><button id="garden-share" hidden>Share result</button></div>
<p class="status" id="garden-msg" role="status"></p>`
const board=get("garden-board")
board.style.setProperty("--side","5")
const status=get("garden-msg")
const tiles=Array.from({length:25},(_,i)=>{
  const cell=node("button","")
  cell.addEventListener("click",()=>{focused=i;use(i)})
  board.append(cell)
  return cell
})
const seeds=keys.map(key=>{
  const button=node("button",kinds[key].label)
  button.onclick=()=>{selected=key;action="plant";status.textContent="Choose an empty tile to plant "+kinds[key].label+".";draw()}
  get("seed-picker").append(button)
  return button
})
const key=()=>"garden.save."+level
function neighbors(i) {
  const col=i%5,row=Math.floor(i/5)
  return [col?i-1:-1,col<4?i+1:-1,row?i-5:-1,row<4?i+5:-1].filter(n=>n>=0)
}
function draw() {
  const plan=levels[level]
  const total=keys.reduce((sum,k)=>sum+state.picked[k],0)
  const goal=keys.reduce((sum,k)=>sum+plan.target[k],0)
  get("patch").textContent=plan.name
  get("garden-day").textContent=`Nights passed ${state.day}/${plan.days}`
  get("water").textContent=state.water+" water"
  get("harvested").textContent=`${total}/${goal} pairs`
  get("inventory").textContent=keys.filter(k=>plan.seeds[k]).map(k=>`${kinds[k].label}: ${state.remaining[k]} seeds · ${state.picked[k]}/${plan.target[k]} pairs`).join("  |  ")
  for(const [j,k] of keys.entries()) {
    seeds[j].hidden=!plan.seeds[k]
    seeds[j].classList.toggle("selected",action==="plant"&&selected===k)
    seeds[j].setAttribute("aria-pressed",String(action==="plant"&&selected===k))
    seeds[j].disabled=state.phase!=="play" || state.remaining[k]===0
  }
  for (let i=0;i<tiles.length;i++) {
    const tile=tiles[i]
    const flower=state.tiles[i]
    const rock=plan.rocks.includes(i)
    tile.className="cell"+(rock?" wall":"")+(flower ? " "+flower.kind+" "+(flower.bloom?"bloom":"seed")+(flower.watered?" watered":"") : "")
    tile.textContent=rock ? "■" : flower ? (flower.bloom?kinds[flower.kind].glyph:flower.watered?"●":"·") : ""
    tile.tabIndex=i===focused ? 0 : -1
    tile.setAttribute("aria-label",`Row ${Math.floor(i/5)+1}, column ${i%5+1}: ${rock?"rock":flower?kinds[flower.kind].label+" "+(flower.bloom?"in bloom":flower.watered?"watered seed":"seed"):"empty"}`)
  }
  for(const [id,mode] of [["water-mode","water"],["harvest-mode","harvest"]]) {
    const button=get(id)
    button.classList.toggle("selected",action===mode)
    button.setAttribute("aria-pressed",String(action===mode))
    button.disabled=state.phase!=="play"
  }
  get("sleep").disabled=state.phase!=="play" || state.day>=plan.days
  get("garden-next").hidden=state.phase!=="won" || level===levels.length-1
  get("garden-share").hidden=state.phase!=="won"
}
function notify(message) {status.textContent=message}
function finishMove(message) {
  const plan=levels[level]
  if(keys.every(k=>state.picked[k]>=plan.target[k])) {
    state.phase="won"
    const fastest=best("garden."+level,state.day,true)
    message=`${plan.name} complete in ${state.day} night${state.day===1?"":"s"}. Your best: ${fastest}.`
    tone(true)
  } else {
    tone()
    if(state.day>=plan.days && !state.tiles.some((flower,j)=>flower?.bloom && neighbors(j).some(n=>state.tiles[n]?.bloom&&state.tiles[n].kind===flower.kind))) {
      state.phase="lost"
      message="The last night is over and there are no pairs left. Restart to try another layout."
    }
  }
  save(key(),state)
  draw()
  notify(message)
}
function use(i) {
  if (state.phase!=="play") return
  if (levels[level].rocks.includes(i)) {notify("That tile is a rock.");return}
  const flower=state.tiles[i]
  if(action==="plant") {
    if (state.day>=levels[level].days) {notify("The last night has passed. Harvest any pairs that are ready.");return}
    if(flower || !state.remaining[selected]) {notify(flower?"Choose an empty tile.":"Choose a seed you still have.");return}
    state.tiles[i]={kind:selected,watered:false,bloom:false}
    state.remaining[selected]--
    finishMove(kinds[selected].label+" planted.")
    return
  }
  if(action==="water") {
    if (!flower || flower.bloom || flower.watered || !state.water || state.day>=levels[level].days) {
      notify(!state.water?"Out of water. End the day to refill.":"Choose an unwatered seed before the last night.")
      return
    }
    flower.watered=true
    state.water--
    finishMove("Seed watered.")
    return
  }
  const pair=flower?.bloom && neighbors(i).find(n=>state.tiles[n]?.bloom && state.tiles[n].kind===flower.kind)
  if(pair===false || pair===undefined || pair===null) {notify("Choose a bloom next to another bloom of the same type.");return}
  state.tiles[i]=null
  state.tiles[pair]=null
  state.picked[flower.kind]++
  finishMove(kinds[flower.kind].label+" pair harvested.")
}
board.addEventListener("keydown",event=>{
  const moves={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}
  if(!Object.hasOwn(moves,event.key)) return
  const [dx,dy]=moves[event.key]
  event.preventDefault()
  const x=focused%5+dx,y=Math.floor(focused/5)+dy
  if(x<0||x>=5||y<0||y>=5) return
  focused=y*5+x
  draw()
  tiles[focused].focus()
})
get("water-mode").onclick=()=>{action="water";notify("Choose a seed to water.");draw()}
get("harvest-mode").onclick=()=>{action="harvest";notify("Choose one of two neighboring matching blooms.");draw()}
get("sleep").onclick=()=>{
  state.day++
  for(const flower of state.tiles) if(flower?.watered) {flower.watered=false;flower.bloom=true}
  state.water=state.day<levels[level].days ? levels[level].water : 0
  action="harvest"
  finishMove(state.day===levels[level].days ? "Last night complete. Harvest your remaining pairs." : "Morning has arrived. Harvest ready pairs or plant more.")
}
get("garden-reset").onclick=()=>{
  if(state.phase==="play" && state.tiles.some(Boolean) && !confirm("Restart this garden?")) return
  state=fresh()
  selected="sun"
  action="plant"
  save(key(),state)
  draw()
  notify("Garden ready. Choose a seed and an empty tile.")
}
get("garden-next").onclick=()=>{location.href="/garden/?level="+(level+2)}
get("garden-share").onclick=()=>copy(`Pocket Garden · ${levels[level].name} · ${state.day} nights\n${location.origin}/garden/?level=${level+1}`,status,"Garden result copied.")
draw()
notify(state.phase==="won" ? "Garden complete." : state.phase==="lost" ? "No pairs remain. Restart to try a new layout." : "Choose a seed and an empty tile.")
