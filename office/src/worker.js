import {askAI} from "./ai.js"
import {OfficeError,body,bridgePattern,credentialPattern,digest,fail,idPattern,json,limit,secret,text} from "./http.js"
import {handleFiles} from "./files.js"
import {handleComms} from "./comms.js"
import {handleAutomation} from "./automation.js"
import {handlePeople} from "./people.js"
import {handleSupport,handleSupportIntake} from "./support.js"
import {handleEditorHistory} from "./editor-history.js"
import {handleCrmExtended} from "./crm-extended.js"
import {handleMeetingNotes} from "./meeting-notes.js"
import {handleMeetingChat} from "./meeting-chat.js"

const cookie="__Host-ac-office"
const week=7*86400
const kindPattern=/^[a-z][a-z0-9-]{0,39}$/
const personFields="p.id,p.name,p.email"
const itemFields="id,kind,title,body,revision,created_at,updated_at,author_id"
const escapeSearch=value=>value.replaceAll("\\","\\\\").replaceAll("%","\\%").replaceAll("_","\\_")

function sessionToken(request) {
  const value=request.headers.get("Cookie")?.split(";").map(part=>part.trim()).find(part=>part.startsWith(cookie+"="))?.slice(cookie.length+1)
  return credentialPattern.test(value??"")?value:null
}
function appendCookie(headers,value,age){
  headers.append("Set-Cookie",`${cookie}=${value}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${age}`)
}
async function session(request,db){
  const token=sessionToken(request)
  if(!token)return null
  return await db.prepare(`SELECT ${personFields} FROM office_sessions s JOIN office_people p ON p.id=s.person_id
    WHERE s.hash=? AND s.expires>?`).bind(await digest(token),Date.now()).first()
}
async function exchange(request,env){
  await limit(request,env,"AUTH_LIMIT","exchange")
  const {ticket,verifier}=await body(request,3000)
  if(!bridgePattern.test(ticket??"")||!credentialPattern.test(verifier??""))fail(400,"Start Google sign-in again.")
  const approval=new Request(env.MAIN_ORIGIN+"/api/office/exchange",{
    method:"POST",redirect:"manual",headers:{"Content-Type":"application/json"},body:JSON.stringify({ticket,verifier})
  })
  const response=env.IDENTITY ? await env.IDENTITY.fetch(approval) : await fetch(approval)
  if(!response.ok)fail(401,"This sign-in expired. Continue with Google again.")
  const profile=await response.json()
  const subject=text(profile.subject,"account identifier",200)
  const name=typeof profile.name==="string"?profile.name.trim().slice(0,90):""
  const email=typeof profile.email==="string"?profile.email.trim().slice(0,200):""
  const db=env.DB
  const person=await db.prepare(`INSERT INTO office_people(id,subject,name,email) VALUES(?,?,?,?)
    ON CONFLICT(subject) DO UPDATE SET email=CASE WHEN excluded.email<>'' THEN excluded.email ELSE office_people.email END,
    name=CASE WHEN office_people.name='' THEN excluded.name ELSE office_people.name END
    RETURNING id,name,email`).bind(crypto.randomUUID(),subject,name,email).first()
  const token=secret()
  await db.batch([
    db.prepare("DELETE FROM office_sessions WHERE expires<=?").bind(Date.now()),
    db.prepare("INSERT INTO office_sessions VALUES(?,?,?)").bind(await digest(token),person.id,Date.now()+week*1000)
  ])
  const headers=new Headers()
  appendCookie(headers,token,week)
  return json({person},200,headers)
}
async function membership(db,person,id){
  const space=await db.prepare(`SELECT s.id,s.name,m.role FROM office_spaces s JOIN office_members m ON m.space_id=s.id
    WHERE s.id=? AND m.person_id=?`).bind(id,person.id).first()
  if(!space)fail(404,"Workspace unavailable. Ask its owner for an invitation.")
  return space
}
async function members(db,space){
  const {results}=await db.prepare(`SELECT ${personFields},m.role FROM office_members m
    JOIN office_people p ON p.id=m.person_id WHERE m.space_id=? ORDER BY
    CASE m.role WHEN 'owner' THEN 0 WHEN 'editor' THEN 1 ELSE 2 END, p.name COLLATE NOCASE`).bind(space.id).all()
  return results
}
async function spaces(request,env,person){
  const db=env.DB
  if(request.method==="GET"){
    const {results}=await db.prepare(`SELECT s.id,s.name,m.role FROM office_members m
      JOIN office_spaces s ON s.id=m.space_id WHERE m.person_id=? ORDER BY m.joined_at DESC,s.name COLLATE NOCASE`)
      .bind(person.id).all()
    return json(results)
  }
  if(request.method!=="POST")fail(405,"Method unavailable.")
  if(!person.name)fail(400,"Set a display name first.")
  const data=await body(request,3000)
  const name=text(data.name,"workspace name",80)
  const id=crypto.randomUUID()
  const [created]=await db.batch([
    db.prepare(`INSERT INTO office_spaces(id,name,owner_id) SELECT ?,?,?
      WHERE (SELECT count(*) FROM office_spaces WHERE owner_id=?)<20`).bind(id,name,person.id,person.id),
    db.prepare(`INSERT INTO office_members(space_id,person_id,role)
      SELECT id,owner_id,'owner' FROM office_spaces WHERE id=?`).bind(id)
  ])
  if(!created.meta.changes)fail(409,"This account already owns 20 workspaces.")
  return json({id,name,role:"owner"},201)
}
async function accept(request,env,person){
  if(!person.name)fail(400,"Set a display name first.")
  const {token}=await body(request,2000)
  if(!credentialPattern.test(token??""))fail(400,"Use the full invitation link.")
  const db=env.DB
  const key=await digest(token)
  const invite=await db.prepare("SELECT id,space_id FROM office_invites WHERE hash=?").bind(key).first()
  if(!invite)fail(404,"This invitation is unavailable.")
  await db.prepare(`INSERT INTO office_members(space_id,person_id,role,invite_id)
    SELECT space_id,?,role,id FROM office_invites WHERE id=? AND revoked=0 AND expires>? AND uses<max_uses
    AND (SELECT COUNT(*) FROM office_members WHERE space_id=office_invites.space_id)<75
    ON CONFLICT(space_id,person_id) DO NOTHING`).bind(person.id,invite.id,Date.now()).run()
  return json(await membership(db,person,invite.space_id))
}
async function manageInvites(request,env,space,id){
  if(space.role!=="owner")fail(403,"Only the owner can manage invitations.")
  const db=env.DB,{method}=request
  if(method==="GET"&&!id) {
    const {results}=await db.prepare(`SELECT id,label,role,uses,max_uses AS maxUses,expires,revoked
      FROM office_invites WHERE space_id=? ORDER BY created_at DESC LIMIT 80`).bind(space.id).all()
    return json(results)
  }
  if(method==="POST"&&!id){
    const data=await body(request,3000)
    const label=text(data.label,"invitation label",80)
    const maximum=data.maxUses===undefined?1:Number(data.maxUses)
    if(!["editor","viewer"].includes(data.role)||!Number.isInteger(maximum)||maximum<1||maximum>15)
      fail(400,"Choose a role and 1–15 uses.")
    const token=secret(),id=crypto.randomUUID(),expires=Date.now()+week*1000
    const added=await db.prepare(`INSERT INTO office_invites(id,space_id,hash,label,role,max_uses,expires)
      SELECT ?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM office_invites WHERE space_id=? AND revoked=0 AND expires>? AND uses<max_uses)<30`)
      .bind(id,space.id,await digest(token),label,data.role,maximum,expires,space.id,Date.now()).run()
    if(!added.meta.changes)fail(409,"Revoke an active invitation before creating another.")
    return json({id,token,expires},201)
  }
  if(method==="DELETE"&&idPattern.test(id??"")){
    await db.prepare("UPDATE office_invites SET revoked=1 WHERE space_id=? AND id=?").bind(space.id,id).run()
    return json({ok:true})
  }
  fail(405,"Method unavailable.")
}
function item(record){
  return {id:record.id,kind:record.kind,title:record.title,data:JSON.parse(record.body),rev:record.revision,
    createdAt:record.created_at,updatedAt:record.updated_at,author:record.author_id}
}
function writeBody(data){
  if(!data||typeof data!=="object"||Array.isArray(data))fail(400,"Enter structured record details.")
  const value=JSON.stringify(data)
  if(new TextEncoder().encode(value).length>225000)fail(413,"This record is too large to save.")
  return value
}
async function items(request,env,url,space,person,id){
  const db=env.DB,{method}=request
  if(method==="GET"&&!id){
    const kind=url.searchParams.get("kind")
    if(!kindPattern.test(kind??""))fail(400,"Choose a valid record type.")
    const {results}=await db.prepare(`SELECT ${itemFields} FROM office_items WHERE space_id=? AND kind=?
      ORDER BY updated_at DESC,id DESC LIMIT 250`).bind(space.id,kind).all()
    return json(results.map(item))
  }
  if(id&&!idPattern.test(id))fail(404,"Item unavailable.")
  if(method==="GET"&&id){
    const record=await db.prepare(`SELECT ${itemFields} FROM office_items WHERE space_id=? AND id=?`).bind(space.id,id).first()
    if(!record)fail(404,"Item unavailable.")
    return json(item(record))
  }
  if(space.role==="viewer")fail(403,"This workspace link is read-only.")
  const writable=`EXISTS(SELECT 1 FROM office_members WHERE space_id=? AND person_id=? AND role IN ('owner','editor'))`
  if(method==="POST"&&!id){
    const data=await body(request)
    const title=text(data.title,"item name",180)
    if(!kindPattern.test(data.kind??""))fail(400,"Choose a valid record type.")
    const value=writeBody(data.data)
    const record=await db.prepare(`INSERT INTO office_items(id,space_id,kind,title,body,author_id)
      SELECT ?,?,?,?,?,? WHERE ${writable}
      AND (SELECT COUNT(*) FROM office_items WHERE space_id=? AND kind=?)<250
      AND (SELECT COUNT(*) FROM office_items WHERE space_id=?)<1800
      AND (SELECT COALESCE(SUM(length(body)),0) FROM office_items WHERE space_id=?)<24000000 RETURNING ${itemFields}`)
      .bind(crypto.randomUUID(),space.id,data.kind,title,value,person.id,space.id,person.id,space.id,data.kind,space.id,space.id).first()
    if(!record)fail(409,"This record type reached its workspace limit or your access changed.")
    return json(item(record),201)
  }
  if((method==="PUT"||method==="DELETE")&&id){
    const data=await body(request)
    if(!Number.isInteger(data.rev)||data.rev<1)fail(400,"Reload this item before saving changes.")
    const record=method==="DELETE"
      ?await db.prepare(`DELETE FROM office_items WHERE space_id=? AND id=? AND revision=? AND ${writable} RETURNING id`)
        .bind(space.id,id,data.rev,space.id,person.id).first()
      :await db.prepare(`UPDATE office_items SET title=?,body=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP
        WHERE space_id=? AND id=? AND revision=? AND ${writable} RETURNING ${itemFields}`)
        .bind(text(data.title,"item name",180),writeBody(data.data),space.id,id,data.rev,space.id,person.id).first()
    if(!record)fail(409,"The item changed or your access was updated. Reload before trying again.")
    return json(method==="DELETE"?{ok:true}:item(record))
  }
  fail(405,"Method unavailable.")
}

