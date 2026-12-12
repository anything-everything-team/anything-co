export class OfficeError extends Error {
  constructor(status,message){super(message);this.status=status}
}
export const idPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
export const credentialPattern=/^[a-f0-9]{64}$/
export const bridgePattern=/^[A-Za-z0-9_-]{43}$/
export function fail(status,message){throw new OfficeError(status,message)}
export const hex=bytes=>Array.from(bytes,value=>value.toString(16).padStart(2,"0")).join("")
export const secret=()=>hex(crypto.getRandomValues(new Uint8Array(32)))
export const digest=async value=>hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))))
export function json(value,status=200,headers=new Headers()){
  headers.set("Cache-Control","no-store")
  headers.set("Referrer-Policy","no-referrer")
  headers.set("X-Content-Type-Options","nosniff")
  return Response.json(value,{status,headers})
}
export async function body(request,cap=300000){
  if(request.headers.get("Content-Type")?.split(";")[0]!=="application/json") fail(415,"Send this request as JSON.")
  const parts=[]
  let size=0
  for await(const chunk of request.body??[]){
    size+=chunk.length
    if(size>cap)fail(413,"This change exceeds the workspace size limit.")
    parts.push(chunk)
  }
  const value=await new Response(new Blob(parts)).json().catch(()=>null)
  if(!value||Array.isArray(value)||typeof value!=="object")fail(400,"Send a valid request object.")
  return value
}
export function text(value,name,length,optional=false){
  if(typeof value!=="string"||value.length>length||(!optional&&!value.trim()))
    fail(400,`Check the ${name}. It can be up to ${length} characters.`)
  return value.trim()
}
export async function limit(request,env,binding,group){
  const key=group+":"+(request.headers.get("CF-Connecting-IP")??"local")
  if(!(await env[binding].limit({key})).success)fail(429,"Too many requests. Try again in a minute.")
}
