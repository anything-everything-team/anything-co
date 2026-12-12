import {tools} from "../public/types.js"
const hex=bytes=>Array.from(bytes,v=>v.toString(16).padStart(2,"0")).join("")
const token=size=>hex(crypto.getRandomValues(new Uint8Array(size)))
const hash=async value=>hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))))
const trim=value=>typeof value==="string"?value.trim():""
const json=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}})
const err=(error,status)=>json({error},status)
async function read(request){
 if(request.headers.get("Content-Type")?.split(";")[0]!=="application/json")return null
 const chunks=[]
 let size=0
 for await(const chunk of request.body??[]){
   size+=chunk.length
   if(size>28000)return null
   chunks.push(chunk)
 }
 return new Response(new Blob(chunks)).json().catch(()=>null)
}
function parseLines(items){
 if(!Array.isArray(items)||!items.length||items.length>30)return null
 const list=[]
 for(const row of items){
  const label=trim(row?.label)
  if(!label||label.length>100||!Number.isInteger(row.quantity)||row.quantity<1||row.quantity>999||
    !Number.isInteger(row.cents)||row.cents<0||row.cents>99999999)return null
  list.push({label,quantity:row.quantity,cents:row.cents})
 }
 return list
}
function display(entry){return {...entry,items:JSON.parse(entry.items)}}
export default {async fetch(request,env){
 const url=new URL(request.url),db=env.DB,{method}=request
 const match=url.pathname.match(/^\/api\/boards(?:\/([a-f0-9]{24})(?:\/(entries|item)(?:\/([a-f0-9]{24}))?)?)?$/)
 if(!match)return err("Page unavailable.",404)
 const [,id,area,item]=match
 if(method!=="GET"){
   if(request.headers.get("Origin")!==url.origin)return err("Open Operations Desk to make changes.",403)
   const {success}=await env.WRITES.limit({key:request.headers.get("CF-Connecting-IP")??"local"})
   if(!success)return err("Too many changes this minute.",429)
 }
 if(!id&&method==="POST"){
   const input=await read(request)
   const title=trim(input?.title),kind=input?.kind
   if(!title||title.length>100||!Object.hasOwn(tools,kind))return err("Enter a valid board name.",400)
   const id=token(12),owner=token(32)
   await db.prepare("INSERT INTO boards VALUES(?,?,?,?)").bind(id,await hash(owner),kind,title).run()
   return json({id,owner},201)
 }
 if(!id)return err("Board unavailable.",404)
 const board=await db.prepare("SELECT owner,kind,title FROM boards WHERE id=?").bind(id).first()
 if(!board)return err("Board unavailable.",404)
 const header=request.headers.get("X-Board-Key")??""
 const owner=/^[a-f0-9]{64}$/.test(header)&&await hash(header)===board.owner
 const {kind,title}=board
 const options=tools[kind].statuses
 const publicBoard=["shifts","lending","shelf"].includes(kind)
 if(!area&&method==="GET"){
   if(!owner&&!publicBoard)return err("Open your manager link.",403)
   return json({kind,title,owner})
 }
 if(area==="item"&&item){
   const entry=await db.prepare("SELECT id,title,notes,items,status,changed FROM entries WHERE board=? AND id=?").bind(id,item).first()
   if(!entry)return err("This tracking link is unavailable.",404)
   if(method==="GET")return json({kind,board:title,...display(entry)})
   if(method==="POST"&&kind==="quote"){
     const next=(await read(request))?.status
     if(!options.slice(1).includes(next))return err("Choose approve or decline.",400)
     const updated=await db.prepare("UPDATE entries SET status=?,changed=CURRENT_TIMESTAMP WHERE board=? AND id=? AND status=?").bind(next,id,item,options[0]).run()
     return updated.meta.changes?json({ok:true}):err("This quote already has a decision.",409)
   }
   if(method==="POST"&&publicBoard){
     const data=await read(request)
     const name=trim(data?.name)
     if(!name||name.length>100)return err("Enter your name.",400)
     let requestNote=name
     if(kind==="shifts"){
       const offered=trim(data.offered)
       if(!offered||offered.length>140)return err("Enter the shift you’re offering in exchange.",400)
       requestNote+=" · Offering "+offered
     }
     if(kind==="lending"){
       const from=trim(data.start),until=trim(data.end)
       if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(until)||until<from)return err("Choose a valid borrowing window.",400)
       requestNote+=" · "+from+" to "+until
     }
     const updated=await db.prepare("UPDATE entries SET status='Requested',request=?,changed=CURRENT_TIMESTAMP WHERE board=? AND id=? AND status='Open'")
       .bind(requestNote,id,item).run()
     return updated.meta.changes?json({ok:true}):err("This listing already has a request.",409)
   }
 }
 if(area==="entries"&&!item&&method==="GET"&&(owner||publicBoard)){
   const fields=owner?"id,title,notes,items,status,request,changed":"id,title,notes,items,status,changed"
   const {results}=await db.prepare(`SELECT ${fields} FROM entries WHERE board=? ORDER BY rowid DESC`).bind(id).all()
   return json(results.map(display))
 }
 if(!owner)return err("Open your manager link.",403)
 if(area==="entries"&&method==="POST"&&!item){
   const data=await read(request)
   const name=trim(data?.title),notes=trim(data?.notes),items=kind==="quote"?parseLines(data?.items):[]
   if(!name||name.length>100||notes.length>850||!items)return err("Check the title, notes, and line items.",400)
   const entry=token(12)
   const added=await db.prepare(`INSERT INTO entries(board,id,title,notes,items,status)
    SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM entries WHERE board=?)<250`).bind(id,entry,name,notes,JSON.stringify(items),options[0],id).run()
   return added.meta.changes?json({id:entry},201):err("This board holds up to 250 entries.",409)
 }
 if(area==="entries"&&item&&method==="POST"){
   const next=(await read(request))?.status
   if(kind==="quote"||!options.includes(next))return err("Choose a valid status.",400)
   const updated=await db.prepare(`UPDATE entries SET status=?,changed=CURRENT_TIMESTAMP,request=CASE WHEN ?='Open' THEN '' ELSE request END WHERE board=? AND id=?`)
     .bind(next,next,id,item).run()
   return updated.meta.changes?json({ok:true}):err("Entry unavailable.",404)
 }
 if(area==="entries"&&item&&method==="DELETE"){
   await db.prepare("DELETE FROM entries WHERE board=? AND id=?").bind(id,item).run()
   return json({ok:true})
 }
 return err("Method unavailable.",405)
}}
