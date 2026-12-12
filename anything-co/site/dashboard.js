const get=id=>document.getElementById(id)
const message=get("message")
const library=get("library")
const gate=get("gate")
const retry=get("retry")
const googleHelp=get("google-help")
const officeChallenge=new URLSearchParams(location.search).get("office")
const connectsOffice=/^[a-f0-9]{64}$/.test(officeChallenge??"")
if(connectsOffice) {
  document.querySelector("h1").textContent="Open Anything Co Office."
  document.querySelector("main>.upcoming").textContent="Sign in with Google to continue to your team workspace."
}
async function finishOffice() {
  message.textContent="Opening Anything Co Office…"
  const {ticket}=await api("office-ticket",{challenge:officeChallenge})
  location.replace("https://office.anything-co.workers.dev/#auth="+ticket)
}

async function api(path,data) {
  const response=await fetch("/api/dashboard/"+path,data===undefined ? undefined :
    {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)})
  const result=await response.json()
  if (!response.ok) throw new Error(result.error)
  return result
}
const bookmarkSearch = get("bookmark-filter")
function filterBookmarks() {
  const query = bookmarkSearch.value.toLowerCase().trim()
  let shown = 0
  for (const group of get("bookmarks").children) {
    const rows = group.querySelectorAll(".bookmark-row")
    for (const row of rows) {
      const link = row.querySelector("a")
      row.hidden = ![link.textContent,link.href,row.querySelector("input").defaultValue].join(" ").toLowerCase().includes(query)
      if (!row.hidden) shown++
    }
    group.hidden = !group.querySelector(".bookmark-row:not([hidden])")
  }
  get("bookmark-count").textContent = query ? (shown ? shown + (shown === 1 ? " matching link" : " matching links") : "No matching saved links.") : ""
}
bookmarkSearch.oninput = filterBookmarks
async function show() {
  const list=await api("bookmarks")
  library.hidden=false
  gate.hidden=true
  const area=get("bookmarks")
  area.replaceChildren()
  get("filter-label").hidden = !list.length
  if (!list.length) {
    bookmarkSearch.value = ""
    area.textContent="No saved links yet."
  }
  const names=[...new Set(list.map(entry=>entry.collection).filter(Boolean))]
  get("collections").replaceChildren(...names.map(name=>new Option(name,name)))
  const groups=new Map()
  for (const entry of list) {
    const title=entry.pinned ? "Pinned" : entry.collection || "Unfiled"
    const groupKey=entry.pinned ? "pinned" : "collection:"+entry.collection
    if (!groups.has(groupKey)) {
      const group=document.createElement("section")
      const heading=Object.assign(document.createElement("h3"),{textContent:title})
      group.append(heading)
      groups.set(groupKey,group)
      area.append(group)
    }
    const row=document.createElement("div")
    row.className="bookmark-row"
    const link=Object.assign(document.createElement("a"),{href:entry.url,textContent:entry.label,rel:"noopener noreferrer",target:"_blank"})
    const controls=document.createElement("div")
    controls.className="row-actions"
    const collection=Object.assign(document.createElement("input"),{value:entry.collection,maxLength:60,ariaLabel:"Collection for "+entry.label})
    collection.defaultValue = entry.collection
    collection.setAttribute("list","collections")
    const action=(text,fn)=>{
      const button=Object.assign(document.createElement("button"),{className:"secondary",textContent:text})
      button.onclick=async()=>{
        button.disabled=true
        try {await fn();await show()}
        catch(error){message.textContent=error.message;button.disabled=false}
      }
      return button
    }
    const save=pinned=>api("organize",{id:entry.id,collection:collection.value,pinned})
    controls.append(collection,action("Move",()=>save(Boolean(entry.pinned))),action(entry.pinned?"Unpin":"Pin",()=>save(!entry.pinned)),
      action("Remove",()=>api("remove",{id:entry.id})))
    row.append(link,controls)
    groups.get(groupKey).append(row)
  }
  filterBookmarks()
}

async function renderSignIn(clientId) {
  retry.hidden=true
  googleHelp.hidden=true
  message.textContent="Loading Google sign-in…"
  const mount=get("google")
  mount.replaceChildren()
  try {
    const load=window.google?.accounts?.id ? Promise.resolve() : new Promise((resolve,reject)=>{
      const script=Object.assign(document.createElement("script"),{src:"https://accounts.google.com/gsi/client"})
      const unavailable=()=>{
        clearTimeout(timeout)
        script.remove()
        reject(new Error("Google sign-in could not load. Try again."))
      }
      const timeout=setTimeout(unavailable,10000)
      script.onload=()=>{clearTimeout(timeout);resolve()}
      script.onerror=unavailable
      document.head.append(script)
    })
    const [{nonce}]=await Promise.all([api("challenge",{}),load])
    window.google.accounts.id.initialize({client_id:clientId,nonce,ux_mode:"popup",use_fedcm_for_button:true,callback:async({credential})=>{
      try {await api("sign-in",{credential});if(connectsOffice){await finishOffice();return};await show();message.textContent=""}
      catch(error){message.textContent=error.message;retry.hidden=false}
    }})
    window.google.accounts.id.renderButton(mount,{theme:"outline",size:"large",text:"continue_with"})
    message.textContent=""
  } catch(error) {message.textContent=error.message}
  finally {googleHelp.hidden=false;retry.hidden=false}
}
document.querySelector("form").onsubmit=async event=>{
  event.preventDefault()
  event.submitter.disabled=true
  try {await api("bookmarks",{label:get("label").value,url:get("url").value,collection:get("collection").value});event.target.reset();bookmarkSearch.value="";await show();message.textContent="Link saved."}
  catch(error){message.textContent=error.message}
  finally{event.submitter.disabled=false}
}
get("out").onclick=async()=>{
  try {await api("sign-out",{});window.google?.accounts?.id?.disableAutoSelect();location.reload()}
  catch(error){message.textContent=error.message}
}
api("session").then(async session=>{
  const incoming=new URLSearchParams(location.hash.slice(1))
  if (incoming.has("url")) {
    get("url").value=incoming.get("url")
    get("label").value=incoming.get("label") ?? ""
    history.replaceState(null,"","/dashboard")
  }
  if (session.signedIn) {
    if(connectsOffice){await finishOffice();return}
    await show()
  }
  else if (session.clientId) {
    retry.onclick=()=>renderSignIn(session.clientId)
    await renderSignIn(session.clientId)
  } else message.textContent="Open the dashboard from the Anything Co homepage."
}).catch(error=>{message.textContent=error.message})

get("inbox-refresh").onclick=async()=>{
  const button=get("inbox-refresh"),root=get("inbox")
  button.disabled=true
  root.textContent="Checking saved sources…"
  try {
    const {items,total}=await api("inbox")
    root.replaceChildren()
    if(!items.length){root.textContent="No supported sources saved yet.";return}
    for(const item of items){
      const row=document.createElement("div")
      row.className="bookmark-row"
      row.append(Object.assign(document.createElement("a"),{href:item.url,textContent:item.label,rel:"noopener noreferrer",target:"_blank"}),
        Object.assign(document.createElement("p"),{textContent:item.summary}))
      root.append(row)
    }
    if(total>items.length)root.append(Object.assign(document.createElement("p"),{textContent:"Showing the first "+items.length+" of "+total+" saved sources."}))
  }catch(error){root.textContent=error.message}
  finally{button.disabled=false}
}
