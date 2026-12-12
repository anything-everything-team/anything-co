import Papa from "papaparse"
import {el,root,out,element,note,table,download,button} from "../public/ui.js"
root().innerHTML=`<label>CSV or TSV file<input id="file" type="file" accept=".csv,.tsv,text/csv,text/tab-separated-values"></label>
<label>Or paste delimited text<textarea id="text" rows="6" maxlength="150000"></textarea></label><button id="parse" class="primary">Read table</button>
<div id="controls" hidden><div class="field-pair"><label>Filter column<select id="column"></select></label><label>Contains<input type="search" id="query" maxlength="500"></label></div><div id="columns"></div><button id="export">Download filtered CSV</button></div>`
let header=[],rows=[],columns=[],stamp=0
function apply(text){
 const parsed=Papa.parse(text,{skipEmptyLines:"greedy"})
 if(parsed.errors.some(entry=>entry.type==="Quotes"))throw new Error("Fix the unmatched CSV quotes and try again.")
 const [first,...rest]=parsed.data
 if(!first?.length||first.length>80||rest.length>10000)throw new Error("Use a header and up to 80 columns and 10,000 rows.")
 if(rest.some(row=>row.length!==first.length))throw new Error("Some rows have a different number of columns from the header.")
 header=first.map((item,index)=>item.trim()||"Column "+(index+1))
 rows=rest
 columns=header.map(name=>({name,include:true}))
 el("controls").hidden=false
 el("query").value=""
 const column=el("column");column.replaceChildren(new Option("Any column","all"),...header.map((name,i)=>new Option(name,String(i))))
 const list=el("columns");list.replaceChildren()
 columns.forEach((col,index)=>{
   const row=element("div");row.className="record"
   const label=element("label","Keep "+header[index])
   const checkbox=Object.assign(element("input"),{type:"checkbox",checked:true})
   label.prepend(checkbox)
   checkbox.onchange=()=>{col.include=checkbox.checked;draw()}
   const name=Object.assign(element("input"),{value:col.name,maxLength:160,ariaLabel:"Rename "+header[index]})
   name.oninput=()=>{col.name=name.value;column.options[index+1].textContent=col.name||header[index];draw()}
   row.append(label,name);list.append(row)
 })
 draw()
}
function selected(){
 const query=el("query").value.trim().toLowerCase(),filter=el("column").value
 const chosen=columns.flatMap((col,index)=>col.include?[index]:[])
 const visible=rows.filter(row=>filter==="all"?row.some(value=>String(value).toLowerCase().includes(query)):String(row[Number(filter)]).toLowerCase().includes(query))
 return {heads:chosen.map(i=>columns[i].name.trim()||header[i]),visible,chosen}
}
function draw(){
 const {heads,visible,chosen}=selected()
 el("export").disabled=!heads.length
 out().replaceChildren(element("p",`${visible.length} matches · showing up to 30 rows`))
 if(heads.length)out().append(table(heads,visible.slice(0,30).map(row=>chosen.map(index=>row[index]))))
}
el("file").onchange=async event=>{
 const id=++stamp
 try{const file=event.target.files[0];if(!file)return;if(file.size>6e6)throw new Error("Choose a CSV up to 6 MB.");const text=await file.text();if(id===stamp)apply(text)}
 catch(error){note(error.message)}
}
el("parse").onclick=()=>{try{++stamp;apply(el("text").value)}catch(error){note(error.message)}}
el("column").onchange=el("query").oninput=draw
el("export").onclick=()=>{
 const {heads,visible,chosen}=selected()
 const csv=Papa.unparse([heads,...visible.map(row=>chosen.map(index=>row[index]))],{escapeFormulae:true})
 download(new Blob([csv],{type:"text/csv;charset=utf-8"}),"filtered-table.csv")
}
