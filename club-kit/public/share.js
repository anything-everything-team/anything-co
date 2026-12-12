export const shareKey="#snapshot="
const max=6000
const bytes=value=>new TextEncoder().encode(value)
export async function shareCopy(data) {
  const json=JSON.stringify(data)
  if(bytes(json).length>34000)throw new Error("This snapshot is too large to share as a link.")
  const zipped=new Uint8Array(await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer())
  const result=btoa(Array.from(zipped,byte=>String.fromCharCode(byte)).join("")).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"")
  if(result.length>max)throw new Error("This snapshot is too large to share as a link.")
  const url=location.origin+location.pathname+shareKey+result
  try{await navigator.clipboard.writeText(url)}catch{prompt("Copy this share link",url)}
}
export async function readCopy() {
  const value=location.hash.slice(shareKey.length)
  if(!/^[a-zA-Z0-9_-]+$/.test(value)||value.length>max)throw new Error("This shared link is invalid.")
  const zipped=Uint8Array.from(atob(value.replaceAll("-","+").replaceAll("_","/")),char=>char.charCodeAt(0))
  const reader=new Blob([zipped]).stream().pipeThrough(new DecompressionStream("gzip")).getReader()
  const text=new TextDecoder()
  let json="",count=0
  try{
    for(;;){
      const {done,value}=await reader.read()
      if(done)break
      count+=value.length
      if(count>34000){await reader.cancel();throw new Error("This shared link is too large.")}
      json+=text.decode(value,{stream:true})
    }
    return JSON.parse(json+text.decode())
  }finally{reader.releaseLock()}
}
