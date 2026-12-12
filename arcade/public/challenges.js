import {get,node,day,read} from "./common.js"
import {courses} from "./orbit-model.js"
const date=Intl.DateTimeFormat(undefined,{dateStyle:"medium",timeZone:"UTC"})
const start=Date.parse(day()+"T00:00:00Z")
for(let i=0;i<7;i++) {
  const d=new Date(start-i*86400000)
  const key=d.toISOString().slice(0,10)
  const result=read("best.tile.daily."+key,null)
  const link=node("a","")
  link.href="/tile/?mode=daily&date="+key
  link.append(node("strong",i===0?"Today · "+date.format(d):date.format(d)),node("span",result===null?"Play puzzle":result+" moves"))
  get("dailies").append(link)
}
const rows=[
  ...Array.from({length:4},(_,i)=>["Tile Trail · Level "+(i+1),"tile.level."+(i+1),value=>value+" moves"]),
  ...courses.map((course,i)=>[course.name,"orbit."+i,value=>(value/100).toFixed(2)+" s"]),
  ...["Window Box","Rain Garden","Twilight Patch"].map((name,i)=>[name,"garden."+i,value=>value+" nights"])
]
for(const [label,key,format] of rows) {
  const value=read("best."+key,null)
  const line=node("div","")
  line.className="challenge-line"
  line.append(node("strong",label),node("span",value===null?"—":format(value)))
  get("bests").append(line)
}
