const paths = {
  panel:'M4 3h16a2 2 0 012 2v14a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2ZM9 3v18',
  plus:'M12 4v16M4 12h16', x:'M6 6l12 12M6 18 18 6',
  search:'M18 10a8 8 0 11-16 0 8 8 0 1116 0ZM16 16l6 6',
  grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  bookmark:'M5 4a2 2 0 012-2h10a2 2 0 012 2v18l-7-5-7 5Z',
  dots:'M5 12h.1M12 12h.1M19 12h.1', external:'M6 18 18 6M6 6h12v12',
  office:'M3 20h18M5 20V4h10v16m0-11h5v11M9 8h2M9 12h2M9 16h2',
  globe:'M22 12a10 10 0 11-20 0 10 10 0 1120 0ZM2 12h20M12 2q-9 10 0 20 9-10 0-20Z',
  settings:'M9 3l.5-1h5l.5 3 2 1 3-1 2 4-2.5 2v2l2.5 2-2 4-3-1-2 1-.5 3h-5L9 19l-2-1-3 1-2-4 2.5-2v-2L2 9l2-4 3 1 2-1ZM16 12a4 4 0 11-8 0 4 4 0 118 0Z',
  down:'M6 9l6 6 6-6', ghost:'M4 21V10a8 8 0 0116 0v11l-4-3-4 3-4-3-4 3ZM9 10v1M15 10v1',
  sun:'M17 12a5 5 0 11-10 0 5 5 0 1110 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  moon:'M20.5 14A9 9 0 0110 3a9.3 9.3 0 1010.5 11Z',
  sliders:'M3 7h5M12 7h9M3 17h10M17 17h4M12 7a2 2 0 11-4 0 2 2 0 114 0ZM17 17a2 2 0 11-4 0 2 2 0 114 0Z',
  up:'M12 20V4M5 11l7-7 7 7', stop:'M6 6h12v12H6z',
  edit:'M4 16 17 3q1-1 2 0l2 2q1 1 0 2L8 20l-5 1ZM14 6l4 4',
  doc:'M6 2h8l5 5v13a2 2 0 01-2 2H6a2 2 0 01-2-2V4a2 2 0 012-2ZM13 2v6h6M8 12h7m-7 4h5',
  light:'M9 18C9 14 5 14 5 9a7 7 0 0114 0c0 5-4 5-4 9ZM10 22h4M12 18v-7',
  plan:'M8 6H5a2 2 0 00-2 2v12a2 2 0 002 2h14a2 2 0 002-2V8a2 2 0 00-2-2h-3M8 3h8v5H8ZM8 15l3 3 5-6',
  code:'M7 7l-5 5 5 5m10-10 5 5-5 5m-3-14-4 18', copy:'M9 9h12v13H9zM5 16H3V3h12v2',
  refresh:'M4 11a8 8 0 11.8 5M4 4v7h7', download:'M12 2v13m-5-5 5 5 5-5M3 16v4h18v-4',
  trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7', chat:'M4 3h16a2 2 0 012 2v11a2 2 0 01-2 2H9l-6 4V5a2 2 0 012-2',
  mail:'M2 4h20v16H2ZM2 5l10 8L22 5', swap:'M3 7h17l-4-4m5 14H4l4 4',
  spark:'M10 4Q9 13 1 14q8 1 9 9 1-8 9-9-8-1-9-10ZM19 1v7m-3.5-3.5h7'
}
export const el = (tag, text="", cls="") => Object.assign(document.createElement(tag),{textContent:text,className:cls})
export function icon(name){
  const ns="http://www.w3.org/2000/svg"
  const svg=document.createElementNS(ns,"svg")
  for(const [key,val] of Object.entries({viewBox:"0 0 24 24","aria-hidden":"true",fill:name==="stop"?"currentColor":"none",stroke:"currentColor","stroke-linecap":"round","stroke-linejoin":"round","stroke-width":name==="dots"?"3.5":"1.8"}))svg.setAttribute(key,val)
  const path=document.createElementNS(ns,"path")
  path.setAttribute("d",paths[name])
  svg.append(path)
  return svg
}
export function action(label,name,onclick,description="",cls="option"){
  const b=el("button","",cls)
  b.type="button"
  b.onclick=onclick
  if(name)b.append(icon(name))
  if(cls.includes("icon")){
    b.title=label
    b.setAttribute("aria-label",label)
  }else{
    const text=el("span",label)
    if(description)text.append(el("small",description))
    b.append(text)
  }
  return b
}

