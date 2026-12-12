const token=length=>Array.from(crypto.getRandomValues(new Uint8Array(length)),value=>value.toString(16).padStart(2,"0")).join("")
const id=/^[0-9a-f]{24}$/
const key=/^[0-9a-f]{64}$/
const trim=value=>typeof value==="string"?value.trim():""
const json=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}})
const error=(message,status)=>json({error:message},status)
const hash=async value=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))),v=>v.toString(16).padStart(2,"0")).join("")
async function body(request) {
  if(request.headers.get("Content-Type")?.split(";")[0]!=="application/json")return null
  const chunks=[]
  let length=0
  for await(const chunk of request.body??[]) {
    length+=chunk.length
    if(length>16000)return null
    chunks.push(chunk)
  }
  return new Response(new Blob(chunks)).json().catch(()=>null)
}
export default {async fetch(request,env) {
  const url=new URL(request.url),db=env.DB
  const match=url.pathname.match(/^\/api\/events(?:\/([a-f0-9]{24})(?:\/(book|roster|check|cancel))?)?$/)
  if(!match)return error("Page unavailable.",404)
  const [,event,action]=match,{method}=request
  if (method!=="GET") {
    if (request.headers.get("Origin")!==url.origin)return error("Open this tool to make changes.",403)
    const {success}=await env.WRITES.limit({key:request.headers.get("CF-Connecting-IP")??"local"})
    if(!success)return error("Too many changes this minute.",429)
  }
  if(!event&&method==="POST"){
    const data=await body(request)
    const title=trim(data?.title)
    if(!title||title.length>90||!["shifts","checkin","appointments"].includes(data.kind)||!Array.isArray(data.slots)||!data.slots.length||data.slots.length>24)
      return error("Enter a title and at least one slot.",400)
    const slots=data.slots.map(slot=>({label:trim(slot?.label),time:trim(slot?.time),capacity:slot?.capacity}))
    if(slots.some(slot=>!slot.label||slot.label.length>90||slot.time.length>80||!Number.isInteger(slot.capacity)||slot.capacity<1||slot.capacity>150))
      return error("Each slot needs a label and a capacity from 1 to 150.",400)
    const event=token(12),owner=token(32)
    await db.batch([
      db.prepare("INSERT INTO events(id,owner_hash,title,kind) VALUES(?,?,?,?)").bind(event,await hash(owner),title,data.kind),
      ...slots.map(slot=>db.prepare("INSERT INTO slots VALUES(?,?,?,?,?)").bind(event,token(12),slot.label,slot.time,slot.capacity))
    ])
    return json({event,owner},201)
  }
  if(!event)return error("Event unavailable.",404)
  const info=await db.prepare("SELECT title,owner_hash,kind FROM events WHERE id=?").bind(event).first()
  if(!info)return error("Event unavailable.",404)
  const header=request.headers.get("X-Event-Key")??""
  const owner=key.test(header)&&await hash(header)===info.owner_hash
  if(method==="GET"&&!action){
    const {results}=await db.prepare(`SELECT s.id,s.label,s.time,s.capacity,(SELECT count(*) FROM bookings b WHERE b.event_id=s.event_id AND b.slot=s.id) AS used
      FROM slots s WHERE event_id=? ORDER BY s.rowid`).bind(event).all()
    return json({title:info.title,kind:info.kind,slots:results,owner})
  }
  if(method==="POST"&&action==="book"){
    if(info.kind==="checkin"&&!owner)return error("Only the organizer can add people to this roster.",403)
    const data=await body(request)
    const name=trim(data?.name)
    if(!name||name.length>90||!id.test(data?.slot??""))return error("Enter a name and choose a slot.",400)
    const ticket=token(12)
    const added=await db.prepare(`INSERT INTO bookings(event_id,slot,id,name) SELECT event_id,id,?,? FROM slots s
      WHERE event_id=? AND id=? AND (SELECT count(*) FROM bookings b WHERE b.event_id=s.event_id AND b.slot=s.id)<capacity`)
      .bind(ticket,name,event,data.slot).run()
    return added.meta.changes?json({ticket},201):error("This slot is full or unavailable.",409)
  }
  if(!owner)return error("Open the organizer link.",403)
  if(method==="GET"&&action==="roster"){
    const {results}=await db.prepare(`SELECT b.id,b.name,b.checked,s.label,s.time FROM bookings b JOIN slots s
      ON s.event_id=b.event_id AND s.id=b.slot WHERE b.event_id=? ORDER BY s.rowid,b.name COLLATE NOCASE`).bind(event).all()
    return json(results)
  }
  if(method==="POST"&&(action==="check"||action==="cancel")){
    const data=await body(request)
    if(!id.test(data?.ticket??""))return error("Enter a valid ticket code.",400)
    if(action==="check"&&typeof data.checked!=="boolean")return error("Choose a check-in state.",400)
    const done=action==="cancel"
      ?await db.prepare("DELETE FROM bookings WHERE event_id=? AND id=?").bind(event,data.ticket).run()
      :await db.prepare("UPDATE bookings SET checked=? WHERE event_id=? AND id=?").bind(Number(data.checked),event,data.ticket).run()
    return done.meta.changes?json({ok:true}):error("Ticket unavailable.",404)
  }
  return error("Method unavailable.",405)
}}
