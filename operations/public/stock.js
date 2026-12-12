import {el,element,root,out,note,table,button,form,read,write,download} from "./ui.js"
let rows=read("count",[])
root().innerHTML=`<form id="form"><label>Item or SKU<input name="item" maxlength="90" required></label><label>Location<input name="location" maxlength="70" required></label><div class="field-pair"><label>Expected<input type="number" name="expected" min="0" max="1000000" required></label><label>Counted<input type="number" name="counted" min="0" max="1000000" required></label></div><button class="primary">Save count</button></form>
<label>Filter by item or location<input id="filter" type="search"></label><label><input id="differences" type="checkbox">Show discrepancies only</label>`
function save(next){write("count",next);rows=next;render()}
let shown=[]
function render(){
 const filter=el("filter").value.toLowerCase().trim()
 shown=rows.filter(row=>(row.item+" "+row.location).toLowerCase().includes(filter)&&(!el("differences").checked||row.counted!==row.expected))
 const list=element("ul");list.className="list"
 for(const row of shown){
   const line=element("li");line.className="record"
   line.append(element("strong",row.item+" · "+row.location),
     element("p",`Expected ${row.expected} · Counted ${row.counted} · Difference ${row.counted-row.expected}`),
     button("Edit",()=>{for(const key of ["item","location","expected","counted"])el("form").elements[key].value=row[key];el("form").elements.expected.focus()}),
     button("Remove",()=>save(rows.filter(item=>item.id!==row.id))))
   list.append(line)
 }
 const cell=value=>'"'+String(value).replace(/^\s*([=+@-])/,"'$&").replaceAll('"','""')+'"'
 const exportButton=button("Download counts CSV",()=>{
   const cells=[["SKU","Location","Expected","Counted","Difference"],...shown.map(row=>[row.item,row.location,row.expected,row.counted,row.counted-row.expected])]
   download(new Blob([cells.map(row=>row.map(cell).join(",")).join("\r\n")],{type:"text/csv"}),"stock-count.csv")
 })
 out().replaceChildren(element("h2",shown.length+" counts"),exportButton,list)
}
form((data,form)=>{
 const item=data.get("item").trim(),location=data.get("location").trim()
 if(!item||!location)throw new Error("Enter an item and location.")
 const existing=rows.find(row=>row.item.toLowerCase()===item.toLowerCase()&&row.location.toLowerCase()===location.toLowerCase())
 const entry={id:existing?.id??crypto.randomUUID(),item,location,expected:Number(data.get("expected")),counted:Number(data.get("counted"))}
 save([entry,...rows.filter(row=>row.id!==entry.id)])
 form.reset();note("Stock count saved.")
})
el("filter").oninput=el("differences").onchange=render
render()
