export const get = id => document.getElementById(id)
export const node = (tag,text) => Object.assign(document.createElement(tag),{textContent:text})
export const day = () => new Date().toISOString().slice(0,10)
export const seeded = value => {
  let hash = 2166136261
  for (const char of String(value)) hash = Math.imul(hash ^ char.charCodeAt(0),16777619)
  return () => {
    hash = (Math.imul(hash,1664525)+1013904223)|0
    return (hash>>>0)/4294967296
  }
}
export function read(key,fallback) {
  try { return JSON.parse(localStorage.getItem("ac.arcade."+key)) ?? fallback } catch { return fallback }
}
export function save(key,value) {
  try { localStorage.setItem("ac.arcade."+key,JSON.stringify(value)) } catch {}
}
export function best(key,value,lower=false) {
  const prev=read("best."+key,null)
  const winner=prev===null || (lower ? value<prev : value>prev) ? value : prev
  save("best."+key,winner)
  return winner
}
export async function copy(value,status,message="Link copied.") {
  try {
    await navigator.clipboard.writeText(value)
    status.textContent=message
  } catch {
    const fallback=Object.assign(document.createElement("input"),{value,readOnly:true})
    fallback.ariaLabel="Copy this text"
    status.replaceChildren(fallback)
    fallback.select()
  }
}
let sound
let context
export function tone(win=false) {
  if (!sound?.checked) return
  try {
    context ??= new AudioContext()
    if (context.state==="suspended") context.resume().catch(()=>{})
    const osc=context.createOscillator()
    const gain=context.createGain()
    const start=context.currentTime
    osc.type="triangle"
    osc.frequency.setValueAtTime(win ? 580 : 286,start)
    osc.frequency.exponentialRampToValueAtTime(win ? 910 : 340,start+.13)
    gain.gain.setValueAtTime(.045,start)
    gain.gain.exponentialRampToValueAtTime(.001,start+.18)
    osc.connect(gain).connect(context.destination)
    osc.start(start)
    osc.stop(start+.2)
  } catch {}
}
sound=typeof document === "undefined" ? null : get("sound")
if (sound) {
  sound.checked=read("sound",false)
  sound.addEventListener("change",()=>{save("sound",sound.checked);tone()})
}
