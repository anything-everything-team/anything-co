import {mkdir,writeFile} from "node:fs/promises"
const pages=[
 ["pantry","Pantry Planner","Plan meals around ingredients you have and make a shopping list."],
 ["garden","Garden Journal","Record planting dates, harvests, and what grew well."],
 ["inventory","Home Inventory","Save household item records with optional photos."]
]
function page(title,body,script=""){
 return `<!doctype html><html lang="en" class="ac-tool"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Anything Co</title><link rel="icon" href="/logo.png"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/brand.css"><link rel="stylesheet" href="/tools.css"><script src="/theme.js"></script>${script}</head><body><header><a class="ac-brand" href="/"><img src="/logo.png" width="38" height="38" alt="">Home &amp; Community</a><nav><a href="/">All tools</a><a href="https://main.anything-co.workers.dev/">Anything Co</a></nav></header><main>${body}</main></body></html>`
}
for(const [route,title,lead] of pages){
 await mkdir("public/"+route,{recursive:true})
 await writeFile("public/"+route+"/index.html",page(title,`<h1>${title}</h1><p class="intro">${lead} Your records stay in this browser.</p><section id="editor"></section><p id="status" role="status"></p><section id="output"></section>`,`<script type="module" src="/${route}.js"></script>`))
}
const external=[
 ["https://operations.anything-co.workers.dev/lending/","Tool Library","List tools and accept borrowing requests."],
 ["https://operations.anything-co.workers.dev/shelf/","Free Shelf","Post giveaway items and accept pickup reservations."],
 ["https://creative.anything-co.workers.dev/map/","Neighborhood Map","Publish public locations and points of interest."]
]
await writeFile("public/index.html",page("Home & Community",`<h1>Home and community.</h1><p class="intro">Organize what you own, grow, share, and use.</p><div class="tool-grid">${[...pages.map(([route,title,lead])=>["/"+route+"/",title,lead]),...external].map(([href,title,lead])=>`<article class="tool-card"><h2><a href="${href}">${title}</a></h2><p>${lead}</p></article>`).join("")}</div>`))
