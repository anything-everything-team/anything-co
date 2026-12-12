import {gallery} from "./gallery.js"
const hex=bytes=>Array.from(bytes,byte=>byte.toString(16).padStart(2,"0")).join("")
const token=size=>hex(crypto.getRandomValues(new Uint8Array(size)))
const digest=async secret=>hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(secret))))
const json=(payload,status=200)=>Response.json(payload,{status,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"}})
const fail=(error,status)=>json({error},status)
const rounds=3
const maxAttempts=5
function codes() {
  const values=crypto.getRandomValues(new Uint8Array(rounds*3))
  return Array.from({length:rounds},(_,round)=>Array.from(values.slice(round*3,round*3+3),value=>String(2+value%6)).join(""))
}
async function body(request) {
  if (request.headers.get("Content-Type")?.split(";")[0]!=="application/json") return null
  let size=0
  const parts=[]
  for await (const part of request.body ?? []) {
    size+=part.length
    if(size>4096) return null
    parts.push(part)
  }
  return new Response(new Blob(parts)).json().catch(()=>null)
}
function relation(position,other,value) {
  if(value===0) return `The ${position} and ${other} digits are equal.`
  return `The ${position} digit is ${Math.abs(value)} ${value>0?"more":"less"} than the ${other} digit.`
}
function clues(code,round,host) {
  const [a,b,c]=Array.from(code,Number)
  if(round===0) return host ? [`The first digit is ${a}.`,`The second and third digits add up to ${b+c}.`]
    : [`The second digit is ${b}.`,relation("third","first",c-a)]
  if(round===1) return host ? [`The third digit is ${c}.`,relation("first","second",a-b)]
    : [`The second digit is ${b}.`,`The first and third digits add up to ${a+c}.`]
  return host ? [`The second digit is ${b}.`,relation("third","first",c-a)]
    : [`The third digit is ${c}.`,`The first and second digits add up to ${a+b}.`]
}
function view(room,host) {
  const code=JSON.parse(room.codes)[room.round]
  return {role:host?"A":"B",round:room.round+1,rounds,clues:clues(code,room.round,host),
    joined:Boolean(room.joined),attempts:room.attempts,maxAttempts,finished:room.finished,
    feedback:room.last,answer:room.finished?code:undefined,expires:room.expires}
}
export default {
  async scheduled(controller,env) {
    await env.DB.prepare("DELETE FROM rooms WHERE expires<=?").bind(controller.scheduledTime).run()
  },
  async fetch(request,env) {
    const url=new URL(request.url)
    if(url.pathname.startsWith("/api/gallery")) return gallery(request,env,url)
    const path=url.pathname.match(/^\/api\/relay(?:\/([a-f0-9]{24})(?:\/(join|guess|next))?)?$/)
    if(!path) return fail("Page unavailable.",404)
    const [,id,action]=path
    const {method}=request
    if(method==="POST") {
      if(request.headers.get("Origin")!==url.origin) return fail("Open Signal Relay to make changes.",403)
      const {success}=await env.WRITES.limit({key:request.headers.get("CF-Connecting-IP") ?? "local"})
      if(!success) return fail("Too many requests. Try again in a minute.",429)
    }
    if(!id && method==="POST") {
      const id=token(12),host=token(32),guest=token(32)
      await env.DB.prepare("INSERT INTO rooms(id,host_hash,guest_hash,codes,expires) VALUES(?,?,?,?,?)")
        .bind(id,await digest(host),await digest(guest),JSON.stringify(codes()),Date.now()+86400000).run()
      return json({id,host,guest},201)
    }
    if(!id || !["GET","POST"].includes(method)) return fail("Room unavailable.",404)
    const secret=request.headers.get("X-Room-Key") ?? ""
    if(!/^[a-f0-9]{64}$/.test(secret)) return fail("Open the complete room link.",403)
    const hash=await digest(secret)
    const room=await env.DB.prepare("SELECT * FROM rooms WHERE id=? AND expires>? AND (host_hash=? OR guest_hash=?)")
      .bind(id,Date.now(),hash,hash).first()
    if(!room) return fail("This room has expired or the link is invalid.",404)
    const host=hash===room.host_hash
    if(method==="GET" && !action) return json(view(room,host))
    if(method!=="POST") return fail("Method unavailable.",405)
    if(action==="join") {
      if(!host && !room.joined) {
        await env.DB.prepare("UPDATE rooms SET joined=1 WHERE id=?").bind(id).run()
        room.joined=1
      }
      return json(view(room,host))
    }
    if(action==="next") {
      if(!host || !room.finished || room.round+1>=rounds) return fail("Only Player A can start the next round after the current one ends.",409)
      const update=await env.DB.prepare("UPDATE rooms SET round=round+1,attempts=0,finished='',last='',revision=revision+1 WHERE id=? AND revision=? RETURNING *")
        .bind(id,room.revision).first()
      return update ? json(view(update,host)) : fail("The room changed. Try again.",409)
    }
    if(action!=="guess") return fail("Page unavailable.",404)
    if(!room.joined || room.finished || room.attempts>=maxAttempts) return fail("Wait for both players and an active round.",409)
    const input=await body(request)
    const guess=input?.guess
    if(typeof guess!=="string" || !/^\d{3}$/.test(guess) || input.round!==room.round+1) return fail("Enter three digits for the current round.",400)
    const answer=JSON.parse(room.codes)[room.round]
    const matches=Array.from(guess).filter((digit,i)=>digit===answer[i]).length
    const attempts=room.attempts+1
    const finished=matches===3 ? "solved" : attempts===maxAttempts ? "missed" : ""
    const feedback=`Player ${host?"A":"B"} guessed ${guess} · ${matches} in the right place`
    const updated=await env.DB.prepare("UPDATE rooms SET attempts=?, finished=?, last=?, revision=revision+1 WHERE id=? AND revision=? RETURNING *")
      .bind(attempts,finished,feedback,id,room.revision).first()
    return updated ? json(view(updated,host)) : fail("The other player just made a move. Check the latest round.",409)
  }
}
