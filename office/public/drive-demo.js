const storage = "ac.office.demo.files.v1";
const ONE_MB = 1048576;
const limits = { file: 524288, total: 2 * ONE_MB, items: 100 };
const samplePeople = [
  { id: "sample-drive-avery", name: "Avery Park", email: "", role: "editor" },
  { id: "sample-drive-jules", name: "Jules Rivera", email: "", role: "viewer" }
];

const stamp = () => new Date().toISOString();

function bytesToString(bytes) {
  let result = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) result += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  return btoa(result);
}

function item(name, kind, parent, author, options = {}) {
  return { id: crypto.randomUUID(), parent, kind, name, mime: kind === "file" ? "application/octet-stream" : "",
    size: 0, author, createdAt: stamp(), updatedAt: stamp(), trashedBy: null, starred: 0, ...options };
}

function seed(app) {
  const [avery, jules] = samplePeople;
  const ago = hours => new Date(Date.now() - hours * 3600000).toISOString();
  const launch = item("Studio launch", "folder", "", avery.name, { id: "sample-drive-folder", starred: 1 });
  const clients = item("Client handoffs", "folder", "", jules.name, { id: "sample-drive-handoffs", updatedAt: ago(28) });
  const templates = item("Team templates", "folder", "", avery.name, { id: "sample-drive-templates", updatedAt: ago(70) });
  function textFile(id, name, parent, author, contents, hours, mime = "text/plain") {
    const bytes = new TextEncoder().encode(contents);
    return item(name, "file", parent, author, {
      id, mime, size: bytes.length, content: bytesToString(bytes), updatedAt: ago(hours)
    });
  }
  const checklist = textFile("sample-drive-checklist", "Launch checklist.txt", launch.id, avery.name,
    "Studio launch checklist\n\n• Review the homepage\n• Confirm the project calendar\n• Send the welcome note\n", 1);
  const timeline = textFile("sample-drive-timeline", "Studio launch timeline.csv", "", jules.name,
    "Milestone,Owner,Status\nHomepage review,Avery,In progress\nHandoff,Jules,Scheduled\nLaunch,Avery,Planned\n", 6, "text/csv");
  const notes = textFile("sample-drive-notes", "Weekly planning notes.txt", "", avery.name,
    "Friday planning notes\n\nConfirm the next two deadlines. Review open customer questions. Set aside time for launch-day checks.\n", 31);
  const brief = textFile("sample-drive-brief", "Handoff brief.txt", clients.id, jules.name,
    "Client handoff\n\nInclude the delivery date, approved files, and contact information for follow-up.\n", 32);
  const outline = textFile("sample-drive-outline", "Meeting outline.txt", templates.id, avery.name,
    "Meeting outline\n\n1. What changed\n2. What needs a decision\n3. Owners and due dates\n", 75);
  function received(id, sender, subject, message, hours, attachment = null, read = false) {
    const sentAt = ago(hours);
    return {
      id, threadId: id, senderId: sender.id, sender: sender.name, subject, message, sentAt, isRecipient: 1,
      readAt: read ? sentAt : null, archivedAt: null, recipients: [{ id: app.person.id, name: app.person.name }],
      attachments: attachment ? [{ id: attachment.id, name: attachment.name }] : []
    };
  }
  return {
    items: [launch, clients, templates, checklist, timeline, notes, brief, outline],
    messages: [
      received("sample-drive-planning", avery, "Planning notes for Friday",
        "Here are the notes and decisions from this week. Add anything you’d like to bring up Friday.", 54, notes, true),
      received("sample-drive-handoff", jules, "Client handoff is ready",
        "The handoff brief is in Drive with the delivery details. Please review the contact section.", 26, brief, true),
      received("sample-drive-calendar", jules, "Next week’s calendar",
        "I’ve blocked out time for the launch review. Let me know if you need to shift it.", 4),
      received("sample-drive-message", avery, "Studio launch checklist",
        "I added a launch checklist to Drive. Take a look before the next team meeting.", 1, checklist)
    ]
  };
}

function read(app) {
  try {
    const saved = JSON.parse(localStorage.getItem(storage) ?? "null");
    if (Array.isArray(saved?.items) && Array.isArray(saved.messages)) return { ...saved, drafts: saved.drafts ?? [] };
  } catch {}
  const initial = seed(app);
  initial.drafts = [];
  save(initial);
  return initial;
}

function save(data) {
  try { localStorage.setItem(storage, JSON.stringify(data)); }
  catch { throw new Error("The browser could not save this demo. Free some storage or open a signed-in workspace."); }
}

