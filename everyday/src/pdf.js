import {PDFDocument, degrees} from "pdf-lib"
import {el,root,out,note,download,element,button} from "./ui.js"
root().innerHTML=`<label for="files">PDF files</label><input id="files" type="file" accept=".pdf,application/pdf" multiple>
<div class="buttons"><button id="combine" type="button" class="primary">Download combined PDF</button><button id="split" type="button">Download each page as ZIP</button></div>`
import {zipSync} from "fflate"
const get=el
let pages=[]
let upload=0
function render() {
  out().replaceChildren()
  const list=document.createElement("ol")
  list.className="list"
  for (const [index,page] of pages.entries()) {
    const row=element("li")
    row.className="record"
    const actions=element("div")
    actions.className="buttons"
    const move=(label,direction)=>{
      const control=button(label,()=>{
        ;[pages[index],pages[index+direction]]=[pages[index+direction],pages[index]]
        render()
        out().querySelectorAll("li")[index+direction]?.querySelector("button")?.focus()
      })
      control.disabled=index+direction<0 || index+direction>=pages.length
      return control
    }
    actions.append(move("Move up",-1),move("Move down",1),button("Rotate 90°",()=>{page.rotate=(page.rotate+90)%360;render()}),
      button("Remove",()=>{pages.splice(index,1);render()}))
    row.append(element("strong",`${index+1}. ${page.name} · page ${page.index+1}`),
      element("p",page.rotate ? `Rotate ${page.rotate}°` : "Original orientation"),actions)
    list.append(row)
  }
  out().append(list)
  get("combine").disabled=get("split").disabled=!pages.length
}
get("files").onchange=async event=>{
  const selected=[...event.target.files]
  if(!selected.length) return
  const transaction=++upload
  try {
    if(selected.length>16 || selected.reduce((total,file)=>total+file.size,0)>45e6)
      throw new Error("Choose up to 16 PDFs totaling 45 MB or less.")
    note("Reading PDF pages…")
    const next=[]
    for(const file of selected) {
      const document=await PDFDocument.load(await file.arrayBuffer()).catch(()=>{throw new Error("Could not open "+file.name+". Check that it is a readable, unlocked PDF.")})
      if(next.length+document.getPageCount()>150) throw new Error("Choose PDFs with up to 150 pages in total.")
      document.getPageIndices().forEach(index=>next.push({document,index,name:file.name,rotate:0}))
    }
    if(transaction!==upload) return
    pages=next;render();note(`${pages.length} pages loaded.`)
  } catch(error){if(transaction===upload) note(error.message)}
}
async function makePdf(batch) {
  const pdf=await PDFDocument.create()
  const copies=new Map()
  for(const {document,index} of batch) {
    if(!copies.has(document)) copies.set(document,[])
    const indexes=copies.get(document)
    if(!indexes.includes(index)) indexes.push(index)
  }
  for(const [document,indexes] of copies) {
    const output=await pdf.copyPages(document,indexes)
    copies.set(document,new Map(indexes.map((index,i)=>[index,output[i]])))
  }
  for(const {document,index,rotate} of batch) {
    const page=copies.get(document).get(index)
    page.setRotation(degrees((page.getRotation().angle+rotate)%360))
    pdf.addPage(page)
  }
  return pdf.save()
}
let busy=false
const run=(control,action)=>control.onclick=async()=>{
  if(busy||!pages.length)return
  busy=true
  const selection=pages.map(page=>({...page}))
  get("files").disabled=get("combine").disabled=get("split").disabled=true
  try { note("Preparing download…");await action(selection);note("Download ready.") }
  catch(error){note(error.message)}
  finally {busy=false;get("files").disabled=false;render()}
}
run(get("combine"),async selection=>download(new Blob([await makePdf(selection)],{type:"application/pdf"}),"combined.pdf"))
run(get("split"),async selection=>{
  const files={}
  for (const [i,page] of selection.entries()) files["page-"+String(i+1).padStart(3,"0")+".pdf"]=await makePdf([page])
  download(new Blob([zipSync(files,{level:0})],{type:"application/zip"}),"pdf-pages.zip")
})
render()
