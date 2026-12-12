import {el,root,out,element,note,button,read,write,form} from "./ui.js"
import {shareKey,shareCopy,readCopy} from "./share.js"
const remote=location.hash.startsWith(shareKey)
let decks=read("study",[])
let selection=decks[0]?.id
let shared=null
let practice=null
function active(){return remote?shared:decks.find(deck=>deck.id===selection)}
function persist(next){write("study",next);decks=next;render()}
function exact(deck){return deck && typeof deck.title==="string" && deck.title.length<=80 && Array.isArray(deck.cards) &&
  deck.cards.length<=120 && deck.cards.every(card=>card && typeof card.front==="string"&&card.front.length<=180&&typeof card.back==="string"&&card.back.length<=260)}
if(remote){
  root().textContent="Shared deck. You can practice it or save a copy."
  try{const deck=await readCopy();if(!exact(deck))throw new Error("This shared deck is invalid.");shared=deck}
  catch(error){note(error.message)}
}else{
  root().innerHTML=`<form id="form"><label for="title">New deck name</label><input id="title" name="title" maxlength="80" required><button class="primary">Create deck</button></form><label for="decks">Select a deck</label><select id="decks"></select>`
  form(async(data,form)=>{
    const title=data.get("title").trim()
    if(!title||decks.length>=25)throw new Error("Enter a title and keep up to 25 decks.")
    const next={id:crypto.randomUUID(),title,cards:[]}
    selection=next.id;practice=null;persist([...decks,next]);form.reset()
  })
  el("decks").onchange=()=>{selection=el("decks").value;practice=null;render()}
}
function render(){
  const deck=active()
  if (!remote){el("decks").replaceChildren(...decks.map(entry=>new Option(entry.title,entry.id)));el("decks").value=selection??""}
  out().replaceChildren()
  if(!deck){out().textContent="No deck is open.";return}
  out().append(element("h2",deck.title))
  if(practice){
    if(!practice.queue.length){out().append(element("p",`Done. ${practice.correct} correct across ${practice.tries} attempts.`),button("Back to deck",()=>{practice=null;render()}));return}
    const card=practice.queue[0]
    const panel=element("div")
    panel.className="record"
    panel.append(element("h3",card.front))
    if(practice.shown){
      panel.append(element("p",card.back),button("Got it",()=>answer(true)),button("Practice again",()=>answer(false)))
    }else panel.append(button("Reveal answer",()=>{practice.shown=true;render()}))
    out().append(panel,button("End practice",()=>{practice=null;render()}))
    return
  }
  out().append(element("p",`${deck.cards.length} cards`))
  if(deck.cards.length)out().append(button("Practice deck",()=>{practice={queue:deck.cards.slice(),shown:false,correct:0,tries:0};render()}))
  if(remote){
    out().append(button("Save a copy",()=>{
      if(decks.length>=25)throw new Error("You can keep up to 25 decks.")
      write("study",[...decks,{id:crypto.randomUUID(),title:deck.title,cards:deck.cards}])
      location.href="/study/"
    }))
    return
  }
  const edit=cards=>persist(decks.map(item=>item.id===selection?{...item,cards}:item))
  out().append(button("Copy sharing link",async()=>{await shareCopy({title:deck.title,cards:deck.cards});note("Read-only deck link ready.")}),
    button("Delete deck",()=>{if(confirm("Delete this deck?")){const next=decks.filter(item=>item.id!==selection);selection=next[0]?.id;persist(next)}}))
  const panel=element("form")
  const front=Object.assign(element("input"),{required:true,maxLength:180,ariaLabel:"Prompt"})
  const back=Object.assign(element("textarea"),{required:true,maxLength:260,rows:2,ariaLabel:"Answer"})
  const one=element("label","Prompt"),two=element("label","Answer")
  one.append(front);two.append(back);panel.append(one,two,element("button","Add card"))
  panel.onsubmit=event=>{
    event.preventDefault()
    if(!front.value.trim()||!back.value.trim()||deck.cards.length>=120){note("Provide both sides. A deck holds up to 120 cards.");return}
    try{edit([...deck.cards,{front:front.value.trim(),back:back.value.trim()}]);out().querySelector("form input").focus()}catch(error){note(error.message)}
  }
  out().append(panel)
  const cards=element("ol")
  for(const [index,card] of deck.cards.entries()){
    const row=element("li")
    row.append(element("strong",card.front),element("p",card.back),button("Remove",()=>edit(deck.cards.filter((_,i)=>i!==index))))
    cards.append(row)
  }
  out().append(cards)
}
function answer(correct){
 const card=practice.queue.shift()
 practice.tries++
 if(correct)practice.correct++
 else practice.queue.push(card)
 practice.shown=false
 render()
}
render()
