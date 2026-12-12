import { body, credentialPattern, digest, fail, idPattern, json, limit, secret, text } from "./http.js";

const hour = 3600000;
const day = 24 * hour;
const ticketCap = 600;
const replyCap = 250;
const memberCap = 30;
const statuses = ["open", "in-progress", "waiting", "resolved"];
const priorities = ["low", "normal", "high", "urgent"];
const staff = member => ["owner", "editor"].includes(member.role);
const canView = `EXISTS (SELECT 1 FROM office_members m WHERE m.space_id=t.space_id AND m.person_id=?
  AND (m.role IN ('owner','editor') OR t.requester_id=m.person_id))`;
const canManage = `EXISTS (SELECT 1 FROM office_members m WHERE m.space_id=t.space_id AND m.person_id=?
  AND m.role IN ('owner','editor'))`;
const isOwner = `EXISTS (SELECT 1 FROM office_members WHERE space_id=? AND person_id=? AND role='owner')`;
const listColumns = `t.id,t.subject,t.requester_name AS requesterName,t.status,t.priority,
  t.assignee_id AS assigneeId,t.created_at AS createdAt,t.updated_at AS updatedAt`;
const detailColumns = `${listColumns},t.description,t.requester_email AS requesterEmail,t.requester_id AS requesterId,
  t.revision,p.name AS assigneeName`;

function publicEmail(value) {
  const email = text(value, "contact email", 240, true);
  if (email && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) fail(400, "Enter a valid contact email.");
  return email;
}

function selection(value, options, field) {
  if (!options.includes(value)) fail(400, `Choose a valid ${field}.`);
  return value;
}

async function list(db, space, member) {
  const { results } = await db.prepare(`SELECT ${listColumns} FROM office_support_tickets t
    WHERE t.space_id=? AND ${canView} ORDER BY t.updated_at DESC,t.id`).bind(space, member.id).all();
  return json(results);
}

async function create(request, db, space, member) {
  const input = await body(request, 22000);
  const subject = text(input.subject, "subject", 160);
  const description = text(input.description, "request details", 4000);
  const priority = staff(member) ? selection(input.priority ?? "normal", priorities, "priority") : "normal";
  const now = Date.now();
  const ticket = await db.prepare(`INSERT INTO office_support_tickets
    (space_id,id,subject,description,requester_id,requester_name,requester_email,priority,created_at,updated_at)
    SELECT ?,?,?,?,?,?,?,?, ?,? FROM office_members m WHERE m.space_id=? AND m.person_id=?
      AND (?='normal' OR m.role IN ('owner','editor'))
      AND (SELECT count(*) FROM office_support_tickets WHERE space_id=?)<?
      AND (m.role IN ('owner','editor') OR (SELECT count(*) FROM office_support_tickets WHERE space_id=?
        AND requester_id=? AND status<>'resolved')<?) RETURNING id`)
    .bind(space, crypto.randomUUID(), subject, description, member.id, member.name || "Workspace member",
      member.email ?? "", priority, now, now, space, member.id, priority, space, ticketCap, space, member.id, memberCap)
    .first();
  if (!ticket) fail(409, "The ticket limit was reached or your access changed.");
  return json(ticket, 201);
}

async function details(db, space, member, id) {
  const [ticket, timeline] = await db.batch([
    db.prepare(`SELECT ${detailColumns} FROM office_support_tickets t LEFT JOIN office_people p ON p.id=t.assignee_id
      WHERE t.space_id=? AND t.id=? AND ${canView}`).bind(space, id, member.id),
    db.prepare(`SELECT e.id,e.kind,e.author,e.content,e.created_at AS createdAt FROM office_support_events e
      JOIN office_support_tickets t ON t.space_id=e.space_id AND t.id=e.ticket_id
      WHERE e.space_id=? AND e.ticket_id=? AND ${canView} ORDER BY e.id DESC LIMIT 300`).bind(space, id, member.id)
  ]);
  if (!ticket.results[0]) fail(404, "This ticket is unavailable.");
  return json({ ticket: ticket.results[0], timeline: timeline.results.reverse() });
}

