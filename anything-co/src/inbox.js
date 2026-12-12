const workspaces="https://workspaces.anything-co.workers.dev"
const shops="https://shops.anything-co.workers.dev"
const clubkit="https://clubkit.anything-co.workers.dev"

function source(bookmark) {
  let url
  try {url=new URL(bookmark.url)}catch{return null}
  if(url.origin===workspaces) {
    const workspace=url.hash.match(/^#([a-f0-9]{24})\.([a-f0-9]{64})$/)
    if(url.pathname==="/" && workspace)return {url:workspaces+"/api/spaces/"+workspace[1],header:"X-Workspace-Key",key:workspace[2],
      read:value=>`Workspace version ${value.revision} · ${value.rows.length} entries`}
    const event=url.hash.match(/^#event=([a-f0-9]{24})\.([a-f0-9]{64})$/)
    if(event && ["/rsvp","/rsvp.html"].includes(url.pathname))return {url:workspaces+"/api/rsvp/"+event[1]+"/guests",header:"X-Organizer",key:event[2],
      read:rows=>`${rows.filter(row=>row.attending).length} attending · ${rows.length} replies`}
  }
  if(url.origin===shops && url.pathname==="/") {
    const shop=url.hash.match(/^#edit=([a-z0-9-]{3,40})\.([a-f0-9]{64})$/)
    if(shop)return {url:shops+"/api/shops/"+shop[1]+"/inquiries",header:"X-Shop-Key",key:shop[2],
      read:rows=>`${rows.filter(row=>row.state==="New").length} new inquiries · ${rows.length} total`}
  }
  if(url.origin===clubkit && /^\/(shifts|checkin|appointments)\/?$/.test(url.pathname)){
    const event=url.hash.match(/^#event=([a-f0-9]{24})\.([a-f0-9]{64})$/)
    if(event)return {url:clubkit+"/api/events/"+event[1]+"/roster",header:"X-Event-Key",key:event[2],
      read:rows=>`${rows.length} bookings · ${rows.filter(row=>row.checked).length} checked in`}
  }
  return null
}

export async function dashboardInbox(db,subject) {
  const {results}=await db.prepare("SELECT id,label,url FROM bookmarks WHERE subject=? ORDER BY pinned DESC,rowid DESC")
    .bind(subject).all()
  const supported=results.map(bookmark=>({bookmark,source:source(bookmark)})).filter(entry=>entry.source)
  const items=await Promise.all(supported.slice(0,15).map(async ({bookmark,source})=>{
    let summary
    const controller=new AbortController()
    const timeout=setTimeout(()=>controller.abort(),3500)
    try {
      const response=await fetch(source.url,{
        headers:{[source.header]:source.key},redirect:"manual",signal:controller.signal
      })
      if(!response.ok)throw new Error()
      summary=source.read(await response.json())
    } catch {summary="Could not open this source. Check its access link."}
    finally {clearTimeout(timeout)}
    return {label:bookmark.label,url:bookmark.url,summary}
  }))
  return {items,total:supported.length}
}
