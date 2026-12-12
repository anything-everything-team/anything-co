import {formDefinition, formIssue, limits, ruleMatches, validateResponses, workflowAction, workflowDefinition} from "./automation-model.js";

const key = "ac.office.demo.automation.v1";

function state() {
  try {
    const loaded = JSON.parse(localStorage.getItem(key) ?? "null");
    if (loaded && Array.isArray(loaded.responses) && Array.isArray(loaded.runs)) return loaded;
  } catch {}
  return {responses: [], runs: []};
}

function save(store) {
  try { localStorage.setItem(key, JSON.stringify(store)); }
  catch { throw new Error("There is not enough browser storage to finish this demo request."); }
}

async function run(app, store, rule, spec, requestKey, kind, answers, projects) {
  if (store.runs.some(item => item.workflowId === rule.id && item.requestKey === requestKey)) return false;
  const action = workflowAction(spec, answers, projects);
  const created = await app.create(action.kind, action.title, action.data);
  store.runs.unshift({
    id: crypto.randomUUID(),
    workflowId: rule.id,
    requestKey,
    workflowTitle: rule.title,
    triggerKind: kind,
    kind: action.kind,
    itemId: created.id,
    title: created.title,
    startedAt: new Date().toISOString()
  });
  save(store);
  return true;
}

async function demo(app, suffix, init) {
  const url = new URL(suffix, location.origin);
  const store = state();
  const path = url.pathname;
  if (path === "/automation/runs") {
    const current = new Set((await app.list("workflow")).map(item => item.id));
    return {runs: store.runs.filter(run => current.has(run.workflowId)).slice(0, 100)};
  }
  const match = path.match(/^\/automation\/(forms|runs)\/([a-f0-9-]{36})\/(submit|responses|run)$/);
  if (!match) throw new Error("This demo action is unavailable.");
  const [, area, id, action] = match;
  if (area === "forms") {
    const record = (await app.list("form")).find(item => item.id === id);
    if (!record) throw new Error("Form not found.");
    const all = store.responses.filter(response => response.formId === id);
    if (action === "responses") {
      const before = url.searchParams.get("before");
      const start = before ? all.findIndex(row => row.id === before) + 1 : 0;
      if (before && !start) throw new Error("Response cursor is unavailable.");
      const responses = all.slice(start, start + 60);
      return {responses, total: all.length, next: start + 60 < all.length ? responses.at(-1).id : null};
    }
    const body = JSON.parse(init.body);
    const prior = all.find(row => row.requestKey === body.requestKey);
    if (prior) return {id: prior.id, duplicate: true};
    const definition = formDefinition(record.data);
    const issue = formIssue(definition);
    if (definition.status !== "published" || record.rev !== body.revision || issue) {
      throw new Error(issue || "The form changed or is closed. Reopen it before submitting.");
    }
    if (all.length >= limits.responses) throw new Error("This form has reached its response limit.");
    const {answers, error} = validateResponses(definition, body.answers);
    if (error) throw new Error(error);
    const response = {id: crypto.randomUUID(), formId: id, requestKey: body.requestKey,
      submittedBy: app.person.id, submittedAt: new Date().toISOString(), answers};
    store.responses.unshift(response);
    save(store);
    let workflows = 0;
    const rules = (await app.list("workflow")).slice().reverse();
    const projects = new Set((await app.list("project")).map(item => item.id));
    for (const rule of rules) {
      const spec = workflowDefinition(rule.data);
      if (ruleMatches(spec, id, answers) && await run(app, store, rule, spec, response.id, "form", answers, projects)) workflows++;
      if (workflows >= limits.workflows) break;
    }
    return {id: response.id, workflows};
  }
  const rule = (await app.list("workflow")).find(item => item.id === id);
  if (!rule) throw new Error("Workflow not found.");
  const spec = workflowDefinition(rule.data);
  if (spec.trigger.kind !== "manual" || !spec.enabled || !spec.action.title) throw new Error("Run an enabled manual workflow.");
  const body = JSON.parse(init.body);
  const projects = new Set((await app.list("project")).map(item => item.id));
  const created = await run(app, store, rule, spec, "manual-" + body.requestKey, "manual", [], projects);
  return {status: created ? "completed" : "already-ran"};
}

export function automationRequest(app, suffix, init = {}) {
  if (!app.demo) return app.request(suffix, init);
  return demo(app, suffix, init);
}
