import {build} from "esbuild"
import {mkdir,writeFile} from "node:fs/promises"
import {createHash} from "node:crypto"
import {readFile} from "node:fs/promises"
const tools=[
 ["pdf","PDF Table","Reorder, rotate, split, and combine PDFs without uploading them."],
 ["images","Image Batch","Resize, crop, and convert a set of images in your browser."],
 ["wifi","Wi-Fi Card","Turn guest Wi-Fi details into a printable QR card."],
 ["time","Time Window","Find meeting times that fit everyone’s local hours."],
 ["receipts","Receipt Box","Save receipts by date and tag, with files kept in this browser."],
 ["packing","Packing Lists","Start from a template and check off items as you pack."]
]
function page(title,body,script="") {
  return `<!doctype html><html lang="en" class="ac-tool"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>${title} · Anything Co</title><link rel="manifest" href="/manifest.webmanifest"><link rel="icon" href="/logo.png"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/brand.css"><link rel="stylesheet" href="/tools.css"><script src="/theme.js"></script><script src="/offline.js" defer></script>${script}</head><body><header><a class="ac-brand" href="/"><img src="/logo.png" width="38" height="38" alt="">Everyday Tools</a><nav><a href="/">All tools</a><a href="https://main.anything-co.workers.dev/">Anything Co</a></nav></header><main>${body}<p id="offline-ready" role="status"></p></main></body></html>`
}
const cards=tools.map(([route,title,desc])=>`<article class="tool-card"><h2><a href="/${route}/">${title}</a></h2><p>${desc}</p></article>`).join("")
await writeFile("public/index.html",page("Everyday Tools",`<h1>Everyday tools.</h1><p class="intro">A set of practical tools for files, meetings, and daily chores.</p><div class="tool-grid">${cards}</div>`))
for(const [route,title,desc] of tools) {
  await mkdir("public/"+route,{recursive:true})
  await writeFile("public/"+route+"/index.html",page(title,`<h1>${title}</h1><p class="intro">${desc}</p><section class="tool-form" id="editor"></section><p id="status" role="status"></p><section id="output" aria-label="${title} output"></section>`,`<script src="/${route}.js" defer></script>`))
}
await build({entryPoints:tools.map(([route])=>"src/"+route+".js"),bundle:true,outdir:"public",platform:"browser",format:"iife",target:"es2022"})
const assets=["/","/style.css","/brand.css","/theme.js","/tools.css","/suite.css","/manrope.woff2","/scene.svg","/offline.js","/manifest.webmanifest","/logo.png","/icon.png",
  ...tools.flatMap(([route])=>["/"+route+"/","/"+route+".js"])]
const rev=createHash("sha256")
for(const asset of assets)rev.update(await readFile("public"+asset+(asset.endsWith("/")?"index.html":"")))
const version="ac-everyday-"+rev.digest("hex").slice(0,12)
await writeFile("public/sw.js",`const version=${JSON.stringify(version)}, assets=new Set(${JSON.stringify(assets)});
self.addEventListener("install",event=>event.waitUntil(caches.open(version).then(cache=>cache.addAll([...assets])).then(()=>self.skipWaiting())));
self.addEventListener("activate",event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith("ac-everyday-")&&key!==version).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=="GET"||url.origin!==location.origin||!assets.has(url.pathname))return;
  event.respondWith(fetch(event.request).catch(()=>caches.open(version).then(cache=>cache.match(url.pathname))));
});\n`)
