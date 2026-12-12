import {el,root,out,element,note,form,button,read,write,download} from "./ui.js"
let data=read("pantry",null)??{stock:"rice\nbeans\nonion",recipes:"Rice bowls | rice, beans, onion, lime\nPasta night | pasta, tomatoes, olive oil",planned:["Rice bowls"]}
root().innerHTML=`<form id="form"><label>Ingredients on hand, one per line<textarea name="stock" rows="5" maxlength="5000"></textarea></label>
<label>Meals, one per line: meal name | ingredients separated by commas<textarea name="recipes" rows="7" maxlength="8000" required></textarea></label><button class="primary">Save pantry and meals</button></form>`
for(const key of ["stock","recipes"])el("form").elements[key].value=data[key]
const normalize=value=>value.trim().toLowerCase().replace(/\s+/g," ")
function recipes(value){
 return value.split(/\r?\n/).filter(row=>row.trim()).map(row=>{
   const cut=row.indexOf("|")
   const name=row.slice(0,cut).trim(),ingredients=row.slice(cut+1).split(",").map(item=>item.trim()).filter(Boolean)
   if(cut<1||!name||!ingredients.length)throw new Error("Use a meal name and at least one ingredient per line.")
   return {name,ingredients}
 })
}
function draw(){
 const meals=recipes(data.recipes),stock=new Set(data.stock.split(/\r?\n/).map(normalize).filter(Boolean))
 out().replaceChildren(element("h2","Meal plan"))
 const need=new Map()
 for(const recipe of meals){
   const missing=recipe.ingredients.filter(item=>!stock.has(normalize(item)))
   const row=element("article");row.className="record"
   const label=element("label")
   const check=Object.assign(element("input"),{type:"checkbox",checked:data.planned.includes(recipe.name)})
   label.append(check,document.createTextNode("Plan "+recipe.name))
   check.onchange=()=>{try{
     const planned=data.planned.filter(name=>name!==recipe.name)
     if(check.checked)planned.push(recipe.name)
     const next={...data,planned};write("pantry",next);data=next;draw()
   }catch(error){note(error.message)}}
   row.append(label,element("p",missing.length?"Missing: "+missing.join(", "):"All ingredients are on hand."))
   if(check.checked)for(const item of missing)need.set(normalize(item),item)
   out().append(row)
 }
 const list=element("ul")
 list.append(...[...need.values()].map(item=>element("li",item)))
 out().append(element("h2","Shopping list"),need.size?list:element("p","No missing ingredients for the selected meals."),
   button("Download shopping list",()=>download(new Blob([[...need.values()].join("\n")],{type:"text/plain"}),"shopping-list.txt")))
}
form(values=>{
 const stock=values.get("stock"),list=values.get("recipes")
 const next=recipes(list)
 if(!next.length||next.length>40||new Set(next.map(recipe=>recipe.name)).size!==next.length)throw new Error("Use 1–40 distinct meal names.")
 data={stock,recipes:list,planned:data.planned.filter(name=>next.some(recipe=>recipe.name===name))}
 write("pantry",data);draw();note("Pantry updated.")
})
draw()
