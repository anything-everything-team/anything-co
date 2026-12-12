const storageKey = "ac.office.support.demo.v1";
const teammate = { id: "support-demo-dana", name: "Dana Kim", role: "editor" };

function read(app) {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(saved)) return saved;
  } catch {}
  const recent = Date.now() - 35 * 60000;
  const examples = [
    ["d6ac8414-cdb3-4b81-b45e-d14cc27bb107", "Update delivery instructions", "Crescent Paper", "open", "high", null,
      "Could you confirm that the delivery will come to the side entrance? Our front desk is closed this week."],
    ["70d9e967-9a52-4842-a874-8ef6696b62fe", "Missing invoice attachment", "Dana Kim", "in-progress", "normal", teammate.id,
      "The April invoice is visible in the sales record. I need help finding the PDF to share with the customer."],
    ["7905d17e-b3ed-4ac0-81a2-66db720d1000", "Access to workshop resources", app.person.name, "waiting", "low", app.person.id,
      "Can someone check that the workshop team has access to the follow-up materials?"]
  ];
  return examples.map(([id, subject, requesterName, status, priority, assigneeId, description], index) => ({
    id, subject, requesterName, status, priority, assigneeId, description, revision: 1,
    requesterEmail: index === 0 ? "orders@example.com" : "",
    requesterId: [null, teammate.id, app.person.id][index],
    createdAt: recent - index * 7200000, updatedAt: recent - index * 1200000,
    timeline: index === 1 ? [{ id: 1, kind: "reply", author: teammate.name, content: "I’ll check where the PDF was saved.", createdAt: recent }] : []
  }));
}

export function demoService(app) {
  const members = [{ ...app.person, role: "owner" }, teammate];
  const save = data => localStorage.setItem(storageKey, JSON.stringify(data));
  const find = (all, id) => {
    const ticket = all.find(record => record.id === id);
    if (!ticket) throw new Error("This ticket is unavailable.");
    return ticket;
  };
  const record = (ticket, kind, content) => ticket.timeline.push({ id: crypto.randomUUID(), kind, content,
    author: app.person.name, createdAt: Date.now() });
  return {
    list: async () => read(app).sort((a, b) => b.updatedAt - a.updatedAt),
    members: async () => members,
    create: async data => {
      const all = read(app);
      const id = crypto.randomUUID();
      all.push({ ...data, id, status: "open", requesterName: app.person.name, requesterId: app.person.id,
        requesterEmail: "", revision: 1, assigneeId: null, createdAt: Date.now(), updatedAt: Date.now(), timeline: [] });
      save(all);
      return { id };
    },
    details: async id => {
      const { timeline, ...ticket } = find(read(app), id);
      ticket.assigneeName = members.find(member => member.id === ticket.assigneeId)?.name;
      return { ticket, timeline };
    },
    reply: async (id, message) => {
      const all = read(app);
      const ticket = find(all, id);
      if (ticket.status === "resolved") throw new Error("Reopen this ticket to add a reply.");
      record(ticket, "reply", message);
      ticket.updatedAt = Date.now();
      save(all);
    },
    update: async (id, data) => {
      const all = read(app);
      const ticket = find(all, id);
      if (ticket.revision !== data.revision) throw new Error("This ticket changed. Refresh it and try again.");
      if (ticket.status !== data.status) record(ticket, "status", data.status);
      if (ticket.priority !== data.priority) record(ticket, "priority", data.priority);
      if (ticket.assigneeId !== data.assigneeId) record(ticket, "assignee", members.find(member => member.id === data.assigneeId)?.name || "Unassigned");
      Object.assign(ticket, data, { revision: ticket.revision + 1, updatedAt: Date.now() });
      save(all);
    },
    remove: async (id, revision) => {
      const all = read(app);
      const ticket = find(all, id);
      if (ticket.status !== "resolved" || ticket.revision !== revision) throw new Error("Resolve and refresh this ticket before deleting it.");
      save(all.filter(item => item.id !== id));
    }
  };
}
