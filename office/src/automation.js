import {
  formDefinition, formIssue, limits, ruleMatches, validateResponses,
  workflowAction, workflowDefinition
} from "../public/automation-model.js";

const json = (value, status = 200) => Response.json(value, {status, headers: {"Cache-Control": "no-store"}});
const fail = (reason, status) => json({error: reason}, status);
const identifier = /^[A-Za-z0-9-]{15,60}$/;
const roleAllowsWrites = role => role === "owner" || role === "editor";

async function parseBody(request) {
  if (request.headers.get("Content-Type")?.split(";")[0]?.trim() !== "application/json") return null;
  const declared = Number(request.headers.get("Content-Length"));
  if (declared > 52000) return null;
  const chunks = [];
  let consumed = 0;
  for await (const chunk of request.body ?? []) {
    consumed += chunk.length;
    if (consumed > 52000) return null;
    chunks.push(chunk);
  }
  try {
    const body = await new Response(new Blob(chunks)).json();
    return body && typeof body === "object" && !Array.isArray(body) ? body : null;
  } catch {
    return null;
  }
}

async function item(db, spaceId, kind, id) {
  return db.prepare("SELECT id,title,body,revision FROM office_items WHERE space_id=? AND kind=? AND id=?")
    .bind(spaceId, kind, id).first();
}

async function allProjects(db, spaceId) {
  const {results} = await db.prepare("SELECT id FROM office_items WHERE space_id=? AND kind='project'").bind(spaceId).all();
  return new Set(results.map(result => result.id));
}

function outputStatements(db, context, workflow, spec, answers, requestKey, kind, parentResponse, projects) {
  const runId = crypto.randomUUID();
  const itemId = crypto.randomUUID();
  const result = workflowAction(spec, answers, projects);
  const wait = parentResponse ? "AND EXISTS (SELECT 1 FROM office_form_responses WHERE space_id=? AND id=?)" : "";
  const args = parentResponse ? [context.space.id, parentResponse] : [];
  return [
    db.prepare(`INSERT OR IGNORE INTO office_workflow_runs
        (id,space_id,workflow_id,request_key,trigger_kind,created_item_id,created_kind,created_title,started_by)
        SELECT ?,?,?,?,?,?,?,?,?
        WHERE EXISTS (SELECT 1 FROM office_items WHERE id=? AND space_id=? AND kind='workflow' AND revision=?)
          AND EXISTS(SELECT 1 FROM office_members WHERE space_id=? AND person_id=? AND role IN ('owner','editor'))
          AND (SELECT count(*) FROM office_items WHERE space_id=? AND kind=?)<250
          AND (SELECT count(*) FROM office_items WHERE space_id=?)<1800 ${wait}`)
      .bind(runId, context.space.id, workflow.id, requestKey, kind, itemId, result.kind,
        result.title, context.member.id, workflow.id, context.space.id, workflow.revision,
        context.space.id, context.member.id, context.space.id, result.kind, context.space.id, ...args),
    db.prepare(`INSERT INTO office_items (id,space_id,kind,title,body,author_id)
        SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM office_workflow_runs WHERE id=?)`)
      .bind(itemId, context.space.id, result.kind, result.title, JSON.stringify(result.data), context.member.id, runId)
  ];
}

async function submit(request, context, formId) {
  const db = context.env.DB;
  const spaceId = context.space.id;
  const memberId = context.member.id;
  const body = await parseBody(request);
  if (!identifier.test(body?.requestKey ?? "") || !body?.answers || Array.isArray(body.answers) || typeof body.answers !== "object") {
    return fail("Check the submitted answers.", 400);
  }
  const matchingForm = await item(db, spaceId, "form", formId);
  if (!matchingForm) return fail("Form not found.", 404);
  const prior = await db.prepare(`SELECT id FROM office_form_responses
      WHERE space_id=? AND form_id=? AND submitted_by=? AND request_key=?`)
    .bind(spaceId, formId, memberId, body.requestKey).first();
  if (prior) return json({id: prior.id, duplicate: true});

  const form = formDefinition(JSON.parse(matchingForm.body));
  if (form.status !== "published") return fail("This form is closed to new responses.", 409);
  if (body.revision !== matchingForm.revision) return fail("The form changed. Reopen it before submitting.", 409);
  const issue = formIssue(form);
  if (issue) return fail(issue, 409);
  const {answers, error} = validateResponses(form, body.answers);
  if (error) return fail(error, 400);

  const candidates = await db.prepare(`SELECT id,body,revision FROM office_items WHERE space_id=? AND kind='workflow'
      AND json_extract(body, '$.trigger.kind')='form' AND json_extract(body, '$.trigger.formId')=?
      AND json_extract(body, '$.enabled')=1
      ORDER BY created_at,id LIMIT ?`).bind(spaceId, formId, limits.workflows).all();
  const generated = candidates.results
    .map(candidate => ({candidate, spec: workflowDefinition(JSON.parse(candidate.body))}))
    .filter(({spec}) => ruleMatches(spec, formId, answers));
  const projects = generated.length ? await allProjects(db, spaceId) : new Set();
  const responseId = crypto.randomUUID();
  const statements = [
    db.prepare(`INSERT OR IGNORE INTO office_form_responses (id,space_id,form_id,submitted_by,request_key,answers)
      SELECT ?,?,?,?,?,?
      WHERE EXISTS (SELECT 1 FROM office_items WHERE id=? AND space_id=? AND kind='form' AND revision=?)
        AND EXISTS(SELECT 1 FROM office_members WHERE space_id=? AND person_id=? AND role IN ('owner','editor'))
        AND (SELECT count(*) FROM office_form_responses WHERE space_id=? AND form_id=?) < ?`)
      .bind(responseId, spaceId, formId, memberId, body.requestKey, JSON.stringify(answers),
        formId, spaceId, matchingForm.revision, spaceId, memberId, spaceId, formId, limits.responses),
    ...generated.flatMap(({candidate, spec}) =>
      outputStatements(db, context, candidate, spec, answers, responseId, "form", responseId, projects))
  ];
  const results = await db.batch(statements);
  if (!results[0].meta.changes) {
    const repeated = await db.prepare(`SELECT id FROM office_form_responses 
      WHERE space_id=? AND form_id=? AND submitted_by=? AND request_key=?`)
      .bind(spaceId, formId, memberId, body.requestKey).first();
    if (repeated) return json({id: repeated.id, duplicate: true});
    return fail("The form changed or hit its response limit. Reopen it before retrying.", 409);
  }
  return json({id: responseId, workflows: results.slice(1).filter((result, index) => index % 2 === 0 && result.meta.changes).length}, 201);
}

