import {get,node,best,copy,tone} from "./common.js"
const cases=[
 {title:"The Lantern Wing",places:["Window alcove","Center plinth","North cabinet","Reading table"],objects:["Compass","Letter","Lantern","Shell"],
  answer:[2,0,3,1],a:["The item in the window alcove gives light.","The compass is on a plinth or in a cabinet."],
  b:["The shell is in the north cabinet.","The letter is on a table." ]},
 {title:"The Collector’s Note",places:["Blue stand","Red stand","Green stand","Gold stand"],objects:["Seed packet","Sketch","Stone","Key"],
  answer:[3,0,1,2],a:["The key sits on a blue or gold stand.","The seed packet is on the red stand."],
  b:["The stone is on the gold stand.","The sketch is on the green stand."]},
 {title:"A Room of Small Things",places:["First shelf","Second shelf","Third shelf","Fourth shelf"],objects:["Pocket watch","Paint brush","Map fold","Teacup"],
  answer:[1,3,0,2],a:["The paint brush comes before the teacup, with no shelf between them.","The map fold is on the last shelf."],
  b:["The pocket watch is on the third shelf.","The teacup isn’t on the first shelf."]}
]
const params=new URLSearchParams(location.search)
let index=Math.max(0,Math.min(cases.length-1,Number.parseInt(params.get("case"),10)-1||0))
let mode=["A","B"].includes(params.get("clues"))?params.get("clues"):"both"
let attempts=0
get("stage").innerHTML=`<div class="stats"><span id="case"></span><span id="attempts"></span></div>
<div class="actions"><label>Case<select id="level">${cases.map((entry,i)=>`<option value="${i}">${entry.title}</option>`).join("")}</select></label><label>Clues<select id="mode"><option value="both">All clues</option><option>A</option><option>B</option></select></label><button id="partner">Copy partner link</button></div>
<ul id="clues" class="clue-list"></ul><form id="positions"></form><p class="status" id="status" role="status"></p>`
function reset(){
 const room=cases[index]
 get("case").textContent=room.title;get("attempts").textContent=attempts+" checks"
 get("mode").value=mode;get("level").value=index
 const clues=mode==="A"?room.a:mode==="B"?room.b:[...room.a,...room.b]
 get("clues").replaceChildren(...clues.map(clue=>node("li",clue)))
 const form=get("positions")
 form.replaceChildren(...room.places.map((place,i)=>{
   const label=node("label",place)
   const field=node("select","");field.name="slot"+i;field.required=true
   field.append(new Option("Choose an object",""),...room.objects.map((object,index)=>new Option(object,index)))
   label.append(field);return label
 }))
 form.append(node("button","Check exhibits"))
 form.onsubmit=event=>{
   event.preventDefault()
   const numbers=Array.from(new FormData(form).values(),Number)
   if(new Set(numbers).size!==numbers.length){get("status").textContent="Use each object once.";return}
   attempts++;get("attempts").textContent=attempts+" checks"
   const count=numbers.filter((item,i)=>item===room.answer[i]).length
   if(count===room.answer.length){
      best("museum."+index,attempts,true);tone(true);get("status").textContent="Case solved. All exhibits are correct."
      for(const control of form.elements)control.disabled=true
   }else{tone();get("status").textContent=`${count} of ${room.answer.length} exhibits are correct. Check the clues again.`}
 }
}
get("mode").onchange=()=>{mode=get("mode").value;reset()}
get("level").onchange=()=>{index=Number(get("level").value);attempts=0;get("status").textContent="";reset()}
get("partner").onclick=()=>{
 const partner=mode==="B"?"A":"B"
 if(mode==="both"){mode="A";reset()}
 void copy(location.origin+"/museum/?case="+(index+1)+"&clues="+partner,get("status"),"Player "+partner+" clue link copied.")
}
reset()
