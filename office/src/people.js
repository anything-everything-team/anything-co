import {body,fail,idPattern,json,text} from "./http.js"

const categories=["Vacation","Personal","Other"]
const changes={approve:"approved",decline:"declined",cancel:"cancelled"}
const canWrite=role=>role==="editor"||role==="owner"
const privateFields="r.id,r.start_date AS startDate,r.end_date AS endDate,r.category,r.note,r.status"
const activeMember="EXISTS (SELECT 1 FROM office_members WHERE space_id=? AND person_id=?)"
const writingMember="EXISTS (SELECT 1 FROM office_members WHERE space_id=? AND person_id=? AND role IN ('editor','owner'))"
const owningMember="EXISTS (SELECT 1 FROM office_members WHERE space_id=? AND person_id=? AND role='owner')"

function dateOnly(value) {
  if(typeof value!=="string"||!/^\d{4}-\d\d-\d\d$/.test(value)||value.startsWith("0000"))
    fail(400,"Enter a valid start and end date.")
  const timestamp=Date.parse(value+"T00:00:00Z")
  if(!Number.isFinite(timestamp)||new Date(timestamp).toISOString().slice(0,10)!==value)
    fail(400,"Enter a valid start and end date.")
  return value
}

async function readLeave(db,space,member) {
  const statements=[
    db.prepare(`SELECT ${privateFields} FROM office_leave_requests r
      WHERE r.space_id=? AND r.person_id=? AND ${activeMember}
      ORDER BY r.created_at DESC,r.rowid DESC LIMIT 300`).bind(space.id,member.id,space.id,member.id),
    db.prepare(`SELECT r.id,r.start_date AS startDate,r.end_date AS endDate,p.name
      FROM office_leave_requests r JOIN office_members m ON m.space_id=r.space_id AND m.person_id=r.person_id
      JOIN office_people p ON p.id=r.person_id
      WHERE r.space_id=? AND r.status='approved' AND r.end_date>=date('now','-1 day') AND ${activeMember}
      ORDER BY r.start_date,r.end_date,p.name COLLATE NOCASE LIMIT 300`).bind(space.id,space.id,member.id)
  ]
  if(member.role==="owner")
    statements.push(db.prepare(`SELECT ${privateFields},p.name FROM office_leave_requests r
      JOIN office_members m ON m.space_id=r.space_id AND m.person_id=r.person_id
      JOIN office_people p ON p.id=r.person_id
      WHERE r.space_id=? AND r.status='pending' AND ${owningMember}
      ORDER BY r.start_date,r.created_at,r.rowid LIMIT 300`).bind(space.id,space.id,member.id))
  const [mine,team,review]=await db.batch(statements)
  return json({mine:mine.results,team:team.results,review:review?.results??[]})
}

async function createLeave(request,db,space,member) {
  if(!canWrite(member.role))fail(403,"Editing access is required to request time off.")
  const data=await body(request,4000)
  const start=dateOnly(data.startDate),end=dateOnly(data.endDate)
  if(end<start)fail(400,"The last day must be on or after the first day.")
  if(!categories.includes(data.category))fail(400,"Choose a valid time-off category.")
  const note=text(data.note??"","coverage note",500,true)
  const id=crypto.randomUUID()
  const result=await db.prepare(`INSERT INTO office_leave_requests
    (id,space_id,person_id,start_date,end_date,category,note)
    SELECT ?,?,?,?,?,?,? WHERE ${writingMember}
    AND NOT EXISTS (
      SELECT 1 FROM office_leave_requests WHERE space_id=? AND person_id=?
      AND start_date<=? AND end_date>=? AND status IN ('pending','approved')
    ) RETURNING id`).bind(id,space.id,member.id,start,end,data.category,note,space.id,member.id,
      space.id,member.id,end,start).first()
  if(!result)fail(409,"These dates overlap a pending or approved request, or your access changed.")
  return json(result,201)
}

async function changeLeave(request,db,space,member,id) {
  const {action}=await body(request,1000)
  if(typeof action!=="string"||!Object.hasOwn(changes,action))fail(400,"Choose a valid request action.")
  const cancelling=action==="cancel"
  if(cancelling?!canWrite(member.role):member.role!=="owner")
    fail(403,cancelling?"Editing access is required to cancel a request.":"Only the workspace owner can review requests.")
  const allowed=cancelling
    ? `person_id=? AND status IN ('pending','approved') AND ${writingMember}`
    : `status='pending' AND ${owningMember} AND EXISTS (
        SELECT 1 FROM office_members m WHERE m.space_id=office_leave_requests.space_id
        AND m.person_id=office_leave_requests.person_id
      )`
  const args=cancelling?[member.id,space.id,member.id]:[space.id,member.id]
  const result=await db.prepare(`UPDATE office_leave_requests SET status=? WHERE space_id=? AND id=?
    AND ${allowed} RETURNING id,status`).bind(changes[action],space.id,id,...args).first()
  if(!result)fail(409,"This request changed or is unavailable. Refresh the list.")
  return json(result)
}

export async function handlePeople(request,{env,space,member,path}) {
  if(path==="/people/leave"){
    if(request.method==="GET")return readLeave(env.DB,space,member)
    if(request.method==="POST")return createLeave(request,env.DB,space,member)
    fail(405,"Method unavailable.")
  }
  const id=path.match(/^\/people\/leave\/([^/]+)$/)?.[1]
  if(!idPattern.test(id??""))fail(404,"Time-off request unavailable.")
  if(request.method!=="PATCH")fail(405,"Method unavailable.")
  return changeLeave(request,env.DB,space,member,id)
}
