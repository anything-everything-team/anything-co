const defaults = ["docs", "drive", "chat"];
const maxPins = 6;

function create(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function setupNavigator({ tools, icon, getApp, lookup, updatePins }) {
  const dialog = document.getElementById("workspace-search");
  const input = document.getElementById("office-search");
  const results = document.getElementById("search-results");
  const feedback = document.getElementById("search-feedback");
  const closeButton = document.getElementById("search-close");
  const toolsById = new Map(tools.map(tool => [tool.id, tool]));
  const memory = new Map();
  let searchTimer, searchController, openApp, previousFocus;

  function storageKey(app) {
    return "ac.office.navigation.v1:" + app.person.id + ":" + app.space.id;
  }

  function preferences(app) {
    const key = storageKey(app);
    let stored = memory.get(key);
    try {
      const value = localStorage.getItem(key);
      if (value) stored = JSON.parse(value);
    } catch {}
    const clean = (value, fallback, limit) => [...new Set(Array.isArray(value) ? value : fallback)]
      .filter(id => toolsById.has(id)).slice(0, limit);
    return { pins: clean(stored?.pins, defaults, maxPins), recent: clean(stored?.recent, [], 5) };
  }

  function save(app, value) {
    const key = storageKey(app);
    memory.set(key, value);
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  }

  function remember(app) {
    if (app.view === "overview") return;
    const value = preferences(app);
    if (value.recent[0] === app.view) return;
    value.recent = [app.view, ...value.recent.filter(id => id !== app.view)].slice(0, 5);
    save(app, value);
  }

  function open(from) {
    const app = getApp();
    if (!app || dialog.open) return;
    openApp = app;
    previousFocus = from;
    input.value = "";
    feedback.textContent = "";
    render("");
    dialog.showModal();
    input.focus();
  }

  function stopSearch() {
    clearTimeout(searchTimer);
    searchController?.abort();
    searchController = undefined;
  }

  function close(restore = true) {
    if (!dialog.open) return;
    stopSearch();
    dialog.close();
    if (restore && previousFocus?.isConnected) previousFocus.focus();
    previousFocus = undefined;
    openApp = undefined;
  }

  function togglePin(id) {
    const value = preferences(openApp);
    const selected = value.pins.includes(id);
    if (!selected && value.pins.length >= maxPins) {
      feedback.textContent = "";
      showMessage("Unpin a tool to make room. You can pin up to six.");
      return;
    }
    value.pins = selected ? value.pins.filter(pin => pin !== id) : [...value.pins, id];
    save(openApp, value);
    updatePins(openApp);
    feedback.textContent = (selected ? "Unpinned " : "Pinned ") + toolsById.get(id).label + ".";
    const records = results.querySelector(".launch-records");
    render(input.value.trim(), records);
    const next = [...results.querySelectorAll(".launcher-pin")].find(control => control.dataset.tool === id);
    (next ?? input).focus();
  }

  function showMessage(text) {
    const current = results.querySelector(".launcher-state");
    const message = current ?? create("p", "", "launcher-state");
    message.textContent = text;
    message.setAttribute("role", "status");
    if (!current) results.prepend(message);
  }

  function row({ label, detail, glyph, url, tool }, pins) {
    const item = create("li", "", "launcher-row");
    const link = create(url ? "a" : "div", "", "launcher-link");
    if (url) link.href = url;
    const mark = icon(glyph);
    mark.classList.add("launcher-mark");
    const copy = create("span", "", "launcher-copy");
    copy.append(create("strong", label), create("small", detail));
    link.append(mark, copy);
    if (url) link.append(icon("chevron_right"));
    item.append(link);
    if (tool) {
      const isPinned = pins.includes(tool);
      const pin = create("button", "", "launcher-pin");
      pin.type = "button";
      pin.dataset.tool = tool;
      pin.setAttribute("aria-label", (isPinned ? "Unpin " : "Pin ") + label);
      pin.title = (isPinned ? "Unpin " : "Pin ") + label;
      pin.setAttribute("aria-pressed", String(isPinned));
      pin.append(icon("keep"));
      pin.onclick = () => togglePin(tool);
      item.append(pin);
    }
    return item;
  }

  function group(title, items, pins) {
    const section = create("section", "", "launcher-group");
    const list = create("ul");
    section.append(create("h3", title), list);
    for (const item of items) list.append(row(item, pins));
    return section;
  }

  function render(query, records) {
    const app = openApp;
    const { pins, recent } = preferences(app);
    const toolRow = tool => ({ label: tool.label, detail: tool.group, glyph: tool.glyph, url: app.link(tool.id), tool: tool.id });
    results.replaceChildren();
    const normalized = query.toLowerCase();
    if (normalized) {
      const matches = tools.filter(tool => (tool.label + " " + tool.keywords).toLowerCase().includes(normalized)).map(toolRow);
      if (matches.length) results.append(group("Tools", matches, pins));
      if (records) results.append(records);
      else if (normalized.length < 2 && !matches.length) showMessage("Enter two or more characters to search workspace records.");
    } else {
      if (pins.length) results.append(group("Pinned", pins.map(id => toolRow(toolsById.get(id))), pins));
      const latest = recent.filter(id => !pins.includes(id));
      if (latest.length) results.append(group("Recently opened", latest.map(id => toolRow(toolsById.get(id))), pins));
      const remaining = tools.filter(tool => !pins.includes(tool.id) && !recent.includes(tool.id));
      results.append(group("All tools", remaining.map(toolRow), pins));
    }
    results.scrollTop = 0;
  }

  input.addEventListener("input", () => {
    if (!openApp) return;
    stopSearch();
    feedback.textContent = "";
    const app = openApp;
    const query = input.value.trim();
    render(query);
    if (query.length < 2) return;
    const request = new AbortController();
    searchController = request;
    feedback.textContent = "Searching workspace records.";
    searchTimer = setTimeout(async () => {
      try {
        const matches = await lookup(app, query, request.signal);
        if (request.signal.aborted || app !== openApp) return;
        if (matches.length) {
          const section = group("Workspace records", matches, []);
          section.classList.add("launch-records");
          results.append(section);
        } else if (!results.children.length) showMessage("No results. Try another name.");
        feedback.textContent = matches.length + (matches.length === 1 ? " workspace record found." : " workspace records found.");
      } catch (error) {
        if (request.signal.aborted || app !== openApp) return;
        showMessage(error.message || "Workspace records could not be loaded.");
      }
    }, 190);
  });

  dialog.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }
    if (event.isComposing || !["ArrowDown", "ArrowUp", "Enter"].includes(event.key)) return;
    const links = [...results.querySelectorAll("a.launcher-link")];
    if (!links.length) return;
    const current = links.indexOf(document.activeElement);
    if (event.key === "Enter") {
      if (event.target !== input || !input.value.trim()) return;
      event.preventDefault();
      links[0].click();
    } else if (current >= 0 || event.target === input) {
      event.preventDefault();
      const next = current < 0 ? (event.key === "ArrowDown" ? 0 : links.length - 1)
        : (current + (event.key === "ArrowDown" ? 1 : -1) + links.length) % links.length;
      links[next].focus();
    }
  });
  closeButton.onclick = () => close();
  dialog.addEventListener("cancel", event => { event.preventDefault(); close(); });
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) close();
  });
  results.addEventListener("click", event => {
    const target = event.target.closest("a");
    if (!target || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    close();
    if (target.hash !== location.hash) {
      window.addEventListener("hashchange", () => document.getElementById("workspace-main").focus({preventScroll:true}), {once:true});
    }
  });
  return { open, close, remember, pins: app => preferences(app).pins };
}
