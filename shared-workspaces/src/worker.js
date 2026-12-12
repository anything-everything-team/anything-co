import {types} from "../public/model.js"
const keyPattern = /^[a-f0-9]{64}$/
const idPattern = /^[a-f0-9]{24}$/
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2,"0")).join("")
const makeToken = size => hex(crypto.getRandomValues(new Uint8Array(size)))
const digest = async value => hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))))
const json = (payload,status=200) => Response.json(payload,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}})
const err = (error,status) => json({error},status)
const trim = value => typeof value === "string" ? value.trim() : ""
async function read(request) {
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") return null
  const chunks = []
  let size = 0
  for await (const chunk of request.body ?? []) {
    size += chunk.length
    if (size > 65000) return null
    chunks.push(chunk)
  }
  return new Response(new Blob(chunks)).json().catch(() => null)
}
function validate(value) {
  const title = trim(value?.title)
  const type = value?.type
  if (!title || title.length > 80 || !Object.hasOwn(types,type) || !Array.isArray(value.rows) || value.rows.length > 120) return null
  const rows = []
  for (const row of value.rows) {
    const clean = {}
    for (const [id,,mode,choices] of types[type].fields) {
      const item = trim(row?.[id])
      if (item.length > 120 || (id === "title" && !item)) return null
      if (mode === "date" && item && !/^\d{4}-\d{2}-\d{2}$/.test(item)) return null
      if (mode === "time" && item && !/^\d{2}:\d{2}$/.test(item)) return null
      if (mode === "money" && !/^\d{1,7}(?:\.\d{1,2})?$/.test(item)) return null
      if (mode === "choice" && !choices.includes(item)) return null
      clean[id] = item
    }
    rows.push(clean)
  }
  return {title,type,rows}
}

