import {build} from "esbuild"
import {mkdir,writeFile} from "node:fs/promises"
const tools=[
 ["csv","CSV Bench","Inspect, filter, rename, and export columns from a CSV file."],
 ["charts","Chart Postcards","Turn a small dataset into a downloadable chart and a readable table."],
 ["feeds","Feed Reader","Follow public RSS or Atom feeds and export your subscriptions."],
 ["hooks","Webhook Inbox","Make a temporary inbox for test webhooks and inspect the data."]
]
function page(title,content,script=""){
 return `<!doctype html><html lang="en" class="ac-tool"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>${title} · Anything Co</title><link rel="icon" href="/logo.png"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/brand.css"><link rel="stylesheet" href="/tools.css"><script src="/theme.js"></script>${script}</head><body><header><a class="ac-brand" href="/"><img src="/logo.png" width="38" height="38" alt="">Data Desk</a><nav><a href="/">All tools</a><a href="https://main.anything-co.workers.dev/">Anything Co</a></nav></header><main>${content}</main></body></html>`
}
for(const [route,title,desc] of tools){
 await mkdir("public/"+route,{recursive:true})
 await writeFile("public/"+route+"/index.html",page(title,`<h1>${title}</h1><p class="intro">${desc}</p><section id="editor"></section><p id="status" role="status"></p><section id="output"></section>`,`<script type="module" src="/${route}.js"></script>`))
}
await writeFile("public/index.html",page("Data Desk",`<h1>Work with data.</h1><p class="intro">Small tools for spreadsheets, charts, feeds, forms, and test events.</p><div class="tool-grid">${tools.map(([route,title,desc])=>`<article class="tool-card"><h2><a href="/${route}/">${title}</a></h2><p>${desc}</p></article>`).join("")}
<article class="tool-card"><h2><a href="https://creative.anything-co.workers.dev/status/">Public Status Pages</a></h2><p>Publish service updates and incident history.</p></article>
<article class="tool-card"><h2><a href="https://quickforms.anything-co.workers.dev/">Form Logic</a></h2><p>Show follow-up questions based on an earlier answer.</p></article></div>`))
await build({entryPoints:["src/csv.js"],outdir:"public",bundle:true,format:"esm",platform:"browser",target:"es2022"})
