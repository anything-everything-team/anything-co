const MAX_FILE = 1572864;
const MAX_TOTAL = 20971520;
const MAX_ITEMS = 1000;
const MAX_MESSAGES = 2000;
const MAX_DRAFTS = 50;
const MAX_BULK_ITEMS = 40;
const identifier = /^[A-Za-z0-9_-]{1,96}$/;

const fileColumns = `id, parent_id AS parent, kind, name, mime, size, author_name AS author,
  created_at AS createdAt, updated_at AS updatedAt, trashed_by AS trashedBy`;

const mailColumns = `m.id, m.thread_id AS threadId, m.sender_id AS senderId,
  m.sender_name AS sender, m.subject, m.sent_at AS sentAt, p.is_recipient AS isRecipient,
  p.read_at AS readAt, p.archived_at AS archivedAt`;

const editorAccess = `EXISTS(SELECT 1 FROM office_members WHERE space_id=? AND person_id=? AND role IN ('owner','editor'))`;
const ownerAccess = `EXISTS(SELECT 1 FROM office_members WHERE space_id=? AND person_id=? AND role='owner')`;

class FileError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const invalid = message => new FileError(400, message);
const missing = message => new FileError(404, message);
const response = (value, status = 200) => Response.json(value, {
  status,
  headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
});
const now = () => new Date().toISOString();
const changes = result => Number(result?.meta?.changes ?? 0);

function requireEditor(member) {
  if (!["editor", "owner"].includes(member.role)) throw new FileError(403, "Only workspace editors can change Drive files.");
}

async function readLimited(request, limit) {
  if (Number(request.headers.get("Content-Length")) > limit) {
    throw new FileError(413, "This upload is too large.");
  }
  if (!request.body) return new ArrayBuffer(0);
  const reader = request.body.getReader();
  const parts = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new FileError(413, "This upload is too large.");
      }
      parts.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.byteLength;
  }
  return bytes.buffer;
}

async function readJSON(request, limit = 32768) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("Content-Type") ?? "")) {
    throw new FileError(415, "Send a JSON object.");
  }
  const bytes = await readLimited(request, limit);
  try {
    const value = JSON.parse(new TextDecoder().decode(bytes));
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    throw invalid("Send a valid JSON object.");
  }
}

function fileName(value) {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name || name === "." || name === ".." || name.length > 140 || /[\x00-\x1f\x7f/\\]/.test(name)) {
    throw invalid("Use a name of up to 140 characters without slashes or control characters.");
  }
  return name;
}

function folderId(value) {
  if (value === "" || value === null || value === undefined) return "";
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,96}$/.test(value)) throw invalid("Choose a folder.");
  return value;
}

function fileType(header) {
  const mime = (header ?? "").split(";")[0].trim().toLowerCase();
  return /^[a-z0-9][a-z0-9.+-]{0,70}\/[a-z0-9][a-z0-9.+-]{0,95}$/.test(mime) ? mime : "application/octet-stream";
}

async function findFile(db, space, id, allowTrash = false) {
  const item = await db.prepare(`SELECT ${fileColumns} FROM office_drive_items
    WHERE space_id=? AND id=? ${allowTrash ? "" : "AND trashed_by IS NULL"}`).bind(space, id).first();
  if (!item) throw missing("That Drive item is unavailable.");
  return item;
}

