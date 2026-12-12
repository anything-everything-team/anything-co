import { body, fail, idPattern, json } from "./http.js"

const editorKinds = "kind IN ('docs','sheets','slides')"
const validRevision = revision => Number.isSafeInteger(revision) && revision > 0

export async function handleEditorHistory(request, { env, space, member, path }) {
  const [, id, number] = path.match(/^\/items\/([^/]+)\/revisions(?:\/(\d+))?$/) ?? []
  const revision = Number(number)
  if (!idPattern.test(id ?? "") || (number !== undefined && !validRevision(revision))) fail(404, "Version unavailable.")
  if (space.role === "viewer") fail(403, "Only workspace editors can access file history.")
  const { DB } = env

  if (request.method === "GET") {
    const current = await DB.prepare(`SELECT revision AS rev, title, updated_at AS updatedAt
      FROM office_items WHERE space_id=? AND id=? AND ${editorKinds}`).bind(space.id, id).first()
    if (!current) fail(404, "File unavailable.")
    if (number === undefined) {
      const { results } = await DB.prepare(`SELECT revision AS rev, title, updated_at AS updatedAt
        FROM office_editor_revisions WHERE space_id=? AND item_id=? ORDER BY revision DESC`).bind(space.id, id).all()
      return json({ current, revisions: results })
    }
    const saved = await DB.prepare(`SELECT revision AS rev, title, body, updated_at AS updatedAt
      FROM office_editor_revisions WHERE space_id=? AND item_id=? AND revision=?`).bind(space.id, id, revision).first()
    if (!saved) fail(404, "This version is no longer available.")
    const { body: encoded, ...details } = saved
    return json({ ...details, data: JSON.parse(encoded) })
  }

  if (request.method !== "PUT" || number === undefined) fail(405, "Method unavailable.")
  const { rev } = await body(request, 2000)
  if (!validRevision(rev)) fail(400, "Reload this file before restoring a version.")
  const restored = await DB.prepare(`UPDATE office_items
    SET (title, body)=(SELECT title,body FROM office_editor_revisions WHERE space_id=? AND item_id=? AND revision=?),
      revision=revision+1,updated_at=CURRENT_TIMESTAMP
    WHERE space_id=? AND id=? AND revision=? AND ${editorKinds}
      AND EXISTS(SELECT 1 FROM office_editor_revisions WHERE space_id=? AND item_id=? AND revision=?)
      AND EXISTS(SELECT 1 FROM office_members WHERE space_id=? AND person_id=? AND role IN ('owner','editor'))
    RETURNING id,kind,title,body,revision AS rev,created_at AS createdAt,updated_at AS updatedAt,author_id AS author`)
    .bind(space.id, id, revision, space.id, id, rev, space.id, id, revision, space.id, member.id).first()
  if (!restored) fail(409, "The file, version, or your access changed. Reopen the file and try again.")
  const { body: encoded, ...details } = restored
  return json({ ...details, data: JSON.parse(encoded) })
}
