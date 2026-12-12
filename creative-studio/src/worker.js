import {definitions} from "../public/templates.js"
const ascii=bytes=>Array.from(bytes,value=>value.toString(16).padStart(2,"0")).join("")
const token=size=>ascii(crypto.getRandomValues(new Uint8Array(size)))
const digest=async value=>ascii(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))))
const escape=value=>value.replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[char])
const json=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}})
const err=(error,status)=>json({error},status)
const trim=value=>typeof value==="string"?value.trim():""
async function read(request){
 if(request.headers.get("Content-Type")?.split(";")[0]!=="application/json")return null
 const chunks=[]
 let limit=0
 for await(const chunk of request.body??[]){
   limit+=chunk.length
   if(limit>110000)return null
   chunks.push(chunk)
 }
 const input=await new Response(new Blob(chunks)).json().catch(()=>null)
 const title=trim(input?.title),kind=input?.kind
 if(!title||title.length>100||!Object.hasOwn(definitions,kind)||!Array.isArray(input.entries)||!input.entries.length||input.entries.length>35)return null
 const entries=[]
 for(const row of input.entries){
  const record={}
  for(const [id,,type,options] of definitions[kind].fields){
    const value=trim(row?.[id])
    if(value.length>(id==="detail"?1800:type==="url"?500:100))return null
    if(id==="name"&&!value)return null
    if(type==="date"&&!/^\d{4}-\d{2}-\d{2}$/.test(value))return null
    if(type==="number"&&(!value||!Number.isFinite(Number(value))||Math.abs(Number(value))>(id==="lat"?90:180)))return null
    if(type==="select"&&!options.includes(value))return null
    if(type==="url"&&value){
      let url
      try{url=new URL(value)}catch{return null}
      if(url.protocol!=="https:"||url.username||url.password)return null
      record[id]=url.href
    }else record[id]=value
  }
  entries.push(record)
 }
 return {title,kind,entries,revision:input.revision}
}
function mapFrame(entry) {
 const lat=Number(entry.lat),lon=Number(entry.lon)
 const minLon=Math.max(-180,lon-.018),maxLon=Math.min(180,lon+.018)
 const minLat=Math.max(-85,Math.min(85,lat)-.012),maxLat=Math.min(85,Math.max(-85,lat)+.012)
 return `https://www.openstreetmap.org/export/embed.html?bbox=${[minLon,minLat,maxLon,maxLat].join("%2C")}&amp;layer=mapnik&amp;marker=${lat}%2C${lon}`
}
function response(data,id,origin,feed){
 const site=origin+"/p/"+id
 const items=JSON.parse(data.entries)
 if(feed){
  if(data.kind!=="releases")return err("RSS feed unavailable.",404)
  const content=items.map((item,i)=>{
    const date=new Date(item.date+"T00:00:00Z")
    return `<item><title>${escape(item.name)}</title><description>${escape(item.detail)}</description><guid isPermaLink="true">${site}#entry-${i+1}</guid>${Number.isFinite(date.getTime())?`<pubDate>${date.toUTCString()}</pubDate>`:""}</item>`
  }).join("")
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${escape(data.title)}</title><link>${site}</link><description>Updates for ${escape(data.title)}</description>${content}</channel></rss>`,{headers:{"Content-Type":"application/rss+xml; charset=utf-8"}})
 }
 const title=escape(data.title)
 const cards=items.map((entry,i)=>`<article class="record" id="entry-${i+1}"><h2>${escape(entry.name)}</h2>${entry.date?`<p><time datetime="${escape(entry.date)}">${escape(entry.date)}</time> ${escape(entry.state??"")}</p>`:""}
 ${entry.image?`<img src="${escape(entry.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">`:""}
 <p>${escape(entry.detail)}</p>${data.kind==="map"?`<a target="neighborhood-map" rel="noreferrer" href="${mapFrame(entry)}">Show on map</a> · <a rel="noreferrer" href="https://www.openstreetmap.org/?mlat=${Number(entry.lat)}&amp;mlon=${Number(entry.lon)}#map=16/${Number(entry.lat)}/${Number(entry.lon)}">Open map location</a>`:""}</article>`).join("")
 return new Response(`<!doctype html><html lang="en" class="ac-tool"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/brand.css"><link rel="stylesheet" href="/tools.css"><link rel="stylesheet" href="/publication.css">
 ${data.kind==="releases"?`<link rel="alternate" type="application/rss+xml" href="${site}/feed.xml">`:""}
 <main><h1>${title}</h1>${data.kind==="portfolio"?'<button class="noprint" id="print">Print booklet</button><script src="/print.js" defer></script>':""}
 ${data.kind==="releases"?`<p><a href="${site}/feed.xml">RSS feed</a></p>`:""}${data.kind==="map"?`<iframe class="neighborhood-frame" name="neighborhood-map" title="Map of the selected place" src="${mapFrame(items[0])}" loading="lazy" referrerpolicy="no-referrer"></iframe>`:""}<div class="publication">${cards}</div></main></html>`,{
 headers:{"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"default-src 'self'; img-src 'self' https:; frame-src https://www.openstreetmap.org; object-src 'none'; base-uri 'none'; frame-ancestors 'none'","Referrer-Policy":"no-referrer"}
 })
}
export default {async fetch(request,env){
 const url=new URL(request.url),db=env.DB,{method}=request
 const view=url.pathname.match(/^\/p\/([0-9a-f]{24})(\/feed\.xml)?\/?$/)
 if(view&&method==="GET"){
   const row=await db.prepare("SELECT kind,title,entries FROM publications WHERE id=?").bind(view[1]).first()
   return row?response(row,view[1],url.origin,Boolean(view[2])):err("Publication unavailable.",404)
 }
 const path=url.pathname.match(/^\/api\/publications(?:\/([0-9a-f]{24}))?$/)
 if(!path)return err("Page unavailable.",404)
 const id=path[1]
 if(method!=="GET"){
  if(request.headers.get("Origin")!==url.origin)return err("Open the editor to make changes.",403)
  const {success}=await env.WRITES.limit({key:request.headers.get("CF-Connecting-IP")??"local"})
  if(!success)return err("Too many changes this minute.",429)
 }
 if(method==="POST"&&!id){
   const input=await read(request)
   if(!input)return err("Check the publication title and entries.",400)
   const id=token(12),owner=token(32)
   await db.prepare("INSERT INTO publications(id,owner,kind,title,entries) VALUES(?,?,?,?,?)")
     .bind(id,await digest(owner),input.kind,input.title,JSON.stringify(input.entries)).run()
   return json({id,owner,revision:1},201)
 }
 if(!id)return err("Publication unavailable.",404)
 const key=request.headers.get("X-Editor-Key")??""
 if(!/^[0-9a-f]{64}$/.test(key))return err("Use the private editing link.",403)
 const owner=await digest(key)
 const row=await db.prepare("SELECT kind,title,entries,revision FROM publications WHERE id=? AND owner=?").bind(id,owner).first()
 if(!row)return err("Publication or editing link unavailable.",404)
 if(method==="GET")return json({...row,entries:JSON.parse(row.entries)})
 if(method==="PUT"){
  const input=await read(request)
  if(!input||input.kind!==row.kind||!Number.isSafeInteger(input.revision))return err("Check the publication and entries.",400)
  const updated=await db.prepare("UPDATE publications SET title=?,entries=?,revision=revision+1 WHERE id=? AND owner=? AND revision=? RETURNING revision")
    .bind(input.title,JSON.stringify(input.entries),id,owner,input.revision).first()
  return updated?json(updated):err("This publication changed. Reopen the editor.",409)
 }
 return err("Method unavailable.",405)
}}
