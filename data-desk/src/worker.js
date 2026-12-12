const hex=bytes=>Array.from(bytes,byte=>byte.toString(16).padStart(2,"0")).join("")
const secret=size=>hex(crypto.getRandomValues(new Uint8Array(size)))
const digest=async key=>hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(key))))
const json=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"}})
const err=(error,status)=>json({error},status)
async function collect(stream,max) {
 const decoder=new TextDecoder()
 let size=0,text=""
 for await(const chunk of stream??[]) {
  size+=chunk.length
  if(size>max)throw new Error("This payload is too large.")
  text+=decoder.decode(chunk,{stream:true})
 }
 return text+decoder.decode()
}
async function feed(request,env,url) {
 const {success}=await env.FEED_READS.limit({key:request.headers.get("CF-Connecting-IP")??"local"})
 if(!success)return err("Too many feed refreshes this minute.",429)
 let target
 try{target=new URL(url.searchParams.get("url"))}catch{return err("Enter an HTTPS feed URL.",400)}
 if(target.protocol!=="https:"||target.username||target.password||target.port||
   !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/i.test(target.hostname)||
   /\.(local|internal|localhost|lan|home|test|invalid)$/i.test(target.hostname)||
   target.hostname===url.hostname||target.href.length>1200) return err("Use a public HTTPS feed URL with a domain name.",400)
 const controller=new AbortController()
 const timeout=setTimeout(()=>controller.abort(),4500)
 try {
   const response=await fetch(target,{redirect:"manual",signal:controller.signal,headers:{Accept:"application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9"}})
   if(response.status>=300&&response.status<400)return err("This feed redirects. Enter its final RSS or Atom address.",422)
   if(!response.ok)return err("The feed server returned HTTP "+response.status+".",422)
   const xml=await collect(response.body,550000)
   if(!/<(?:rss|feed|rdf:RDF)\b/i.test(xml.slice(0,8000))) return err("This address did not return an RSS or Atom feed.",422)
   return json({xml})
 }catch(issue){
   return err(issue.name==="AbortError" ? "The feed timed out." : "Could not read this public feed.",422)
 }finally{clearTimeout(timeout)}
}
export default {
 async scheduled(event,env) {await env.DB.prepare("DELETE FROM hook_inboxes WHERE expires<=?").bind(event.scheduledTime).run()},
 async fetch(request,env){
 const url=new URL(request.url),{method}=request,db=env.DB
 if(url.pathname==="/api/feed"&&method==="GET")return feed(request,env,url)
 const incoming=url.pathname.match(/^\/receive\/([a-f0-9]{40})$/)
 const origin=url.origin
 if(incoming&&method==="POST"){
    const inbox=incoming[1]
    const edge=await env.WRITES.limit({key:"receive:"+inbox})
    if(!edge.success)return err("Inbox rate limit reached.",429)
    const exists=await db.prepare("SELECT 1 FROM hook_inboxes WHERE id=? AND expires>?").bind(inbox,Date.now()).first()
    if(!exists)return err("Inbox is unavailable or expired.",404)
    let content
    try{content=await collect(request.body,18000)}catch{return err("Send up to 18 KB per event.",413)}
    const type=(request.headers.get("Content-Type")??"").slice(0,120)
    const inserted=await db.prepare(`INSERT INTO hook_events(inbox,id,type,body) SELECT id,?,?,? FROM hook_inboxes
      WHERE id=? AND expires>? AND (SELECT count(*) FROM hook_events WHERE inbox=?)<40`)
      .bind(secret(12),type,content,inbox,Date.now(),inbox).run()
    return inserted.meta.changes?json({received:true},202):err("Inbox is full or expired.",409)
 }
 const api=url.pathname.match(/^\/api\/inboxes(?:\/([a-f0-9]{40}))?$/)
 if(!api)return err("Page unavailable.",404)
 const id=api[1]
 if(method!=="GET"){
   if(request.headers.get("Origin")!==origin)return err("Open Data Desk to make changes.",403)
   const {success}=await env.WRITES.limit({key:"manage:"+(request.headers.get("CF-Connecting-IP")??"local")})
   if(!success)return err("Too many changes this minute.",429)
 }
 if(!id&&method==="POST"){
   const id=secret(20),owner=secret(32),expires=Date.now()+86400000
   await db.prepare("INSERT INTO hook_inboxes VALUES(?,?,?)").bind(id,await digest(owner),expires).run()
   return json({id,owner,expires},201)
 }
 if(!id)return err("Inbox unavailable.",404)
 const key=request.headers.get("X-Inbox-Key")??""
 if(!/^[a-f0-9]{64}$/.test(key))return err("Use your private inbox link.",403)
 const owner=await digest(key)
 const record=await db.prepare("SELECT expires FROM hook_inboxes WHERE id=? AND owner=? AND expires>?").bind(id,owner,Date.now()).first()
 if(!record)return err("Inbox unavailable or expired.",404)
 if(method==="GET"){
  const {results}=await db.prepare("SELECT id,type,body,received FROM hook_events WHERE inbox=? ORDER BY rowid DESC").bind(id).all()
  return json({expires:record.expires,events:results})
 }
 if(method==="DELETE"){
   await db.prepare("DELETE FROM hook_inboxes WHERE id=? AND owner=?").bind(id,owner).run()
   return json({ok:true})
 }
 return err("Method unavailable.",405)
 }}
