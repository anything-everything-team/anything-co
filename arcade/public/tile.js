import {get,node,day,best,read,copy,tone} from "./common.js"
import {seasonFor,seasonKey,seasonNames,validSeason} from "./season-model.js"
import {size,adjacent,index,routePuzzle,makePuzzle,encode,decode} from "./tile-model.js"
const stage=get("stage")
const mode=new URLSearchParams(location.search).get("mode")
const shared=location.hash.match(/^#board=([\w-]+)$/)
const custom=shared && decode(shared[1])
const workshop=mode==="workshop" && !custom
const daily=mode==="daily" && !custom
const today=day()
const seasonMode=mode==="season"&&!custom
const todaySeason=seasonFor(today)
const params=new URLSearchParams(location.search)
const asked=params.get("season")
const season=validSeason(asked,todaySeason)?asked:todaySeason
const episode=Math.min(2,Math.max(0,Number.parseInt(params.get("episode"),10)||0))
const param=new URLSearchParams(location.search).get("date")
const challengeDay=/^\d{4}-\d{2}-\d{2}$/.test(param ?? "") && param<=today ? param : today
const playKey=daily ? "daily."+challengeDay : "levels"
let level=Math.min(3,Math.max(0,parseInt(new URLSearchParams(location.search).get("level"),10)-1 || 0))
let puzzle
let route=[]
let blocked=new Set()
let moves=0
let finished=false
let editWalls=false
let resultText=""
const altMode=seasonMode ? "Season · "+seasonNames[episode] : custom ? "Shared board" : daily ? "Daily · "+challengeDay : "Level "+(level+1)
stage.innerHTML=`
<div class="stats"><span id="tile-level"></span><span id="steps"></span><span id="record"></span></div>
<div id="board" class="board" role="group" aria-label="Six by six tile board"></div>
<div class="actions"><button id="undo">Undo</button><button id="reset">Reset</button>
<button id="next" hidden>Next level</button><button id="wall-toggle" hidden>Draw walls</button>
<button id="tile-share" hidden></button></div>
<p class="status" id="notice" role="status"></p>`
const board=get("board")
const status=get("notice")
const cells=Array.from({length:36},(_,n)=>{
  const cell=node("button","")
  cell.className="cell"
  cell.addEventListener("click",()=>act(n))
  board.append(cell)
  return cell
})
const side=get("side")
const sidebar=node("div","")
sidebar.className="actions"
for (const [label,href] of [["Standard levels","/tile/"],["Daily challenge","/tile/?mode=daily"],["Level workshop","/tile/?mode=workshop"],["Arcade Seasons","/seasons/"],["Community gallery","/gallery/"]]) {
  const link=node("a",label)
  link.href=href
  sidebar.append(link)
}
side.append(sidebar)
const key=()=> "tile."+(seasonMode ? seasonKey(season,episode) : daily ? playKey : custom ? "custom."+shared[1] : "level."+(level+1))
function load() {
  puzzle=workshop ? null : seasonMode ? makePuzzle(seasonKey(season,episode),1+episode) : custom || makePuzzle(daily ? challengeDay : "tile-level-"+level,daily ? 1+(Number(challengeDay.slice(-2))%3) : level)
  blocked=new Set(puzzle?.walls ?? [])
  route=puzzle ? [puzzle.start] : []
  moves=0
  finished=false
  resultText=""
  status.textContent=workshop ? "Draw a route of at least six tiles. Switch to walls to block off unused tiles." : "Choose the tile next to S to begin."
  render()
}
function render() {
  const view=workshop ? (route.length ? routePuzzle(route) : null) : puzzle
  get("tile-level").textContent=workshop ? (editWalls ? "Workshop · walls" : "Workshop · route") : custom || daily || seasonMode ? altMode : "Level "+(level+1)
  get("steps").textContent=workshop ? route.length+" route tiles" : moves+" moves"
  const record=read("best."+key(),null)
  get("record").textContent=workshop ? blocked.size+" walls" : record===null ? "No best yet" : "Best "+record
  get("undo").disabled=workshop ? !route.length : route.length<=1 || finished
  get("wall-toggle").hidden=!workshop
  get("wall-toggle").textContent=editWalls ? "Draw route" : "Draw walls"
  get("next").hidden=workshop || Boolean(custom) || daily || seasonMode || !finished || level===3
  const share=get("tile-share")
  share.hidden=workshop ? route.length<6 : !finished
  share.textContent=workshop ? "Copy playable level" : "Share result"
  for(let n=0;n<cells.length;n++) {
    const cell=cells[n]
    const checkpoint=view?.checkpoints.indexOf(n) ?? -1
    const wall=blocked.has(n)
    const used=route.includes(n)
    let label=wall ? "Wall" : "Open"
    let char=wall ? "·" : ""
    if (n===view?.start) {label="Start";char="S"}
    else if (n===view?.finish && n!==view?.start) {label="Finish";char="F"}
    else if (checkpoint>=0) {label="Checkpoint "+(checkpoint+1);char=String(checkpoint+1)}
    else if (used) {label="Path";char="•"}
    cell.className="cell"+(wall?" wall":"")+(used?" path":"")+(n===route.at(-1)?" current":"")+(checkpoint>=0?" check":"")+(n===view?.finish?" end":"")
    cell.textContent=char
    cell.setAttribute("aria-label",`Row ${Math.floor(n/6)+1}, column ${n%6+1}: ${label}`)
    cell.tabIndex=n===(route.at(-1) ?? 0) ? 0 : -1
  }
}
function undo() {
  if (get("undo").disabled) return
  route.pop()
  if (!workshop) moves++
  status.textContent="Previous move undone."
  render()
}
function act(n) {
  if(n<0 || n>35 || finished) return
  if (workshop && editWalls) {
    if(route.includes(n)) {status.textContent="A wall can’t cover your route.";return}
    if (blocked.has(n)) blocked.delete(n)
    else blocked.add(n)
    render()
    return
  }
  if(n===route.at(-2)) {undo();return}
  if (blocked.has(n) || route.includes(n) || (route.length && !adjacent(route.at(-1),n))) {
    status.textContent="Choose an unused neighboring tile."
    return
  }
  if (!workshop) {
    const pending=puzzle.checkpoints.find(checkpoint=>!route.includes(checkpoint))
    const checkpoint=puzzle.checkpoints.includes(n)
    if ((checkpoint && n!==pending) || (n===puzzle.finish && pending!==undefined)) {
      status.textContent="Visit the numbered checkpoints in order before finishing."
      return
    }
    moves++
  }
  route.push(n)
  tone()
  if (!workshop && n===puzzle.finish) {
    finished=true
    best(key(),moves,true)
    tone(true)
    resultText=`Tile Trail · ${get("tile-level").textContent} · solved in ${moves} moves`
    status.textContent=resultText+(seasonMode ? ". Seasonal badge earned." : ".")
  } else {
    const pending=puzzle?.checkpoints.findIndex(checkpoint=>!route.includes(checkpoint))
    status.textContent=workshop ? route.length+" route tiles drawn." : pending>=0 ? "Head to checkpoint "+(pending+1)+"." : "All checkpoints cleared. Head to F."
  }
  render()
}
board.addEventListener("keydown",event=>{
  const arrow={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[event.key]
  const current=route.at(-1) ?? 0
  if (event.key==="Backspace") {event.preventDefault();undo();cells[route.at(-1)??0].focus();return}
  if (!arrow) return
  event.preventDefault()
  const x=current%size+arrow[0],y=Math.floor(current/size)+arrow[1]
  if(x>=0&&x<size&&y>=0&&y<size) act(index(x,y))
  cells[route.at(-1)??0].focus()
})
get("undo").onclick=undo
get("reset").onclick=load
get("next").onclick=()=>{level++;load()}
get("wall-toggle").onclick=()=>{editWalls=!editWalls;render()}
get("tile-share").onclick=()=>{
  if(workshop) {
    const url=location.origin+"/tile/#board="+encode(routePuzzle(route,[...blocked]))
    void copy(url,status,"Playable level link copied.")
  } else {
    const url=new URL("/tile/",location.origin)
    if(seasonMode){url.searchParams.set("mode","season");url.searchParams.set("episode",episode);url.searchParams.set("season",season)}
    else if(daily) {url.searchParams.set("mode","daily");url.searchParams.set("date",challengeDay)}
    else if(custom) url.hash=location.hash
    else url.searchParams.set("level",level+1)
    void copy(resultText+"\n"+url.href,status,"Result and puzzle link copied.")
  }
}
load()
if(shared && !custom) status.textContent="This shared board is invalid. A standard puzzle is open instead."
