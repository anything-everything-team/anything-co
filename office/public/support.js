import { action, dialog, field, input, make, select, textarea } from "./team-ui.js";
import { demoService } from "./support-demo.js";

const statusNames = { open: "Open", "in-progress": "In progress", waiting: "Waiting", resolved: "Resolved" };
const priorityNames = { low: "Low", normal: "Normal", high: "High", urgent: "Urgent" };
const dateLabel = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const dateText = value => dateLabel.format(new Date(value));
const code = id => "#" + id.slice(0, 8).toUpperCase();
const node = (tag, text, className) => make(tag, { text, class: className });
const settings = "/support/intake";
const asJSON = (method, data) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });

function personMark(name) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join("");
  return make("span", { class: "support-avatar", text: initials.toUpperCase() || "?", "aria-hidden": "true" });
}

function timestamp(value) {
  return make("time", { dateTime: new Date(value).toISOString(), class: "muted", text: dateText(value) });
}

function liveService(app) {
  const path = id => "/support/" + encodeURIComponent(id);
  return {
    list: () => app.request("/support"),
    members: () => app.members(),
    create: data => app.request("/support", asJSON("POST", data)),
    details: id => app.request(path(id)),
    reply: (id, message) => app.request(path(id) + "/replies", asJSON("POST", { message })),
    update: (id, data) => app.request(path(id), asJSON("PATCH", data)),
    remove: (id, revision) => app.request(path(id), asJSON("DELETE", { revision }))
  };
}

function button(label, onclick, className = "secondary") {
  return make("button", { type: "button", class: className, text: label, onclick });
}

function badge(value, names) {
  return node("span", names[value], "support-badge support-" + value);
}

function formError() {
  return make("p", { role: "alert", class: "support-error", hidden: true });
}

async function submit(button, error, task) {
  if (button.disabled) return;
  button.disabled = true;
  error.hidden = true;
  try {
    await task();
  } catch (problem) {
    if (problem.name === "AbortError") return;
    error.textContent = problem.message;
    error.hidden = false;
  } finally {
    button.disabled = false;
  }
}

function newTicket(root, app, service) {
  const subject = input("", { maxLength: 160, required: true, autofocus: true });
  const description = textarea("", { maxLength: 4000, required: true, rows: 6 });
  const priority = select(Object.entries(priorityNames), "normal");
  const fields = [field("Subject", subject), field("What do you need help with?", description)];
  if (app.canEdit) fields.push(field("Priority", priority));
  dialog(root, app, "New support ticket", fields, {
    submitLabel: "Create ticket",
    submit: async () => {
      const data = await service.create({ subject: subject.value.trim(), description: description.value.trim(), priority: priority.value });
      app.notice("Support ticket created.");
      app.navigate("support", data.id);
    }
  });
}

async function publicForm(root, app) {
  if (app.demo) {
    dialog(root, app, "Public support form", [node("p", "Workspace owners can create a public support link after signing in.")]);
    return;
  }
  const setup = await app.request(settings);
  if (app.controller.signal.aborted) return;
  const status = node("p", "", "muted");
  const linkField = input("", { readOnly: true });
  const copy = button("Copy link", async () => {
    try {
      await navigator.clipboard.writeText(linkField.value);
      app.notice("Support form link copied.");
    } catch {
      linkField.focus();
      linkField.select();
    }
  });
  const linkBox = make("div", { class: "support-link-box", hidden: true }, field("Support form link", linkField), copy);
  const error = formError();
  const update = (expiresAt, link) => {
    status.textContent = expiresAt ? `Active until ${dateText(expiresAt)}.` : "The public form is off.";
    revoke.hidden = !expiresAt;
    create.textContent = expiresAt ? "Replace link" : "Create link";
    linkBox.hidden = !link;
    linkField.value = link ?? "";
  };
  const create = button("Create link", () => submit(create, error, async () => {
    revoke.disabled = true;
    try {
      const { token, expiresAt } = await app.request(settings, { method: "POST" });
      update(expiresAt, new URL("/support-intake#" + token, location.origin).href);
      app.notice("Public support link ready.");
      linkField.focus();
      linkField.select();
    } finally {
      revoke.disabled = false;
    }
  }), "primary");
  const revoke = button("Turn off link", () => submit(revoke, error, async () => {
    create.disabled = true;
    try {
      await app.request(settings, { method: "DELETE" });
      update(null);
      app.notice("Public support form turned off.");
    } finally {
      create.disabled = false;
    }
  }), "secondary danger");
  update(setup.expiresAt);
  dialog(root, app, "Public support form", [node("p", "Anyone with the link can submit a ticket. Public links expire after 30 days. Save the link when you create it. Replacing it turns off the previous link."),
    status, linkBox, error, make("div", { class: "row" }, create, revoke)]);
}

