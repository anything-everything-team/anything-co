const stableId = /^[a-f0-9]{24}$/
const channelId = /^(?:general|[a-f0-9]{24})$/
const clientId = /^[a-f0-9]{32}$/
const lease = 32000

function id() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => byte.toString(16).padStart(2,"0")).join("")
}

function json(data,status = 200) {
  return Response.json(data,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}})
}

function error(message,status) {
  return json({error:message},status)
}

async function body(request,limit=6000) {
  if (request.headers.get("Content-Type")?.split(";")[0]?.trim().toLowerCase()!=="application/json") return null
  const chunks=[]
  let length=0
  for await (const chunk of request.body ?? []) {
    length+=chunk.length
    if (length>limit) return null
    chunks.push(chunk)
  }
  return new Response(new Blob(chunks)).json().catch(()=>null)
}

const clean = value => typeof value==="string" ? value.trim() : ""
const editor = user => ["owner","editor"].includes(user.role)
const validIndex = value => typeof value==="number" && Number.isSafeInteger(value) && value>0

function general(db,space) {
  return db.prepare("INSERT OR IGNORE INTO office_comms_channels(space,id,label,purpose) VALUES(?,'general','General','Workspace-wide conversations')").bind(space)
}

async function chat(request,db,space,member,path) {
  const {method}=request
  if (path==="/comms/channels") {
    if (method==="GET") {
      const [,{results}]=await db.batch([
        general(db,space),db.prepare(`SELECT c.id,c.label,c.purpose,(SELECT COALESCE(MAX(number),0) FROM office_comms_messages m
          WHERE m.space=c.space AND m.channel=c.id) AS latest
          FROM office_comms_channels c WHERE space=? ORDER BY CASE WHEN id='general' THEN 0 ELSE 1 END,label COLLATE NOCASE`).bind(space)
      ])
      return json(results)
    }
    if (method==="POST") {
      if (!editor(member)) return error("Use an editor account to create channels.",403)
      const input=await body(request)
      const label=clean(input?.label)
      const purpose=clean(input?.purpose)
      if (!label || label.length>60 || purpose.length>180 || label.toLowerCase()==="general") return error("Use a distinct channel name and a short description.",400)
      const channel=id()
      const added=await db.prepare(`INSERT OR IGNORE INTO office_comms_channels(space,id,label,purpose)
        SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM office_comms_channels WHERE space=? AND id!='general')<39`)
        .bind(space,channel,label,purpose,space).run()
      return added.meta.changes ? json({id:channel,label,purpose,latest:0},201) : error("That name is already in use or the workspace has 40 channels.",409)
    }
    return error("Method unavailable.",405)
  }
  const match=path.match(/^\/comms\/channels\/([^/]+)\/messages(?:\/(\d+))?$/)
  if (!match || !channelId.test(match[1])) return error("Channel unavailable.",404)
  const [,channel,raw]=match
  const number=Number(raw)
  if (raw && !validIndex(number)) return error("Message unavailable.",404)
  if (method==="GET"&&!raw) {
    if (!(channel==="general" || await db.prepare("SELECT 1 FROM office_comms_channels WHERE space=? AND id=?").bind(space,channel).first())) return error("Channel unavailable.",404)
    const params=new URL(request.url).searchParams
    const query=clean(params.get("q"))
    const before=params.has("before") ? Number(params.get("before")) : Number.MAX_SAFE_INTEGER
    if (query.length>100 || !validIndex(before)) return error("Choose a shorter search or reload the channel.",400)
    const {results}=await db.prepare(`SELECT m.number,m.author,m.author_name,m.body,m.created_at,m.edited_at,m.removed,
      CASE WHEN m.removed=0 THEN m.reply_to END AS reply_to,
      parent.author_name AS reply_author,substr(parent.body,1,160) AS reply_preview
      FROM office_comms_messages m LEFT JOIN office_comms_messages parent
      ON parent.space=m.space AND parent.channel=m.channel AND parent.number=m.reply_to AND parent.removed=0 AND m.removed=0
      WHERE m.space=? AND m.channel=? AND m.number<? AND (?='' OR (m.removed=0 AND instr(lower(m.body),lower(?))>0))
      ORDER BY m.number DESC LIMIT 61`).bind(space,channel,before,query,query).all()
    return json({messages:results.slice(0,60).reverse(),more:results.length>60})
  }
  if (!editor(member)) return error("Use an editor account to post or update messages.",403)
  if (method==="POST"&&!raw) {
    const input=await body(request,13000)
    const text=clean(input?.text),replyTo=input?.replyTo??null
    if (!text || text.length>2000) return error("Enter a message of up to 2,000 characters.",400)
    if (replyTo!==null&&!validIndex(replyTo)) return error("Choose a valid message to reply to.",400)
    const saved=await db.prepare(`INSERT INTO office_comms_messages(space,channel,number,author,author_name,body,reply_to)
      SELECT c.space,c.id,COALESCE((SELECT MAX(number) FROM office_comms_messages m WHERE m.space=c.space AND m.channel=c.id),0)+1,?,?,?,?
      FROM office_comms_channels c WHERE c.space=? AND c.id=?
      AND EXISTS (SELECT 1 FROM office_members WHERE space_id=c.space AND person_id=? AND role IN ('editor','owner'))
      AND (? IS NULL OR EXISTS(SELECT 1 FROM office_comms_messages parent
        WHERE parent.space=c.space AND parent.channel=c.id AND parent.number=? AND parent.removed=0))
      RETURNING number`).bind(member.id,member.name,text,replyTo,space,channel,member.id,replyTo,replyTo).first()
    return saved ? json(saved,201) : error(replyTo===null ? "The channel or your posting access is unavailable." : "The original message is unavailable. Clear the reply to post a new message.",404)
  }
  if (raw && (method==="PATCH"||method==="DELETE")) {
    const remove=method==="DELETE"
    const text=remove ? "" : clean((await body(request,13000))?.text)
    if (!remove&&(!text||text.length>2000)) return error("Enter a message of up to 2,000 characters.",400)
    const saved=await db.prepare(`UPDATE office_comms_messages SET body=?,removed=?,edited_at=CURRENT_TIMESTAMP
      WHERE space=? AND channel=? AND number=? AND removed=0 AND (author=? OR ?=1)`)
      .bind(text,Number(remove),space,channel,number,member.id,Number(remove&&member.role==="owner")).run()
    return saved.meta.changes ? json({ok:true}) : error("The message could not be changed.",404)
  }
  return error("Method unavailable.",405)
}

