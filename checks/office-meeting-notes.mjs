import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";

import { handleMeetingNotes } from "../office/src/meeting-notes.js";

const sqlite = new DatabaseSync(":memory:");
sqlite.exec("PRAGMA foreign_keys=ON");
for (const migration of ["0001_workspace.sql", "0003_comms.sql", "0013_meeting_notes.sql"]) {
  const file = new URL(`../office/migrations/${migration}`, import.meta.url);
  sqlite.exec(await readFile(file, "utf8"));
}

const db = {
  prepare(sql) {
    const statement = sqlite.prepare(sql);
    return {
      bind(...params) {
        return {
          async first(column) {
            const record = statement.get(...params) ?? null;
            return column && record ? record[column] : record;
          },
          async run() {
            const result = statement.run(...params);
            return { meta: { changes: Number(result.changes) } };
          },
        };
      },
    };
  },
};

const owner = { id: randomUUID(), role: "owner" };
const editor = { id: randomUUID(), role: "editor" };
const viewer = { id: randomUUID(), role: "viewer" };
const home = randomUUID();
const away = randomUUID();
const meeting = "ca".repeat(12);
const missingMeeting = "ad".repeat(12);
const path = `/comms/meetings/${meeting}/notes`;
for (const person of [owner, editor, viewer]) {
  sqlite.prepare("INSERT INTO office_people (id,subject,name) VALUES(?,?,?)")
    .run(person.id, person.id, person.role);
}
for (const space of [home, away]) {
  sqlite.prepare("INSERT INTO office_spaces(id,name,owner_id) VALUES(?,?,?)").run(space, "QA workspace", owner.id);
  sqlite.prepare("INSERT INTO office_members(space_id,person_id,role) VALUES(?,?,?)")
    .run(space, owner.id, owner.role);
}
for (const person of [editor, viewer]) {
  sqlite.prepare("INSERT INTO office_members(space_id,person_id,role) VALUES(?,?,?)")
    .run(home, person.id, person.role);
}
const createMeeting = space => sqlite.prepare(`INSERT INTO office_comms_meetings
  (space,id,title,starts_at,duration,host,host_name) VALUES(?,?,?,?,?,?,?)`)
  .run(space, meeting, "Planning", Date.now(), 30, owner.id, "Owner");
createMeeting(home);

async function call(member, { space = home, target = path, method = "GET", payload } = {}) {
  const request = new Request("https://office.example" + target, {
    method,
    headers: { Origin: "https://office.example", "Content-Type": "application/json" },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  try {
    const response = await handleMeetingNotes(request, { env: { DB: db }, space: { id: space }, member, path: target });
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    return { status: response.status, data: await response.json() };
  } catch (error) {
    if (Number.isInteger(error.status)) return { status: error.status, data: { error: error.message } };
    throw error;
  }
}

const save = (member, payload, options) => call(member, { method: "PUT", payload, ...options });
const empty = { notes: "", actions: [], revision: 0, updatedAt: null };
assert.deepEqual(await call(viewer), { status: 200, data: empty });
assert.equal((await call(owner, { space: away })).status, 404);
assert.equal((await call(owner, { target: `/comms/meetings/${missingMeeting}/notes` })).status, 404);

const action = { id: randomUUID(), text: "Confirm the room", done: false };
const initial = { notes: "Discuss the new layout.\nPrepare a draft.", actions: [action], revision: 0 };
assert.equal((await save(viewer, initial)).status, 403);
assert.equal((await save(editor, { ...initial, revision: 1 })).status, 409);
assert.deepEqual((await call(viewer)).data, empty);

const [firstTab, secondTab] = await Promise.all([
  save(editor, initial),
  save(owner, { ...initial, notes: "Another draft" }),
]);
assert.deepEqual([firstTab.status, secondTab.status].sort(), [200, 409]);
const winner = firstTab.status === 200 ? firstTab.data : secondTab.data;
assert.equal(winner.revision, 1);
assert(Number.isInteger(winner.updatedAt) && winner.updatedAt > 0);
assert.deepEqual((await call(viewer)).data, winner);

const completed = { ...initial, actions: [{ ...action, done: true }], revision: 1 };
assert.equal((await save(editor, { ...completed, revision: 0 })).status, 409);
assert.equal((await save(editor, { ...completed, actions: [action, action] })).status, 400);
assert.equal((await save(editor, { ...completed, actions: [{ ...action, id: [action.id] }] })).status, 400);
assert.equal((await save(editor, { ...completed, actions: [{ ...action, done: "true" }] })).status, 400);
assert.equal((await save(editor, { ...completed, notes: "x".repeat(20_000) })).status, 400);

const saved = await save(editor, completed);
assert.equal(saved.status, 200);
assert.equal(saved.data.revision, 2);
assert.deepEqual(saved.data.actions, completed.actions);
assert.equal((await save(owner, completed, { space: away })).status, 404);
createMeeting(away);
assert.deepEqual((await call(owner, { space: away })).data, empty);
assert.equal((await call(editor, { space: away })).status, 404);
assert.equal((await save(owner, { ...initial, notes: "Other workspace notes" }, { space: away })).status, 200);
assert.deepEqual((await call(owner)).data, saved.data);

sqlite.prepare("UPDATE office_members SET role='viewer' WHERE space_id=? AND person_id=?").run(home, editor.id);
assert.equal((await save(editor, { ...completed, revision: 2 })).status, 403);
sqlite.prepare("DELETE FROM office_members WHERE space_id=? AND person_id=?").run(home, editor.id);
assert.equal((await call(editor)).status, 404);
assert.equal((await save(editor, { ...completed, revision: 2 })).status, 404);

sqlite.prepare("UPDATE office_comms_meetings SET ended=1 WHERE space=? AND id=?").run(home, meeting);
assert.equal((await call(owner)).data.revision, 2);
assert.equal((await save(owner, { ...completed, revision: 2, notes: "Recorded after the call" })).status, 200);

sqlite.prepare("DELETE FROM office_comms_meetings WHERE space=? AND id=?").run(home, meeting);
assert.equal((await call(owner)).status, 404);
createMeeting(home);
assert.deepEqual((await call(owner)).data, empty);
assert.equal((await call(owner, { space: away })).data.notes, "Other workspace notes");
sqlite.close();

console.log("Meeting notes checks passed for viewer access, concurrent saves, validation, workspace isolation, role changes, and meeting deletion.");