async function createDriveItem(db, space, member, data, bytes) {
  const id = crypto.randomUUID();
  const date = now();
  const size = bytes?.byteLength ?? 0;
  const insert = db.prepare(`INSERT INTO office_drive_items
    (space_id, id, parent_id, kind, name, mime, size, author_name, created_at, updated_at)
    SELECT ?,?,?,?,?,?,?,?,?,?
    WHERE (?='' OR EXISTS(SELECT 1 FROM office_drive_items
      WHERE space_id=? AND id=? AND kind='folder' AND trashed_by IS NULL))
    AND (SELECT count(*) FROM office_drive_items WHERE space_id=?)<?
    AND (SELECT coalesce(sum(size),0) FROM office_drive_items WHERE space_id=?)+?<=? AND ${editorAccess}`)
    .bind(space, id, data.parent, data.kind, data.name, data.mime, size, member.name, date, date,
      data.parent, space, data.parent, space, MAX_ITEMS, space, size, MAX_TOTAL, space, member.id);
  const inserted = bytes === undefined ? await insert.run() : (await db.batch([
    insert,
    db.prepare(`INSERT INTO office_drive_blobs (space_id,item_id,contents)
      SELECT ?,?,? FROM office_drive_items WHERE space_id=? AND id=?`).bind(space, id, bytes, space, id)
  ]))[0];
  if (!changes(inserted)) {
    if (data.parent) {
      const parent = await findFile(db, space, data.parent);
      if (parent.kind !== "folder") throw invalid("Choose an existing folder.");
    }
    throw new FileError(409, "Drive is full. Remove an item from Trash to make space.");
  }
  return await findFile(db, space, id);
}

async function listFiles(db, space, member) {
  const { results } = await db.prepare(`SELECT d.id, d.parent_id AS parent, d.kind, d.name, d.mime, d.size,
    d.author_name AS author, d.created_at AS createdAt, d.updated_at AS updatedAt,
    d.trashed_by AS trashedBy, CASE WHEN s.item_id IS NULL THEN 0 ELSE 1 END AS starred
    FROM office_drive_items d LEFT JOIN office_drive_stars s
      ON s.space_id=d.space_id AND s.item_id=d.id AND s.person_id=?
    WHERE d.space_id=? AND (?<>0 OR d.trashed_by IS NULL) ORDER BY d.updated_at DESC`)
    .bind(member.id, space, member.role === "viewer" ? 0 : 1).all();
  return response({ items: results, limits: { file: MAX_FILE, total: MAX_TOTAL, items: MAX_ITEMS } });
}

