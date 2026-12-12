import {root,out,element,note,form,button,download} from "./ui.js"
root().innerHTML=`<form id="form"><label>Names, one per line<textarea name="names" rows="7" maxlength="6000" required></textarea></label>
<label>Number of groups<input name="count" type="number" min="2" max="12" value="3" required></label>
<label>Keep together (one pair per line, separated by a comma)<textarea name="together" rows="3" maxlength="6000"></textarea></label>
<label>Keep apart (one pair per line, separated by a comma)<textarea name="apart" rows="3" maxlength="6000"></textarea></label><button class="primary">Make groups</button></form>`
const lines=value=>value.split(/\r?\n/).map(line=>line.trim()).filter(Boolean)
function rules(value,names){
 return lines(value).map(line=>{
   const namesOnLine=line.split(",").map(item=>item.trim())
   const mapped=namesOnLine.map(name=>names.indexOf(name))
   if(mapped.length!==2||mapped.some(index=>index<0)||mapped[0]===mapped[1])throw new Error("Use two different names from the list for each rule: "+line)
   return mapped
 })
}
form(data=>{
  const names=lines(data.get("names")),count=Number(data.get("count"))
  if(names.length>80||names.length<count||new Set(names).size!==names.length)throw new Error("Use distinct names for between "+count+" and 80 people.")
  const parent=names.map((_,index)=>index)
  const find=i=>parent[i]===i?i:(parent[i]=find(parent[i]))
  for(const [a,b] of rules(data.get("together"),names))parent[find(a)]=find(b)
  const members=new Map()
  for(const [index,name] of names.entries()){
    const part=find(index)
    if(!members.has(part))members.set(part,[])
    members.get(part).push(name)
  }
  const blocked=new Map()
  for(const [a,b] of rules(data.get("apart"),names)){
    const left=find(a),right=find(b)
    if(left===right)throw new Error("Some people are required to stay both together and apart.")
    for(const [x,y] of [[left,right],[right,left]]){
      if(!blocked.has(x))blocked.set(x,new Set())
      blocked.get(x).add(y)
    }
  }
  const order=[...members.keys()].map(key=>({key,random:crypto.getRandomValues(new Uint32Array(1))[0]})).sort((a,b)=>
    (blocked.get(b.key)?.size??0)-(blocked.get(a.key)?.size??0)||members.get(b.key).length-members.get(a.key).length||a.random-b.random)
  const biggest=Math.ceil(names.length/count),minimum=Math.floor(names.length/count)
  const groups=Array.from({length:count},()=>({ids:[],size:0}))
  let tries=0
  function pick(index){
    if(++tries>80000)return false
    if(index===order.length)return groups.every(group=>group.size>=minimum)
    const {key}=order[index],size=members.get(key).length
    for(const group of groups.slice().sort((a,b)=>a.size-b.size)){
      if(group.size+size>biggest||group.ids.some(id=>blocked.get(key)?.has(id)))continue
      const empty=!group.size
      group.size+=size;group.ids.push(key)
      if(pick(index+1))return true
      group.ids.pop();group.size-=size
      if(empty)break
    }
    return false
  }
  if(!pick(0))throw new Error("Couldn’t find balanced groups with these rules. Try another group count or loosen a rule.")
  out().replaceChildren()
  const results=groups.map(group=>group.ids.flatMap(id=>members.get(id)))
  for(const [index,group] of results.entries()){
    const card=element("article")
    card.className="record"
    card.append(element("h2","Group "+(index+1)),element("p",group.join(", ")))
    out().append(card)
  }
  out().append(button("Download groups",()=>download(new Blob([results.map((group,index)=>"Group "+(index+1)+"\n"+group.join("\n")).join("\n\n")],
    {type:"text/plain"}),"groups.txt")))
  note("Groups are ready.")
})
