import {demoComms} from "./comms-demo.js"

export function node(name,attrs={},...children) {
  const element=document.createElement(name)
  for (const [key,value] of Object.entries(attrs)) {
    if (key==="text") element.textContent=value
    else if (key==="class") element.className=value
    else if (key.startsWith("aria-") || key.startsWith("data-")) element.setAttribute(key,String(value))
    else element[key]=value
  }
  element.append(...children)
  return element
}

export function request(app,path,method="GET",data,options={}) {
  if(app.demo) return demoComms(app,path,method,data)
  return app.request("/comms"+path,{
    method,
    ...(data===undefined ? {} : {headers:{"Content-Type":"application/json"},body:JSON.stringify(data)}),
    ...options
  })
}

export function control(label,action,options={}) {
  const button=node("button",{type:"button",class:"comm-button",text:label,...options})
  button.addEventListener("click",async ()=>{
    if (button.disabled) return
    button.disabled=true
    try { await action(button) }
    finally { if (button.isConnected) button.disabled=false }
  })
  return button
}

export function date(value,options={dateStyle:"medium",timeStyle:"short"}) {
  const text=typeof value==="string"&&!value.includes("T") ? value.replace(" ","T")+"Z" : value
  const parsed=new Date(text)
  return Number.isNaN(parsed.getTime()) ? "" : new Intl.DateTimeFormat(undefined,options).format(parsed)
}

export async function copy(value,statement,status) {
  try {
    await navigator.clipboard.writeText(value)
    status.textContent=statement
  } catch {
    const input=node("input",{readOnly:true,value,"aria-label":"Copy this address"})
    status.replaceChildren(input)
    input.select()
  }
}

export function dialog(title,content,signal) {
  const modal=node("dialog",{class:"comm-dialog","aria-label":title},node("h3",{text:title}),content)
  document.body.append(modal)
  const close=()=>{if(modal.open)modal.close();modal.remove()}
  modal.addEventListener("close",()=>modal.remove(),{once:true})
  signal?.addEventListener("abort",close,{once:true})
  modal.showModal()
  return close
}
