import { node } from "./comms-ui.js";

const interval = 4500;
const maxMessages = 500;
const page = 50;

function demoChat(app, meeting) {
  const key = "ac.office.demo.meeting-chat:" + meeting.id;
  function read() {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "[]");
      return Array.isArray(saved) ? saved.slice(-maxMessages) : [];
    } catch { return []; }
  }
  return {
    async history(before, after) {
      const matching = read().filter(row => (!before || row.number < before) && (!after || row.number > after));
      return { messages: after ? matching.slice(0,page) : matching.slice(-page), more: matching.length > page, ended: Boolean(meeting.ended) };
    },
    async send(text, clientId) {
      if (meeting.ended) throw new Error("The meeting has ended. You can still read its chat.");
      const items = read();
      const existing = items.find(row => row.clientId === clientId);
      if (existing) return existing;
      const entry = { number: (items.at(-1)?.number ?? 0) + 1, author: app.person.id, name: app.person.name, body: text, sentAt: Date.now(), clientId };
      localStorage.setItem(key, JSON.stringify([...items, entry].slice(-maxMessages)));
      return entry;
    }
  };
}

export function mountMeetingChat(root, app, meeting) {
  const controller = new AbortController();
  const { signal } = controller;
  const path = "/comms/meetings/" + encodeURIComponent(meeting.id) + "/chat";
  const service = app.demo ? demoChat(app, meeting) : {
    history: (before, after) => app.request(path + (before ? "?before=" + before : after ? "?after=" + after : ""), { signal }),
    send: (text, clientId) => app.request(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({text,clientId}), signal })
  };
  const draftKey = "ac.office.meeting-chat-draft:" + app.person.id + ":" + app.space.id + ":" + meeting.id;
  const drafts = {
    read() { try { return sessionStorage.getItem(draftKey) ?? ""; } catch { return ""; } },
    save(value) { try { if (value) sessionStorage.setItem(draftKey, value); else sessionStorage.removeItem(draftKey); } catch {} }
  };
  const clock = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
  const thread = node("ol", { class: "room-chat-thread", tabIndex: 0, "aria-label": "Meeting messages" });
  const older = node("button", { type: "button", class: "secondary room-chat-older", text: "Load earlier messages", hidden: true });
  const empty = node("p", { class: "room-chat-empty", text: "Opening chat…" });
  const status = node("p", { class: "room-chat-status", role: "status" });
  const composer = node("form", { class: "room-chat-compose" });
  const input = node("textarea", { rows: 2, maxLength: 1500, required: true, placeholder: "Message this meeting", "aria-label": "Meeting message", value: drafts.read() });
  const send = node("button", { type: "submit", class: "primary", text: "Send message" });
  const retry = node("button", { type: "button", class: "secondary", text: "Retry chat", hidden: true });
  const state = node("p", { class: "room-chat-scope" });
  composer.append(input,send);
  const heading = node("header",{class:"room-chat-heading"},node("h3",{text:"Room chat"}),state);
  root.replaceChildren(node("section",{class:"room-chat"},heading,older,thread,empty,composer,status,retry));
  let ended = Boolean(meeting.ended), loading = false, ready = false, more = false;
  let rows = [], timer, sending = false, pending, fetchedThrough;

  function message(text, error = false) {
    status.textContent = text;
    status.classList.toggle("room-chat-error",error);
  }

  function setPermissions() {
    composer.hidden = ended || !app.canEdit;
    state.textContent = ended ? "This chat is archived." : app.demo ? "Demo messages stay in this browser." :
      app.canEdit ? "Shared with members of this workspace." : "Your workspace role lets you read meeting messages.";
  }

  function setEnded() {
    ended = true;
    setPermissions();
    clearTimeout(timer);
    if (ready && !signal.aborted && !loading) void refresh("new");
  }

  function merge(incoming) {
    const unique = new Map(rows.map(row=>[row.number,row]));
    for (const row of incoming) unique.set(row.number,row);
    rows = [...unique.values()].sort((left,right)=>left.number-right.number).slice(-maxMessages);
  }

  function draw(direction, nearBottom = false) {
    const oldHeight = thread.scrollHeight, oldTop = thread.scrollTop;
    thread.replaceChildren(...rows.map(row => {
      const mine = row.author === app.person.id;
      return node("li",{class:"room-chat-message", "data-mine":mine},
        node("div",{class:"room-chat-byline"},node("strong",{text:mine ? "You" : row.name || "Workspace member"}),
          node("time",{dateTime:new Date(row.sentAt).toISOString(),text:clock.format(row.sentAt)})),
        node("p",{text:row.body}));
    }));
    thread.hidden = !rows.length;
    empty.hidden = Boolean(rows.length);
    empty.textContent = ended ? "This meeting has no chat messages." : "No messages yet.";
    older.hidden = !more || !rows.length;
    if (direction === "older") thread.scrollTop = oldTop + thread.scrollHeight - oldHeight;
    else thread.scrollTop = nearBottom ? thread.scrollHeight : oldTop;
  }

  function queue(delay = interval) {
    clearTimeout(timer);
    if (!ended && !signal.aborted) timer = setTimeout(()=>void refresh("new"),delay);
  }

  async function refresh(direction) {
    if (signal.aborted || loading) return;
    if (direction === "new" && document.hidden) { queue(); return; }
    loading = true;
    older.disabled = true;
    retry.hidden = true;
    let backlog = false;
    try {
      const before = direction === "older" ? rows[0]?.number : undefined;
      const after = direction === "new" ? fetchedThrough : undefined;
      const result = await service.history(before,after);
      if (signal.aborted) return;
      if (result.ended) { ended = true; setPermissions(); }
      const nearBottom = thread.scrollHeight-thread.clientHeight-thread.scrollTop < 40;
      merge(result.messages);
      if (direction !== "older" && result.messages.length) fetchedThrough = result.messages.at(-1).number;
      if (!after) more = result.more;
      else backlog = result.more;
      ready = true;
      if (direction!=="new" || result.messages.length || result.ended) draw(direction,nearBottom);
    } catch (error) {
      if (!signal.aborted) {
        if (error.status === 404) { ended = true; setPermissions(); }
        if (!ready || direction === "older" || error.status === 404 || error.status === 401) {
          message(error.message || "Could not load meeting chat.",true);
          retry.hidden = false;
          empty.hidden = true;
        }
      }
    } finally {
      loading = false;
      older.disabled = false;
      if (backlog && ended && !signal.aborted) timer = setTimeout(()=>void refresh("new"),100);
      else queue(backlog ? 100 : interval);
    }
  }

  function dispose() {
    if (signal.aborted) return;
    clearTimeout(timer);
    controller.abort();
    app.controller.signal.removeEventListener("abort",dispose);
  }

  input.addEventListener("input",()=>drafts.save(input.value),{ signal });
  composer.addEventListener("submit",async event=>{
    event.preventDefault();
    const value = input.value.trim();
    if (sending || ended || !value) return;
    if (pending?.text !== value) pending = { text: value, id: crypto.randomUUID() };
    sending = true;
    send.disabled = true;
    input.readOnly = true;
    message("");
    try {
      const entry = await service.send(pending.text,pending.id);
      if (signal.aborted) return;
      pending = undefined;
      input.value = "";
      drafts.save("");
      await refresh("new");
      if (signal.aborted) return;
      merge([entry]);
      draw("new",true);
      message("Message sent.");
    } catch (error) {
      if (!signal.aborted) {
        message(error.message || "Could not send the message. Try again.",true);
        if (error.status === 409) setEnded();
      }
    } finally {
      sending = false;
      send.disabled = false;
      input.readOnly = false;
    }
  },{ signal });
  older.onclick = ()=>refresh("older");
  retry.onclick = ()=>{
    message("");
    void refresh(ready ? "new" : "initial");
  };
  input.addEventListener("keydown",event=>{
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.isComposing) {
      event.preventDefault();
      if (!send.disabled) composer.requestSubmit(send);
    }
  },{ signal });
  document.addEventListener("visibilitychange",()=>{
    if (!document.hidden && !ended) void refresh("new");
  },{ signal });
  app.controller.signal.addEventListener("abort",dispose,{ once: true });
  setPermissions();
  if (!app.controller.signal.aborted) void refresh("initial");
  else dispose();
  return { setEnded, dispose };
}
