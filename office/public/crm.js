import {importByteLimit,importLimit,importTemplate,planCrmImport} from "./crm-import-data.js"

const kinds = {
  leads: "crm-lead",
  contacts: "crm-contact",
  companies: "crm-company",
  deals: "crm-deal",
  activity: "crm-activity",
  quotes: "crm-quote",
  products: "crm-product",
  invoices: "crm-invoice"
}
const names = {leads:"Lead",contacts:"Contact",companies:"Company",deals:"Deal",activity:"Activity",quotes:"Quote",products:"Product",invoices:"Invoice"}
const stages = ["New","Qualified","Proposal","Negotiation","Won","Lost"]
const openStages=stages.slice(0,4)
const closedStages=stages.slice(4)
const dealStage=item=>stages.includes(item.data.stage)?item.data.stage:"New"
const visibleStages=filter=>({open:openStages,closed:closedStages})[filter]??(filter?[filter]:stages)
const leadStatuses = ["New","Contacted","Qualified","Disqualified","Converted"]
const isOpenLead=item=>!["Converted","Disqualified"].includes(item.data.status)
const quoteStatuses = ["Draft","Sent","Accepted","Declined"]
const invoiceStatuses = ["Draft","Sent","Partially paid","Paid","Void"]
const activityKinds = ["Note","Call","Email","Meeting","Follow-up"]
const isFollowup=item=>item.data.type==="Follow-up"
const followupStatus=item=>item.data.followupStatus==="Complete"?"Complete":"Open"
const currencies = ["USD","CAD","EUR","GBP","AUD"]
const tabLabels = {overview:"Overview",leads:"Leads",contacts:"Contacts",companies:"Companies",deals:"Deals",activity:"Activity",quotes:"Quotes",products:"Products",invoices:"Invoices"}
const relationships = {
  leads:[["companyId","Company","companies"]],
  contacts:[["companyId","Company","companies"]],
  deals:[["companyId","Company","companies"],["contactId","Contact","contacts"]],
  activity:[["dealId","Deal","deals"],["contactId","Contact","contacts"],["leadId","Lead","leads"]],
  quotes:[["dealId","Deal","deals"],["companyId","Company","companies"],["contactId","Contact","contacts"]],
  invoices:[["dealId","Deal","deals"],["companyId","Company","companies"],["contactId","Contact","contacts"]]
}
const lineItems=type=>type==="quotes"||type==="invoices"
const text = value => typeof value === "string" ? value : ""
const today = () => new Date().toLocaleDateString("sv-SE")
const fromCents = (amount,currency="USD") => {
  try {return new Intl.NumberFormat(undefined,{style:"currency",currency}).format((Number(amount)||0)/100)}
  catch {return String((Number(amount)||0)/100)}
}
const printedDate = value => {
  if (!value) return ""
  const stamp = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(value+"T12:00:00") : new Date(value)
  return Number.isFinite(stamp.getTime()) ? stamp.toLocaleDateString(undefined,{dateStyle:"medium"}) : ""
}
function h(tag,attrs={},...children) {
  const result = document.createElement(tag)
  for (const [key,value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue
    if (key==="className" || key==="textContent" || key==="value" || key==="checked" || key==="disabled" || key==="required") result[key]=value
    else if (key.startsWith("on")) result.addEventListener(key.slice(2).toLowerCase(),value)
    else result.setAttribute(key,value===true?"":String(value))
  }
  result.append(...children.flat().filter(value=>value!==null&&value!==undefined&&value!==false))
  return result
}
const button=(label,action,attrs={})=>h("button",{type:"button",...attrs,onClick:action},label)
const inputField=(name,value="",attrs={})=>h("input",{name,value:text(value),...attrs})
const noteField=(name,value="",attrs={})=>h("textarea",{name,rows:4,maxlength:2000,...attrs},text(value))
function selectField(name,options,current="") {
  const select=h("select",{name})
  for (const item of options) {
    const [value,label]=Array.isArray(item)?item:[item,item]
    select.append(h("option",{value},label))
  }
  select.value=String(current)
  return select
}
function field(label,control) {
  if(!control.hasAttribute("aria-label")) control.setAttribute("aria-label",label)
  return h("label",{className:"crm-field"},h("span",{},label),control)
}
const pill = label => h("span",{className:"crm-pill","data-state":text(label).toLowerCase().replace(/[^a-z]+/g,"-")},text(label))
const dateControl = (name,value) => inputField(name,value,{type:"date"})
function scalar(amount, max=1e9) {
  if(!/^\d+(?:\.\d{1,2})?$/.test(String(amount)) || Number(amount)>max) return null
  const [whole,fraction=""] = String(amount).split(".")
  return Number(whole)*100+Number(fraction.padEnd(2,"0"))
}
function sumQuote(data) {
  const lines = Array.isArray(data?.items)?data.items.filter(item=>item&&typeof item==="object"):[]
  const moneyInt=(value,max)=>Number.isSafeInteger(value)&&value>=0&&value<=max?value:0
  const subtotal=lines.slice(0,25).reduce((sum,item)=>sum+moneyInt(item.qty,9999)*moneyInt(item.priceCents,100000000),0)
  const fraction=(cents,bps)=>Number((BigInt(cents)*BigInt(moneyInt(bps,10000))+5000n)/10000n)
  const discount=fraction(subtotal,data?.discountBps)
  const tax=fraction(subtotal-discount,data?.taxBps)
  return {subtotal,discount,tax,total:subtotal-discount+tax}
}
function currencyTotals(items,amount) {
  const totals=new Map()
  for(const item of items) {
    const currency=item.data.currency||"USD"
    totals.set(currency,(totals.get(currency)||0)+amount(item.data))
  }
  const fmt=new Intl.NumberFormat(undefined,{style:"currency",currencyDisplay:"code",currency:"USD"})
  const result=[]
  for(const [currency,cents] of totals) {
    try { result.push(new Intl.NumberFormat(undefined,{style:"currency",currencyDisplay:"code",currency}).format(cents/100)) }
    catch { result.push(fmt.format(cents/100)) }
  }
  return result.join(" · ") || "—"
}
function safeUrl(value) {
  try {const url=new URL(value); return ["http:","https:"].includes(url.protocol)&&!url.username&&!url.password?url.href:""} catch{return ""}
}
function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[char])
}
function csvValue(value) {
  const raw=String(value??"")
  const safe=/^[\t\r\n]|^\s*[=+@-]/.test(raw) ? "'"+raw : raw
  return '"'+safe.replaceAll('"','""')+'"'
}
function download(filename,content,type) {
  const url=URL.createObjectURL(new Blob([content],{type}))
  const link=h("a",{href:url,download:filename})
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(()=>URL.revokeObjectURL(url),1200)
}
const initial = value => text(value).trim().split(/\s+/).filter(Boolean).slice(0,2).map(word=>word[0]).join("").toUpperCase().slice(0,2)||"?"
const dateComparator=(a,b)=>String(b.updatedAt??b.createdAt??"").localeCompare(String(a.updatedAt??a.createdAt??""))