async function downloadFile(db, space, id) {
  const item = await db.prepare(`SELECT d.name,b.contents FROM office_drive_items d
    JOIN office_drive_blobs b ON b.space_id=d.space_id AND b.item_id=d.id
    WHERE d.space_id=? AND d.id=? AND d.trashed_by IS NULL`).bind(space, id).first();
  if (!item) throw missing("That file is unavailable.");
  const contents = Array.isArray(item.contents) ? Uint8Array.from(item.contents) : item.contents;
  const fallback = item.name.replace(/[^a-zA-Z0-9._ -]/g, "_") || "download";
  const encoded = encodeURIComponent(item.name.toWellFormed?.() ?? item.name).replace(/['()*]/g, character => `%${character.charCodeAt(0).toString(16)}`);
  return new Response(contents, { headers: {
    "Content-Type": "application/octet-stream",
    "Content-Disposition": `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox"
  } });
}

async function moveOrRenameFile(db, space, id, value, person) {
  const current = await findFile(db, space, id);
  const name = Object.hasOwn(value, "name") ? fileName(value.name) : current.name;
  const parent = Object.hasOwn(value, "parent") ? folderId(value.parent) : current.parent;
  const moved = await db.prepare(`WITH RECURSIVE descendants(id) AS (
    SELECT id FROM office_drive_items WHERE space_id=? AND id=?
    UNION SELECT d.id FROM office_drive_items d JOIN descendants t ON d.parent_id=t.id WHERE d.space_id=?
  ) UPDATE office_drive_items SET name=?,parent_id=?,updated_at=?
  WHERE space_id=? AND id=? AND trashed_by IS NULL AND (
    ?='' OR (EXISTS(SELECT 1 FROM office_drive_items WHERE space_id=? AND id=? AND kind='folder' AND trashed_by IS NULL)
      AND ? NOT IN (SELECT id FROM descendants))) AND ${editorAccess}`)
    .bind(space, id, space, name, parent, now(), space, id, parent, space, parent, parent, space, person).run();
  if (!changes(moved)) throw invalid("Choose an active folder outside this item’s own subfolders.");
  return response(await findFile(db, space, id));
}

function fileTree(mode) {
  const seed = mode === "trash" ? "trashed_by IS NULL" : "trashed_by=id";
  return `WITH RECURSIVE descendants(id) AS (
    SELECT id FROM office_drive_items WHERE space_id=? AND id=? AND ${seed}
    UNION SELECT d.id FROM office_drive_items d JOIN descendants t ON d.parent_id=t.id WHERE d.space_id=?
  )`;
}

async function trashFile(db, space, id, person) {
  const result = await db.prepare(`${fileTree("trash")}
    UPDATE office_drive_items SET trashed_by=?,updated_at=?
    WHERE space_id=? AND trashed_by IS NULL AND id IN (SELECT id FROM descendants) AND ${editorAccess}`)
    .bind(space, id, space, id, now(), space, space, person).run();
  if (!changes(result)) throw missing("That Drive item is unavailable.");
  return response({ ok: true });
}

async function restoreFile(db, space, id, person) {
  const result = await db.prepare(`UPDATE office_drive_items SET trashed_by=NULL,updated_at=?,
    parent_id=CASE WHEN id=? AND parent_id<>'' AND NOT EXISTS (
      SELECT 1 FROM office_drive_items p WHERE p.space_id=? AND p.id=office_drive_items.parent_id AND p.trashed_by IS NULL
    ) THEN '' ELSE parent_id END
    WHERE space_id=? AND trashed_by=? AND ${editorAccess}`).bind(now(), id, space, space, id, space, person).run();
  if (!changes(result)) throw missing("That item is unavailable in Trash.");
  return response({ ok: true });
}

async function purgeFile(db, space, id, person) {
  const result = await db.prepare(`${fileTree("purge")}
    DELETE FROM office_drive_items WHERE space_id=? AND id IN (SELECT id FROM descendants) AND ${ownerAccess}`)
    .bind(space, id, space, space, space, person).run();
  if (!changes(result)) throw missing("That item is unavailable in Trash.");
  return response({ ok: true });
}

async function changeSelectedFiles(db, space, person, input) {
  const ids = Array.isArray(input.ids) ? [...new Set(input.ids)] : [];
  const action = input.action;
  if (!ids.length || ids.length > MAX_BULK_ITEMS || ids.some(id => typeof id !== "string" || !identifier.test(id))) {
    throw invalid(`Choose between 1 and ${MAX_BULK_ITEMS} Drive items.`);
  }
  if (!["move", "trash", "restore"].includes(action)) throw invalid("Choose a Drive action.");
  const chosen = JSON.stringify(ids);
  const count = ids.length;
  const timestamp = now();
  let statement;
  if (action === "restore") {
    statement = db.prepare(`WITH picked(id) AS (SELECT value FROM json_each(?))
      UPDATE office_drive_items SET trashed_by=NULL,updated_at=?,
      parent_id=CASE WHEN id=trashed_by AND parent_id<>'' AND NOT EXISTS (
        SELECT 1 FROM office_drive_items p WHERE p.space_id=? AND p.id=office_drive_items.parent_id
          AND (p.trashed_by IS NULL OR p.trashed_by IN (SELECT id FROM picked))
      ) THEN '' ELSE parent_id END
      WHERE space_id=? AND trashed_by IN (SELECT id FROM picked)
      AND (SELECT count(*) FROM office_drive_items WHERE space_id=? AND trashed_by=id AND id IN (SELECT id FROM picked))=?
      AND ${editorAccess}`).bind(chosen, timestamp, space, space, space, count, space, person);
  } else {
    const selection = `WITH RECURSIVE picked(id) AS (SELECT value FROM json_each(?)),
      branch(id, root) AS (
        SELECT d.id,d.id FROM office_drive_items d JOIN picked ON d.id=picked.id
          WHERE d.space_id=? AND d.trashed_by IS NULL
        UNION SELECT d.id,b.root FROM office_drive_items d JOIN branch b ON d.parent_id=b.id WHERE d.space_id=?
      ), roots(id) AS (
        SELECT picked.id FROM picked WHERE NOT EXISTS (
          SELECT 1 FROM branch WHERE branch.id=picked.id AND branch.root<>picked.id
        )
      ), eligible AS (
        SELECT count(*) AS quantity FROM office_drive_items WHERE space_id=? AND trashed_by IS NULL
          AND id IN (SELECT id FROM picked)
      )`;
    if (action === "trash") {
      statement = db.prepare(`${selection}
        UPDATE office_drive_items SET trashed_by=(
          SELECT root FROM branch WHERE branch.id=office_drive_items.id AND root IN (SELECT id FROM roots)
        ),updated_at=? WHERE space_id=? AND trashed_by IS NULL
        AND id IN (SELECT id FROM branch) AND (SELECT quantity FROM eligible)=? AND ${editorAccess}`)
        .bind(chosen, space, space, space, timestamp, space, count, space, person);
    } else {
      const parent = folderId(input.parent);
      statement = db.prepare(`${selection}
        UPDATE office_drive_items SET parent_id=?,updated_at=?
        WHERE space_id=? AND id IN (SELECT id FROM roots)
        AND (?='' OR (EXISTS(SELECT 1 FROM office_drive_items WHERE space_id=? AND id=? AND kind='folder' AND trashed_by IS NULL)
          AND ? NOT IN (SELECT id FROM branch)))
        AND (SELECT quantity FROM eligible)=? AND ${editorAccess}`)
        .bind(chosen, space, space, space, parent, timestamp, space, parent, space, parent, parent, count, space, person);
    }
  }
  const result = await statement.run();
  if (!changes(result)) throw new FileError(409, "The selected items or destination changed. Refresh Drive and try again.");
  return response({ ok: true });
}

async function drive(request, context) {
  const { env: { DB: db }, space: { id: space }, member, path } = context;
  const method = request.method;
  if (path === "/files") {
    if (method === "GET") return await listFiles(db, space, member);
    if (method === "POST") {
      requireEditor(member);
      const value = await readJSON(request);
      return response(await createDriveItem(db, space, member, {
        kind: "folder", name: fileName(value.name), parent: folderId(value.parent), mime: ""
      }), 201);
    }
  }
  if (path === "/files/upload" && method === "POST") {
    requireEditor(member);
    const { searchParams } = new URL(request.url);
    const name = fileName(searchParams.get("name"));
    const parent = folderId(searchParams.get("parent"));
    const bytes = await readLimited(request, MAX_FILE);
    return response(await createDriveItem(db, space, member, {
      kind: "file", name, parent, mime: fileType(request.headers.get("Content-Type"))
    }, bytes), 201);
  }
  if (path === "/files/bulk" && method === "POST") {
    requireEditor(member);
    return await changeSelectedFiles(db, space, member.id, await readJSON(request));
  }
  const match = /^\/files\/([A-Za-z0-9_-]{1,96})(?:\/(download|star|restore|purge))?$/.exec(path);
  if (!match) throw missing("Drive route unavailable.");
  const [, id, action] = match;
  if (action === "download" && method === "GET") return await downloadFile(db, space, id);
  if (action === "star" && method === "PATCH") {
    const value = await readJSON(request);
    if (typeof value.starred !== "boolean") throw invalid("Choose whether to star this item.");
    if (value.starred) {
      await findFile(db, space, id);
      await db.prepare(`INSERT OR IGNORE INTO office_drive_stars (space_id,item_id,person_id)
        SELECT space_id,id,? FROM office_drive_items WHERE space_id=? AND id=? AND trashed_by IS NULL`)
        .bind(member.id, space, id).run();
    } else {
      await db.prepare("DELETE FROM office_drive_stars WHERE space_id=? AND item_id=? AND person_id=?")
        .bind(space, id, member.id).run();
    }
    return response({ ok: true });
  }
  if (!action && method === "GET") {
    const item = await findFile(db, space, id);
    return response(item);
  }
  requireEditor(member);
  if (!action && method === "PATCH") return await moveOrRenameFile(db, space, id, await readJSON(request), member.id);
  if (!action && method === "DELETE") return await trashFile(db, space, id, member.id);
  if (action === "restore" && method === "PATCH") return await restoreFile(db, space, id, member.id);
  if (action === "purge" && method === "DELETE") {
    if (member.role !== "owner") throw new FileError(403, "Only the workspace owner can permanently delete Drive items.");
    return await purgeFile(db, space, id, member.id);
  }
  throw new FileError(405, "Method is unavailable.");
}

function mailMessage(row) {
  return { ...row, attachments: JSON.parse(row.attachments), recipients: JSON.parse(row.recipients) };
}

const recipientsSQL = `(SELECT coalesce(json_group_array(json_object('id',r.person_id,'name',r.name)), '[]')
  FROM office_mail_parties r WHERE r.space_id=m.space_id AND r.message_id=m.id AND r.is_recipient=1) AS recipients`;

const mailboxJoin = `FROM office_mail_messages m JOIN office_mail_parties p
  ON p.space_id=m.space_id AND p.message_id=m.id AND p.person_id=? WHERE m.space_id=?`;

function readMailIdentifiers(value, limit, label) {
  if (value === undefined) return [];
  const ids = Array.isArray(value) ? [...new Set(value)] : null;
  if (!ids || ids.length > limit || ids.some(id => typeof id !== "string" || !identifier.test(id))) throw invalid(label);
  return ids;
}

const draftColumns = `id, subject, message, recipients, attachments, reply_to AS replyTo,
  updated_at AS updatedAt, revision`;
const parseDraft = row => ({ ...row, recipients: JSON.parse(row.recipients), attachments: JSON.parse(row.attachments) });

function draftRevision(value) {
  if (!Number.isSafeInteger(value) || value < 1) throw invalid("Choose a saved draft revision.");
  return value;
}

async function mailDrafts(request, db, space, member, id) {
  const scope = [space, member.id];
  if (request.method === "GET") {
    if (id) {
      const draft = await db.prepare(`SELECT ${draftColumns} FROM office_mail_drafts WHERE space_id=? AND person_id=? AND id=?`)
        .bind(...scope, id).first();
      if (!draft) throw missing("This draft is unavailable.");
      return response(parseDraft(draft));
    }
    const { results } = await db.prepare(`SELECT id,subject,substr(message,1,220) AS preview,updated_at AS updatedAt,revision
      FROM office_mail_drafts WHERE space_id=? AND person_id=? ORDER BY updated_at DESC`).bind(...scope).all();
    return response({ drafts: results });
  }
  if (request.method === "DELETE" && id) {
    const revision = draftRevision((await readJSON(request)).revision);
    const result = await db.prepare("DELETE FROM office_mail_drafts WHERE space_id=? AND person_id=? AND id=? AND revision=?")
      .bind(...scope, id, revision).run();
    if (!changes(result)) throw new FileError(409, "This draft changed or was removed. Refresh Mail to see its latest state.");
    return response({ ok: true });
  }
  if ((!id && request.method !== "POST") || (id && request.method !== "PATCH")) throw new FileError(405, "Method is unavailable.");
  const input = await readJSON(request, 65536);
  const subject = typeof input.subject === "string" ? input.subject : "";
  const message = typeof input.message === "string" ? input.message : "";
  if (subject.length > 120 || /[\r\n]/.test(subject) || message.length > 8000) throw invalid("Use a subject of up to 120 characters and a message of up to 8,000 characters.");
  const recipients = readMailIdentifiers(input.recipients, 20, "Choose up to 20 workspace members.");
  const attachments = readMailIdentifiers(input.attachments, 8, "Choose up to eight Drive attachments.");
  const replyTo = input.replyTo ?? null;
  if (replyTo !== null && (typeof replyTo !== "string" || !identifier.test(replyTo))) throw invalid("Choose an existing message to reply to.");
  if (!subject.trim() && !message.trim() && !recipients.length && !attachments.length) throw invalid("Write something or choose a recipient to save this draft.");
  const data = [subject, message, JSON.stringify(recipients), JSON.stringify(attachments), replyTo, now()];
  if (id) {
    const row = await db.prepare(`UPDATE office_mail_drafts SET subject=?,message=?,recipients=?,attachments=?,reply_to=?,updated_at=?,revision=revision+1
      WHERE space_id=? AND person_id=? AND id=? AND revision=? RETURNING ${draftColumns}`)
      .bind(...data, ...scope, id, draftRevision(input.revision)).first();
    if (!row) throw new FileError(409, "This draft changed or was removed. Reopen it to get its latest version.");
    return response(parseDraft(row));
  }
  const row = await db.prepare(`INSERT INTO office_mail_drafts (space_id,person_id,id,subject,message,recipients,attachments,reply_to,updated_at)
    SELECT ?,?,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM office_mail_drafts WHERE space_id=? AND person_id=?)<?
    RETURNING ${draftColumns}`).bind(...scope, crypto.randomUUID(), ...data, ...scope, MAX_DRAFTS).first();
  if (!row) throw new FileError(409, "You have 50 drafts. Send or discard one before creating another.");
  return response(parseDraft(row), 201);
}

async function sendMail(request, db, space, member, members) {
  const input = await readJSON(request, 65536);
  const subject = typeof input.subject === "string" ? input.subject.trim() : "";
  const message = typeof input.message === "string" ? input.message.trim() : "";
  if (!subject || subject.length > 120 || /[\r\n]/.test(subject) || !message || message.length > 8000) {
    throw invalid("Enter a subject and a message of up to 8,000 characters.");
  }
  const recipients = Array.isArray(input.recipients) ? [...new Set(input.recipients)] : [];
  if (!recipients.length || recipients.length > 20 || recipients.some(id => typeof id !== "string" || id === member.id)) {
    throw invalid("Choose between 1 and 20 other workspace members.");
  }
  const roster = new Map((await members()).map(person => [person.id, person.name]));
  if (recipients.some(id => !roster.has(id))) throw invalid("A recipient has left this workspace.");

  const attachmentIds = input.attachments === undefined ? [] : Array.isArray(input.attachments) ? [...new Set(input.attachments)] : null;
  if (!attachmentIds || attachmentIds.length > 8) throw invalid("Choose at most eight Drive attachments.");
  const attachments = [];
  for (const entry of attachmentIds) {
    if (typeof entry !== "string" || !/^[A-Za-z0-9_-]{1,96}$/.test(entry)) throw invalid("Choose a Drive file.");
    const file = await findFile(db, space, entry);
    if (file.kind !== "file") throw invalid("Attach files individually.");
    attachments.push({ id: file.id, name: file.name });
  }

  const id = crypto.randomUUID();
  let threadId = id;
  if (input.replyTo !== undefined && input.replyTo !== null) {
    if (typeof input.replyTo !== "string" || !/^[A-Za-z0-9_-]{1,96}$/.test(input.replyTo)) throw invalid("Choose an existing message to reply to.");
    const original = await db.prepare(`SELECT m.thread_id AS threadId, ${recipientsSQL}, m.sender_id AS senderId
      ${mailboxJoin} AND m.id=?`).bind(member.id, space, input.replyTo).first();
    if (!original) throw missing("This message is unavailable.");
    const participants = new Set([original.senderId, ...JSON.parse(original.recipients).map(person => person.id)]);
    if (recipients.some(person => !participants.has(person))) throw invalid("Start a new message to add someone to the conversation.");
    threadId = original.threadId;
  }

  const date = now();
  const marks = recipients.map(() => "?").join(",");
  const draftId = input.draftId ?? null;
  let draftParameters = [];
  if (draftId !== null) {
    if (typeof draftId !== "string" || !identifier.test(draftId)) throw invalid("Choose an existing draft.");
    draftParameters = [space, member.id, draftId, draftRevision(input.draftRevision)];
  }
  const result = await db.batch([
    db.prepare(`INSERT INTO office_mail_messages (space_id,id,thread_id,sender_id,sender_name,subject,message,attachments,sent_at)
      SELECT ?,?,?,?,?,?,?,?,?
      WHERE (SELECT count(*) FROM office_mail_messages WHERE space_id=?)<?
      AND (SELECT count(*) FROM office_members WHERE space_id=? AND person_id IN (${marks}))=?
      AND EXISTS(SELECT 1 FROM office_members WHERE space_id=? AND person_id=?)
      ${draftId ? "AND EXISTS(SELECT 1 FROM office_mail_drafts WHERE space_id=? AND person_id=? AND id=? AND revision=?)" : ""}`)
      .bind(space, id, threadId, member.id, member.name, subject, message, JSON.stringify(attachments), date,
        space, MAX_MESSAGES, space, ...recipients, recipients.length, space, member.id, ...draftParameters),
    ...[{ id: member.id, name: member.name, recipient: false }, ...recipients.map(id => ({ id, name: roster.get(id), recipient: true }))]
      .map(person => db.prepare(`INSERT INTO office_mail_parties (space_id,message_id,person_id,name,is_recipient,read_at)
        SELECT ?,?,?,?,?,? FROM office_mail_messages WHERE space_id=? AND id=?`)
        .bind(space, id, person.id, person.name, Number(person.recipient), person.recipient ? null : date, space, id)),
    ...(draftId ? [db.prepare(`DELETE FROM office_mail_drafts WHERE space_id=? AND person_id=? AND id=? AND revision=?
       AND EXISTS(SELECT 1 FROM office_mail_messages WHERE space_id=? AND id=?)`).bind(...draftParameters, space, id)] : [])
  ]);
  if (!changes(result[0])) {
    if (draftId && !await db.prepare("SELECT 1 FROM office_mail_drafts WHERE space_id=? AND person_id=? AND id=? AND revision=?")
      .bind(...draftParameters).first()) throw new FileError(409, "The draft changed or was already sent. Refresh Mail before sending again.");
    throw new FileError(409, "The mailbox is full or a recipient has left the workspace.");
  }
  return response({ id, threadId, sentAt: date }, 201);
}

async function mail(request, context) {
  const { env: { DB: db }, space: { id: space }, member, path, members } = context;
  const method = request.method;
  const draft = /^\/mail\/drafts(?:\/([A-Za-z0-9_-]{1,96}))?$/.exec(path);
  if (draft) return await mailDrafts(request, db, space, member, draft[1]);
  if (path === "/mail" && method === "GET") {
    const { results } = await db.prepare(`SELECT ${mailColumns}, substr(m.message,1,220) AS preview,
      m.attachments, ${recipientsSQL} ${mailboxJoin} ORDER BY m.sent_at DESC`).bind(member.id, space).all();
    return response({ messages: results.map(mailMessage) });
  }
  if (path === "/mail" && method === "POST") return await sendMail(request, db, space, member, members);
  const match = /^\/mail\/([A-Za-z0-9_-]{1,96})$/.exec(path);
  if (!match) throw missing("Mail route unavailable.");
  const [, id] = match;
  if (method === "GET") {
    const thread = await db.prepare(`SELECT m.thread_id AS threadId ${mailboxJoin} AND m.id=?`)
      .bind(member.id, space, id).first();
    if (!thread) throw missing("This message is unavailable.");
    const { results } = await db.prepare(`SELECT ${mailColumns}, m.message, m.attachments, ${recipientsSQL}
      ${mailboxJoin} AND m.thread_id=? ORDER BY m.sent_at ASC`).bind(member.id, space, thread.threadId).all();
    return response({ messages: results.map(mailMessage) });
  }
  if (method === "PATCH") {
    const input = await readJSON(request);
    const fields = [];
    const values = [];
    for (const [key, column] of [["read", "read_at"], ["archived", "archived_at"]]) {
      if (!Object.hasOwn(input, key)) continue;
      if (typeof input[key] !== "boolean") throw invalid("Choose a valid message state.");
      fields.push(`${column}=?`);
      values.push(input[key] ? now() : null);
    }
    if (!fields.length) throw invalid("Choose a message state to change.");
    const result = await db.prepare(`UPDATE office_mail_parties SET ${fields.join(",")}
      WHERE space_id=? AND message_id=? AND person_id=?`).bind(...values, space, id, member.id).run();
    if (!changes(result)) throw missing("This message is unavailable.");
    return response({ ok: true });
  }
  throw new FileError(405, "Method is unavailable.");
}

export async function handleFiles(request, context) {
  try {
    return context.path === "/mail" || context.path.startsWith("/mail/")
      ? await mail(request, context) : await drive(request, context);
  } catch (error) {
    if (error instanceof FileError) return response({ error: error.message }, error.status);
    throw error;
  }
}