async function manual(request, context, id) {
  const db = context.env.DB;
  const body = await parseBody(request);
  if (!identifier.test(body?.requestKey ?? "")) return fail("This run request is invalid.", 400);
  const current = await item(db, context.space.id, "workflow", id);
  if (!current) return fail("Workflow not found.", 404);
  const spec = workflowDefinition(JSON.parse(current.body));
  if (!spec.enabled || spec.trigger.kind !== "manual" || !spec.action.title) {
    return fail("Run an enabled manual workflow.", 409);
  }
  const requestKey = "manual-" + context.member.id + "-" + body.requestKey;
  const projects = await allProjects(db, context.space.id);
  const results = await db.batch(outputStatements(db, context, current, spec, [], requestKey, "manual", "", projects));
  if (!results[0].meta.changes) {
    const prior = await db.prepare("SELECT id FROM office_workflow_runs WHERE space_id=? AND workflow_id=? AND request_key=?")
      .bind(context.space.id, id, requestKey).first();
    return prior ? json({status: "already-ran"}) : fail("This workflow changed or the workspace reached its record limit.", 409);
  }
  return json({status: "completed"}, 201);
}

export async function handleAutomation(request, context) {
  const db = context.env.DB;
  const method = request.method;
  if (!roleAllowsWrites(context.member.role)) return fail("Editing access is required to open automation data.", 403);

  const endpoint = context.path.match(/^\/automation\/(forms|runs)\/([A-Za-z0-9-]{15,60})\/(submit|responses|run)$/);
  if (endpoint) {
    const [, area, id, action] = endpoint;
    if (area === "forms" && action === "submit" && method === "POST") return submit(request, context, id);
    if (area === "runs" && action === "run" && method === "POST") return manual(request, context, id);
    if (area === "forms" && action === "responses" && method === "GET") {
      if (!await item(db, context.space.id, "form", id)) return fail("Form not found.", 404);
      const before = new URL(request.url).searchParams.get("before");
      if (before && !identifier.test(before)) return fail("Response cursor is unavailable.", 400);
      const cursor = before && await db.prepare(`SELECT submitted_at FROM office_form_responses
          WHERE space_id=? AND form_id=? AND id=?`).bind(context.space.id,id,before).first();
      if (before && !cursor) return fail("Response cursor is unavailable.", 404);
      const pageSize = 60;
      const clause = cursor ? "AND (r.submitted_at < ? OR (r.submitted_at = ? AND r.id < ?))" : "";
      const values = cursor ? [cursor.submitted_at, cursor.submitted_at, before] : [];
      const {results} = await db.prepare(`SELECT r.id,r.answers,r.submitted_by AS submittedBy,r.submitted_at AS submittedAt
        FROM office_form_responses AS r WHERE r.space_id=? AND r.form_id=? ${clause}
        ORDER BY r.submitted_at DESC,r.id DESC LIMIT ?`).bind(context.space.id, id, ...values, pageSize + 1).all();
      const count = !before && await db.prepare("SELECT count(*) AS total FROM office_form_responses WHERE space_id=? AND form_id=?")
        .bind(context.space.id, id).first();
      const page = results.slice(0, pageSize);
      return json({responses: page.map(response => ({...response, answers: JSON.parse(response.answers)})),
        total: before ? null : count.total, next: results.length > pageSize ? page.at(-1).id : null});
    }
  }
  if (context.path === "/automation/runs" && method === "GET") {
    const {results} = await db.prepare(`SELECT r.id,r.workflow_id AS workflowId,w.title AS workflowTitle,
        r.trigger_kind AS triggerKind,r.created_item_id AS itemId,r.created_kind AS kind,r.created_title AS title,
        r.started_by AS startedBy,r.started_at AS startedAt
        FROM office_workflow_runs r JOIN office_items w ON r.workflow_id=w.id AND r.space_id=w.space_id
        WHERE r.space_id=? ORDER BY r.started_at DESC,r.id DESC LIMIT 100`).bind(context.space.id).all();
    return json({runs: results});
  }
  return fail("Automation page not found.", 404);
}
