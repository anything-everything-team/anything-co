import { body, fail, idPattern, json, text } from "./http.js";

const route = /^\/comms\/meetings\/([a-f0-9]{24})\/chat$/;
const pageSize = 50;
const columns = "number,author_id AS author,author_name AS name,body,sent_at AS sentAt";

function cursor(params, name) {
  const value = params.get(name);
  if (value === null) return null;
  const parsed = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(parsed) || parsed < 1) fail(400, "Reload the meeting chat to continue.");
  return parsed;
}

export async function handleMeetingChat(request, { env, space, member, path }) {
  const meeting = path.match(route)?.[1];
  if (!meeting) fail(404, "Meeting chat unavailable.");
  const db = env.DB;
  const meetingAccess = db.prepare(`SELECT ended FROM office_comms_meetings m WHERE m.space=? AND m.id=?
    AND EXISTS(SELECT 1 FROM office_members where space_id=m.space AND person_id=?)`)
    .bind(space.id, meeting, member.id);

  if (request.method === "GET") {
    const params = new URL(request.url).searchParams;
    const before = cursor(params, "before");
    const after = cursor(params, "after");
    if (before !== null && after !== null) fail(400, "Choose one direction for chat history.");
    const messages = db.prepare(`SELECT ${columns} FROM office_meeting_chat c WHERE c.space_id=? AND c.meeting_id=?
      AND number ${after===null?"<":">"} ?
      AND EXISTS(SELECT 1 FROM office_members WHERE space_id=c.space_id AND person_id=?)
      ORDER BY number ${after===null?"DESC":"ASC"} LIMIT ?`)
      .bind(space.id, meeting, after ?? before ?? Number.MAX_SAFE_INTEGER, member.id, pageSize + 1);
    const [access, history] = await db.batch([meetingAccess, messages]);
    if (!access.results.length) fail(404, "Meeting chat unavailable.");
    const page = history.results.slice(0, pageSize);
    return json({ messages: after===null?page.reverse():page, more: history.results.length>pageSize, ended: Boolean(access.results[0].ended) });
  }

  if (request.method !== "POST") fail(405, "Method unavailable.");
  if (member.role === "viewer") fail(403, "Your workspace role allows reading only.");
  const data = await body(request, 10000);
  const message = text(data.text, "message", 1500);
  if (!idPattern.test(data.clientId ?? "")) fail(400, "Reload the meeting chat before sending.");
  const inserted = await db.prepare(`INSERT INTO office_meeting_chat(space_id,meeting_id,author_id,author_name,client_id,body,sent_at)
    SELECT m.space,m.id,?,?,?,?,? FROM office_comms_meetings m WHERE m.space=? AND m.id=? AND m.ended=0
    AND EXISTS(SELECT 1 FROM office_members WHERE space_id=m.space AND person_id=? AND role IN ('owner','editor'))
    ON CONFLICT(space_id,meeting_id,author_id,client_id) DO NOTHING RETURNING ${columns}`)
    .bind(member.id, member.name, data.clientId, message, Date.now(), space.id, meeting, member.id).first();
  if (inserted) return json(inserted, 201);
  const prior = await db.prepare(`SELECT ${columns} FROM office_meeting_chat c WHERE c.space_id=? AND c.meeting_id=?
    AND c.author_id=? AND c.client_id=? AND EXISTS(
      SELECT 1 FROM office_members WHERE space_id=c.space_id AND person_id=? AND role IN ('owner','editor'))`)
    .bind(space.id, meeting, member.id, data.clientId, member.id).first();
  if (prior) return json(prior);
  const access = await meetingAccess.first();
  if (!access) fail(404, "Meeting chat unavailable.");
  if (access.ended) fail(409, "The meeting has ended. You can still read its chat.");
  fail(403, "Your workspace role allows reading only.");
}
