import {get,node,day,read} from "./common.js"
import {seasonFor,seasonNames,seasonKey} from "./season-model.js"
const season=seasonFor(day())
const count=seasonNames.filter((_,index)=>read("best.tile."+seasonKey(season,index),null)!==null).length
const text=Intl.DateTimeFormat(undefined,{timeZone:"UTC",month:"long",year:"numeric"}).format(new Date(season+"-01T00:00:00Z"))
get("stage").append(node("h2",text),node("p",count+"/3 seasonal badges earned"))
for(const [index,label] of seasonNames.entries()){
 const panel=node("article","");panel.className="result"
 const result=read("best.tile."+seasonKey(season,index),null)
 const link=node("a",result===null?"Play board":"Play again")
 link.href="/tile/?mode=season&episode="+index+"&season="+season
 panel.append(node("h3",label),node("p",result===null?"Badge available":"Badge earned · "+result+" moves"),link)
 get("stage").append(panel)
}
