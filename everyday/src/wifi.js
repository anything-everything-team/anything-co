import QRCode from "qrcode"
import {el,root,out,element,note,form,download} from "./ui.js"
root().innerHTML=`<form id="form"><label for="ssid">Network name</label><input id="ssid" name="ssid" maxlength="32" required autocomplete="off">
<label for="secure">Security</label><select id="secure" name="secure"><option value="WPA">WPA / WPA2</option><option value="WEP">WEP</option><option value="nopass">Open network</option></select>
<label for="password">Wi-Fi password</label><input name="password" id="password" type="password" maxlength="64" autocomplete="off" required>
<label><input type="checkbox" name="hidden"> Hidden network</label><button class="primary">Make Wi-Fi card</button></form>`
el("secure").onchange=()=>{el("password").disabled=el("secure").value==="nopass";el("password").required=!el("password").disabled}
const escape=value=>value.replace(/[\\;,:"]/g,"\\$&")
form(async data=>{
  const ssid=String(data.get("ssid")),secure=data.get("secure")
  if(new TextEncoder().encode(ssid).length>32) throw new Error("Network names can use up to 32 bytes.")
  const password=secure==="nopass"?"":String(data.get("password"))
  const value=`WIFI:T:${secure};S:${escape(ssid)};P:${escape(password)};H:${data.has("hidden")?"true":"false"};;`
  const canvas=element("canvas")
  canvas.className="qr"
  canvas.setAttribute("aria-label","Wi-Fi QR code")
  await QRCode.toCanvas(canvas,value,{width:320,errorCorrectionLevel:"M",margin:3})
  const heading=element("h2",ssid)
  const paragraph=element("p","Scan with your phone’s camera to join the network.")
  const action=element("button","Download QR code")
  action.className="noprint"
  action.onclick=()=>canvas.toBlob(blob=>{if(blob) download(blob,"wifi-qr.png")})
  const print=element("button","Print card")
  print.className="noprint"
  print.onclick=()=>window.print()
  out().replaceChildren(heading,canvas,paragraph,action,print)
  note("Wi-Fi card ready. Share it only with people you want on this network.")
})
