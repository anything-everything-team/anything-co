import {el,root,out,element,note,form,button,table,download} from "./ui.js"
root().innerHTML=`<form id="form"><label>Chart title<input name="title" maxlength="80" value="Weekly visits" required></label>
<label>Caption<input name="caption" maxlength="100"></label><label>One label and number per line, separated by |<textarea name="data" rows="7" maxlength="2600" required>Monday | 28\nTuesday | 34\nWednesday | 49\nThursday | 36\nFriday | 62</textarea></label>
<label>Chart type<select name="kind"><option value="bar">Bar chart</option><option value="line">Line chart</option></select></label><button class="primary">Draw chart</button></form>`
form(data=>{
 const title=data.get("title").trim(),caption=data.get("caption").trim()
 const rows=data.get("data").split(/\r?\n/).map(line=>line.trim()).filter(Boolean).map(line=>{
   const cut=line.lastIndexOf("|"),label=line.slice(0,cut).trim(),amount=line.slice(cut+1).trim()
   return {label,value:Number(amount),valid:cut>0&&label.length<=34&&amount!==""}
 })
 if(!title||!rows.length||rows.length>24||rows.some(row=>!row.valid||!Number.isFinite(row.value)||Math.abs(row.value)>1e9))
   throw new Error("Use a title and 1–24 rows with short labels and valid numbers.")
 const canvas=element("canvas"),line=data.get("kind")==="line"
 canvas.width=1200;canvas.height=730;canvas.ariaLabel=title+" chart"
 canvas.style.display="block";canvas.style.width="100%";canvas.style.maxWidth="980px"
 const ctx=canvas.getContext("2d"),box={x:107,y:128,w:1001,h:420}
 ctx.fillStyle="#f5f8fb";ctx.fillRect(0,0,1200,730)
 ctx.fillStyle="#193344";ctx.font="bold 36px system-ui"
 ctx.fillText(title,70,68,1060)
 const min=Math.min(0,...rows.map(row=>row.value)),max=Math.max(0,...rows.map(row=>row.value))
 const span=max-min||1,toY=value=>box.y+box.h-(value-min)/span*box.h
 const numeric=new Intl.NumberFormat("en",{maximumSignificantDigits:4,notation:"compact"})
 for(let i=0;i<=5;i++){
  const value=min+span*i/5,y=toY(value)
  ctx.strokeStyle="#adc3cd";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(box.x,y);ctx.lineTo(box.x+box.w,y);ctx.stroke()
  ctx.fillStyle="#244252";ctx.font="18px system-ui";ctx.textAlign="right";ctx.fillText(numeric.format(value),box.x-8,y+6)
 }
 const step=box.w/rows.length
 if(line){
   ctx.strokeStyle="#235f70";ctx.lineWidth=5;ctx.beginPath()
   rows.forEach((row,i)=>{const x=box.x+step*(i+.5),y=toY(row.value);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y)})
   ctx.stroke()
 }
 rows.forEach((row,i)=>{
   const x=box.x+step*(i+.5),y=toY(row.value)
   ctx.fillStyle="#235f70"
   if(line){ctx.beginPath();ctx.arc(x,y,7,0,Math.PI*2);ctx.fill()}
   else ctx.fillRect(x-step*.32,Math.min(y,toY(0)),step*.64,Math.max(2,Math.abs(y-toY(0))))
   ctx.save();ctx.translate(x,box.y+box.h+13);ctx.rotate(-.57);ctx.fillStyle="#244252";ctx.font="16px system-ui";ctx.textAlign="right";ctx.fillText(row.label,0,0,160);ctx.restore()
 })
 ctx.fillStyle="#365464";ctx.font="20px system-ui";ctx.textAlign="left";ctx.fillText(caption,70,690,1060)
 out().replaceChildren(canvas,button("Download chart PNG",()=>canvas.toBlob(blob=>{if(blob)download(blob,"chart.png")})),
    table(["Label","Value"],rows.map(row=>[row.label,row.value])))
 note("Chart ready.")
})