function branch(items, id) {
  const result = new Set([id]);
  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const row of items) if (result.has(row.parent) && !result.has(row.id)) {
      result.add(row.id);
      expanded = true;
    }
  }
  return result;
}

function nameOf(value) {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name || name === "." || name === ".." || name.length > 140 || /[\x00-\x1f\x7f/\\]/.test(name)) {
    throw new Error("Use a name of up to 140 characters without slashes or control characters.");
  }
  return name;
}

function checkFolder(state, parent) {
  if (parent && !state.items.some(row => row.id === parent && row.kind === "folder" && !row.trashedBy)) {
    throw new Error("Choose an existing folder.");
  }
}

const metadata = ({ content, ...row }) => row;

async function driveDemo(app, url, method, body) {
  const state = read(app);
  const path = url.pathname;
  if (path === "/files" && method === "GET") return { items: state.items.map(metadata), limits };
  if (method === "POST" && (path === "/files" || path === "/files/upload")) {
    const upload = path.endsWith("/upload");
    const input = upload ? Object.fromEntries(url.searchParams) : JSON.parse(body);
    const name = nameOf(input.name);
    const parent = input.parent || "";
    checkFolder(state, parent);
    const size = upload ? body.size : 0;
    if (size > limits.file) throw new Error("This file is too large for the demo.");
    if (state.items.length >= limits.items || state.items.reduce((sum, row) => sum + row.size, 0) + size > limits.total) {
      throw new Error("The demo Drive is full. Remove an item from Trash to make space.");
    }
    const row = item(name, upload ? "file" : "folder", parent, app.person.name, upload ? {
      size, mime: body.type || "application/octet-stream", content: bytesToString(new Uint8Array(await body.arrayBuffer()))
    } : {});
    state.items.push(row);
    save(state);
    return metadata(row);
  }
  if (method === "POST" && path === "/files/bulk") {
    const { ids, action, parent = "" } = JSON.parse(body);
    const picked = new Set(ids);
    const rows = state.items.filter(row => picked.has(row.id) &&
      (action === "restore" ? row.trashedBy === row.id : !row.trashedBy));
    if (!rows.length || rows.length !== picked.size) throw new Error("The selected items changed. Refresh Drive and try again.");
    const changedAt = stamp();
    if (action === "restore") {
      for (const row of state.items) {
        if (!picked.has(row.trashedBy)) continue;
        if (row.id === row.trashedBy && !state.items.some(candidate =>
          candidate.id === row.parent && (!candidate.trashedBy || picked.has(candidate.trashedBy)))) row.parent = "";
        Object.assign(row, { trashedBy: null, updatedAt: changedAt });
      }
    } else {
      const branches = new Map(rows.map(row => [row.id, branch(state.items, row.id)]));
      const roots = rows.filter(row => !rows.some(other => other !== row && branches.get(other.id).has(row.id)));
      if (action === "move") {
        checkFolder(state, parent);
        if (roots.some(row => branches.get(row.id).has(parent))) throw new Error("Choose a folder outside the selected items.");
        for (const row of roots) Object.assign(row, { parent, updatedAt: changedAt });
      } else {
        for (const row of state.items) {
          const root = !row.trashedBy && roots.find(candidate => branches.get(candidate.id).has(row.id));
          if (root) Object.assign(row, { trashedBy: root.id, updatedAt: changedAt });
        }
      }
    }
    save(state);
    return { ok: true };
  }
  const [, , id, action] = path.split("/");
  const current = state.items.find(row => row.id === id);
  if (!current) throw new Error("That Drive item is unavailable.");
  if (method === "GET" && action === "download") {
    if (current.trashedBy || current.kind !== "file") throw new Error("That file is unavailable.");
    return new Response(Uint8Array.from(atob(current.content), character => character.charCodeAt(0)));
  }
  if (method === "PATCH" && action === "star") current.starred = Number(JSON.parse(body).starred === true);
  else if (method === "PATCH" && action === "restore") {
    if (current.trashedBy !== id) throw new Error("That item is unavailable in Trash.");
    for (const row of state.items) if (row.trashedBy === id) row.trashedBy = null;
    if (!state.items.some(row => row.id === current.parent && !row.trashedBy)) current.parent = "";
  } else if (method === "DELETE" && action === "purge") {
    if (current.trashedBy !== id) throw new Error("That item is unavailable in Trash.");
    const remove = branch(state.items, id);
    state.items = state.items.filter(row => !remove.has(row.id));
  } else if (method === "DELETE" && !action) {
    const remove = branch(state.items, id);
    for (const row of state.items) if (remove.has(row.id) && !row.trashedBy) row.trashedBy = id;
  } else if (method === "PATCH" && !action) {
    const input = JSON.parse(body);
    const name = nameOf(input.name);
    checkFolder(state, input.parent);
    if (branch(state.items, id).has(input.parent)) throw new Error("Choose a folder outside this item’s own subfolders.");
    Object.assign(current, { name, parent: input.parent || "", updatedAt: stamp() });
  } else throw new Error("This Drive action is unavailable in the demo.");
  save(state);
  return { ok: true };
}