async function rsvp(request,env,url,method) {
  const path=url.pathname.match(/^\/api\/rsvp(?:\/([a-f0-9]{24})(?:\/(reply|guests))?)?$/)
  if (!path) return err("Event unavailable.",404)
  const [,id,action]=path
  if (!id && method==="POST") {
    const input=await read(request)
    const title=trim(input?.title)
    const start=trim(input?.start)
    if (!title || title.length>100 || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(start) ||
      !Number.isFinite(Date.parse(start)) || !Number.isInteger(input?.capacity) || input.capacity<1 || input.capacity>250) {
      return err("Enter an event, date, time, and capacity between 1 and 250.",400)
    }
    const event=makeToken(12)
    const owner=makeToken(32)
    await env.DB.prepare("INSERT INTO rsvp_events VALUES(?,?,?,?,?)").bind(event,await digest(owner),title,start,input.capacity).run()
    return json({event,owner},201)
  }
  if (!id) return err("Event unavailable.",404)
  const data=await env.DB.prepare("SELECT title,start,capacity,owner FROM rsvp_events WHERE id=?").bind(id).first()
  if (!data) return err("Event unavailable.",404)
  if (action==="guests" && method==="GET") {
    const key=request.headers.get("X-Organizer") ?? ""
    if (!keyPattern.test(key) || await digest(key)!==data.owner) return err("Open your organizer link.",403)
    const {results}=await env.DB.prepare("SELECT name,attending FROM rsvp_replies WHERE event=? ORDER BY lower(name)").bind(id).all()
    return json(results)
  }
  if (action==="reply" && method==="POST") {
    const input=await read(request)
    const name=trim(input?.name)
    const key=request.headers.get("X-Guest") ?? ""
    if (!name || name.length>80 || !keyPattern.test(key) || typeof input?.attending!=="boolean") return err("Enter a name and choose whether you’ll attend.",400)
    const hash=await digest(key)
    const result=await env.DB.prepare(`INSERT INTO rsvp_replies(event,guest,name,attending)
      SELECT ?,?,?,? WHERE ?=0 OR (SELECT COUNT(*) FROM rsvp_replies WHERE event=? AND attending=1 AND guest<>?) < ?
      ON CONFLICT(event,guest) DO UPDATE SET name=excluded.name,attending=excluded.attending`)
      .bind(id,hash,name,Number(input.attending),Number(input.attending),id,hash,data.capacity).run()
    return result.meta.changes ? json({ok:true}) : err("This event is at capacity.",409)
  }
  if (!action && method==="GET") {
    const {count}=await env.DB.prepare("SELECT count(*) AS count FROM rsvp_replies WHERE event=? AND attending=1").bind(id).first()
    return json({title:data.title,start:data.start,capacity:data.capacity,count})
  }
  return err("Method unavailable.",405)
}
export default {
  async fetch(request,env) {
    const url = new URL(request.url)
    const path = url.pathname
    const {method} = request
    if (method !== "GET") {
      if (request.headers.get("Origin") !== url.origin) return err("Open Workspaces to make changes.",403)
      const {success} = await env.WRITES.limit({key:request.headers.get("CF-Connecting-IP") ?? "local"})
      if (!success) return err("Too many changes. Try again in a minute.",429)
    }
    if (path.startsWith("/api/rsvp")) return rsvp(request,env,url,method)
    if (path === "/api/ideas" && method === "GET") {
      const {results} = await env.DB.prepare("SELECT id,title,detail,votes FROM ideas ORDER BY votes DESC,created_at DESC LIMIT 100").all()
      return json(results)
    }
    if (path === "/api/ideas" && method === "POST") {
      const input = await read(request)
      const title = trim(input?.title)
      const detail = trim(input?.detail)
      if (!title || title.length > 80 || detail.length > 320) return err("Enter a title and up to 320 characters of detail.",400)
      const id = makeToken(12)
      const result = await env.DB.prepare("INSERT INTO ideas(id,title,detail) SELECT ?,?,? WHERE (SELECT count(*) FROM ideas)<500")
        .bind(id,title,detail).run()
      return result.meta.changes ? json({id},201) : err("The ideas board is full.",409)
    }
    const vote = path.match(/^\/api\/ideas\/([a-f0-9]{24})\/vote$/)
    if (vote && method === "POST") {
      const voter = request.headers.get("X-Voter") ?? ""
      if (!keyPattern.test(voter)) return err("Allow local browser storage to vote.",400)
      const result = await env.DB.prepare("INSERT OR IGNORE INTO idea_votes SELECT id,? FROM ideas WHERE id=?")
        .bind(await digest(voter),vote[1]).run()
      return result.meta.changes ? json({ok:true}) : err("This browser already voted, or the idea was removed.",409)
    }
    if (path.startsWith("/api/spaces")) return workspace(request,env,path,method)
    return err("Page unavailable.",404)
  }
}