export async function mountCRM(root,app) {
  const active=()=>!app.controller?.signal?.aborted
  const store=Object.fromEntries(Object.keys(kinds).map(key=>[key,[]]))
  let tab="overview",query="",stageFilter="",leadFilter="",activityFilter="",dealMode="board",busy=false,dragged=null,loadVersion=0
  const refresh=button("Refresh",()=>reload(true),{className:"crm-secondary"})
  const overviewCommands=h("div",{className:"crm-tool-actions",hidden:true},
    button("Export deal report",()=>exportCsv("deals",store.deals),{className:"crm-secondary"}),
    app.canEdit?button("New lead",()=>edit("leads"),{className:"crm-secondary"}):null,
    app.canEdit?button("New deal",()=>edit("deals"),{className:"crm-primary"}):null)
  const overviewActions=h("div",{className:"crm-tool-actions crm-overview-actions"},refresh,overviewCommands)
  const top=h("header",{className:"crm-top"},h("h1",{},"Sales workspace"),overviewActions)
  const tabs=Object.entries(tabLabels).map(([key,label])=>[key,button(label,()=>choose(key),{className:"crm-tab","data-section":key})])
  const menu=h("nav",{className:"crm-tabs","aria-label":"CRM sections"},tabs.map(([,control])=>control))
  const tools=h("div",{className:"crm-tools"})
  const count=h("p",{className:"crm-record-count","aria-live":"polite",hidden:true})
  const body=h("div",{className:"crm-body"})
  const dialog=h("dialog",{className:"crm-dialog","aria-labelledby":"crm-dialog-title"})
  const screen=h("div",{className:"crm-module"},top,menu,tools,count,body,dialog)
  root.replaceChildren(screen)

  const find=(type,id)=>store[type].find(item=>item.id===id)
  const rel=(type,id)=>find(type,id)?.title??""
  const notify=(message,error=false)=>app.notice?.(message,error)
  async function perform(action) {
    if(busy||!active()) return false
    busy=true
    try {await action();return true}
    catch (error) {notify(error?.message||"The change could not be saved.",true);return false}
    finally {busy=false}
  }
  async function reload(showNotice=false) {
    const version=++loadVersion
    const rows = await Promise.allSettled(Object.entries(kinds).map(async ([key,kind])=>[key,await app.list(kind)]))
    if (!active()||version!==loadVersion) return
    for(const outcome of rows) {
      if(outcome.status==="fulfilled") {
        const [key,items]=outcome.value
        store[key]=items.map(item=>({...item,data:item.data??{}})).sort(dateComparator)
      }
    }
    const issue=rows.find(result=>result.status==="rejected")
    if(issue) notify(issue.reason?.message??"Some CRM records could not be loaded.",true)
    else if(showNotice) notify("CRM refreshed.")
    render()
  }
  function matching(type) {
    const term=query.trim().toLowerCase()
    const dealStages=visibleStages(stageFilter)
    return store[type].filter(item=>{
      if(type==="deals"&&!dealStages.includes(dealStage(item))) return false
      if(type==="leads"&&leadFilter&&!isOpenLead(item)) return false
      if(type==="activity"&&activityFilter&&(!isFollowup(item)||followupStatus(item)!==activityFilter)) return false
      if(!term) return true
      const plain=[item.title,...Object.values(item.data).filter(value=>typeof value==="string"),...(relationships[type]??[]).map(([key,,kind])=>rel(kind,item.data[key]))]
      return plain.some(value=>text(value).toLowerCase().includes(term))
    })
  }
  function choose(next,filter="") {
    tab=next
    query=""
    stageFilter=next==="deals"?filter:""
    leadFilter=next==="leads"?filter:""
    activityFilter=next==="activity"?filter:""
    render()
    const selected=tabs.find(([key])=>key===next)[1]
    selected.focus({preventScroll:true})
    const control=selected.getBoundingClientRect()
    const edge=menu.getBoundingClientRect()
    if(control.left<edge.left) menu.scrollLeft+=control.left-edge.left-8
    else if(control.right>edge.right) menu.scrollLeft+=control.right-edge.right+8
  }
  function render() {
    if(!active()) return
    for(const [key,control] of tabs) {
      if(tab===key) control.setAttribute("aria-current","page")
      else control.removeAttribute("aria-current")
    }
    tools.replaceChildren()
    tools.hidden=tab==="overview"
    tools.dataset.section=tab
    count.hidden=tab==="overview"
    overviewCommands.hidden=tab!=="overview"
    if(tab!=="overview") {
      const search=inputField("crm-search",query,{type:"search",placeholder:"Search "+tabLabels[tab].toLowerCase(),"aria-label":"Search "+tabLabels[tab]})
      search.addEventListener("input",()=>{query=search.value;renderBody()})
      const left=h("div",{className:"crm-tool-actions"},search)
      if(tab==="deals") {
        const filter=selectField("crm-stage",[["","All stages"],["open","Open deals"],["closed","Closed deals"],...stages],stageFilter)
        filter.setAttribute("aria-label","Filter by deal stage")
        filter.onchange=()=>{stageFilter=filter.value;renderBody()}
        const modes=h("div",{className:"crm-view-switch",role:"group","aria-label":"Deal presentation"})
        for(const [mode,label] of [["board","Board view"],["table","Table view"]]) modes.append(button(label,()=>{
          dealMode=mode
          for(const option of modes.children) option.setAttribute("aria-pressed",String(option.dataset.view===mode))
          renderBody()
        },{"aria-pressed":String(dealMode===mode),"data-view":mode}))
        left.append(filter,modes)
      }
      if(tab==="leads") {
        const filter=selectField("crm-lead-status",[["","All leads"],["open","Open leads"]],leadFilter)
        filter.setAttribute("aria-label","Filter leads")
        filter.onchange=()=>{leadFilter=filter.value;renderBody()}
        left.append(filter)
      }
      if(tab==="activity") {
        const filter=selectField("crm-followups",[["","All activity"],["Open","Open follow-ups"],["Complete","Completed follow-ups"]],activityFilter)
        filter.setAttribute("aria-label","Filter activity")
        filter.onchange=()=>{activityFilter=filter.value;renderBody()}
        left.append(filter)
      }
      const right=h("div",{className:"crm-tool-actions"},button("Export CSV",()=>exportCsv(tab,matching(tab)),{className:"crm-secondary"}))
      if(app.canEdit&&["contacts","companies"].includes(tab)) right.append(button("Import CSV",()=>openImport(tab),{className:"crm-secondary"}))
      if(app.canEdit) right.append(button(tab==="activity"?"Log activity":"New "+names[tab].toLowerCase(),()=>edit(tab),{className:"crm-primary"}))
      tools.append(left,right)
    }
    renderBody()
  }
  function empty(title,description,type) {
    const controls=h("div",{className:"crm-empty"},h("strong",{},title),description?h("p",{},description):null)
    if(type&&app.canEdit&&!query&&!stageFilter&&!leadFilter&&!activityFilter) controls.append(button(type==="activity"?"Log activity":"Add "+names[type].toLowerCase(),()=>edit(type),{className:"crm-primary"}))
    return controls
  }
  function renderBody() {
    if(tab==="overview") {renderOverview();return}
    const rows=matching(tab)
    count.textContent=rows.length===store[tab].length?`${rows.length} ${rows.length===1?"record":"records"}`:`${rows.length} of ${store[tab].length} records`
    if(tab==="deals"&&dealMode==="board") {renderBoard(rows);return}
    if(!rows.length) {
      const filtered=query||stageFilter||leadFilter||activityFilter
      body.replaceChildren(empty(filtered?"No matching "+tabLabels[tab].toLowerCase():"No "+tabLabels[tab].toLowerCase()+" yet",
        filtered?"Try a different search or filter.":"",tab))
      return
    }
    body.replaceChildren(recordTable(tab,rows))
  }
  function recordTable(type,items) {
    const headings={
      leads:["Lead","Company","Source","Status","Updated"],
      contacts:["Contact","Company","Email","Phone"],
      companies:["Company","Industry","Website","Contacts"],
      deals:["Deal","Stage","Value","Company","Close date"],
      activity:["Activity","Type","Related to","When"],
      quotes:["Quote","Customer","Status","Total","Valid until"],
      products:["Product","SKU","Category","Price","Availability"],
      invoices:["Invoice","Customer","Status","Total","Due date"]
    }[type]
    const table=h("table",{className:"crm-table crm-record-table",role:"table"},h("thead",{role:"rowgroup"},
      h("tr",{role:"row"},headings.map(label=>h("th",{scope:"col",role:"columnheader"},label)))))
    const tbody=h("tbody",{role:"rowgroup"})
    for(const item of items) {
      const d=item.data
      const first=h("div",{className:"crm-name"},
        h("span",{className:"crm-avatar","aria-hidden":"true"},initial(item.title)),
        h("div",{},button(item.title,()=>edit(type,item),{className:"crm-text-button"}),
          d.email&&type==="leads"?h("div",{className:"crm-muted"},d.email):null))
      let cells=[]
      switch(type) {
        case "leads": cells=[rel("companies",d.companyId)||"—",d.source||"—",pill(d.status||"New"),printedDate(item.updatedAt)||"—"];break
        case "contacts": cells=[rel("companies",d.companyId)||"—",d.email||"—",d.phone||"—"];break
        case "companies": cells=[d.industry||"—",safeUrl(d.website)?h("a",{href:safeUrl(d.website),rel:"noopener noreferrer",target:"_blank"},d.website):"—",
          String(store.contacts.filter(contact=>contact.data.companyId===item.id).length)];break
        case "deals": cells=[pill(dealStage(item)),fromCents(d.amountCents,d.currency),rel("companies",d.companyId)||"—",printedDate(d.closeDate)||"—"];break
        case "activity": cells=[h("div",{className:"crm-activity-badges"},pill(d.type||"Note"),isFollowup(item)?pill(followupStatus(item)):null),linkedNames(type,d)||"—",printedDate(d.date||item.createdAt)||"—"];break
        case "quotes": cells=[rel("companies",d.companyId)||rel("contacts",d.contactId)||"—",pill(d.status||"Draft"),fromCents(sumQuote(d).total,d.currency),printedDate(d.validUntil)||"—"];break
        case "products": cells=[d.sku||"—",d.category||"—",fromCents(d.priceCents,d.currency),pill(d.availability||"Active")];break
        case "invoices": cells=[rel("companies",d.companyId)||rel("contacts",d.contactId)||"—",pill(d.status||"Draft"),fromCents(sumQuote(d).total,d.currency),printedDate(d.dueDate)||"—"];break
      }
      tbody.append(h("tr",{role:"row"},h("td",{role:"cell"},first),cells.map((value,index)=>h("td",{role:"cell"},
        h("span",{className:"crm-cell-label","aria-hidden":"true"},headings[index+1]),value))))
    }
    table.append(tbody)
    return h("div",{className:"crm-table-wrap",tabindex:"0",role:"region","aria-label":tabLabels[type]+" table"},table)
  }
  function renderOverview() {
    const deals=store.deals
    const live=deals.filter(item=>openStages.includes(dealStage(item)))
    const won=deals.filter(item=>dealStage(item)==="Won")
    const lost=deals.filter(item=>dealStage(item)==="Lost")
    const openLead=store.leads.filter(isOpenLead)
    const rate=won.length+lost.length?Math.round(won.length*100/(won.length+lost.length))+"%":"—"
    const metrics=h("section",{className:"crm-metrics","aria-label":"Sales metrics"},
      metric("Open leads",String(openLead.length),"leads","open"),metric("Open pipeline",currencyTotals(live,d=>Number(d.amountCents)||0),"deals","open"),
      metric("Won revenue",currencyTotals(won,d=>Number(d.amountCents)||0),"deals","Won"),metric("Win rate",rate,"deals","closed"))
    const panel=h("section",{className:"crm-panel crm-pipeline","aria-label":"Pipeline by stage"},h("div",{className:"crm-panel-heading"},h("h2",{},"Pipeline by stage"),
      button("Open pipeline",()=>choose("deals"),{className:"crm-text-button"})))
    const max=Math.max(1,...stages.map(stage=>deals.filter(item=>dealStage(item)===stage).length))
    for(const stage of stages) {
      const slots=deals.filter(item=>dealStage(item)===stage)
      const meter=h("progress",{max,value:slots.length,"aria-hidden":"true"})
      panel.append(h("button",{type:"button",className:"crm-meter","data-stage":stage.toLowerCase(),onClick:()=>choose("deals",stage),
        "aria-label":`${stage} deals, ${slots.length}`},h("strong",{},stage),meter,h("span",{},String(slots.length)),h("span",{className:"crm-meter-value"},currencyTotals(slots,d=>Number(d.amountCents)||0))))
    }
    const latest=h("section",{className:"crm-panel crm-recent","aria-label":"Recent activity"},h("div",{className:"crm-panel-heading"},h("h2",{},"Recent activity"),
      button("View all",()=>choose("activity"),{className:"crm-text-button"})))
    const unpaid=store.invoices.filter(item=>["Sent","Partially paid"].includes(item.data.status))
    if(unpaid.length) latest.append(h("div",{className:"crm-activity-summary"},button("Open invoices",()=>choose("invoices"),{className:"crm-text-button"}),
      h("span",{},"Outstanding "+currencyTotals(unpaid,d=>Math.max(0,sumQuote(d).total-(Number(d.paidCents)||0))))))
    const updates=store.activity.slice().sort((a,b)=>String(b.data.date||b.createdAt||"").localeCompare(String(a.data.date||a.createdAt||""))).slice(0,5)
    if(!updates.length) latest.append(h("p",{className:"crm-muted"},"No recent activity."))
    for(const item of updates) latest.append(h("div",{className:"crm-activity-summary"},h("div",{},button(item.title,()=>edit("activity",item),{className:"crm-text-button"}),
      h("div",{className:"crm-muted"},linkedNames("activity",item.data)||item.data.type||"Note")),h("span",{},printedDate(item.data.date||item.createdAt))))
    body.replaceChildren(metrics,h("div",{className:"crm-overview-grid"},panel,renderFollowups(),latest))
  }
  function renderFollowups() {
    const date=today()
    const open=store.activity.filter(item=>isFollowup(item)&&followupStatus(item)==="Open")
      .sort((a,b)=>(a.data.date||"9999").localeCompare(b.data.date||"9999")||a.title.localeCompare(b.title))
    const overdue=open.filter(item=>item.data.date&&item.data.date<date).length
    const queue=h("section",{className:"crm-panel crm-followups","aria-label":"Follow-up queue"},h("div",{className:"crm-panel-heading"},
      h("h2",{},"Follow-up queue"),h("div",{className:"crm-tool-actions"},
        button("View open follow-ups",()=>choose("activity","Open"),{className:"crm-text-button"}),
        app.canEdit?button("Schedule follow-up",()=>edit("activity",null,{type:"Follow-up"}),{className:"crm-secondary"}):null)))
    if(!open.length) queue.append(h("p",{className:"crm-muted"},"No open follow-ups."))
    else queue.append(h("p",{className:"crm-muted"},`${open.length} open${overdue?` · ${overdue} overdue`:""}`))
    for(const item of open.slice(0,6)) {
      const when=item.data.date?printedDate(item.data.date):"No date"
      const late=item.data.date&&item.data.date<date
      const related=linkedNames("activity",item.data)
      queue.append(h("div",{className:"crm-activity-summary crm-followup-row"},
        h("div",{},button(item.title,()=>edit("activity",item),{className:"crm-text-button"}),
          h("div",{className:"crm-followup-meta crm-muted"},h("span",{},related?`${related} · ${when}`:when),late?pill("Overdue"):null)),
        app.canEdit?button("Mark complete",async event=>{
          const control=event.currentTarget
          control.disabled=true
          try {
            if(await perform(async()=>{await app.update(item,item.title,{...item.data,followupStatus:"Complete"});await reload()})) notify("Follow-up completed.")
          }finally{control.disabled=false}
        },{className:"crm-secondary","aria-label":`Mark complete: ${item.title}`}):null))
    }
    return queue
  }
  const metric=(label,value,target,filter)=>h("button",{type:"button",className:"crm-metric",onClick:()=>choose(target,filter)},
    h("span",{},label),h("strong",{},value),h("span",{className:"crm-metric-arrow","aria-hidden":"true"}))
  function renderBoard(items) {
    const visible=visibleStages(stageFilter)
    const board=h("div",{className:"crm-board",tabindex:"0",role:"region","aria-label":"Deal stages","data-filtered":String(visible.length===1)})
    for(const stage of visible) {
      const stageDeals=items.filter(item=>dealStage(item)===stage)
      const lane=h("section",{className:"crm-lane","aria-label":stage+" deals","data-stage":stage.toLowerCase()},
        h("header",{className:"crm-lane-header"},h("div",{},h("h2",{},stage),h("span",{},String(stageDeals.length))),
          h("p",{},currencyTotals(stageDeals,d=>Number(d.amountCents)||0))))
      if(app.canEdit) {
        lane.addEventListener("dragover",event=>{if(dragged){event.preventDefault();lane.classList.add("crm-over")}})
        lane.addEventListener("dragleave",event=>{if(!lane.contains(event.relatedTarget)) lane.classList.remove("crm-over")})
        lane.addEventListener("drop",event=>{
          if(!dragged)return
          event.preventDefault();lane.classList.remove("crm-over")
          const item=find("deals",dragged);dragged=null
          if(item) void moveDeal(item,stage)
        })
      }
      for(const item of stageDeals) {
        const d=item.data
        const tile=h("article",{className:"crm-deal-card",draggable:app.canEdit?"true":undefined},
          button(item.title,()=>edit("deals",item),{className:"crm-text-button"}),
          h("strong",{className:"crm-deal-value"},fromCents(d.amountCents,d.currency)),
          d.companyId||d.contactId?h("span",{className:"crm-muted"},rel("companies",d.companyId)||rel("contacts",d.contactId)):null)
        if(d.closeDate) tile.append(h("span",{className:"crm-muted"},"Closes "+printedDate(d.closeDate)))
        if(app.canEdit) {
          tile.addEventListener("dragstart",event=>{dragged=item.id;event.dataTransfer.setData("text/plain",item.id);event.dataTransfer.effectAllowed="move"})
          tile.addEventListener("dragend",()=>{dragged=null;for(const column of board.children)column.classList.remove("crm-over")})
          const select=selectField("move-deal",stages,stage)
          select.setAttribute("aria-label","Move "+item.title+" to stage")
          select.addEventListener("change",async()=>{
            const next=select.value
            select.disabled=true
            if(!await moveDeal(item,next)) {select.value=stage;select.disabled=false}
          })
          tile.append(select)
        }
        lane.append(tile)
      }
      if(!stageDeals.length)lane.append(h("p",{className:"crm-muted crm-empty-lane"},query?"No matching deals":"No deals"))
      if(app.canEdit&&!query) lane.append(button("Add deal",()=>edit("deals",null,{stage}),{className:"crm-text-button crm-lane-add"}))
      board.append(lane)
    }
    body.replaceChildren(board)
  }
  async function moveDeal(item,stage) {
    if(item.data.stage===stage) return true
    return perform(async()=>{await app.update(item,item.title,{...item.data,stage});await reload();notify("Deal moved to "+stage+".")})
  }
  function linkedNames(type,data) {
    return (relationships[type]??[]).map(([key,,target])=>rel(target,data[key])).filter(Boolean).join(" · ")
  }
  function linkControl(name,label,target,current) {
    const present=store[target].map(item=>[item.id,item.title])
    if(current&&!find(target,current)) present.unshift([current,"Unavailable record"])
    return field(label,selectField(name,[["","No "+label.toLowerCase()],...present],current))
  }
  function controls(type,data) {
    const row = []
    const add=(label,name,attrs={})=>row.push(field(label,inputField(name,data[name],attrs)))
    const choice=(label,name,values,fallback)=>row.push(field(label,selectField(name,values,data[name]??fallback)))
    const date=(label,name)=>row.push(field(label,dateControl(name,data[name])))
    for(const [key,label,target] of relationships[type]??[]) row.push(linkControl(key,label,target,data[key]))
    if(type==="leads"||type==="contacts") {
      add("Email","email",{type:"email",maxlength:160})
      add("Phone","phone",{type:"tel",maxlength:60})
    }
    if(type==="leads") {
      choice("Status","status",data.status==="Converted"?leadStatuses:leadStatuses.slice(0,-1),"New")
      add("Source","source",{maxlength:80})
    }
    if(type==="contacts") add("Job title","jobTitle",{maxlength:90})
    if(type==="companies") {
      add("Industry","industry",{maxlength:100})
      add("Website","website",{type:"url",maxlength:500})
      add("Phone","phone",{type:"tel",maxlength:60})
    }
    if(type==="deals") {
      choice("Stage","stage",stages,"New")
      row.push(field("Value",inputField("amount",data.amountCents===undefined?"":(data.amountCents/100).toFixed(2),{type:"number",step:".01",min:"0",max:"1000000000"})))
      choice("Currency","currency",currencies,"USD")
      date("Expected close","closeDate")
    }
    if(type==="activity") {
      choice("Type","type",activityKinds,"Note")
      date("Date","date")
      const status=selectField("followupStatus",["Open","Complete"],data.followupStatus??"Open")
      status.disabled=data.type!=="Follow-up"
      const statusField=field("Follow-up status",status)
      statusField.hidden=status.disabled
      row.push(statusField)
    }
    if(lineItems(type)) {
      choice("Status","status",type==="quotes"?quoteStatuses:invoiceStatuses,"Draft")
      choice("Currency","currency",currencies,"USD")
      date(type==="quotes"?"Valid until":"Payment due",type==="quotes"?"validUntil":"dueDate")
      if(type==="invoices") {
        add("Invoice number","invoiceNumber",{maxlength:60})
        row.push(field("Amount paid",inputField("paid",data.paidCents===undefined?"":(data.paidCents/100).toFixed(2),{type:"number",step:".01",min:"0",max:"250000000000"})))
      }
    }
    if(type==="products") {
      add("SKU","sku",{maxlength:60})
      add("Category","category",{maxlength:80})
      choice("Currency","currency",currencies,"USD")
      choice("Availability","availability",["Active","Archived"],"Active")
      row.push(field("Unit price",inputField("price",data.priceCents===undefined?"":(data.priceCents/100).toFixed(2),{type:"number",step:".01",min:"0",max:"1000000",required:true})))
    }
    return row
  }
  function defaultData(type,overrides) {
    if(type==="activity") return {date:today(),...overrides}
    return {...overrides}
  }
  function titleLabel(type) {
    return ({leads:"Lead name",contacts:"Contact name",companies:"Company name",deals:"Deal name",activity:"Subject",quotes:"Quote title",products:"Product name",invoices:"Invoice title"})[type]
  }
  function openImport(type) {
    const title=h("h2",{id:"crm-dialog-title"},`Import ${type}`)
    const file=h("input",{type:"file",accept:".csv,text/csv"})
    const csv=h("textarea",{rows:5,spellcheck:"false",placeholder:importTemplate(type).split("\r\n")[0]})
    const summary=h("p",{className:"crm-import-summary",role:"status"})
    const results=h("div",{className:"crm-import-results"})
    const error=h("p",{className:"crm-form-error",role:"alert"})
    const dismiss=button("Close",()=>dialog.close(),{className:"crm-secondary"})
    let lines=[]
    const reset=()=>{
      lines=[]
      save.disabled=true
      save.textContent="Import records"
      summary.textContent=""
      error.textContent=""
      results.replaceChildren()
    }
    csv.addEventListener("input",reset)
    file.addEventListener("change",async()=>{
      const current=file.files?.[0]
      if(!current) return
      reset()
      try {
        if(current.size>importByteLimit) throw new Error("Use a CSV file up to 140 KB.")
        csv.value=await current.text()
        showPreview()
      }catch(issue){error.textContent=issue.message||"This file could not be read."}
      finally{file.value=""}
    })
    const preview=button("Preview import",showPreview,{className:"crm-secondary"})
    const save=button("Import records",async()=>{
      if(busy||!lines.length) return
      const source=csv.value
      busy=true
      for(const control of [file,csv,preview,save,dismiss]) control.disabled=true
      error.textContent=""
      summary.textContent="Importing records…"
      try {
        let response
        if(app.demo){
          const [contacts,companies]=await Promise.all([app.list(kinds.contacts),app.list(kinds.companies)])
          const approved=new Set(lines)
          const plan=planCrmImport(type,source,contacts,companies,approved)
          let created=0
          for(const row of plan.filter(row=>row.data)){
            await app.create(kinds[type],row.title,row.data)
            created++
          }
          response={created,skipped:plan.filter(row=>approved.has(row.line)&&!row.data)}
        }else {
          response=await app.request("/crm/import",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({type,csv:source,lines})})
        }
        const {created,skipped}=response
        await reload()
        reset()
        summary.textContent=`${created} imported${skipped.length?` · ${skipped.length} skipped after rechecking`:""}.`
        showRows(skipped)
      }catch(issue){
        summary.textContent=""
        error.textContent=issue.message||"The import could not be completed."
      }finally{
        busy=false
        for(const control of [file,csv,preview,dismiss]) control.disabled=false
        save.disabled=!lines.length
      }
    },{className:"crm-primary",disabled:true})
    function showRows(plan){
      if(!plan.length) return
      const heading=h("thead",{},h("tr",{},["Line","Name","Result"].map(label=>h("th",{scope:"col"},label))))
      const rows=plan.map(row=>h("tr",{},h("td",{},String(row.line)),h("td",{},row.title||"—"),
        h("td",{},row.data?pill("Ready"):row.reason)))
      results.replaceChildren(h("table",{className:"crm-table","aria-label":"CSV import results"},heading,h("tbody",{},rows)))
    }
    function showPreview(){
      reset()
      try {
        const plan=planCrmImport(type,csv.value,store.contacts,store.companies)
        lines=plan.filter(row=>row.data).map(row=>row.line)
        summary.textContent=`${lines.length} ready · ${plan.length-lines.length} skipped`
        showRows(plan)
        save.disabled=!lines.length
        save.textContent=lines.length===1?"Import 1 record":`Import ${lines.length} records`
      }catch(issue){error.textContent=issue.message}
    }
    const hint=type==="contacts"?"Existing companies are matched by name. Import companies first if your CSV names them.":"A company with the same name is skipped."
    dialog.replaceChildren(h("header",{className:"crm-dialog-head"},title,dismiss),
      h("div",{className:"crm-form crm-import"},
        h("p",{className:"crm-muted"},`Upload or paste a CSV with up to ${importLimit} data rows. ${hint}`),
        button("Download CSV template",()=>download(`${type}-template.csv`,importTemplate(type),"text/csv;charset=utf-8"),{className:"crm-text-button"}),
        field("CSV file",file),field("CSV text",csv),summary,results,error,
        h("footer",{className:"crm-dialog-actions"},preview,save)))
    if(!dialog.open) dialog.showModal()
  }
  function edit(type,item=null,base={}) {
    if(!active()||(!item&&!app.canEdit)) return
    const data=item?item.data:defaultData(type,base)
    const title=h("h2",{id:"crm-dialog-title"},item?(app.canEdit?"Edit ":"View ")+names[type].toLowerCase():"New "+names[type].toLowerCase())
    const dismiss=button("Close",()=>dialog.close(),{className:"crm-secondary"})
    const header=h("header",{className:"crm-dialog-head"},title,dismiss)
    dialog.replaceChildren(header)
    if(!app.canEdit&&item) {
      dialog.append(info(type,item),lineItems(type)?billingDetails(type,item):h("div"),h("footer",{className:"crm-dialog-actions"},lineItems(type)?button("Download "+names[type].toLowerCase(),()=>exportBilling(type,item),{className:"crm-primary"}):null))
    } else {
      const form=h("form",{className:"crm-form"})
      const fields=h("div",{className:"crm-form-grid"},
        field(titleLabel(type),inputField("title",item?.title??"",{maxlength:120,required:true,autofocus:true})),
        ...controls(type,data))
      form.append(fields,field("Notes",noteField("notes",data.notes)))
      if(type==="activity") form.elements.type.addEventListener("change",()=>{
        const status=form.elements.followupStatus
        status.disabled=form.elements.type.value!=="Follow-up"
        status.closest("label").hidden=status.disabled
      })
      let quote
      if(lineItems(type)) {
        quote=quoteEditor(data)
        form.append(quote.root)
        form.elements.currency.addEventListener("change",()=>quote.refresh(form.elements.currency.value))
      }
      const error=h("p",{className:"crm-form-error",role:"alert"})
      const actions=h("footer",{className:"crm-dialog-actions"})
      if(item) {
        actions.append(button("Delete",()=>erase(type,item,error),{className:"crm-danger"}))
        if(type==="leads"&&data.status!=="Converted") actions.append(button("Convert to contact and deal",()=>convert(item,error),{className:"crm-secondary"}))
        if(lineItems(type)) actions.append(button("Download "+names[type].toLowerCase(),()=>exportBilling(type,item),{className:"crm-secondary"}))
        if(type==="quotes"&&data.status==="Accepted") actions.append(button("Create or open invoice",()=>invoiceFromQuote(item,error),{className:"crm-secondary"}))
        if(typeof app.link==="function") actions.append(button("Copy record link",async()=>{
          try {
            const link=app.link("crm",item.id)
            await navigator.clipboard.writeText(link.startsWith("http")?link:new URL(link,location.href).href)
            notify("Record link copied.")
          } catch (issue) { error.textContent=issue?.message||"Could not copy this link." }
        },{className:"crm-secondary"}))
        if(["contacts","leads","deals"].includes(type)) actions.append(button("Log activity",()=>edit("activity",null,{[type.slice(0,-1)+"Id"]:item.id}),{className:"crm-secondary"}))
      }
      const submit=h("button",{type:"submit",className:"crm-primary"},item?"Save changes":"Create "+names[type].toLowerCase())
      actions.append(submit)
      form.append(error,actions)
      form.addEventListener("submit",async event=>{
        event.preventDefault()
        if(busy)return
        error.textContent=""
        const values=new FormData(form)
        const name=text(values.get("title")).trim()
        if(!name){error.textContent="Enter a name.";return}
        const next={...data}
        for(const [key,value] of values.entries()) if(!["title","amount","price","paid"].includes(key)) next[key]=text(value).trim()
        if(type==="activity"&&next.type!=="Follow-up") delete next.followupStatus
        if(next.website&&!safeUrl(next.website)){error.textContent="Enter a complete http or https website address.";return}
        if(type==="deals") {
          const amount=text(values.get("amount")).trim()
          const cents=amount?scalar(amount):0
          if(cents===null){error.textContent="Enter a valid amount.";return}
          next.amountCents=cents
        }
        if(type==="products") {
          const cents=scalar(text(values.get("price")).trim(),1e6)
          if(cents===null){error.textContent="Enter a valid unit price.";return}
          next.priceCents=cents
        }
        if(quote) {
          try {Object.assign(next,quote.read())}
          catch(issue){error.textContent=issue.message;return}
        }
        if(type==="invoices") {
          const rawPaid=text(values.get("paid")).trim()
          const total=sumQuote(next).total
          const payment=rawPaid?scalar(rawPaid,25e10):next.status==="Paid"?total:0
          if(payment===null||payment>total){error.textContent="Enter an amount paid between zero and the invoice total.";return}
          if(next.status==="Paid"&&payment!==total) {error.textContent="A paid invoice needs the full amount paid.";return}
          if(next.status==="Partially paid"&&(payment===0||payment>=total)) {error.textContent="A partial payment must be between zero and the invoice total.";return}
          next.paidCents=payment
        }
        busy=true
        submit.disabled=true
        try {
          if(item) await app.update(item,name,next)
          else await app.create(kinds[type],name,next)
          dialog.close()
          await reload()
          notify(names[type]+" saved.")
        } catch(issue) {error.textContent=issue?.message||"The record could not be saved."}
        finally {submit.disabled=false;busy=false}
      })
      dialog.append(form)
    }
    if(!dialog.open) dialog.showModal()
    dialog.querySelector("[autofocus]")?.focus()
  }
  function info(type,item) {
    const d=item.data
    const list=h("dl",{className:"crm-readout"},h("dt",{},titleLabel(type)),h("dd",{},item.title))
    for(const control of controls(type,d)) {
      if(control.hidden) continue
      const caption=control.firstChild.textContent
      const input=control.lastChild
      const value=input.tagName==="SELECT"?input.selectedOptions[0]?.textContent:input.value
      if(value) list.append(h("dt",{},caption),h("dd",{},value))
    }
    if(d.notes) list.append(h("dt",{},"Notes"),h("dd",{},d.notes))
    if(lineItems(type)) list.append(h("dt",{},"Total"),h("dd",{},fromCents(sumQuote(d).total,d.currency)))
    return list
  }
  function billingDetails(type,item) {
    const data=item.data
    const lines=Array.isArray(data.items)?data.items.filter(row=>row&&typeof row==="object"):[]
    const values=sumQuote(data)
    const format=value=>fromCents(value,data.currency)
    const grid=h("table",{className:"crm-table"},h("caption",{},"Line items"),h("thead",{},h("tr",{},["Description","Quantity","Unit price","Amount"].map(label=>h("th",{scope:"col"},label)))))
    const body=h("tbody")
    for(const line of lines) body.append(h("tr",{},h("td",{},text(line.label)),h("td",{},String(line.qty)),h("td",{},format(line.priceCents)),h("td",{},format(Number(line.qty)*Number(line.priceCents)))))
    grid.append(body)
    return h("section",{className:"crm-billing-details"},h("div",{className:"crm-table-wrap"},grid),
      h("p",{},"Subtotal "+format(values.subtotal)+" · Discount "+format(values.discount)+" · Tax "+format(values.tax)),
      type==="invoices"?h("p",{},"Paid "+format(data.paidCents)+" · Balance "+format(Math.max(0,values.total-(Number(data.paidCents)||0)))):null)
  }
  function linkCount(type,id) {
    return Object.entries(relationships).reduce((sum,[key,fields])=>sum+store[key].filter(item=>fields.some(([name,,target])=>target===type&&item.data[name]===id)).length,0)
  }
  async function erase(type,item,error) {
    if(busy) return
    const links=linkCount(type,item.id)
    if(links){error.textContent="Unlink this record from its "+links+" related "+(links===1?"entry":"entries")+" before deleting it.";return}
    if(!confirm("Delete “"+item.title+"”?")) return
    const deleted=await perform(async()=>{await app.remove(item);await reload()})
    if(deleted){dialog.close();notify(names[type]+" deleted.")}
  }
  async function convert(item,error) {
    if(busy)return
    if(!confirm("Create a contact and a qualified deal from this lead?")) return
    busy=true
    let locked
    let completed=false
    try {
      if(Number(item.data.conversionUntil)>Date.now()) throw new Error("This lead is being converted. Refresh to see its status.")
      locked=await app.update(item,item.title,{...item.data,conversionUntil:Date.now()+120000})
      let contact=(await app.list(kinds.contacts)).find(entry=>entry.data?.sourceLeadId===item.id)
      if(!contact) contact=await app.create(kinds.contacts,item.title,{email:item.data.email||"",phone:item.data.phone||"",
        companyId:item.data.companyId||"",sourceLeadId:item.id,notes:item.data.notes||""})
      if(!contact?.id) contact=(await app.list(kinds.contacts)).find(entry=>entry.data?.sourceLeadId===item.id)
      if(!contact?.id) throw new Error("Contact could not be linked. Refresh and try again.")
      let deal=(await app.list(kinds.deals)).find(entry=>entry.data?.sourceLeadId===item.id)
      if(!deal) deal=await app.create(kinds.deals,item.title,{companyId:item.data.companyId||"",contactId:contact.id,
        sourceLeadId:item.id,stage:"Qualified",amountCents:0,currency:"USD",notes:""})
      if(!deal?.id) deal=(await app.list(kinds.deals)).find(entry=>entry.data?.sourceLeadId===item.id)
      if(!deal?.id) throw new Error("Deal could not be linked. Refresh and try again.")
      const {conversionUntil,...original}=locked.data
      await app.update(locked,item.title,{...original,status:"Converted",contactId:contact.id,dealId:deal.id})
      completed=true
      dialog.close()
      tab="deals";query="";stageFilter=""
      await reload()
      notify("Lead converted to a contact and a qualified deal.")
    }catch(issue){
      if(locked&&!completed) {
        const {conversionUntil,...original}=locked.data
        try {
          const released=await app.update(locked,locked.title,original)
          await reload()
          edit("leads",released)
          dialog.querySelector(".crm-form-error").textContent=issue?.message||"Could not convert this lead. Try again."
        } catch {error.textContent="Could not finish conversion. Refresh the lead before trying again."}
      } else error.textContent=issue?.message||"Could not convert this lead."
    }
    finally{busy=false}
  }

  async function invoiceFromQuote(item,error) {
    if(busy) return
    busy=true
    let locked
    let completed=false
    try {
      let invoice=(await app.list(kinds.invoices)).find(entry=>entry.data?.sourceQuoteId===item.id)
      if(!invoice) {
        if(Number(item.data.invoiceUntil)>Date.now()) throw new Error("An invoice is already being created. Refresh the quote to see it.")
        locked=await app.update(item,item.title,{...item.data,invoiceUntil:Date.now()+120000})
        const {items,currency,discountBps,taxBps,companyId,contactId,dealId,notes}=item.data
        invoice=await app.create(kinds.invoices,item.title,{
          items,currency,discountBps,taxBps,companyId,contactId,dealId,notes,
          status:"Draft",paidCents:0,sourceQuoteId:item.id
        })
        const {invoiceUntil,...original}=locked.data
        await app.update(locked,item.title,{...original,invoiceId:invoice.id})
        completed=true
      }
      dialog.close()
      tab="invoices";query="";stageFilter=""
      await reload()
      if(active()) edit("invoices",find("invoices",invoice.id)??invoice)
      notify("Invoice ready for review.")
    }catch(issue){
      if(locked&&!completed) {
        const {invoiceUntil,...original}=locked.data
        try {
          const released=await app.update(locked,locked.title,original)
          await reload()
          edit("quotes",released)
          dialog.querySelector(".crm-form-error").textContent=issue?.message||"Could not create the invoice."
        } catch {error.textContent="Could not finish. Refresh the quote before trying again."}
      } else error.textContent=issue?.message||"Could not create the invoice."
    }
    finally{busy=false}
  }

  function quoteEditor(data) {
    const list=h("div",{className:"crm-quote-lines"})
    const discount=inputField("",data.discountBps===undefined?"":String(data.discountBps/100),{type:"number",step:".01",min:"0",max:"100"})
    const tax=inputField("",data.taxBps===undefined?"":String(data.taxBps/100),{type:"number",step:".01",min:"0",max:"100"})
    const totals=h("p",{className:"crm-quote-total"})
    const productPicker=selectField("",[["","Choose a catalog item"]])
    productPicker.setAttribute("aria-label","Catalog item")
    const catalogButton=button("Add product",()=>{
      const product=find("products",productPicker.value)
      if(product) {
        if(list.children.length===1) {
          const [description,,price]=list.firstElementChild.querySelectorAll("input")
          if(!description.value.trim()&&!price.value.trim()) list.firstElementChild.remove()
        }
        add({label:product.title,qty:1,priceCents:product.data.priceCents})
      }
    },{className:"crm-secondary"})
    productPicker.addEventListener("change",()=>{catalogButton.disabled=!productPicker.value})
    const catalog=h("div",{className:"crm-tool-actions crm-catalog"},productPicker,catalogButton)
    let currency=data.currency||"USD"
    function add(item={}) {
      if(list.children.length>=25){notify("A quote can hold up to 25 line items.",true);return}
      const desc=inputField("",item.label??"",{placeholder:"Description",maxlength:100,"aria-label":"Line description",required:true})
      const qty=inputField("",String(item.qty??1),{type:"number",step:"1",min:"1",max:"9999","aria-label":"Quantity",required:true})
      const price=inputField("",item.priceCents===undefined?"":String(item.priceCents/100),{type:"number",step:".01",min:"0",max:"1000000","aria-label":"Unit price",required:true})
      const row=h("div",{className:"crm-quote-line"},desc,qty,price,
        button("Remove",()=>{if(list.children.length>1){row.remove();refresh()}},{className:"crm-secondary","aria-label":"Remove line item"}))
      list.append(row)
      if(grid.isConnected) refresh()
    }
    function read() {
      const items=Array.from(list.children,row=>{
        const [desc,qty,price]=row.querySelectorAll("input")
        const label=desc.value.trim(),quantity=Number(qty.value),priceCents=scalar(price.value,1e6)
        if(!label||!Number.isInteger(quantity)||quantity<1||quantity>9999||priceCents===null) throw new Error("Check each line’s description, quantity, and unit price.")
        return {label,qty:quantity,priceCents}
      })
      const discountBps=discount.value?scalar(discount.value,100):0
      const taxBps=tax.value?scalar(tax.value,100):0
      if(discountBps===null||taxBps===null) throw new Error("Enter a discount and tax from 0 to 100 percent.")
      return {items,discountBps,taxBps}
    }
    function refresh(selection) {
      if(selection||productPicker.options.length===1) {
        currency=selection||currency
        const current=productPicker.value
        const products=store.products.filter(item=>item.data.availability!=="Archived"&&(item.data.currency||"USD")===currency)
        productPicker.replaceChildren(h("option",{value:""},"Choose a catalog item"),...products.map(item=>h("option",{value:item.id},item.title)))
        productPicker.value=products.some(item=>item.id===current)?current:""
        catalog.hidden=!products.length
        catalogButton.disabled=!productPicker.value
      }
      try {const math=sumQuote(read());totals.textContent="Subtotal "+fromCents(math.subtotal,currency)+" · Total "+fromCents(math.total,currency)}
      catch {totals.textContent="Complete the line items to see a total."}
    }
    const grid=h("div",{className:"crm-quote-editor"},
      h("h3",{},"Line items"),h("div",{className:"crm-quote-legend","aria-hidden":"true"},h("span",{},"Description"),h("span",{},"Quantity"),h("span",{},"Unit price")),
      list,h("div",{className:"crm-tool-actions crm-quote-actions"},button("Add line item",()=>add(),{className:"crm-secondary"}),catalog),
      h("div",{className:"crm-form-grid"},field("Discount %",discount),field("Tax %",tax)),totals)
    const initialLines=Array.isArray(data.items)?data.items.filter(item=>item&&typeof item==="object").slice(0,25):[]
    for(const line of initialLines.length?initialLines:[{}]) add(line)
    grid.addEventListener("input",()=>refresh())
    refresh()
    return {root:grid,read,refresh}
  }
  function exportBilling(type,item) {
    const d=item.data, fmt=cents=>escapeHTML(fromCents(cents,d.currency)), total=sumQuote(d)
    const title=escapeHTML(item.title)
    const rows=(Array.isArray(d.items)?d.items.filter(line=>line&&typeof line==="object"):[]).map(line=>"<tr><td>"+escapeHTML(line.label)+"</td><td>"+escapeHTML(line.qty)+"</td><td>"+fmt(line.priceCents)+"</td><td>"+fmt(line.qty*line.priceCents)+"</td></tr>").join("")
    const name=escapeHTML(app.space?.name??"Anything Co Office")
    const customer=escapeHTML(rel("companies",d.companyId)||rel("contacts",d.contactId)||"")
    const invoice=type==="invoices"
    const term=invoice?d.dueDate:d.validUntil
    const docType=names[type]
    const when=term?"<p>"+(invoice?"Payment due ":"Valid until ")+escapeHTML(printedDate(term))+"</p>":""
    download(docType.toLowerCase()+"-"+item.id.slice(0,8)+".html",`<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>body{max-width:760px;margin:40px auto;padding:0 16px;color:#172129;font:16px system-ui}table{border-collapse:collapse;width:100%;margin:24px 0}th,td{text-align:left;border-bottom:1px solid #c8d2d9;padding:8px}td:nth-child(2),td:nth-child(3),td:nth-child(4){white-space:nowrap}.notes{white-space:pre-wrap}</style><main><p>${name}</p><h1>${title}</h1><p>${docType}${invoice&&d.invoiceNumber?" #"+escapeHTML(d.invoiceNumber):""} · ${escapeHTML(d.status||"Draft")}</p>${customer?"<p>Prepared for "+customer+"</p>":""}${when}<table><thead><tr><th>Item</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table><p>Subtotal ${fmt(total.subtotal)} · Discount ${fmt(total.discount)} · Tax ${fmt(total.tax)}</p><h2>Total ${fmt(total.total)}</h2>${invoice?"<p>Paid "+fmt(d.paidCents)+" · Balance "+fmt(Math.max(0,total.total-(Number(d.paidCents)||0)))+"</p>":""}<p class="notes">${escapeHTML(d.notes||"")}</p></main></html>`,"text/html;charset=utf-8")
    notify("Printable "+docType.toLowerCase()+" downloaded.")
  }
  function exportCsv(type,items) {
    const definitions={
      leads:[["Name",i=>i.title],["Email",i=>i.data.email],["Source",i=>i.data.source],["Status",i=>i.data.status],["Company",i=>rel("companies",i.data.companyId)]],
      contacts:[["Name",i=>i.title],["Email",i=>i.data.email],["Phone",i=>i.data.phone],["Job title",i=>i.data.jobTitle],["Company",i=>rel("companies",i.data.companyId)]],
      companies:[["Name",i=>i.title],["Industry",i=>i.data.industry],["Website",i=>i.data.website],["Phone",i=>i.data.phone]],
      deals:[["Name",i=>i.title],["Stage",i=>i.data.stage],["Currency",i=>i.data.currency],["Amount",i=>(i.data.amountCents??0)/100],["Expected close",i=>i.data.closeDate],["Company",i=>rel("companies",i.data.companyId)],["Contact",i=>rel("contacts",i.data.contactId)]],
      activity:[["Subject",i=>i.title],["Type",i=>i.data.type],["Date",i=>i.data.date],["Status",i=>isFollowup(i)?followupStatus(i):""],["Related to",i=>linkedNames("activity",i.data)],["Notes",i=>i.data.notes]],
      quotes:[["Title",i=>i.title],["Status",i=>i.data.status],["Currency",i=>i.data.currency],["Total",i=>sumQuote(i.data).total/100],["Valid until",i=>i.data.validUntil]],
      products:[["Product",i=>i.title],["SKU",i=>i.data.sku],["Category",i=>i.data.category],["Currency",i=>i.data.currency],["Unit price",i=>(i.data.priceCents??0)/100],["Availability",i=>i.data.availability]],
      invoices:[["Invoice",i=>i.title],["Number",i=>i.data.invoiceNumber],["Status",i=>i.data.status],["Currency",i=>i.data.currency],["Total",i=>sumQuote(i.data).total/100],["Paid",i=>(i.data.paidCents??0)/100],["Due",i=>i.data.dueDate]]
    }[type]
    if(!definitions)return
    const rows=[definitions.map(([label])=>label),...items.map(item=>definitions.map(([,value])=>value(item)))]
    download("crm-"+type+".csv","\ufeff"+rows.map(row=>row.map(csvValue).join(",")).join("\r\n"),"text/csv;charset=utf-8")
    notify("CSV downloaded.")
  }
  body.append(h("p",{className:"crm-muted"},"Loading sales records…"))
  await reload()
  const detail=typeof app.detail==="string" ? app.detail : app.detail?.id
  if(detail && active()) {
    const type=Object.keys(kinds).find(key=>find(key,detail))
    if(type) {choose(type);edit(type,find(type,detail))}
  }
}