async function reply(request, db, space, member, id) {
  const { message } = await body(request, 18000);
  const content = text(message, "reply", 3000);
  const now = Date.now();
  const added = await db.prepare(`INSERT INTO office_support_events(space_id,ticket_id,kind,author,content,created_at)
    SELECT t.space_id,t.id,'reply',?,?,? FROM office_support_tickets t
    WHERE t.space_id=? AND t.id=? AND ${canView} AND t.status<>'resolved'
    AND (SELECT count(*) FROM office_support_events WHERE space_id=t.space_id AND ticket_id=t.id AND kind='reply')<?`)
    .bind(member.name || "Workspace member", content, now, space, id, member.id, replyCap).run();
  if (!added.meta.changes) {
    const visible = await db.prepare(`SELECT t.status FROM office_support_tickets t WHERE t.space_id=? AND t.id=? AND ${canView}`)
      .bind(space, id, member.id).first();
    if (!visible) fail(404, "This ticket is unavailable.");
    fail(409, visible.status === "resolved" ? "This ticket is resolved. Ask the support team to reopen it." : "This ticket reached its reply limit.");
  }
  return json({ ok: true }, 201);
}

async function update(request, db, space, member, id) {
  if (!staff(member)) fail(403, "Only the support team can manage tickets.");
  const data = await body(request, 2500);
  const status = selection(data.status, statuses, "status");
  const priority = selection(data.priority, priorities, "priority");
  const assignee = data.assigneeId || null;
  if (assignee !== null && (typeof assignee !== "string" || !idPattern.test(assignee))) fail(400, "Choose a valid teammate.");
  if (!Number.isSafeInteger(data.revision) || data.revision < 1) fail(400, "Reload the ticket before saving changes.");
  const ticket = await db.prepare(`UPDATE office_support_tickets AS t
    SET status=?,priority=?,assignee_id=?,last_actor=?,revision=revision+1,updated_at=max(updated_at,?)
    WHERE t.space_id=? AND t.id=? AND t.revision=? AND ${canManage}
    AND (? IS NULL OR EXISTS(SELECT 1 FROM office_members WHERE space_id=t.space_id AND person_id=? AND role IN ('owner','editor')))
    RETURNING id`)
    .bind(status, priority, assignee, member.name || "Workspace member", Date.now(), space, id, data.revision,
      member.id, assignee, assignee).first();
  if (!ticket) fail(409, "This ticket or the assignee’s access changed. Refresh and try again.");
  return json({ ok: true });
}

async function remove(request, db, space, member, id) {
  if (member.role !== "owner") fail(403, "Only the workspace owner can delete tickets.");
  const { revision } = await body(request, 1000);
  if (!Number.isSafeInteger(revision) || revision < 1) fail(400, "Reload the ticket before deleting it.");
  const removed = await db.prepare(`DELETE FROM office_support_tickets WHERE space_id=? AND id=? AND revision=?
    AND status='resolved' AND ${isOwner}`).bind(space, id, revision, space, member.id).run();
  if (!removed.meta.changes) fail(409, "Resolve and reload this ticket before deleting it.");
  return json({ ok: true });
}

async function settings(request, db, space, member) {
  if (member.role !== "owner") fail(403, "Only the workspace owner can manage the public form.");
  const { method } = request;
  if (method === "GET") {
    const intake = await db.prepare(`SELECT expires_at AS expiresAt FROM office_support_intake WHERE space_id=? AND expires_at>?`)
      .bind(space, Date.now()).first();
    return json({ expiresAt: intake?.expiresAt ?? null });
  }
  if (method === "POST") {
    const token = secret();
    const expiresAt = Date.now() + 30 * day;
    const created = await db.prepare(`INSERT INTO office_support_intake(space_id,token_hash,expires_at)
      SELECT ?,?,? WHERE ${isOwner}
      ON CONFLICT(space_id) DO UPDATE SET token_hash=excluded.token_hash,expires_at=excluded.expires_at`)
      .bind(space, await digest(token), expiresAt, space, member.id).run();
    if (!created.meta.changes) fail(403, "Only the workspace owner can manage the public form.");
    return json({ token, expiresAt }, 201);
  }
  if (method === "DELETE") {
    await db.prepare(`DELETE FROM office_support_intake WHERE space_id=? AND ${isOwner}`).bind(space, space, member.id).run();
    return json({ ok: true });
  }
  fail(405, "Method unavailable.");
}

