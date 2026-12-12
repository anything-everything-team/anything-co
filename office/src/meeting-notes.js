import {body,fail,idPattern,json,text} from "./http.js"

const noteFields="notes,actions,revision,updated_at AS updatedAt"
const noteLimit=8000
const actionLimit=20
const actionTextLimit=160

function response(row){
  if(row.revision===null)return json({notes:"",actions:[],revision:0,updatedAt:null})
  return json({notes:row.notes,actions:JSON.parse(row.actions),revision:row.revision,updatedAt:row.updatedAt})
}

async function readNotes(db,space,meeting,person){
  const row=await db.prepare(`SELECT member.role,n.notes,n.actions,n.revision,n.updated_at AS updatedAt
    FROM office_comms_meetings m
    JOIN office_members member ON member.space_id=m.space AND member.person_id=?
    LEFT JOIN office_comms_meeting_notes n ON n.space=m.space AND n.meeting=m.id
    WHERE m.space=? AND m.id=?`).bind(person,space,meeting).first()
  if(!row)fail(404,"This meeting is unavailable.")
  return row
}

function parseDraft(value){
  const {notes,actions,revision}=value
  if(typeof notes!=="string"||notes.length>noteLimit)fail(400,"Meeting notes can contain up to 8,000 characters.")
  if(!Array.isArray(actions)||actions.length>actionLimit)fail(400,"Add up to 20 action items.")
  if(!Number.isSafeInteger(revision)||revision<0)fail(400,"Reload the meeting notes before saving.")
  const ids=new Set()
  return {
    notes,revision,
    actions:actions.map(action=>{
      if(!action||typeof action.id!=="string"||!idPattern.test(action.id)||ids.has(action.id)||typeof action.done!=="boolean")
        fail(400,"Check each action item before saving.")
      ids.add(action.id)
      return {id:action.id,text:text(action.text,"action item",actionTextLimit),done:action.done}
    })
  }
}

export async function handleMeetingNotes(request,{env,space,member,path}){
  const meeting=path.match(/^\/comms\/meetings\/([a-f0-9]{24})\/notes$/)?.[1]
  if(!meeting)fail(404,"This meeting is unavailable.")
  const db=env.DB
  if(request.method==="GET")return response(await readNotes(db,space.id,meeting,member.id))
  if(request.method!=="PUT")fail(405,"Method unavailable.")
  if(member.role==="viewer")fail(403,"Only workspace editors and owners can save meeting notes.")
  const {notes,actions,revision}=parseDraft(await body(request,72000))
  // The insert and update both require a current editing role and the draft's revision.
  const saved=await db.prepare(`INSERT INTO office_comms_meeting_notes(space,meeting,notes,actions,revision,updated_at)
    SELECT m.space,m.id,?,?,1,? FROM office_comms_meetings m
    JOIN office_members member ON member.space_id=m.space AND member.person_id=? AND member.role IN ('owner','editor')
    WHERE m.space=? AND m.id=? AND (?=0 OR EXISTS (
      SELECT 1 FROM office_comms_meeting_notes n WHERE n.space=m.space AND n.meeting=m.id AND n.revision=?
    ))
    ON CONFLICT(space,meeting) DO UPDATE SET notes=excluded.notes,actions=excluded.actions,
      revision=office_comms_meeting_notes.revision+1,updated_at=excluded.updated_at
    WHERE office_comms_meeting_notes.revision=?
    RETURNING ${noteFields}`)
    .bind(notes,JSON.stringify(actions),Date.now(),member.id,space.id,meeting,revision,revision,revision).first()
  if(saved)return response(saved)
  const current=await readNotes(db,space.id,meeting,member.id)
  if(current.role==="viewer")fail(403,"Only workspace editors and owners can save meeting notes.")
  fail(409,"The saved notes changed. Load the latest version before saving again.")
}