function inline(p,line){
  for(const chunk of line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)){
    if(chunk.startsWith("**")&&chunk.endsWith("**")&&chunk.length>4)p.append(el("strong",chunk.slice(2,-2)))
    else if(chunk.startsWith("`")&&chunk.endsWith("`")&&chunk.length>2)p.append(el("code",chunk.slice(1,-1)))
    else p.append(chunk)
  }
}

// Deliberately inert. Model text can never insert HTML, navigation or external resources.
export function format(text) {
  const host=el("div","","answer")
  let pre, list
  for (const line of text.split(/\r?\n/)) {
    if(line.startsWith("```")){
      if(pre)pre=null
      else { pre=el("pre");host.append(pre) }
      list=null
    }else if(pre)pre.append(line+"\n")
    else if(/^\s*[-*] /.test(line)){
      if(!list){list=el("ul");host.append(list)}
      const entry=el("li")
      inline(entry,line.replace(/^\s*[-*] /,""))
      list.append(entry)
    }else{
      list=null
      if(!line.trim())continue
      const p=el(/^#{1,6} /.test(line)?"h3":"p")
      inline(p,line.replace(/^#{1,6} /,""))
      host.append(p)
    }
  }
  return host
}
export const tools=[
  ["write","Write","edit","#397c57","Draft a message, announcement, or post.","Write a clear, polished draft based on this brief. Preserve the facts and return only the draft.","What are you writing, and who is it for?",["Friendly","Professional","Concise"]],
  ["summarize","Summarize","doc","#4a78b3","Find the key points in long text or notes.","Summarize this material concisely, preserving the facts without adding assumptions.","Paste your notes or insert a text file…",["Bullet points","One paragraph","Action items"]],
  ["brainstorm","Brainstorm","light","#c07f1c","Find a fresh angle and explore alternatives.","Suggest distinct, concrete ideas with a short reason for each.","What would you like ideas for?",["5 ideas","Unconventional","Low budget"]],
  ["plan","Make a plan","plan","#9862a9","Break a goal into steps and milestones.","Turn the goal into an actionable step-by-step plan. Include a realistic first step.","Describe your goal, time frame, and constraints…",["Today","One week","30 days"]],
  ["code","Code","code","#be603a","Explain a snippet, debug an error, or draft code.","Help with this coding task. Explain assumptions and include a way to check the result. Do not claim to run code.","Describe a coding task or paste a snippet…",["Explain","Review","Write tests"]],
  ["rewrite","Rewrite","swap","#4e8281","Improve wording without changing meaning.","Rewrite for clarity. Preserve names and facts. Return only the rewritten text.","Paste the wording you want to improve…",["Shorter","Warmer","More formal"]],
  ["email","Email reply","mail","#397c57","Reply to a message in the tone you choose.","Draft a concise reply to this email. Never invent personal details or promises.","Paste the message and say how you want to respond…",["Accept","Decline","Ask for details"]],
  ["minutes","Meeting recap","chat","#4a78b3","Separate decisions, action items, and follow-ups.","Make a meeting recap with decisions and actions. Only list owners or deadlines if explicitly stated.","Paste a meeting transcript or notes…",["Summary","Detailed","Follow-up email"]],
  ["translate","Translate","globe","#9862a9","Translate a passage for a new audience.","Translate the text to the requested language while preserving meaning and formatting.","Specify the target language and paste text…",["English","Spanish","French"]]
].map(([id,name,icon,color,description,instruction,hint,styles])=>({id,name,icon,color,description,instruction,hint,styles}))