const meetingFields = "id,title,agenda,starts_at,duration,host,host_name,ended"

async function schedule(request,db,space,member,path) {
  const {method}=request
  if (path==="/comms/meetings"&&method==="GET") {
    const {results}=await db.prepare(`SELECT ${meetingFields} FROM office_comms_meetings WHERE space=?
      ORDER BY ended,starts_at DESC LIMIT 100`).bind(space).all()
    return json(results)
  }
  const match=path.match(/^\/comms\/meetings\/([a-f0-9]{24})(?:\/(end))?$/)
  if (match&&!match[2]&&method==="GET") {
    const detail=await db.prepare(`SELECT ${meetingFields} FROM office_comms_meetings WHERE space=? AND id=?`).bind(space,match[1]).first()
    return detail ? json(detail) : error("Meeting unavailable.",404)
  }
  if (!editor(member)) return error("Use an editor account to schedule meetings.",403)
  if (match && (method==="DELETE"||method==="POST"&&match[2]==="end")) {
    const meeting=match[1]
    const canManage=Number(member.role==="owner")
    if (method==="DELETE"&&!match[2]) {
      const result=await db.prepare("DELETE FROM office_comms_meetings WHERE space=? AND id=? AND (host=? OR ?=1)")
        .bind(space,meeting,member.id,canManage).run()
      return result.meta.changes ? json({ok:true}) : error("The meeting could not be removed.",404)
    }
    if (method==="POST") {
      const [result]=await db.batch([
        db.prepare("UPDATE office_comms_meetings SET ended=1 WHERE space=? AND id=? AND (host=? OR ?=1)")
          .bind(space,meeting,member.id,canManage),
        db.prepare(`DELETE FROM office_comms_participants WHERE space=? AND meeting=? AND EXISTS(
          SELECT 1 FROM office_comms_meetings WHERE space=? AND id=? AND ended=1)`).bind(space,meeting,space,meeting)
      ])
      return result.meta.changes ? json({ok:true}) : error("The meeting could not be ended.",404)
    }
  }
  if (path==="/comms/meetings"&&method==="POST" || match&&!match[2]&&method==="PATCH") {
    const input=await body(request)
    const title=clean(input?.title),agenda=clean(input?.agenda)
    const starts=input?.startsAt
    const duration=input?.duration
    if (!title||title.length>100||agenda.length>1500||!validIndex(starts)||
        starts<Date.now()-90*86400000||starts>Date.now()+730*86400000||
        !Number.isInteger(duration)||duration<5||duration>720) {
      return error("Enter a meeting title, valid start time, and duration between 5 and 720 minutes.",400)
    }
    const meeting=match?.[1] ?? id()
    if (method==="PATCH") {
      const changed=await db.prepare(`UPDATE office_comms_meetings SET title=?,agenda=?,starts_at=?,duration=?
        WHERE space=? AND id=? AND (host=? OR ?=1) AND ended=0 RETURNING ${meetingFields}`)
        .bind(title,agenda,starts,duration,space,meeting,member.id,Number(member.role==="owner")).first()
      return changed ? json(changed) : error("The meeting could not be edited.",404)
    }
    const created=await db.prepare(`INSERT INTO office_comms_meetings(space,id,title,agenda,starts_at,duration,host,host_name)
      SELECT ?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM office_comms_meetings WHERE space=?)<300 RETURNING ${meetingFields}`)
      .bind(space,meeting,title,agenda,starts,duration,member.id,member.name,space).first()
    return created ? json(created,201) : error("Remove an old meeting before creating another.",409)
  }
  return error("Method unavailable.",405)
}

