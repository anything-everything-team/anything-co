import {zipSync} from "fflate"
import {root,out,element,note,form,download} from "./ui.js"
root().innerHTML=`<form id="form"><label for="images">Images</label><input id="images" name="images" type="file" accept="image/png,image/jpeg,image/webp,image/avif,image/gif" multiple required>
<div class="field-pair"><div><label for="width">Width (px)</label><input id="width" name="width" type="number" min="1" max="4096" value="1200" required></div>
<div><label for="height">Height (px)</label><input id="height" name="height" type="number" min="1" max="4096" value="1200" required></div>
<div><label for="scale">Fit</label><select id="scale" name="scale"><option value="fit">Keep entire image</option><option value="crop">Center crop</option></select></div>
<div><label for="format">Format</label><select id="format" name="format"><option value="image/webp">WebP</option><option value="image/png">PNG</option><option value="image/jpeg">JPEG</option></select></div></div>
<button class="primary">Convert and download ZIP</button></form>`
form(async data=>{
  const files=data.getAll("images").filter(file=>file.size)
  if(!files.length || files.length>30 || files.reduce((total,file)=>total+file.size,0)>60e6)
    throw new Error("Choose 1–30 images totaling 60 MB or less.")
  const width=Number(data.get("width")),height=Number(data.get("height"))
  const crop=data.get("scale")==="crop",mime=data.get("format")
  const suffix=mime==="image/jpeg"?"jpg":mime.split("/")[1]
  const generated=Object.create(null),names=[]
  for(const [i,file] of files.entries()){
    note(`Converting ${i+1} of ${files.length}…`)
    const bitmap=await createImageBitmap(file).catch(()=>{throw new Error("Could not open "+file.name+".")})
    if(bitmap.width*bitmap.height>50e6){bitmap.close();throw new Error("The image is too large: "+file.name)}
    const fit=Math.min(width/bitmap.width,height/bitmap.height)
    const scale=crop ? Math.max(width/bitmap.width,height/bitmap.height) : Math.min(1,fit)
    const canvas=document.createElement("canvas")
    canvas.width=crop?width:Math.max(1,Math.round(bitmap.width*scale))
    canvas.height=crop?height:Math.max(1,Math.round(bitmap.height*scale))
    const context=canvas.getContext("2d")
    if(mime==="image/jpeg"){context.fillStyle="#fff";context.fillRect(0,0,canvas.width,canvas.height)}
    const size=[bitmap.width*scale,bitmap.height*scale]
    context.drawImage(bitmap,(canvas.width-size[0])/2,(canvas.height-size[1])/2,...size)
    bitmap.close()
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,mime,.9))
    if(!blob || blob.type!==mime) throw new Error("This browser could not export the selected format.")
    const stem=file.name.replace(/\.[^.]+$/,"").replace(/[\\/\x00-\x1f]/g,"-").slice(0,100)||"image"
    const name=`${i+1}-${stem}.${suffix}`
    generated[name]=new Uint8Array(await blob.arrayBuffer())
    names.push(element("li",`${name} · ${canvas.width} × ${canvas.height}`))
  }
  const list=element("ul")
  list.append(...names)
  out().replaceChildren(list)
  download(new Blob([zipSync(generated,{level:0})],{type:"application/zip"}),"converted-images.zip")
  note(`${files.length} images converted.`)
})
