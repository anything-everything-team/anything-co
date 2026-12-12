import {automationRequest} from "./automation-demo.js";
import {actions, formDefinition, operators, triggers, workflowDefinition} from "./automation-model.js";
import {workflowTemplates} from "./automation-templates.js";
import {
  action, cancelChanges, checkbox, copyItemLink, copyTitle, dateLabel, element, empty, field, heading,
  input, isActive, navRow, panel, pick, post, tabRow, templatePicker, textarea, toolbar, updated
} from "./automation-ui.js";

export async function mountWorkflows(root, app) {
  const {sidebar, body} = panel(root, "Workflows", app.demo ? "Try rules that create demo tasks and drafts in this browser." :
    "Turn a form submission or a manual run into a task or a draft knowledge article.");
  let [workflows, forms, projects] = await Promise.all([app.list("workflow"), app.list("form"), app.list("project")]);
  if (!isActive(app)) return;
  let selectedId = workflows.find(workflow => workflow.id === app.detail)?.id ?? workflows[0]?.id;
  let draft = null;
  let dirty = false;
  let tab = "builder";
  let viewVersion = 0;
  const manualKeys = new Map();
  let newDraft = false;

  function startWorkflow(title = "", data = {}) {
    if (!cancelChanges(dirty)) return;
    draft = {title, ...workflowDefinition(data)};
    selectedId = undefined;
    newDraft = true;
    dirty = false;
    tab = "builder";
    render();
    body.querySelector('input[type="text"]')?.focus();
  }

  async function duplicate(record) {
    if (!cancelChanges(dirty)) return;
    const copy = await app.create("workflow", copyTitle(record.title), workflowDefinition({...record.data, enabled: false}));
    if (!isActive(app)) return;
    workflows = updated(workflows, copy);
    selectedId = copy.id;
    draft = null;
    dirty = false;
    app.notice("Workflow duplicated and paused.");
    render();
  }

  function render() {
    const generation = ++viewVersion;
    const record = workflows.find(workflow => workflow.id === selectedId);
    sidebar.replaceChildren(element("h2", "Workspace workflows"));
    if (app.canEdit) sidebar.append(
      action(app, "New workflow", () => startWorkflow(), "primary"),
      templatePicker(app, workflowTemplates, template => startWorkflow(template.title, template.data))
    );
    const search = input("", {type: "search", placeholder: "Find a workflow", ariaLabel: "Find a workflow"});
    const list = element("div", "", "au-list");
    function showList() {
      const query = search.value.trim().toLowerCase();
      const shown = workflows.filter(workflow => workflow.title.toLowerCase().includes(query));
      list.replaceChildren(...shown.map(workflow => navRow(workflow.title,
        workflowDefinition(workflow.data).enabled ? "Enabled" : "Paused", workflow.id === selectedId, () => {
          if (selectedId === workflow.id || !cancelChanges(dirty)) return;
          selectedId = workflow.id;
          dirty = false;
          draft = null;
          newDraft = false;
          tab = "builder";
          render();
        })));
      if (!shown.length) list.append(element("p", "No matching workflows.", "au-muted"));
    }
    search.addEventListener("input", showList);
    sidebar.append(search, list);
    showList();

    body.replaceChildren();
    const tabs = app.canEdit ? tabRow([["builder", "Builder"], ["runs", "Run history"]], tab, value => {
      if (value === tab || !cancelChanges(dirty)) return;
      tab = value;
      if (dirty) draft = null;
      dirty = false;
      render();
    }) : null;
    if (tab === "runs") {
      body.append(heading("Run history", "", "The latest 100 successful runs."), tabs);
      void showRuns(generation);
      return;
    }
    if (!record && !newDraft) {
      if (tabs) body.append(tabs);
      body.append(empty("No workflow selected", app.canEdit ? "Start with a trigger and decide what it should create." : "Choose a workflow to view it."));
      return;
    }
    const spec = record && workflowDefinition(record.data);
    body.append(heading(record?.title ?? (draft?.title || "New workflow"), record ? (spec.enabled ? "Enabled" : "Paused") : "Unsaved"));
    if (record && app.link && !app.demo) {
      const copy = element("div");
      body.append(toolbar(action(app, "Copy workspace link", () => copyItemLink(app, "workflows", record.id, copy))), copy);
    }
    if (tabs) body.append(tabs);
    if (!app.canEdit) {
      const source = forms.find(form => form.id === spec.trigger.formId);
      const card = element("div", "", "au-card");
      card.append(element("h3", "Trigger"), element("p", triggers[spec.trigger.kind] + (source ? " · " + source.title : "")),
        element("h3", "Action"), element("p", actions[spec.action.kind]), element("p", spec.action.title, "au-muted"));
      body.append(card);
      return;
    }
    builder(record, spec);
  }

  function builder(record, spec) {
    draft ??= {title: record?.title ?? "", ...structuredClone(spec ?? workflowDefinition({}))};
    const stack = element("div", "", "au-stack");
    const title = input(draft.title, {maxLength: 100});
    const enabled = checkbox(draft.enabled, "Enable this workflow");
    title.addEventListener("input", () => { draft.title = title.value; dirty = true; });
    enabled.control.addEventListener("change", () => { draft.enabled = enabled.control.checked; dirty = true; });
    const step = element("section", "", "au-card au-flow-step");
    function drawStep() {
      step.replaceChildren(element("h3", "Trigger"));
      const trigger = pick(Object.entries(triggers), draft.trigger.kind);
      step.append(field("When", trigger));
      trigger.addEventListener("change", () => {
        draft.trigger.kind = trigger.value;
        if (trigger.value === "manual") {
          draft.condition = null;
          draft.action.answerField = "";
        }
        dirty = true;
        drawStep();
        drawAction();
      });
      if (draft.trigger.kind !== "form") return;
      const formChoice = pick([["", "Choose a form"], ...forms.map(item => [item.id, item.title])], draft.trigger.formId);
      formChoice.addEventListener("change", () => {
        draft.trigger.formId = formChoice.value;
        draft.condition = null;
        draft.action.answerField = "";
        dirty = true;
        drawStep();
        drawAction();
      });
      step.append(field("Workspace form", formChoice, "Only published forms accept responses and run workflows."));
      const matching = forms.find(item => item.id === draft.trigger.formId);
      if (!matching) return;
      const available = formDefinition(matching.data).fields.filter(question => question.id && question.label);
      if (!available.length) return;
      const gate = pick([["", "Every response"], ...available.map(question => [question.id, question.label])], draft.condition?.field ?? "");
      gate.addEventListener("change", () => {
        draft.condition = gate.value ? {field: gate.value, operator: "equals", value: ""} : null;
        dirty = true;
        drawStep();
      });
      step.append(field("Only continue when", gate));
      if (!gate.value) return;
      const operator = pick(Object.entries(operators), draft.condition.operator);
      operator.addEventListener("change", () => {
        draft.condition.operator = operator.value;
        dirty = true;
        drawStep();
      });
      step.append(field("Answer condition", operator));
      if (operator.value !== "filled") {
        const value = input(draft.condition.value, {maxLength: 160, placeholder: "Example: Needs follow-up"});
        value.addEventListener("input", () => { draft.condition.value = value.value; dirty = true; });
        step.append(field("Match value", value, "Capitalization is ignored."));
      }
    }
    const outcome = element("section", "", "au-card au-flow-step");
    function drawAction() {
      outcome.replaceChildren(element("h3", "Action"));
      const kind = pick(Object.entries(actions), draft.action.kind);
      const outputTitle = input(draft.action.title, {maxLength: 100, placeholder: "Follow up on request"});
      const description = textarea(draft.action.description, 1600, 4);
      kind.addEventListener("change", () => { draft.action.kind = kind.value; dirty = true; drawAction(); });
      outputTitle.addEventListener("input", () => { draft.action.title = outputTitle.value; dirty = true; });
      description.addEventListener("input", () => { draft.action.description = description.value; dirty = true; });
      outcome.append(field("Do this", kind), field("Created item title", outputTitle), field("Description or draft text", description));
      if (draft.trigger.kind === "form") {
        const source = forms.find(item => item.id === draft.trigger.formId);
        const questions = source ? formDefinition(source.data).fields.filter(question => question.id && question.label) : [];
        if (questions.length) {
          const answer = pick([["", "Do not include an answer"], ...questions.map(question => [question.id, question.label])], draft.action.answerField);
          answer.addEventListener("change", () => { draft.action.answerField = answer.value; dirty = true; });
          outcome.append(field("Append answer to title", answer, "The chosen answer will appear on the created item where workspace members can read it."));
        }
      }
      if (kind.value === "task") {
        const priority = pick(["Low", "Normal", "High", "Urgent"].map(value => [value, value]), draft.action.priority);
        const project = pick([["", "No project"], ...projects.map(item => [item.id, item.title])], draft.action.projectId);
        priority.addEventListener("change", () => { draft.action.priority = priority.value; dirty = true; });
        project.addEventListener("change", () => { draft.action.projectId = project.value; dirty = true; });
        const row = element("div", "", "au-two");
        row.append(field("Task priority", priority), field("Project", project));
        outcome.append(row);
      }
    }
    drawStep();
    drawAction();
    const controls = toolbar(action(app, "Save workflow", async () => {
      const name = draft.title.trim();
      const data = workflowDefinition(draft);
      if (!name || !data.action.title) throw new Error("Add a workflow name and a title for the item it creates.");
      if (data.trigger.kind === "form") {
        const source = forms.find(item => item.id === data.trigger.formId);
        if (!source) throw new Error("Choose a workspace form.");
        const fields = formDefinition(source.data).fields;
        if (data.condition && (!fields.some(field => field.id === data.condition.field) ||
          (data.condition.operator !== "filled" && !data.condition.value))) throw new Error("Complete the answer condition.");
      }
      const saved = record ? await app.update(record, name, data) : await app.create("workflow", name, data);
      if (!isActive(app)) return;
      workflows = updated(workflows, saved);
      selectedId = saved.id;
      draft = null;
      dirty = false;
      newDraft = false;
      app.notice(data.enabled ? "Workflow enabled and saved." : "Workflow saved as paused.");
      render();
    }, "primary"));
    if (record && spec?.enabled && spec.trigger.kind === "manual") {
      controls.append(action(app, "Run now", async () => {
        if (dirty) throw new Error("Save your changes before running this workflow.");
        const requestKey = manualKeys.get(record.id) ?? crypto.randomUUID();
        manualKeys.set(record.id, requestKey);
        await automationRequest(app, "/automation/runs/" + record.id + "/run", post({requestKey}));
        if (!isActive(app)) return;
        manualKeys.delete(record.id);
        app.notice("Workflow ran. See Run history for the result.");
      }));
    }
    if (record) controls.append(action(app, "Duplicate workflow", () => duplicate(record)), action(app, "Delete workflow", async () => {
      if (!confirm("Delete this workflow and its run history?")) return;
      await app.remove(record);
      if (!isActive(app)) return;
      workflows = workflows.filter(item => item.id !== record.id);
      selectedId = workflows[0]?.id;
      newDraft = false;
      dirty = false;
      draft = null;
      app.notice("Workflow deleted.");
      render();
    }, "muted"));
    stack.append(field("Workflow name", title), enabled.label, step, outcome, controls);
    body.append(stack);
  }

  async function showRuns(generation) {
    const loading = element("p", "Loading run history…", "au-muted");
    body.append(loading);
    try {
      const {runs} = await automationRequest(app, "/automation/runs");
      if (!isActive(app) || generation !== viewVersion) return;
      loading.remove();
      body.append(toolbar(action(app, "Refresh", render)));
      if (!runs.length) {
        body.append(empty("No runs yet", "Run a manual workflow or submit a matching response to a connected form."));
        return;
      }
      const list = element("div", "", "au-stack");
      for (const run of runs) {
        const card = element("article", "", "au-card");
        const view = run.kind === "task" ? "tasks" : "knowledge";
        const label = (run.kind === "task" ? "Task: " : "Draft article: ") + run.title;
        const result = app.link ? Object.assign(element("a", label), {href: app.link(view, run.itemId)}) : element("p", label);
        card.append(element("h4", run.workflowTitle), result,
          element("p", (run.triggerKind === "form" ? "Form submission" : "Manual run") + " · " + dateLabel(run.startedAt), "au-muted"));
        list.append(card);
      }
      body.append(list);
    } catch (error) {
      if (isActive(app) && generation === viewVersion) loading.textContent = error.message;
    }
  }

  render();
}
