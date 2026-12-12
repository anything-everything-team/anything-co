const storage="ac.office.demo.comms.v1"
const sampleDate=(offset=0)=>new Date(Date.now()-offset).toISOString().slice(0,19).replace("T"," ")

function designConversation() {
  const comments=[
    ["Avery Park","The new draft is ready for feedback before the design review."],
    ["Jordan Flores","I’ve added the updated mobile screenshots to the project brief."],
    ["Avery Park","Can we use a shorter headline on the landing page? The current one wraps across four lines on my phone."],
    ["Jordan Flores","I’ll try ‘Book your next workshop’ and bring both versions to the review.",3],
    ["Avery Park","Please include the registration confirmation screen in the walkthrough."],
    ["Jordan Flores","The confirmation screen is in the file. I kept the time, address, and calendar link together.",5],
    ["Avery Park","Thanks. I’ll check the contrast and keyboard focus before the call."],
    ["Jordan Flores","Everything for today’s review is in the project folder. The last page has the two headline versions.",4]
  ]
  return comments.map(([author_name,body,reply_to],index)=>({number:index+1,author_name,body,reply_to:reply_to??null,
    author:author_name==="Avery Park"?"sample-person":"sample-teammate",created_at:sampleDate((comments.length-index)*1800000),edited_at:null,removed:0}))
}

function load(app) {
  try {
    const saved=JSON.parse(localStorage.getItem(storage)??"null")
    if(saved && Array.isArray(saved.channels) && Array.isArray(saved.meetings) && saved.messages)return saved
  }catch{}
  return {
    channels:[
      {id:"general",label:"General",purpose:"Workspace-wide conversations"},
      {id:"design",label:"Design",purpose:"Planning and feedback"}
    ],
    messages:{
      general:[{number:1,author:"sample-person",author_name:"Avery Park",body:"Welcome in! Use this channel to share updates with the whole team.",created_at:sampleDate(),edited_at:null,removed:0}],
      design:designConversation()
    },
    meetings:[{id:"sample-meeting",title:"Design review",agenda:"Review the draft and pick next steps.",starts_at:Date.now()+3600000,
      duration:30,host:app.person.id,host_name:app.person.name,ended:0}]
  }
}
function save(data) {localStorage.setItem(storage,JSON.stringify(data))}
const id=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),byte=>byte.toString(16).padStart(2,"0")).join("")

export async function demoComms(app,path,method,input) {
  const data=load(app)
  const [route,query]=path.split("?")
  if(route==="/channels"&&method==="GET") return data.channels.map(channel=>{
    const rows=data.messages[channel.id]??[]
    return {...channel,latest:rows.at(-1)?.number??0}
  })
  if(route==="/channels"&&method==="POST") {
    const label=input.label.trim()
    if(!label || data.channels.some(channel=>channel.label.toLowerCase()===label.toLowerCase()))throw new Error("Enter a distinct channel name.")
    const channel={id:id(),label,purpose:input.purpose.trim()}
    data.channels.push(channel)
    save(data)
    return channel
  }
  const chat=route.match(/^\/channels\/([^/]+)\/messages(?:\/(\d+))?$/)
  if(chat) {
    const [,channel,index]=chat
    if(!data.channels.some(row=>row.id===channel))throw new Error("Channel unavailable.")
    const rows=data.messages[channel]??[]
    const params=new URLSearchParams(query)
    if(method==="GET") {
      const before=Number(params.get("before")??Number.MAX_SAFE_INTEGER)
      const query=params.get("q")?.toLowerCase()
      const filtered=rows.filter(row=>row.number<before&&(!query||!row.removed&&row.body.toLowerCase().includes(query)))
      const byNumber=new Map(rows.map(row=>[row.number,row]))
      const messages=filtered.slice(-60).map(row=>{
        const parent=byNumber.get(row.reply_to)
        return {...row,reply_to:row.removed?null:row.reply_to,
          reply_author:!row.removed&&parent&&!parent.removed?parent.author_name:null,
          reply_preview:!row.removed&&parent&&!parent.removed?parent.body.slice(0,160):null}
      })
      return {messages,more:filtered.length>60}
    }
    if(method==="POST") {
      const text=input.text.trim()
      if(!text||text.length>2000)throw new Error("Enter a message of up to 2,000 characters.")
      if(input.replyTo!=null&&!rows.some(row=>row.number===input.replyTo&&!row.removed))throw new Error("The original message is unavailable. Clear the reply to post a new message.")
      const number=(rows.at(-1)?.number??0)+1
      data.messages[channel]=[...rows,{number,author:app.person.id,author_name:app.person.name,body:text,created_at:sampleDate(),edited_at:null,removed:0,reply_to:input.replyTo??null}].slice(-500)
      save(data)
      return {number}
    }
    const row=rows.find(row=>String(row.number)===index)
    if(!row)throw new Error("Message unavailable.")
    if(method==="PATCH"){
      if(row.author!==app.person.id)throw new Error("You can only edit your own messages.")
      const text=input.text.trim()
      if(!text||text.length>2000)throw new Error("Enter a message of up to 2,000 characters.")
      row.body=text
    }else if(method==="DELETE"){row.body="";row.removed=1}
    else throw new Error("Method unavailable.")
    row.edited_at=sampleDate()
    save(data)
    return {ok:true}
  }
  const meeting=route.match(/^\/meetings(?:\/([^/]+))?(?:\/(end))?$/)
  if(meeting) {
    const [,entry,action]=meeting
    const current=entry&&data.meetings.find(item=>item.id===entry)
    if(entry&&!current)throw new Error("Meeting unavailable.")
    if(method==="GET")return entry?current:data.meetings
    if(method==="DELETE") {
      data.meetings=data.meetings.filter(item=>item.id!==entry)
      save(data)
      return {ok:true}
    }
    if(action==="end") {
      current.ended=1
      save(data)
      return {ok:true}
    }
    const title=input.title.trim()
    if(!title || !Number.isSafeInteger(input.startsAt) || input.duration<5 || input.duration>720)throw new Error("Enter a title and valid meeting time.")
    const item={...current,id:entry??id(),title,agenda:input.agenda.trim(),starts_at:input.startsAt,duration:input.duration,
      host:app.person.id,host_name:app.person.name,ended:0}
    data.meetings=[item,...data.meetings.filter(item=>item.id!==entry)]
    save(data)
    return item
  }
  throw new Error("Sign in to join a live call.")
}
