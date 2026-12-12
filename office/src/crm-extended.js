import {body,fail,json} from "./http.js"
import {importLimit,planCrmImport} from "../public/crm-import-data.js"

const contactsKind="crm-contact"
const companiesKind="crm-company"

export async function handleCrmExtended(request,{env,space,member,path}){
  if(path!=="/crm/import") fail(404,"CRM page unavailable.")
  if(request.method!=="POST") fail(405,"Method unavailable.")
  if(space.role==="viewer") fail(403,"Only owners and editors can import CRM records.")
  const {type,csv,lines}=await body(request,900000)
  if(!Array.isArray(lines)||!lines.length||lines.length>importLimit||lines.some(line=>!Number.isInteger(line)||line<2))
    fail(400,"Preview this CSV before importing it.")
  const approved=new Set(lines)
  const db=env.DB
  const kind=type==="contacts"?contactsKind:companiesKind
  for(let attempt=0;attempt<2;attempt++){
    const {results}=await db.prepare(`SELECT id,kind,title,body,revision FROM office_items
      WHERE space_id=? AND kind IN (?,?)`).bind(space.id,contactsKind,companiesKind).all()
    const contacts=results.filter(record=>record.kind===contactsKind).map(record=>({...record,data:JSON.parse(record.body)}))
    const companies=results.filter(record=>record.kind===companiesKind)
    let plan
    try{plan=planCrmImport(type,csv,contacts,companies,approved)}
    catch(error){fail(400,error.message)}
    const ready=plan.filter(row=>row.data)
    const report=plan.filter(row=>approved.has(row.line)&&!row.data)
    if(!ready.length)return json({created:0,skipped:report})

    const incoming=JSON.stringify(ready.map(row=>({id:crypto.randomUUID(),title:row.title,data:JSON.stringify(row.data)})))
    const snapshot=JSON.stringify(Object.fromEntries(results.map(record=>[record.id,record.revision])))
    // Insert the batch only if both CRM collections still match the snapshot used for deduplication.
    const insert=await db.prepare(`WITH incoming AS (
      SELECT json_extract(value,'$.id') AS id,json_extract(value,'$.title') AS title,json_extract(value,'$.data') AS data
      FROM json_each(?)
    ), existing AS (
      SELECT id,revision FROM office_items WHERE space_id=? AND kind IN (?,?)
    ), snapshot AS (
      SELECT key AS id,value AS revision FROM json_each(?)
    )
    INSERT INTO office_items(id,space_id,kind,title,body,author_id)
    SELECT incoming.id,?, ?,incoming.title,incoming.data,? FROM incoming
    WHERE EXISTS(SELECT 1 FROM office_members WHERE space_id=? AND person_id=? AND role IN ('owner','editor'))
      AND (SELECT COUNT(*) FROM existing)=(SELECT COUNT(*) FROM snapshot)
      AND NOT EXISTS(SELECT 1 FROM existing LEFT JOIN snapshot USING(id) WHERE snapshot.revision IS NULL OR existing.revision<>snapshot.revision)
      AND (SELECT COUNT(*) FROM office_items WHERE space_id=? AND kind=?)+(SELECT COUNT(*) FROM incoming)<=250
      AND (SELECT COUNT(*) FROM office_items WHERE space_id=?)+(SELECT COUNT(*) FROM incoming)<=1800
      AND (SELECT COALESCE(SUM(length(body)),0) FROM office_items WHERE space_id=?)+(SELECT SUM(length(data)) FROM incoming)<=24000000
    RETURNING id`).bind(incoming,space.id,contactsKind,companiesKind,snapshot,space.id,kind,member.id,
      space.id,member.id,space.id,kind,space.id,space.id).all()
    if(insert.results.length===ready.length) return json({created:ready.length,skipped:report})
  }
  fail(409,"The records changed or the import would exceed this workspace’s record limit. Refresh the preview and try fewer rows.")
}