function mailDemo(app, path, method, body) {
  const state = read(app);
  if (path === "/mail/drafts" && method === "GET") return { drafts: state.drafts.map(draft => ({
    id: draft.id, subject: draft.subject, preview: draft.message.slice(0, 220), updatedAt: draft.updatedAt, revision: draft.revision
  })).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) };
  const draftPath = /^\/mail\/drafts(?:\/([A-Za-z0-9_-]{1,96}))?$/.exec(path);
  if (draftPath) {
    const entry = state.drafts.find(draft => draft.id === draftPath[1]);
    if (method === "GET" && entry) return entry;
    if (draftPath[1] && !entry) throw new Error("This draft is unavailable.");
    const data = JSON.parse(body);
    if (entry && data.revision !== entry.revision) throw new Error("This draft changed. Reopen it to get its latest version.");
    if (method === "DELETE" && entry) {
      state.drafts = state.drafts.filter(draft => draft !== entry);
      save(state);
      return { ok: true };
    }
    if (!data.subject.trim() && !data.message.trim() && !data.recipients.length && !data.attachments.length) {
      throw new Error("Write something or choose a recipient to save this draft.");
    }
    if (!entry && state.drafts.length >= 50) throw new Error("You have 50 drafts. Send or discard one before creating another.");
    const draft = { ...data, id: entry?.id ?? crypto.randomUUID(), revision: (entry?.revision ?? 0) + 1, updatedAt: stamp() };
    if (entry) Object.assign(entry, draft);
    else state.drafts.push(draft);
    save(state);
    return draft;
  }
  if (path === "/mail" && method === "GET") return { messages: state.messages.slice().reverse().map(message => ({
    ...message, preview: message.message.slice(0, 220)
  })) };
  if (path === "/mail" && method === "POST") {
    const input = JSON.parse(body);
    if (input.draftId && !state.drafts.some(draft => draft.id === input.draftId && draft.revision === input.draftRevision)) {
      throw new Error("The draft changed or was already sent. Refresh Mail before sending again.");
    }
    const subject = input.subject.trim();
    const message = input.message.trim();
    const recipients = samplePeople.filter(person => input.recipients.includes(person.id)).map(({ id, name }) => ({ id, name }));
    if (!subject || !message || !recipients.length) throw new Error("Enter a recipient, a subject, and a message.");
    if (state.messages.length >= 100) throw new Error("The demo mailbox holds up to 100 messages.");
    const attachments = state.items.filter(row => input.attachments?.includes(row.id) && !row.trashedBy && row.kind === "file")
      .map(({ id, name }) => ({ id, name }));
    const id = crypto.randomUUID();
    const sentAt = stamp();
    const threadId = state.messages.find(entry => entry.id === input.replyTo)?.threadId ?? id;
    state.messages.push({ id, threadId, senderId: app.person.id, sender: app.person.name, subject, message, recipients, attachments,
      sentAt, isRecipient: 0, readAt: sentAt, archivedAt: null });
    if (input.draftId) state.drafts = state.drafts.filter(draft => draft.id !== input.draftId);
    save(state);
    return { id, threadId, sentAt };
  }
  const entry = state.messages.find(message => path === `/mail/${message.id}`);
  if (!entry) throw new Error("This message is unavailable.");
  if (method === "GET") return { messages: state.messages.filter(message => message.threadId === entry.threadId) };
  if (method === "PATCH") {
    const input = JSON.parse(body);
    if (typeof input.read === "boolean") entry.readAt = input.read ? stamp() : null;
    if (typeof input.archived === "boolean") entry.archivedAt = input.archived ? stamp() : null;
    save(state);
    return { ok: true };
  }
  throw new Error("This Mail action is unavailable in the demo.");
}

export function withDriveDemo(app) {
  if (!app.demo) return app;
  return { ...app,
    members: async () => [{ ...app.person, role: "owner" }, ...samplePeople],
    request: async (path, init = {}) => {
      if (app.controller.signal.aborted) throw new DOMException("Navigation changed", "AbortError");
      const url = new URL(path, location.origin);
      const method = init.method ?? "GET";
      return url.pathname.startsWith("/files") ? await driveDemo(app, url, method, init.body) : mailDemo(app, url.pathname, method, init.body);
    }
  };
}
