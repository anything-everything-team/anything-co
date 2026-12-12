import {mkdir,writeFile} from "node:fs/promises"
import {tools} from "./public/types.js"
const pages=[...Object.entries(tools).map(([route,{name,lead}])=>[route,name,lead]),["stock","Stock Take","Count stock by location and export discrepancies."]]
function page(title,body,script=""){
 return `<!doctype html><html lang="en" class="ac-tool"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>${title} · Anything Co</title><link rel="icon" href="/logo.png"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/brand.css"><link rel="stylesheet" href="/tools.css"><script src="/theme.js"></script>${script}</head><body><header><a class="ac-brand" href="/"><img src="/logo.png" width="38" height="38" alt="">Operations Desk</a><nav><a href="/">All tools</a><a href="https://main.anything-co.workers.dev/">Anything Co</a></nav></header><main>${body}</main></body></html>`
}
for(const [route,title,lead] of pages){
 await mkdir("public/"+route,{recursive:true})
 await writeFile("public/"+route+"/index.html",page(title,`<h1>${title}</h1><p class="intro">${lead}</p><section id="editor"></section><p id="status" role="status"></p><section id="output"></section>`,`<script type="module" src="/${route==="stock"?"stock":"operations"}.js"></script>`))
}
await writeFile("public/index.html",page("Operations Desk",`<h1>Keep work moving.</h1><p class="intro">Tools for orders, schedules, estimates, and repairs.</p><div class="tool-grid">${pages.map(([route,title,lead])=>`<article class="tool-card"><h2><a href="/${route}/">${title}</a></h2><p>${lead}</p></article>`).join("")}<article class="tool-card"><h2><a href="https://clubkit.anything-co.workers.dev/appointments/">Appointment Board</a></h2><p>Publish appointment slots and collect bookings.</p></article></div>`))
