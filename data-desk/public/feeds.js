import {el,root,out,element,note,form,button,read,write,download} from "./ui.js"
root().innerHTML=`<form id="form"><label>Feed URL<input name="url" type="url" maxlength="1200" placeholder="https://example.com/feed.xml" required></label>
<label>Folder (optional)<input name="folder" maxlength="50"></label><button class="primary">Add feed</button></form><div class="buttons"><button id="export">Export subscriptions (OPML)</button><button id="update">Refresh listed feeds</button></div>`
let feeds=read("feeds",[])
let latest=new Map()
const esc=value=>value.replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"})[char])
async function fetchFeed(source){
 const response=await fetch("/api/feed?url="+encodeURIComponent(source))
 const {xml,error}=await response.json()
 if(!response.ok)throw new Error(error)
 const parsed=new DOMParser().parseFromString(xml,"text/xml")
 if(parsed.querySelector("parsererror"))throw new Error("This feed is not valid XML.")
 const title=parsed.querySelector("channel > title, feed > title")?.textContent??"Feed"
 const entries=Array.from(parsed.querySelectorAll("item, entry"),item=>{
   const raw=item.querySelector("link[rel=alternate]")??item.querySelector("link")
   let link
   try{const candidate=new URL(raw?.getAttribute("href")??raw?.textContent??"#",source);if(["http:","https:"].includes(candidate.protocol))link=candidate.href}catch{}
   return {title:item.querySelector("title")?.textContent??"Untitled entry",date:item.querySelector("pubDate, published, updated")?.textContent??"",link}
 }).slice(0,25)
 return {title,entries}
}
function render(){
 out().replaceChildren(element("h2","Subscriptions"))
 for(const feed of feeds.slice().sort((a,b)=>a.folder.localeCompare(b.folder))){
  const card=element("article");card.className="record"
  card.append(element("h3",feed.title),element("p",feed.folder||"Unfiled"))
  card.append(button("Refresh",async()=>{latest.set(feed.url,await fetchFeed(feed.url));render()}),
    button("Remove",()=>{const next=feeds.filter(row=>row.url!==feed.url);write("feeds",next);feeds=next;render()}))
  const loaded=latest.get(feed.url)
  if(loaded){
   const list=element("ul")
   for(const entry of loaded.entries){
     const row=element("li")
     row.append(entry.link?Object.assign(element("a",entry.title),{href:entry.link,target:"_blank",rel:"noopener noreferrer"}):element("span",entry.title))
     if(entry.date)row.append(element("small"," · "+entry.date))
     list.append(row)
   }
   card.append(list)
  }
  out().append(card)
 }
 if(!feeds.length)out().append(element("p","Add a feed to get started."))
}
form(async(data,form)=>{
 const url=new URL(data.get("url")).href,folder=data.get("folder").trim()
 if(feeds.length>=15&&!feeds.some(row=>row.url===url))throw new Error("Follow up to 15 feeds.")
 const checked=await fetchFeed(url)
 const next=[{url,folder,title:checked.title},...feeds.filter(feed=>feed.url!==url)]
 write("feeds",next);feeds=next;latest.set(url,checked);render();form.reset()
})
el("update").onclick=async()=>{
 el("update").disabled=true
 let errors=0
 try{for(const feed of feeds){try{latest.set(feed.url,await fetchFeed(feed.url))}catch{errors++}};render();note(errors?errors+" feeds could not be refreshed.":"Feeds refreshed.")}
 finally{el("update").disabled=false}
}
el("export").onclick=()=>download(new Blob([`<?xml version="1.0" encoding="UTF-8"?><opml version="2.0"><head><title>Anything Co subscriptions</title></head><body>${feeds.map(feed=>`<outline type="rss" text="${esc(feed.title)}" xmlUrl="${esc(feed.url)}"/>`).join("")}</body></opml>`],{type:"text/xml"}),"subscriptions.opml")
render()
