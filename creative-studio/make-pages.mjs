import {mkdir,writeFile} from "node:fs/promises"
import {definitions} from "./public/templates.js"
const pages=[
 ["poster","Poster Press","Make a sign or flyer and download it as a PNG."],
 ["captions","Caption Desk","Set subtitle timings against a video and export a caption file."],
 ["audio","Audio Loops","Trim, arrange, preview, and export audio clips."],
 ...Object.entries(definitions).map(([route,{name,lead}])=>[route,name,lead])
]
function page(title,body,script=""){
 return `<!doctype html><html lang="en" class="ac-tool"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>${title} · Anything Co</title><link rel="icon" href="/logo.png"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/brand.css"><link rel="stylesheet" href="/tools.css"><script src="/theme.js"></script>${script}</head><body><header><a class="ac-brand" href="/"><img src="/logo.png" width="38" height="38" alt="">Creative Studio</a><nav><a href="/">Creative tools</a><a href="https://main.anything-co.workers.dev/">Anything Co</a></nav></header><main>${body}</main></body></html>`
}
for(const [route,title,lead] of pages){
 await mkdir("public/"+route,{recursive:true})
 await writeFile("public/"+route+"/index.html",page(title,`<h1>${title}</h1><p class="intro">${lead}</p><section id="editor"></section><p id="status" role="status"></p><section id="output"></section>`,`<script type="module" src="/${Object.hasOwn(definitions,route)?"publisher":route}.js"></script>`))
}
await writeFile("public/index.html",page("Creative Studio",`<h1>Make something.</h1><p class="intro">Build posters, captions, audio loops, portfolios, and public project pages.</p><div class="tool-grid">${pages.map(([route,title,lead])=>`<article class="tool-card"><h2><a href="/${route}/">${title}</a></h2><p>${lead}</p></article>`).join("")}</div>`))