async function presence(request,db,space,member,meeting,action) {
  const {method}=request
  const query=new URL(request.url).searchParams
  const payload=method==="POST" ? await body(request,27000) : null
  const client=method==="POST" ? payload?.client : query.get("client")
  if (!clientId.test(client??"")) return error("Join this call from its meeting page.",400)
  const now=Date.now()
  const since=now-lease
  if (action==="leave"&&method==="POST") {
    await db.prepare("DELETE FROM office_comms_participants WHERE space=? AND meeting=? AND client=? AND person=?")
      .bind(space,meeting,client,member.id).run()
    return json({ok:true})
  }
  const exists=await db.prepare("SELECT ended FROM office_comms_meetings WHERE space=? AND id=?").bind(space,meeting).first()
  if (!exists||exists.ended) return error("This meeting has ended or was removed.",404)
  if (action==="join"&&method==="POST") {
    const [,,entry]=await db.batch([
      db.prepare(`DELETE FROM office_comms_participants WHERE space=? AND meeting=? AND
        (seen<? OR NOT EXISTS(SELECT 1 FROM office_members WHERE space_id=space AND person_id=person))`).bind(space,meeting,since),
      db.prepare(`INSERT INTO office_comms_participants(space,meeting,client,person,name,seen)
        SELECT ?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM office_comms_participants WHERE space=? AND meeting=?)<2
        AND EXISTS (SELECT 1 FROM office_comms_meetings WHERE space=? AND id=? AND ended=0)
        ON CONFLICT(space,meeting,client) DO NOTHING`)
        .bind(space,meeting,client,member.id,member.name,now,space,meeting,space,meeting),
      db.prepare("SELECT client FROM office_comms_participants WHERE space=? AND meeting=? AND client=? AND person=?")
        .bind(space,meeting,client,member.id)
    ])
    return entry.results.length ? json({client}) : error("This call is full. It has two seats.",409)
  }
  if (action==="presence"&&method==="GET") {
    const after=query.has("after") ? Number(query.get("after")) : 0
    if (!Number.isSafeInteger(after)||after<0) return error("Reload this meeting to continue.",400)
    const [,current,people,signals]=await db.batch([
      db.prepare(`UPDATE office_comms_participants SET seen=? WHERE space=? AND meeting=?
        AND client=? AND person=? AND seen>=? AND seen<=?`).bind(now,space,meeting,client,member.id,since,now-7500),
      db.prepare("SELECT 1 FROM office_comms_participants WHERE space=? AND meeting=? AND client=? AND person=? AND seen>=?")
        .bind(space,meeting,client,member.id,since),
      db.prepare(`SELECT client,name FROM office_comms_participants WHERE space=? AND meeting=? AND seen>=?
        AND EXISTS(SELECT 1 FROM office_members WHERE space_id=space AND person_id=person)`)
        .bind(space,meeting,since),
      db.prepare(`SELECT number,sender,kind,payload FROM office_comms_signals WHERE space=? AND meeting=? AND recipient=?
        AND number>? AND created>? ORDER BY number LIMIT 120`).bind(space,meeting,client,after,now-120000)
    ])
    if (!current.results.length) return error("Your call session expired. Join again.",404)
    return json({people:people.results,signals:signals.results.map(signal=>({...signal,payload:JSON.parse(signal.payload)}))})
  }
  if (action==="signals"&&method==="POST") {
    const {to,kind,data}=payload
    if (!clientId.test(to??"")||to===client||!["offer","answer","candidate"].includes(kind)||!data||typeof data!=="object") return error("Invalid call signal.",400)
    if (kind==="candidate"&&typeof data.candidate!=="string" ||
      kind!=="candidate"&&(data.type!==kind||typeof data.sdp!=="string")) return error("Invalid call signal.",400)
    const content=JSON.stringify(data)
    if (content.length>(kind==="candidate"?1800:25000)) return error("Call signal is too large.",413)
    const [,,added]=await db.batch([
      db.prepare("DELETE FROM office_comms_signals WHERE space=? AND meeting=? AND created<=?").bind(space,meeting,now-120000),
      db.prepare(`DELETE FROM office_comms_signals WHERE space=? AND meeting=? AND sender=? AND number NOT IN
        (SELECT number FROM office_comms_signals WHERE space=? AND meeting=? AND sender=? ORDER BY number DESC LIMIT 150)`)
        .bind(space,meeting,client,space,meeting,client),
      db.prepare(`INSERT INTO office_comms_signals(space,meeting,sender,recipient,kind,payload,created)
        SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM office_comms_participants
          WHERE space=? AND meeting=? AND client=? AND person=? AND seen>=?)
        AND EXISTS(SELECT 1 FROM office_comms_participants WHERE space=? AND meeting=? AND client=? AND seen>=?)`)
        .bind(space,meeting,client,to,kind,content,now,space,meeting,client,member.id,since,space,meeting,to,since)
    ])
    return added.meta.changes ? json({ok:true}) : error("Call participant is unavailable.",409)
  }
  return error("Method unavailable.",405)
}

export async function handleComms(request,{env,space,member,path}) {
  if (request.method!=="GET" && request.headers.get("Origin")!==new URL(request.url).origin) {
    return error("Open the workspace to make changes.",403)
  }
  try {
    if (path.startsWith("/comms/channels")) return await chat(request,env.DB,space.id,member,path)
    const live=path.match(/^\/comms\/meetings\/([a-f0-9]{24})\/(join|leave|presence|signals)$/)
    if (live && stableId.test(live[1])) return await presence(request,env.DB,space.id,member,live[1],live[2])
    if (path.startsWith("/comms/meetings")) return await schedule(request,env.DB,space.id,member,path)
    return error("Page unavailable.",404)
  } catch (issue) {
    console.error("Office communications request failed",issue.name)
    return error("This communication request could not be completed.",500)
  }
}
