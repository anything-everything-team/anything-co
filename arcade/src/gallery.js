import {decode} from "../public/tile-model.js"
const hex=bytes=>Array.from(bytes,value=>value.toString(16).padStart(2,"0")).join("")
const token=size=>hex(crypto.getRandomValues(new Uint8Array(size)))
const digest=async value=>hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))))
const json=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}})
const err=(error,status)=>json({error},status)
async function read(request){
 if(request.headers.get("Content-Type")?.split(";")[0]!=="application/json")return null
 const parts=[]
 let size=0
 for await(const chunk of request.body??[]){
   size+=chunk.length
   if(size>3000)return null
   parts.push(chunk)
 }
 return new Response(new Blob(parts)).json().catch(()=>null)
}
export async function gallery(request,env,url){
 const db=env.DB,{method}=request
 const match=url.pathname.match(/^\/api\/gallery(?:\/([a-f0-9]{24})(?:\/(vote|report))?)?$/)
 if(!match)return err("Page unavailable.",404)
 const [,id,action]=match
 if(method==="GET"&&!id){
   const {results}=await db.prepare(`SELECT id,title,board,created,(SELECT count(*) FROM gallery_votes WHERE level=l.id) AS votes
     FROM gallery_levels l ORDER BY votes DESC,created DESC LIMIT 100`).all()
   return json(results)
 }
 if(request.headers.get("Origin")!==url.origin)return err("Open the level gallery to make changes.",403)
 const {success}=await env.WRITES.limit({key:"gallery:"+(request.headers.get("CF-Connecting-IP")??"local")})
 if(!success)return err("Too many changes this minute.",429)
 if(method==="POST"&&!id){
   const input=await read(request)
   const title=typeof input?.title==="string"?input.title.trim():""
   if(!title||title.length>70||typeof input?.board!=="string"||!decode(input.board))return err("Enter a name and a valid Tile Trail board.",400)
   const id=token(12),key=token(32)
   const result=await db.prepare(`INSERT INTO gallery_levels (id,owner,title,board)
     SELECT ?,?,?,? WHERE (SELECT count(*) FROM gallery_levels)<300`).bind(id,await digest(key),title,input.board).run()
   return result.meta.changes?json({id,key},201):err("The gallery is full.",409)
 }
 if(method==="DELETE"&&id&&!action){
   const key=request.headers.get("X-Level-Key")??""
   if(!/^[0-9a-f]{64}$/.test(key))return err("Use the creator’s copy of this listing.",403)
   const result=await db.prepare("DELETE FROM gallery_levels WHERE id=? AND owner=?").bind(id,await digest(key)).run()
   return result.meta.changes?json({ok:true}):err("Level unavailable.",404)
 }
 if(method==="POST"&&id&&action){
   const visitor=request.headers.get("X-Gallery-Visitor")??""
   if(!/^[a-f0-9]{64}$/.test(visitor))return err("Browser storage is needed for voting and reporting.",400)
   const hash=await digest(visitor)
   const result=action==="vote"
     ? await db.prepare("INSERT OR IGNORE INTO gallery_votes SELECT id,? FROM gallery_levels WHERE id=?").bind(hash,id).run()
     : await db.prepare("INSERT OR IGNORE INTO gallery_reports(level,visitor,reason) SELECT id,?,? FROM gallery_levels WHERE id=?")
          .bind(hash,"Reported by a player",id).run()
   return result.meta.changes?json({ok:true}):err("Already sent, or the level was removed.",409)
 }
 return err("Method unavailable.",405)
}
