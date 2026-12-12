export const kinds = {
  text: "Short answer",
  paragraph: "Paragraph",
  number: "Number",
  email: "Email",
  date: "Date",
  select: "Multiple choice",
  checks: "Checkboxes"
};
export const limits = {fields: 24, choices: 20, answer: 1600, responses: 750, workflows: 12};
export const blankField = () => ({id: crypto.randomUUID(), label: "", kind: "text", required: false, choices: []});

function text(value, max, fallback = "") {
  return typeof value === "string" ? value.trim().slice(0, max) : fallback;
}

export function fieldDefinition(field) {
  return {
    id: text(field.id, 60),
    label: text(field.label, 120),
    kind: Object.hasOwn(kinds, field.kind) ? field.kind : "text",
    required: Boolean(field.required),
    choices: Array.isArray(field.choices)
      ? [...new Set(field.choices.map(choice => text(choice, 100)).filter(Boolean))].slice(0, limits.choices)
      : []
  };
}

export function formDefinition(value = {}) {
  return {
    description: text(value.description, 1600),
    status: ["draft", "published", "closed"].includes(value.status) ? value.status : "draft",
    fields: (Array.isArray(value.fields) ? value.fields : [])
      .slice(0, limits.fields)
      .filter(field => field && typeof field === "object")
      .map(fieldDefinition)
  };
}

export function formIssue(form) {
  if (!form.fields.length) return "Add at least one question.";
  const seen = new Set();
  for (const field of form.fields) {
    if (!field.id || seen.has(field.id)) return "Question identifiers are invalid.";
    seen.add(field.id);
    if (!field.label) return "Give every question a label.";
    if (["select", "checks"].includes(field.kind) && field.choices.length < 2) {
      return "Add at least two options to “" + field.label + "”.";
    }
  }
  return "";
}

export function validateResponses(form, input) {
  const answers = [];
  for (const field of form.fields) {
    const raw = Object.hasOwn(input, field.id) ? input[field.id] : undefined;
    if (field.kind === "checks") {
      if (raw !== undefined && (!Array.isArray(raw) || raw.some(value => !field.choices.includes(value)))) {
        return {error: "Choose valid options for “" + field.label + "”."};
      }
      const value = [...new Set(raw ?? [])];
      if (field.required && !value.length) return {error: "Answer “" + field.label + "”."};
      answers.push({id: field.id, label: field.label, kind: field.kind, value});
      continue;
    }
    if (raw !== undefined && typeof raw !== "string") return {error: "Check “" + field.label + "”."};
    const value = (raw ?? "").trim();
    if (field.required && !value) return {error: "Answer “" + field.label + "”."};
    if (value.length > limits.answer) return {error: "Shorten “" + field.label + "” to 1,600 characters."};
    if (value && field.kind === "number" && !Number.isFinite(Number(value))) return {error: "Enter a number for “" + field.label + "”."};
    if (value && field.kind === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return {error: "Enter an email address for “" + field.label + "”."};
    if (value && field.kind === "date" && (!/^\d{4}-\d\d-\d\d$/.test(value) ||
      !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0,10) !== value)) {
      return {error: "Enter a date for “" + field.label + "”."};
    }
    if (value && field.kind === "select" && !field.choices.includes(value)) return {error: "Choose an option for “" + field.label + "”."};
    answers.push({id: field.id, label: field.label, kind: field.kind, value});
  }
  return {answers};
}

export const triggers = {manual: "Run manually", form: "Form submitted"};
export const operators = {equals: "equals", contains: "contains", filled: "is answered"};
export const actions = {task: "Create a task", article: "Create a draft article"};

export function workflowDefinition(value = {}) {
  const trigger = value.trigger ?? {};
  const action = value.action ?? {};
  return {
    enabled: Boolean(value.enabled),
    trigger: {kind: Object.hasOwn(triggers, trigger.kind) ? trigger.kind : "manual", formId: text(trigger.formId, 60)},
    condition: value.condition && Object.hasOwn(operators, value.condition.operator) ? {
      field: text(value.condition.field, 60),
      operator: value.condition.operator,
      value: text(value.condition.value, 160)
    } : null,
    action: {
      kind: Object.hasOwn(actions, action.kind) ? action.kind : "task",
      title: text(action.title, 100),
      description: text(action.description, 1600),
      answerField: text(action.answerField, 60),
      projectId: text(action.projectId, 60),
      priority: ["Low", "Normal", "High", "Urgent"].includes(action.priority) ? action.priority : "Normal"
    }
  };
}

export function ruleMatches(rule, formId, answers) {
  if (!rule.enabled || !rule.action.title || rule.trigger.kind !== "form" || rule.trigger.formId !== formId) return false;
  const condition = rule.condition;
  if (!condition) return true;
  const answer = answers.find(answer => answer.id === condition.field);
  if (!answer) return false;
  const values = (Array.isArray(answer.value) ? answer.value : [answer.value]).map(value => value.toLowerCase());
  const search = condition.value.toLowerCase();
  if (condition.operator === "filled") return values.some(Boolean);
  if (!search) return false;
  return values.some(value => condition.operator === "equals" ? value === search : value.includes(search));
}

export function workflowAction(rule, answers, projects) {
  const extra = answers.find(answer => answer.id === rule.action.answerField)?.value;
  const suffix = Array.isArray(extra) ? extra.join(", ") : extra;
  const title = (rule.action.title + (suffix ? " · " + suffix : "")).slice(0, 120);
  if (rule.action.kind === "task") return {
    kind: "task",
    title,
    data: {
      description: rule.action.description,
      stage: "To do",
      priority: rule.action.priority,
      projectId: projects.has(rule.action.projectId) ? rule.action.projectId : "",
      assigneeId: "",
      dueDate: "",
      checklist: []
    }
  };
  return {
    kind: "article",
    title,
    data: {
      summary: "",
      category: "Workflow drafts",
      tags: [],
      content: rule.action.description,
      status: "draft"
    }
  };
}

export function articleDefinition(value = {}) {
  return {
    summary: text(value.summary, 300),
    category: text(value.category, 75, "General") || "General",
    tags: Array.isArray(value.tags) ? [...new Set(value.tags.map(tag => text(tag, 32)).filter(Boolean))].slice(0, 12) : [],
    content: text(value.content, 36000),
    status: ["published", "draft", "archived"].includes(value.status) ? value.status : "draft"
  };
}

export function csvValue(value) {
  let cell = (Array.isArray(value) ? value.join(" | ") : String(value ?? ""));
  if (/^[\u0000-\u0020]*[=+\-@＝＋－＠]|^[\t\r\n]/u.test(cell)) cell = "'" + cell;
  return '"' + cell.replace(/"/g, '""') + '"';
}
