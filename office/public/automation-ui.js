export function element(tag, text = "", className = "") {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function action(app, label, callback, className = "") {
  const button = element("button", label, "au-button" + (className ? " " + className : ""));
  button.type = "button";
  button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      await callback(button);
    } catch (error) {
      if (error.name !== "AbortError") app.notice(error.message || "Something went wrong.", true);
    } finally {
      button.disabled = false;
    }
  });
  return button;
}

export function field(label, control, hint = "") {
  const wrapper = element("label", "", "au-field");
  wrapper.append(element("span", label), control);
  if (hint) wrapper.append(element("small", hint));
  return wrapper;
}

export function input(value = "", props = {}) {
  return Object.assign(document.createElement("input"), {type: "text", value, ...props});
}

export function textarea(value = "", maxLength = 1600, rows = 4) {
  return Object.assign(document.createElement("textarea"), {value, maxLength, rows});
}

export function pick(choices, value = "") {
  const control = document.createElement("select");
  for (const [key, label] of choices) control.append(new Option(label, key));
  control.value = value;
  if (control.selectedIndex === -1) control.selectedIndex = 0;
  return control;
}

export function checkbox(checked, text) {
  const label = element("label", "", "au-check");
  const control = input("", {type: "checkbox", checked});
  label.append(control, element("span", text));
  return {label, control};
}

export function templatePicker(app, templates, apply) {
  const details = element("details", "", "au-template-picker");
  const choice = pick(templates.map((template, index) => [index, template.title]), "0");
  const description = element("p", templates[0].description, "au-muted");
  const form = element("div", "", "au-stack");
  choice.addEventListener("change", () => {
    description.textContent = templates[choice.value].description;
  });
  form.append(field("Template", choice), description,
    action(app, "Use template", () => apply(templates[choice.value])));
  details.append(element("summary", "Start from a template"), form);
  return details;
}

export function copyTitle(title) {
  return title.slice(0, 95).trimEnd() + " copy";
}

export function panel(root, title, subheading) {
  const section = element("section", "", "au-shell");
  const header = element("header", "", "au-heading");
  header.append(element("h1", title));
  if (subheading) header.append(element("p", subheading));
  const layout = element("div", "", "au-layout");
  const sidebar = element("aside", "", "au-sidebar");
  sidebar.setAttribute("aria-label", title + " records");
  const body = element("div", "", "au-content");
  layout.append(sidebar, body);
  section.append(header, layout);
  root.replaceChildren(section);
  return {sidebar, body};
}

export function navRow(label, small, isActive, select) {
  const button = element("button", "", "au-row");
  button.type = "button";
  button.setAttribute("aria-pressed", String(isActive));
  button.append(element("strong", label));
  if (small) button.append(element("small", small));
  button.addEventListener("click", select);
  return button;
}

export function tabRow(tabs, current, change) {
  const group = element("div", "", "au-tabs");
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", "Views");
  for (const [key, title] of tabs) {
    const button = element("button", title);
    button.type = "button";
    button.setAttribute("aria-pressed", String(key === current));
    button.addEventListener("click", () => change(key));
    group.append(button);
  }
  return group;
}

export function heading(title, status = "", subheading = "") {
  const header = element("header", "", "au-content-heading");
  const row = element("div", "", "au-heading-row");
  row.append(element("h2", title));
  if (status) {
    const badge = element("span", status, "au-badge au-status");
    badge.dataset.status = status.toLowerCase();
    row.append(badge);
  }
  header.append(row);
  if (subheading) header.append(element("p", subheading));
  return header;
}

export function toolbar(...actions) {
  const bar = element("div", "", "au-toolbar");
  bar.append(...actions);
  return bar;
}

export function empty(title, hint = "") {
  const box = element("div", "", "au-empty");
  box.append(element("h3", title));
  if (hint) box.append(element("p", hint));
  return box;
}

export function updated(list, record) {
  return [record, ...list.filter(item => item.id !== record.id)];
}

export function download(data, type, filename) {
  const url = URL.createObjectURL(new Blob([data], {type}));
  const link = element("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function fileTitle(title) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "workspace";
}

export function dateLabel(value) {
  if (!value) return "";
  const utc = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value) ? value.replace(" ", "T") + "Z" : value;
  const date = new Date(utc);
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, {dateStyle: "medium", timeStyle: "short"}).format(date);
}

export function cancelChanges(discard, message = "Discard unsaved changes?") {
  return !discard || confirm(message);
}

export function isActive(app) {
  return !app.controller?.signal?.aborted;
}

export function post(data) {
  return {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(data)};
}

export async function copyItemLink(app, view, id, fallback) {
  const url = new URL(app.link(view, id), location.href).href;
  try {
    await navigator.clipboard.writeText(url);
    app.notice("Workspace link copied.");
  } catch {
    const control = input(url, {readOnly: true, ariaLabel: "Workspace link"});
    fallback.replaceChildren(field("Copy this link", control));
    control.select();
  }
}