export async function handleSupport(request, { env, member, space: { id: space }, path }) {
  const db = env.DB;
  if (path === "/support/intake") return settings(request, db, space, member);
  const { method } = request;
  if (path === "/support") {
    if (method === "GET") return list(db, space, member);
    if (method === "POST") return create(request, db, space, member);
    fail(405, "Method unavailable.");
  }
  const match = path.match(/^\/support\/([a-f0-9-]+)(\/replies)?$/);
  if (!match || !idPattern.test(match[1])) fail(404, "This ticket is unavailable.");
  const [, id, replies] = match;
  if (replies) {
    if (method === "POST") return reply(request, db, space, member, id);
    fail(405, "Method unavailable.");
  }
  if (method === "GET") return details(db, space, member, id);
  if (method === "PATCH") return update(request, db, space, member, id);
  if (method === "DELETE") return remove(request, db, space, member, id);
  fail(405, "Method unavailable.");
}

export async function handleSupportIntake(request, env, url) {
  if (url.pathname !== "/api/support-intake/submit") fail(404, "This support form is unavailable.");
  if (request.method !== "POST") fail(405, "Method unavailable.");
  if (request.headers.get("Origin") !== url.origin) fail(403, "Open the support form to submit a request.");
  await limit(request, env, "WRITES", "support-intake");
  const data = await body(request, 22000);
  if (typeof data.token !== "string" || !credentialPattern.test(data.token)) fail(404, "This support form is unavailable.");
  const subject = text(data.subject, "subject", 160);
  const description = text(data.description, "request details", 4000);
  const name = text(data.name, "name", 90);
  const email = publicEmail(data.email ?? "");
  const db = env.DB;
  const now = Date.now();
  const tokenHash = await digest(data.token);
  const intake = await db.prepare(`SELECT space_id AS space FROM office_support_intake WHERE token_hash=? AND expires_at>?`)
    .bind(tokenHash, now).first();
  if (!intake) fail(404, "This support form is unavailable.");
  const { space } = intake;
  const addressHash = await digest(data.token + ":" + (request.headers.get("CF-Connecting-IP") ?? "local"));
  const id = crypto.randomUUID();
  const [, inserted] = await db.batch([
    db.prepare(`DELETE FROM office_support_receipts WHERE space_id=? AND submitted_at<=?`).bind(space, now - day),
    db.prepare(`INSERT INTO office_support_tickets(space_id,id,subject,description,requester_name,requester_email,created_at,updated_at)
      SELECT space_id,?,?,?,?,?,?,? FROM office_support_intake i WHERE i.space_id=? AND token_hash=? AND expires_at>?
      AND (SELECT count(*) FROM office_support_tickets WHERE space_id=?)<?
      AND (SELECT count(*) FROM office_support_receipts WHERE space_id=? AND submitted_at>?)<60
      AND (SELECT count(*) FROM office_support_receipts WHERE space_id=? AND submitted_at>?)<12
      AND (SELECT count(*) FROM office_support_receipts WHERE space_id=? AND address_hash=? AND submitted_at>?)<3`)
      .bind(id, subject, description, name, email, now, now, space, tokenHash, now, space, ticketCap,
        space, now - day, space, now - hour, space, addressHash, now - hour),
    db.prepare(`INSERT INTO office_support_receipts(space_id,id,address_hash,submitted_at)
      SELECT space_id,id,?,? FROM office_support_tickets WHERE space_id=? AND id=?`)
      .bind(addressHash, now, space, id)
  ]);
  if (!inserted.meta.changes) fail(429, "This support form reached its submission limit. Try again later.");
  return json({ reference: id.slice(0, 8).toUpperCase() }, 201);
}
