import {el,element,root,out,note,download,button} from "./ui.js"
root().innerHTML=`<form><div class="field-pair"><label>Paper<select id="paper"><option value="letter">US Letter</option><option value="a4">A4</option><option value="square">Square</option></select></label>
<label>Design<select id="palette"><option value="forest">Forest</option><option value="warm">Warm paper</option><option value="night">Night sky</option></select></label></div>
<label>Headline<input id="headline" maxlength="75" value="Community Movie Night"></label><label>Details<textarea id="details" rows="4" maxlength="500">Friday at 7 PM\nCommunity Center\nBring a blanket and a snack.</textarea></label><label>Image (optional)<input id="picture" type="file" accept="image/png,image/jpeg,image/webp"></label></form>`
const themes={forest:["#173a38","#f4fff3","#e5d074"],warm:["#f6ead8","#2f211e","#a3412c"],night:["#18203c","#f7f4ff","#d2b2ff"]}
const sizes={letter:[1275,1650],a4:[1240,1754],square:[1320,1320]}
const canvas=element("canvas")
canvas.className="print-canvas"
canvas.ariaLabel="Poster preview"
const context=canvas.getContext("2d")
const printStyle=element("style")
document.head.append(printStyle)
let image=null,attempt=0
function wrap(text,limit) {
 const rows=[]
 for(const paragraph of text.split(/\r?\n/)){
   let line=""
   for(const word of paragraph.split(/\s+/).filter(Boolean)){
     if(context.measureText(line+" "+word).width<=limit){line+=(line?" ":"")+word;continue}
     if(line){rows.push(line);line=""}
     for(const char of word){if(context.measureText(line+char).width>limit){rows.push(line);line=""}line+=char}
   }
   rows.push(line)
 }
 return rows
}
function draw(){
 const preset=el("paper").value
 const [w,h]=sizes[preset]
 const physical={letter:"8.5in 11in",a4:"210mm 297mm",square:"8in 8in"}[preset]
 printStyle.textContent=`@page{size:${physical};margin:0}`
 canvas.width=w;canvas.height=h
 const [bg,text,accent]=themes[el("palette").value]
 context.fillStyle=bg;context.fillRect(0,0,w,h)
 context.strokeStyle=accent;context.lineWidth=5;context.strokeRect(35,35,w-70,h-70)
 const pad=Math.round(w*.11)
 context.fillStyle=accent;context.fillRect(pad,pad,w*.2,10)
 context.textBaseline="top"
 const heading=el("headline").value
 let size=Math.round(w*.091)
 let lines
 do {context.font=`bold ${size}px system-ui`;lines=wrap(heading,w-2*pad);size-=2} while(lines.length>3&&size>44)
 context.fillStyle=text
 let y=pad+50
 for(const line of lines){context.fillText(line,pad,y);y+=size*1.13}
 if(image){
  const desired=Math.min(Math.round(h*.29),h-y-250)
  if(desired>80){
   const box=[w-2*pad,desired],scale=Math.max(box[0]/image.width,box[1]/image.height)
   context.save();context.beginPath();context.rect(pad,y+26,...box);context.clip()
   context.drawImage(image,pad+(box[0]-image.width*scale)/2,y+26+(box[1]-image.height*scale)/2,image.width*scale,image.height*scale);context.restore()
   y+=desired+48
  }
 }
 const details=el("details").value
 let bodySize=45
 do {context.font=`500 ${bodySize}px system-ui`;lines=wrap(details,w-2*pad);if(y+lines.length*bodySize*1.28<=h-pad)break;bodySize-=2} while(bodySize>20)
 context.fillStyle=text
 for(const line of lines){if(y+bodySize>h-pad)break;context.fillText(line,pad,y);y+=bodySize*1.28}
}
root().addEventListener("input",event=>{if(event.target.id!=="picture")draw()})
el("picture").onchange=async event=>{
 const id=++attempt
 const file=event.target.files[0]
 try {
  const next=file?await createImageBitmap(file):null
  if(id!==attempt){next?.close();return}
  if(next && next.width*next.height>40e6){next.close();throw new Error("Choose a smaller image.")}
  image?.close();image=next;draw()
 }catch(error){note(error.message)}
}
const tools=element("div");tools.className="buttons noprint"
tools.append(button("Download PNG",()=>canvas.toBlob(blob=>{if(blob)download(blob,"poster.png")})),button("Print or save as PDF",()=>window.print()))
out().append(tools,canvas)
draw()