async function workspace(request,env,path,method) {
  if (path === "/api/spaces" && method === "POST") {
    const data = validate(await read(request))
    if (!data) return err("Check the workspace name and entries.",400)
    const id = makeToken(12)
    const owner = makeToken(32)
    const view = makeToken(32)
    const edit = makeToken(32)
    const db=env.DB
    await db.batch([
      db.prepare("INSERT INTO spaces(id,view_key,edit_key,data,owner_key) VALUES(?,?,?,?,?)")
        .bind(id,await digest(makeToken(32)),await digest(makeToken(32)),JSON.stringify(data),await digest(owner)),
      db.prepare("INSERT INTO workspace_invites(space_id,id,token_hash,label,role) VALUES(?,?,?,?,?)")
        .bind(id,makeToken(12),await digest(view),"First viewer link","viewer"),
      db.prepare("INSERT INTO workspace_invites(space_id,id,token_hash,label,role) VALUES(?,?,?,?,?)")
        .bind(id,makeToken(12),await digest(edit),"First editor link","editor")
    ])
    return json({id,owner,view,edit,revision:1},201)
  }
  const match=path.match(/^\/api\/spaces\/([a-f0-9]{24})(?:\/(invites|history))?(?:\/([a-f0-9]+))?$/)
  if (!match) return err("Page unavailable.",404)
  const [,id,area,target]=match
  if (!area && target) return err("Page unavailable.",404)
  const token = request.headers.get("X-Workspace-Key") ?? ""
  if (!keyPattern.test(token)) return err("Open the complete invitation link.",403)
  const hash = await digest(token)
  const record = await env.DB.prepare(`SELECT s.data,s.revision,s.owner_key,s.view_key,s.edit_key,i.role,i.id AS invite_id
    FROM spaces s LEFT JOIN workspace_invites i ON i.space_id=s.id AND i.token_hash=?
    WHERE s.id=? AND (? IN(s.owner_key,s.view_key,s.edit_key) OR i.id IS NOT NULL)`).bind(hash,id,hash).first()
  if (!record) return err("This workspace link has been revoked or is invalid.",404)
  const owner=hash===record.owner_key
  const editable=owner || hash===record.edit_key || record.role==="editor"
  if (area==="invites") {
    if (!owner) return err("Use the owner link to manage invitations.",403)
    return manageInvites(request,env,id,target,method)
  }
  if (area==="history") {
    if (!editable) return err("Use an editor link to open version history.",403)
    if (method==="GET" && !target) {
      const {results}=await env.DB.prepare(`SELECT revision,saved_at,json_array_length(data,'$.rows') AS rows
        FROM workspace_versions WHERE space_id=? ORDER BY revision DESC`).bind(id).all()
      return json(results)
    }
    if (method==="GET" && target && /^\d+$/.test(target)) {
      const entry=await env.DB.prepare("SELECT data FROM workspace_versions WHERE space_id=? AND revision=?").bind(id,Number(target)).first()
      return entry ? json(JSON.parse(entry.data)) : err("Version unavailable.",404)
    }
    return err("Method unavailable.",405)
  }
  if (method==="GET") {
    if (record.invite_id) await env.DB.prepare(`UPDATE workspace_invites SET used_at=CURRENT_TIMESTAMP
      WHERE space_id=? AND id=? AND (used_at IS NULL OR used_at < datetime('now','-15 minutes'))`).bind(id,record.invite_id).run()
    return json({...JSON.parse(record.data),revision:record.revision,editable,owner,legacy:record.owner_key===null})
  }
  if (!editable) return err("Use an editing invitation to make changes.",403)
  if (method!=="PUT") return err("Method unavailable.",405)
  const input=await read(request)
  const data=validate(input)
  if (!data || !Number.isSafeInteger(input.revision)) return err("Check the workspace entries.",400)
  const updated=await env.DB.prepare(`UPDATE spaces SET data=?,revision=revision+1 WHERE id=? AND revision=?
    AND (? IN(owner_key,edit_key) OR EXISTS(SELECT 1 FROM workspace_invites WHERE space_id=? AND token_hash=? AND role='editor'))
    RETURNING revision`).bind(JSON.stringify(data),id,input.revision,hash,id,hash).first()
  return updated ? json(updated) : err("The workspace changed or your access was updated. Your unsaved edits are still here.",409)
}

async function manageInvites(request,env,id,target,method) {
  if (method==="GET" && !target) {
    const {results}=await env.DB.prepare(`SELECT id,label,role,used_at FROM workspace_invites
      WHERE space_id=? ORDER BY rowid`).bind(id).all()
    return json(results)
  }
  if (method==="POST" && !target) {
    const input=await read(request)
    const label=trim(input?.label)
    if (!label || label.length>80 || !["viewer","editor"].includes(input?.role)) return err("Enter a name and a role.",400)
    const token=makeToken(32)
    const inviteId=makeToken(12)
    const added=await env.DB.prepare(`INSERT INTO workspace_invites (space_id,id,token_hash,label,role)
      SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM workspace_invites WHERE space_id=?)<40`)
      .bind(id,inviteId,await digest(token),label,input.role,id).run()
    return added.meta.changes ? json({id:inviteId,token},201) : err("Revoke an old invite before adding another.",409)
  }
  if (target && idPattern.test(target)) {
    if (method==="DELETE") {
      await env.DB.prepare("DELETE FROM workspace_invites WHERE space_id=? AND id=?").bind(id,target).run()
      return json({ok:true})
    }
    if (method==="PUT") {
      const input=await read(request)
      if (!["viewer","editor"].includes(input?.role)) return err("Choose a valid role.",400)
      const change=await env.DB.prepare("UPDATE workspace_invites SET role=? WHERE space_id=? AND id=?")
        .bind(input.role,id,target).run()
      return change.meta.changes ? json({ok:true}) : err("Invitation unavailable.",404)
    }
  }
  return err("Method unavailable.",405)
}