async function api(request,env,url){
  const {method}=request,path=url.pathname,db=env.DB
  if(method!=="GET"){
    if(request.headers.get("Origin")!==url.origin)fail(403,"Open the workspace to make changes.")
    await limit(request,env,"WRITES","write")
  }
  if(path==="/api/ai"&&(method==="GET"||method==="POST"))return askAI(request,env)
  if(path==="/api/session/exchange"&&method==="POST")return exchange(request,env)
  if(path.startsWith("/api/support-intake/"))return handleSupportIntake(request,env,url)
  const person=await session(request,db)
  if(path==="/api/session"&&method==="GET")return json({person})
  if(!person)fail(401,"Sign in with Google to open this workspace.")
  if(path==="/api/session/sign-out"&&method==="POST"){
    await db.prepare("DELETE FROM office_sessions WHERE hash=?").bind(await digest(sessionToken(request))).run()
    const headers=new Headers()
    appendCookie(headers,"",0)
    return json({ok:true},200,headers)
  }
  if(path==="/api/profile"&&method==="PUT"){
    const {name}=await body(request,2000)
    const result=await db.prepare("UPDATE office_people SET name=? WHERE id=? RETURNING id,name,email")
      .bind(text(name,"display name",90),person.id).first()
    return json(result)
  }
  if(path==="/api/spaces")return spaces(request,env,person)
  if(path==="/api/accept"&&method==="POST")return accept(request,env,person)
  const match=path.match(/^\/api\/spaces\/([a-f0-9-]{36})(\/.*)?$/)
  if(!match||!idPattern.test(match[1]))fail(404,"Page unavailable.")
  const space=await membership(db,person,match[1])
  const suffix=match[2]??""
  const context={env,space,member:{...person,role:space.role},path:suffix,members:()=>members(db,space)}
  if(/^\/(files|mail)(\/|$)/.test(suffix))return handleFiles(request,context)
  if(/^\/comms\/meetings\/[a-f0-9]{24}\/notes$/.test(suffix))return handleMeetingNotes(request,context)
  if(/^\/comms\/meetings\/[a-f0-9]{24}\/chat$/.test(suffix))return handleMeetingChat(request,context)
  if(/^\/comms(\/|$)/.test(suffix))return handleComms(request,context)
  if(/^\/automation(\/|$)/.test(suffix))return handleAutomation(request,context)
  if(/^\/people(\/|$)/.test(suffix))return handlePeople(request,context)
  if(/^\/support(\/|$)/.test(suffix))return handleSupport(request,context)
  if(/^\/crm(\/|$)/.test(suffix))return handleCrmExtended(request,context)
  if(suffix==="/members"&&method==="GET")return json(await members(db,space))
  const member=suffix.match(/^\/members\/([a-f0-9-]{36})$/)
  if(member&&["PUT","DELETE"].includes(method)){
    if(space.role!=="owner"||member[1]===person.id)fail(403,"Only the owner can change other members’ access.")
    if(method==="DELETE"){
      await db.prepare("DELETE FROM office_members WHERE space_id=? AND person_id=? AND role<>'owner'").bind(space.id,member[1]).run()
    }else {
      const {role}=await body(request,2000)
      if(!["editor","viewer"].includes(role))fail(400,"Choose an editor or viewer role.")
      await db.prepare("UPDATE office_members SET role=? WHERE space_id=? AND person_id=? AND role<>'owner'")
        .bind(role,space.id,member[1]).run()
    }
    return json({ok:true})
  }
  const invite=suffix.match(/^\/invites(?:\/([a-f0-9-]{36}))?$/)
  if(invite)return manageInvites(request,env,space,invite[1])
  if(/^\/items\/[a-f0-9-]{36}\/revisions(?:\/\d+)?$/.test(suffix))return handleEditorHistory(request,context)
  const entries=suffix.match(/^\/items(?:\/([a-f0-9-]{36}))?$/)
  if(entries)return items(request,env,url,space,person,entries[1])
  if(suffix==="/activity"&&method==="GET"){
    const {results}=await db.prepare(`SELECT item_id AS itemId,kind,title,action,happened FROM office_activity
      WHERE space_id=? ORDER BY id DESC LIMIT 70`).bind(space.id).all()
    return json(results)
  }
  if(suffix==="/search"&&method==="GET"){
    const term=text(url.searchParams.get("q")??"","search",80,true)
    if(!term)return json([])
    const {results}=await db.prepare(`SELECT id,kind,title,updated_at AS updatedAt FROM office_items
      WHERE space_id=? AND (title LIKE ? ESCAPE '\\' OR body LIKE ? ESCAPE '\\')
      ORDER BY updated_at DESC LIMIT 35`).bind(space.id,"%"+escapeSearch(term)+"%","%"+escapeSearch(term)+"%").all()
    return json(results)
  }
  if(!suffix&&method==="GET")return json(space)
  if(!suffix&&method==="PUT"){
    if(space.role!=="owner")fail(403,"Only the owner can rename this workspace.")
    const data=await body(request,2000)
    const name=text(data.name,"workspace name",80)
    await db.prepare("UPDATE office_spaces SET name=? WHERE id=? AND owner_id=?").bind(name,space.id,person.id).run()
    return json({...space,name})
  }
  fail(404,"Page unavailable.")
}

export default {async fetch(request,env){
  try{return await api(request,env,new URL(request.url))}
  catch(error){
    if(error instanceof OfficeError)return json({error:error.message},error.status)
    console.error("Office request failed",error.message)
    return json({error:"The workspace could not complete this request. Try again."},500)
  }
}}