function queue(root, app, service, tickets, roster) {
  const filters = make("div", { class: "support-filters" });
  const results = make("ul", { class: "support-results" });
  const count = make("p", { class: "muted support-result-count", role: "status" });
  const metrics = make("div", { class: "support-metrics", role: "group", "aria-label": "Filter by ticket status" });
  const listHeading = make("div", { class: "support-queue-columns", "aria-hidden": "true" }, node("span", "Ticket"),
    node("span", "Status"), node("span", "Priority"), node("span", "Updated"));
  const statusOptions = ["", ...Object.keys(statusNames)];
  const byPriority = select([["", "All priorities"], ...Object.entries(priorityNames)]);
  const byAssignee = select([["", "Everyone"], ["unassigned", "Unassigned"], ...roster.map(person => [person.id, person.name])]);
  const search = input("", { type: "search", maxLength: 160, placeholder: "Subject, requester, or reference" });
  const assignees = new Map(roster.map(person => [person.id, person.name]));
  const statusButtons = [];
  let byStatus = "";

  function render() {
    const term = search.value.toLowerCase().trim().replace(/^#/, "");
    const visible = tickets.filter(ticket => (!byStatus || ticket.status === byStatus) &&
      (!byPriority.value || ticket.priority === byPriority.value) &&
      (!app.canEdit || !byAssignee.value || (ticket.assigneeId ?? "unassigned") === byAssignee.value) &&
      (!term || [ticket.subject, ticket.requesterName, code(ticket.id)].some(value => value.toLowerCase().includes(term))));
    count.textContent = `${visible.length} ${visible.length === 1 ? "ticket" : "tickets"}`;
    statusButtons.forEach((control, index) => control.setAttribute("aria-pressed", String(statusOptions[index] === byStatus)));
    listHeading.hidden = !visible.length;
    results.replaceChildren(...visible.map(ticket => {
      const assignee = ticket.assigneeId ? assignees.get(ticket.assigneeId) ?? "Assigned" : "Unassigned";
      const byline = [code(ticket.id), ticket.requesterName];
      if (app.canEdit) byline.push(assignee);
      return make("li", { class: "support-ticket-row" }, make("a", { href: app.link("support", ticket.id),
        class: "support-ticket-link", "aria-label": ticket.subject },
        make("div", { class: "support-ticket-title" }, node("strong", ticket.subject), node("span", byline.join(" · "), "muted")),
        make("span", { class: "support-ticket-status" }, badge(ticket.status, statusNames)),
        make("span", { class: "support-ticket-priority" }, badge(ticket.priority, priorityNames)), timestamp(ticket.updatedAt)));
    }));
    if (!visible.length) results.append(make("li", { class: "support-empty" },
      node("strong", tickets.length ? "No matching tickets" : "No support tickets yet"),
      node("p", tickets.length ? "Change your filters or try a different search." : "Use New ticket to send a request.", "muted")));
  }

  for (const key of statusOptions) {
    const total = key ? tickets.filter(ticket => ticket.status === key).length : tickets.length;
    const control = button("", () => { byStatus = key; render(); }, "support-stat");
    control.append(make("span", { class: "support-stat-label" },
      node("i", "", `support-status-dot support-dot-${key || "all"}`), node("span", statusNames[key] ?? "All tickets")),
      node("strong", String(total)));
    statusButtons.push(control);
    metrics.append(control);
  }
  search.oninput = byPriority.onchange = byAssignee.onchange = render;
  filters.append(field("Search tickets", search), field("Priority", byPriority));
  if (app.canEdit) filters.append(field("Assignee", byAssignee));
  const start = make("header", { class: "view-heading support-page-heading" }, make("div", {}, node("h1", "Support desk"),
    node("p", app.canEdit ? "Assign requests, track progress, and keep the replies together." : "Send a request to the support team and follow your tickets.")));
  const tools = make("div", { class: "row" }, button("New ticket", () => newTicket(root, app, service), "primary"));
  if (app.role === "owner") tools.append(button("Public form", async event => {
    const control = event.currentTarget;
    control.disabled = true;
    try { await publicForm(root, app); }
    catch (error) { app.notice(error.message, true); }
    finally { control.disabled = false; }
  }));
  start.append(tools);
  render();
  root.replaceChildren(start, metrics, make("section", { class: "panel support-queue", "aria-label": "Tickets" },
    make("div", { class: "support-queue-tools" }, filters, count), listHeading, results));
}

function timelineEntry(event) {
  const actionLabels = { status: "changed the status to", priority: "changed the priority to", assignee: "assigned the ticket to" };
  const values = { status: statusNames, priority: priorityNames };
  const value = values[event.kind]?.[event.content] ?? event.content;
  const description = event.kind === "reply" ? event.author : `${event.author} ${actionLabels[event.kind]} ${value}`;
  if (event.kind === "reply") return make("li", { class: "support-reply" }, personMark(event.author),
    make("div", {}, make("div", { class: "row between" }, node("strong", description), timestamp(event.createdAt)),
      node("p", event.content, "support-message")));
  return make("li", { class: "support-event" }, make("div", { class: "row between" },
    node("span", description), timestamp(event.createdAt)));
}

function ticketManagement(root, app, service, ticket, roster, refresh) {
  const initialAssignee = roster.some(person => person.id === ticket.assigneeId) ? ticket.assigneeId : "";
  const status = select(Object.entries(statusNames), ticket.status);
  const priority = select(Object.entries(priorityNames), ticket.priority);
  const assignee = select([["", "Unassigned"], ...roster.map(person => [person.id, person.name])], initialAssignee);
  const save = make("button", { type: "submit", class: "primary", text: "Save changes" });
  const error = formError();
  const form = make("form", { class: "support-form" }, field("Status", status), field("Priority", priority),
    field("Assign to", assignee), error, make("div", {}, save));
  form.onsubmit = event => {
    event.preventDefault();
    void submit(save, error, async () => {
      await service.update(ticket.id, { status: status.value, priority: priority.value, assigneeId: assignee.value || null, revision: ticket.revision });
      await refresh();
      app.notice("Ticket updated.");
    });
  };
  const panel = make("section", { class: "panel support-management" }, node("h2", "Ticket details"), form);
  if (ticket.status === "resolved" && app.role === "owner") {
    panel.append(action("Delete resolved ticket", () => dialog(root, app, "Delete this ticket?", [
      node("p", "This permanently deletes the ticket and its conversation.")
    ], { submitLabel: "Delete ticket", submit: async () => {
      await service.remove(ticket.id, ticket.revision);
      app.notice("Ticket deleted.");
      app.navigate("support");
    } }), "", "danger"));
  }
  return panel;
}

function ticketPage(root, app, service, { ticket, timeline }, roster, refresh) {
  const heading = make("header", { class: "view-heading support-page-heading" }, make("div", {},
    make("a", { href: app.link("support"), class: "support-back" }, make("span", { text: "←", "aria-hidden": "true" }), "Support desk"),
    node("h1", ticket.subject), node("p", `${code(ticket.id)} · ${ticket.requesterId ? "Workspace request" : "Public form"}`)),
    make("div", { class: "row" }, badge(ticket.status, statusNames), badge(ticket.priority, priorityNames)));
  const description = make("section", { class: "panel support-conversation" }, node("h2", "Conversation"),
    make("div", { class: "support-reply support-initial-message" }, personMark(ticket.requesterName),
      make("div", {}, make("div", { class: "row between" }, node("strong", ticket.requesterName), timestamp(ticket.createdAt)),
        ticket.requesterEmail ? node("p", ticket.requesterEmail, "muted") : null,
        node("p", ticket.description, "support-message"))),
    make("ol", { class: "support-timeline" }, ...timeline.map(timelineEntry)));
  if (ticket.status !== "resolved") {
    const message = textarea("", { required: true, maxLength: 3000, rows: 4 });
    const send = make("button", { type: "submit", class: "primary", text: "Post reply" });
    const error = formError();
    const notice = ticket.requesterId ? null : node("p", "Replies are visible inside this workspace. Use the contact email if you need to reach the requester.", "muted");
    const form = make("form", { class: "support-form support-reply-form" }, field("Reply", message), notice, error, make("div", {}, send));
    form.onsubmit = event => {
      event.preventDefault();
      void submit(send, error, async () => {
        await service.reply(ticket.id, message.value.trim());
        await refresh();
        app.notice("Reply posted.");
      });
    };
    description.append(form);
  } else description.append(node("p", "This ticket is resolved.", "support-resolved-note muted"));
  root.replaceChildren(heading, make("div", { class: "support-detail" }, description,
    app.canEdit ? ticketManagement(root, app, service, ticket, roster, refresh) : null));
}

export async function mountSupport(root, app) {
  const service = app.demo ? demoService(app) : liveService(app);
  const staffRoster = async () => app.canEdit ? (await service.members()).filter(person => person.role !== "viewer") : [];
  const refresh = async () => {
    if (app.detail) {
      const [detail, roster] = await Promise.all([service.details(app.detail), staffRoster()]);
      if (!app.controller.signal.aborted) ticketPage(root, app, service, detail, roster, refresh);
      return;
    }
    const [tickets, roster] = await Promise.all([service.list(), staffRoster()]);
    if (!app.controller.signal.aborted) queue(root, app, service, tickets, roster);
  };
  await refresh();
}
