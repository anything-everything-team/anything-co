import {mkdir,writeFile} from "node:fs/promises"
const pages=[
 ["study","Study Decks","Practice with flashcards and share a copy of your deck."],
 ["groups","Group Picker","Build balanced groups with rules about who stays together or apart."],
 ["timer","Practice Timer","Make a routine with timed drills and rest intervals."],
 ["shifts","Volunteer Shifts","Publish sign-up slots and track who’s helping."],
 ["checkin","Event Check-In","Build a guest roster, share tickets, and check people in."],
 ["appointments","Appointment Board","Publish bookable times and see reservations in a private roster."],
 ["handoff","Club Handoff","Put the next organizer’s tasks and contacts into a shareable handoff."]
]
function layout(title,body,script="") {
 return `<!doctype html><html lang="en" class="ac-tool"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>${title} · Anything Co</title><link rel="icon" href="/logo.png"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/brand.css"><link rel="stylesheet" href="/tools.css"><script src="/theme.js"></script>${script}</head><body><header><a class="ac-brand" href="/"><img src="/logo.png" width="38" height="38" alt="">Club Kit</a><nav><a href="/">Club tools</a><a href="https://main.anything-co.workers.dev/">Anything Co</a></nav></header><main>${body}</main></body></html>`
}
for(const [route,title,desc] of pages){
 await mkdir("public/"+route,{recursive:true})
 const file=["checkin","shifts","appointments"].includes(route)?"events":route
 await writeFile("public/"+route+"/index.html",layout(title,`<h1>${title}</h1><p class="intro">${desc}</p><section id="editor"></section><p id="status" role="status"></p><section id="output" aria-label="${title} results"></section>`,`<script src="/${file}.js" type="module"></script>`))
}
await writeFile("public/index.html",layout("Club Kit",`<h1>Get the group ready.</h1><p class="intro">Tools for classes, teams, and clubs.</p><div class="tool-grid">${pages.map(([path,title,desc])=>`<article class="tool-card"><h2><a href="/${path}/">${title}</a></h2><p>${desc}</p></article>`).join("")}</div>`))
