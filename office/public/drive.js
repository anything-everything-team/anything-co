import { withDriveDemo } from "./drive-demo.js";

function element(tag, options = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(options)) {
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key.startsWith("aria-") || key.startsWith("data-")) node.setAttribute(key, value);
    else node[key] = value;
  }
  for (const child of children.flat(Infinity)) if (child !== null && child !== undefined) node.append(child);
  return node;
}

const iconPaths = {
  drive: '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h5l2 2h8A1.5 1.5 0 0 1 21 8.5v9A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5z"/><path d="M3 10h18"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  file: '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5M8 13h8M8 17h5"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
  upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>',
  download: '<path d="M12 4v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  link: '<path d="m10 13 4-4m-5 6-2 2a3 3 0 0 1-4-4l4-4a3 3 0 0 1 4 0m2 0 2-2a3 3 0 0 1 4 4l-4 4a3 3 0 0 1-4 0"/>',
  inbox: '<path d="m3 13 3-8h12l3 8v6H3z"/><path d="M3 13h5l2 3h4l2-3h5"/>',
  send: '<path d="m3 11 18-7-7 17-3-7zM11 14 21 4"/>',
  archive: '<path d="M4 4h16v4H4zM6 8v12h12V8m-8 4h4"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  arrow: '<path d="m9 5 7 7-7 7"/>',
  refresh: '<path d="M20 7v5h-5M4 17v-5h5m11 0a8 8 0 0 0-14-5m-2 5a8 8 0 0 0 14 5"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/>',
  edit: '<path d="m4 20 4-.8L19 8l-4-4L4.8 15zM13 6l4 4"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  grid: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
  more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>'
};

function icon(name, styled = "") {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", `fw-icon ${styled}`);
  svg.setAttribute("width", "18");
  svg.setAttribute("height", "18");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.7");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = iconPaths[name] ?? iconPaths.file;
  return svg;
}

function button(label, action, { symbol, primary, compact, active, ...rest } = {}) {
  const control = element("button", {
    type: "button",
    class: `fw-button${primary ? " fw-primary" : ""}${compact ? " fw-compact" : ""}`,
    ...(compact ? { "aria-label": label, title: label } : {}),
    ...(active === undefined ? {} : { "aria-pressed": String(active) }),
    ...rest
  }, symbol ? icon(symbol, active && symbol === "star" ? "fw-filled" : "") : null, compact ? null : label);
  control.addEventListener("click", event => action(event, control));
  return control;
}

const json = (method, value) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) });
const MAX_BULK_ITEMS = 40;
const drivePreferencesKey = "ac.office.drive.preferences.v1";
const compareNames = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" }).compare;
const sortOptions = [
  ["recent", "Newest first", (a, b) => b.updatedAt.localeCompare(a.updatedAt)],
  ["oldest", "Oldest first", (a, b) => a.updatedAt.localeCompare(b.updatedAt)],
  ["name", "Name A–Z", (a, b) => compareNames(a.name, b.name)],
  ["name-desc", "Name Z–A", (a, b) => compareNames(b.name, a.name)],
  ["size", "Largest first", (a, b) => b.size - a.size],
  ["size-asc", "Smallest first", (a, b) => a.size - b.size]
];

function drivePreferences() {
  try { return JSON.parse(localStorage.getItem(drivePreferencesKey)) ?? {}; }
  catch { return {}; }
}

function displayDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function compactDate(value, showTimeToday = false) {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "";
  const today = new Date();
  const sameYear = today.getFullYear() === date.getFullYear();
  const sameDay = sameYear && today.getMonth() === date.getMonth() && today.getDate() === date.getDate();
  if (sameDay) return showTimeToday ? new Intl.DateTimeFormat(undefined, { timeStyle: "short" }).format(date) : "Today";
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) }).format(date);
}

function personMark(name) {
  const words = name.trim().split(/\s+/);
  const initials = (words.length > 1 ? words.slice(0, 2) : words).map(word => Array.from(word)[0] || "").join("").toLocaleUpperCase();
  return element("span", { class: "fw-person-mark", text: initials || "?", "aria-hidden": "true" });
}

function formatSize(size) {
  if (size >= 1048576) return `${(size / 1048576).toFixed(1)} MB`;
  return size >= 1024 ? `${Math.round(size / 1024)} KB` : `${size} B`;
}

function empty(symbol, title, detail) {
  return element("div", { class: "fw-empty" }, element("span", { class: "fw-empty-icon" }, icon(symbol)),
    element("h3", { text: title }), element("p", { text: detail }));
}

function field(label, input, help) {
  return element("label", { class: "fw-field" }, element("span", { text: label }), input,
    help ? element("small", { text: help }) : null);
}

function modal(root, title, allowClose = () => true) {
  const dialog = element("dialog", { class: "fw-dialog", "aria-label": title });
  const close = () => { if (allowClose()) dialog.close(); };
  const header = element("div", { class: "fw-dialog-header" }, element("h3", { text: title }),
    button("Close dialog", close, { symbol: "close", compact: true }));
  const body = element("div", { class: "fw-dialog-body" });
  dialog.append(header, body);
  root.append(dialog);
  dialog.addEventListener("cancel", event => { if (!allowClose()) event.preventDefault(); });
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  return { dialog, body, close, show: () => dialog.showModal() };
}

function shell(root, title, caption, symbol, primary) {
  const rail = element("div", { class: "fw-rail" });
  const content = element("div", { class: "fw-content" });
  const actions = element("div", { class: "fw-heading-actions" }, primary);
  const layout = element("section", { class: `filework filework-${symbol}`, "aria-label": title },
    element("header", { class: "fw-heading" }, element("div", { class: "fw-title-line" },
      element("span", { class: "fw-title-icon" }, icon(symbol)),
      element("div", {}, element("h2", { text: title }), element("p", { text: caption }))), actions),
    element("div", { class: "fw-layout" }, rail, content));
  root.replaceChildren(layout);
  return { rail, content, actions };
}

async function copyLink(root, app, url) {
  try {
    await navigator.clipboard.writeText(url);
    app.notice("Link copied.");
  } catch {
    const popup = modal(root, "Copy link");
    const input = element("input", { readOnly: true, value: url, "aria-label": "Workspace link" });
    popup.body.append(input);
    popup.show();
    input.select();
  }
}

function visibleError(app, error) {
  if (error?.name !== "AbortError" && !app.controller.signal.aborted) {
    app.notice(error?.message || "Something went wrong. Try again.", true);
  }
}

async function download(app, item) {
  const response = await app.request(`/files/${encodeURIComponent(item.id)}/download`);
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = element("a", { href: url, download: item.name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function folderPath(items, id) {
  const route = [];
  const visited = new Set();
  let parent = id;
  while (parent && !visited.has(parent)) {
    visited.add(parent);
    const entry = items.find(item => item.id === parent && !item.trashedBy);
    if (!entry) break;
    route.unshift(entry);
    parent = entry.parent;
  }
  return route;
}

export async function mountDrive(root, app) {
  app = withDriveDemo(app);
  const { rail, content, actions } = shell(root, "Drive", "Shared files and folders for your team.", "drive");
  const input = element("input", { type: "file", multiple: true, hidden: true, "aria-label": "Choose files to upload" });
  root.append(input);
  let items = [];
  let limits = { file: 1572864, total: 20971520, items: 1000 };
  let category = "drive";
  let parent = "";
  let working = false;
  let search = "";
  let selected = "";
  let visibleItems = [];
  const preferences = drivePreferences();
  let view = preferences.view === "grid" ? "grid" : "list";
  const picked = new Set();
  const tools = element("div", { class: "fw-tools" });
  const listing = element("div", { class: "fw-listing" });
  const uploadStatus = element("p", { class: "fw-upload-status", role: "status", hidden: true });
  content.append(tools, listing);
  const searchInput = element("input", { type: "search", placeholder: "Search Drive", "aria-label": "Search Drive" });
  const sort = element("select", { "aria-label": "Sort files" },
    sortOptions.map(([value, text]) => element("option", { value, text })));
  sort.value = sortOptions.some(([key]) => key === preferences.sort) ? preferences.sort : "recent";
  const usage = element("div", { class: "fw-storage" });
  const tabs = element("nav", { class: "fw-tabs", "aria-label": "Drive sections" });

  const allTabs = [
    ["drive", "Files", "drive"], ["starred", "Starred", "star"],
    ...(app.canEdit ? [["trash", "Trash", "trash"]] : [])
  ];
  rail.append(tabs, usage);
  const trail = element("nav", { class: "fw-breadcrumb", "aria-label": "Folder path" });
  const itemCount = element("span", { class: "fw-item-count" });
  const refresh = button("Refresh Drive", () => load().catch(error => visibleError(app, error)), { symbol: "refresh", compact: true });
  const uploadButton = button("Upload files", () => input.click(), { symbol: "upload", primary: true });
  const addFolder = button("New folder", () => openFileForm(), { symbol: "folder" });
  const listView = button("List view", () => changeView("list"), { symbol: "list", compact: true, active: view === "list" });
  const gridView = button("Grid view", () => changeView("grid"), { symbol: "grid", compact: true, active: view === "grid" });
  const viewSwitch = element("div", { class: "fw-view-switch", role: "group", "aria-label": "Drive layout" }, listView, gridView);
  const actionBar = element("div", { class: "fw-action-row fw-drive-controls" }, sort, viewSwitch, refresh);
  const bulkCount = element("span", { role: "status", class: "fw-muted" });
  const all = element("input", { type: "checkbox", "aria-label": "Select visible Drive items" });
  const selectLabel = element("span", { text: "Select visible" });
  const selectVisible = element("label", { class: "fw-select-all" }, all, selectLabel);
  const bulkMove = button("Move", () => openBulkMove(), { symbol: "folder" });
  const bulkTrash = button("Trash selected", () => {
    const ids = [...picked];
    confirmChange("Move selected items to Trash?",
      `Move ${ids.length} selected ${ids.length === 1 ? "item" : "items"} to Trash? Any selected folders include their contents.`,
      "Move to Trash", () => changePicked("trash", ids));
  }, { symbol: "trash" });
  const bulkRestore = button("Restore selected", async (_event, control) => {
    control.disabled = true;
    try { await changePicked("restore", [...picked]); await load(); }
    catch (error) { visibleError(app, error); }
    finally { syncSelection(); }
  }, { symbol: "refresh" });
  const bulkTools = element("div", { class: "fw-bulk", hidden: true }, selectVisible, bulkCount, bulkMove, bulkTrash, bulkRestore);
  tools.append(element("div", { class: "fw-location" }, trail, itemCount),
    element("div", { class: "fw-toolbar fw-drive-toolbar" }, element("label", { class: "fw-search" }, icon("search"), searchInput), actionBar));
  tools.append(uploadStatus, bulkTools);
  searchInput.addEventListener("input", () => { search = searchInput.value.trim().toLocaleLowerCase(); renderList(); });
  sort.addEventListener("change", () => {
    savePreferences();
    renderList();
  });
  all.addEventListener("change", () => {
    picked.clear();
    if (all.checked) for (const file of visibleItems.slice(0, MAX_BULK_ITEMS)) picked.add(file.id);
    syncSelection();
  });

  function savePreferences() {
    try { localStorage.setItem(drivePreferencesKey, JSON.stringify({ view, sort: sort.value })); } catch {}
  }

  function changeView(next) {
    if (view === next) return;
    view = next;
    listView.setAttribute("aria-pressed", String(next === "list"));
    gridView.setAttribute("aria-pressed", String(next === "grid"));
    savePreferences();
    renderList();
  }

  function setSection(next, folder = "") {
    category = next;
    parent = folder;
    search = "";
    searchInput.value = "";
    selected = "";
    picked.clear();
    render();
  }

  function syncSelection() {
    const visible = visibleItems.slice(0, MAX_BULK_ITEMS);
    bulkTools.hidden = !app.canEdit || !visible.length;
    const capped = visibleItems.length > MAX_BULK_ITEMS;
    selectLabel.textContent = capped ? `Select first ${MAX_BULK_ITEMS}` : "Select visible";
    all.setAttribute("aria-label", capped ? `Select first ${MAX_BULK_ITEMS} Drive items` : "Select visible Drive items");
    const allPicked = visible.length > 0 && visible.every(file => picked.has(file.id));
    all.checked = allPicked;
    all.indeterminate = !allPicked && picked.size > 0;
    bulkCount.textContent = picked.size ? `${picked.size} selected` : "";
    bulkMove.hidden = category === "trash" || !picked.size;
    bulkTrash.hidden = category === "trash" || !picked.size;
    bulkRestore.hidden = category !== "trash" || !picked.size;
    bulkRestore.disabled = false;
    for (const control of listing.querySelectorAll("[data-file-selection]")) {
      control.checked = picked.has(control.value);
      control.closest("li").classList.toggle("fw-picked", control.checked);
    }
  }

  async function changePicked(action, ids, parentId = "") {
    await app.request("/files/bulk", json("POST", { action, ids, parent: parentId }));
    picked.clear();
    app.notice(action === "trash" ? "Selected items moved to Trash." :
      action === "restore" ? "Selected items restored." : "Selected items moved.");
  }

  function openBulkMove() {
    const ids = [...picked];
    const popup = modal(root, "Move selected items");
    const destination = element("select", { "aria-label": "Destination folder" }, element("option", { value: "", text: "Files" }));
    const folders = items.filter(folder => folder.kind === "folder" && !folder.trashedBy)
      .map(folder => ({ id: folder.id, path: folderPath(items, folder.id) }))
      .filter(folder => !folder.path.some(item => picked.has(item.id)))
      .map(folder => ({ id: folder.id, name: folder.path.map(item => item.name).join(" / ") }))
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const folder of folders) destination.append(element("option", { value: folder.id, text: folder.name }));
    const submit = element("button", { type: "submit", class: "fw-button fw-primary", text: "Move selected items" });
    const form = element("form", { class: "fw-form" }, field("Destination", destination),
      element("div", { class: "fw-form-actions" }, button("Cancel", () => popup.dialog.close()), submit));
    form.addEventListener("submit", async event => {
      event.preventDefault();
      submit.disabled = true;
      try {
        await changePicked("move", ids, destination.value);
        popup.dialog.close();
        await load();
      } catch (error) { visibleError(app, error); }
      finally { submit.disabled = false; }
    });
    popup.body.append(form);
    popup.show();
  }

  async function load() {
    const data = await app.request("/files");
    if (app.controller.signal.aborted) return;
    items = data.items;
    limits = data.limits;
    if (parent && !items.some(item => item.id === parent && !item.trashedBy)) parent = "";
    render();
  }

  function openFileForm(item = null) {
    const popup = modal(root, item ? "Rename or move item" : "New folder");
    const name = element("input", { name: "name", required: true, maxLength: 140, value: item?.name ?? "", placeholder: "Folder name" });
    const form = element("form", { class: "fw-form" }, field("Name", name));
    const select = element("select", { name: "parent", "aria-label": "Move to folder" },
      element("option", { value: "", text: "Files" }));
    const candidates = items.filter(folder => folder.kind === "folder" && !folder.trashedBy &&
      (!item || !folderPath(items, folder.id).some(ancestor => ancestor.id === item.id)))
      .map(folder => ({ id: folder.id, label: folderPath(items, folder.id).map(part => part.name).join(" / ") }))
      .sort((a, b) => a.label.localeCompare(b.label));
    for (const folder of candidates) select.append(element("option", { value: folder.id, text: folder.label }));
    select.value = item?.parent ?? parent;
    if (item) form.append(field("Location", select));
    const submit = element("button", { type: "submit", class: "fw-button fw-primary", text: item ? "Save changes" : "Create folder" });
    form.append(element("div", { class: "fw-form-actions" }, button("Cancel", () => popup.dialog.close()), submit));
    form.addEventListener("submit", async event => {
      event.preventDefault();
      submit.disabled = true;
      try {
        const location = item ? select.value : parent;
        await app.request(item ? `/files/${encodeURIComponent(item.id)}` : "/files",
          json(item ? "PATCH" : "POST", { name: name.value, parent: location }));
        popup.dialog.close();
        await load();
        app.notice(item ? "Drive item updated." : "Folder created.");
      } catch (error) {
        visibleError(app, error);
      } finally {
        submit.disabled = false;
      }
    });
    popup.body.append(form);
    popup.show();
    name.focus();
  }

  function confirmChange(title, description, confirmLabel, action) {
    const popup = modal(root, title);
    popup.body.append(element("p", { text: description }), element("div", { class: "fw-form-actions" },
      button("Cancel", () => popup.dialog.close()), button(confirmLabel, async (_event, control) => {
        control.disabled = true;
        try {
          await action();
          popup.dialog.close();
          await load();
        } catch (error) { visibleError(app, error); }
        finally { control.disabled = false; }
      }, { primary: true })));
    popup.show();
  }

  async function upload(files) {
    if (!files.length || working || !app.canEdit) return;
    working = true;
    uploadButton.disabled = true;
    const folder = parent;
    const rejected = [];
    let complete = 0;
    try {
      uploadStatus.hidden = false;
      for (const [index, file] of files.entries()) {
        uploadStatus.textContent = `Uploading ${index + 1} of ${files.length} · ${file.name}`;
        if (file.size > limits.file) {
          rejected.push(`${file.name} exceeds ${formatSize(limits.file)}`);
          continue;
        }
        try {
          const params = new URLSearchParams({ name: file.name, parent: folder });
          await app.request(`/files/upload?${params}`, { method: "POST", headers: { "Content-Type": file.type || "application/octet-stream" }, body: file });
          complete++;
        } catch (error) {
          if (error?.name === "AbortError") throw error;
          rejected.push(`${file.name}: ${error.message}`);
        }
      }
      await load();
      const done = complete ? `${complete} ${complete === 1 ? "file" : "files"} uploaded.` : "";
      const errors = rejected.length ? ` ${rejected.slice(0, 3).join(". ")}${rejected.length > 3 ? ` and ${rejected.length - 3} more` : ""}.` : "";
      if (done || errors) app.notice((done + errors).trim(), !complete);
    } catch (error) {
      visibleError(app, error);
    } finally {
      working = false;
      uploadButton.disabled = false;
      uploadStatus.hidden = true;
    }
  }

  input.addEventListener("change", () => {
    void upload(Array.from(input.files ?? []));
    input.value = "";
  });
  if (app.canEdit) {
    let dragDepth = 0;
    const fileDrag = event => Array.from(event.dataTransfer?.types ?? []).includes("Files");
    const resetDrag = () => { dragDepth = 0; content.classList.remove("fw-dragging"); };
    content.addEventListener("dragenter", event => {
      if (!fileDrag(event)) return;
      event.preventDefault();
      if (category === "drive" && !working) {
        dragDepth++;
        content.classList.add("fw-dragging");
      }
    });
    content.addEventListener("dragleave", () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (!dragDepth) resetDrag();
    });
    content.addEventListener("dragover", event => {
      if (fileDrag(event)) {
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = category === "drive" && !working ? "copy" : "none";
      }
    });
    content.addEventListener("drop", event => {
      resetDrag();
      if (event.dataTransfer?.files.length) {
        event.preventDefault();
        if (category === "drive") void upload(Array.from(event.dataTransfer.files));
      }
    });
  }

  function render() {
    tabs.replaceChildren(...allTabs.map(([key, label, symbol]) => button(label, () => setSection(key), {
      symbol, active: category === key
    })));
    const bytes = items.reduce((sum, item) => sum + item.size, 0);
    usage.replaceChildren(element("strong", { class: "fw-storage-title" }, icon("drive"), "Storage"),
      element("meter", { min: 0, max: Math.max(limits.total, bytes), value: bytes, "aria-label": "Drive storage used" }),
      element("small", { text: `${formatSize(bytes)} of ${formatSize(limits.total)} used` }),
      element("small", { text: `Up to ${formatSize(limits.file)} per file` }));
    trail.replaceChildren();
    if (category !== "drive") trail.append(element("strong", { text: category === "trash" ? "Trash" : "Starred" }));
    else {
      const location = folderPath(items, parent);
      trail.append(location.length ? button("Files", () => setSection("drive")) : element("strong", { text: "Files" }));
      for (const [index, folder] of location.entries()) {
        trail.append(icon("arrow"), index === location.length - 1 ? element("strong", { text: folder.name, "aria-current": "location" }) :
          button(folder.name, () => setSection("drive", folder.id)));
      }
    }
    actions.replaceChildren(...(app.canEdit && category === "drive" ? [addFolder, uploadButton] : []));
    renderList();
  }

  function matchingFiles() {
    const matching = items.filter(item => {
      if (category === "trash") {
        if (item.trashedBy !== item.id) return false;
      } else {
        if (item.trashedBy) return false;
        if (category === "starred" && !item.starred) return false;
        if (category === "drive" && !search && item.parent !== parent) return false;
      }
      return !search || item.name.toLocaleLowerCase().includes(search) || item.author?.toLocaleLowerCase().includes(search);
    });
    const compare = sortOptions.find(([key]) => key === sort.value)?.[2] ?? sortOptions[0][2];
    return matching.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "folder" ? -1 : 1;
      return compare(a, b) || compareNames(a.name, b.name) || a.id.localeCompare(b.id);
    });
  }

  async function preview(item) {
    const popup = modal(root, item.name);
    popup.body.append(element("p", { class: "fw-muted", text: `${formatSize(item.size)} · ${item.mime}` }));
    popup.body.append(element("div", { class: "fw-action-row" },
      button("Download", () => download(app, item).catch(error => visibleError(app, error)), { symbol: "download", primary: true }),
      button("Copy workspace link", () => copyLink(root, app, new URL(app.link("drive", item.id), location.href).href), { symbol: "link" })));
    const raster = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif", "image/bmp"]);
    if (raster.has(item.mime)) {
      const image = element("img", { class: "fw-preview-image", alt: item.name });
      const message = element("p", { class: "fw-muted", text: "Loading image preview…" });
      popup.body.prepend(image, message);
      popup.show();
      try {
        const result = await app.request(`/files/${encodeURIComponent(item.id)}/download`);
        if (!popup.dialog.open) return;
        const bytes = await result.arrayBuffer();
        if (!popup.dialog.open) return;
        const previewUrl = URL.createObjectURL(new Blob([bytes], { type: item.mime }));
        popup.dialog.addEventListener("close", () => URL.revokeObjectURL(previewUrl), { once: true });
        image.addEventListener("error", () => { message.textContent = "Preview unavailable. Download the file to open it."; }, { once: true });
        image.addEventListener("load", () => message.remove(), { once: true });
        image.src = previewUrl;
      } catch (error) {
        message.textContent = "Preview unavailable. Download the file to open it.";
        visibleError(app, error);
      }
      return;
    }
    if (/^text\//.test(item.mime) || ["application/json", "application/xml"].includes(item.mime)) {
      const message = element("p", { class: "fw-muted", text: "Loading text preview…" });
      popup.body.prepend(message);
      popup.show();
      try {
        const result = await app.request(`/files/${encodeURIComponent(item.id)}/download`);
        const bytes = await result.blob();
        const limit = 49152;
        const text = await bytes.slice(0, limit).text();
        if (!popup.dialog.open) return;
        message.replaceWith(element("pre", { class: "fw-preview-text", text: text || "This file is empty." }),
          ...(bytes.size > limit ? [element("p", { class: "fw-muted", text: "Download the file to read the rest." })] : []));
      } catch (error) {
        message.textContent = "Preview unavailable. Download the file to open it.";
        visibleError(app, error);
      }
      return;
    }
    popup.show();
  }

  function openItemActions(item) {
    const popup = modal(root, `Actions for ${item.name}`);
    popup.dialog.classList.add("fw-item-actions-dialog");
    const options = element("div", { class: "fw-item-actions" }, itemActions(item, "menu"));
    options.addEventListener("click", event => {
      if (event.target.closest("button")) popup.dialog.close();
    }, { capture: true });
    popup.body.append(options);
    popup.show();
  }

  function itemActions(item, placement = "list") {
    const encoded = encodeURIComponent(item.id);
    const inCard = placement === "card";
    const inMenu = placement === "menu";
    const more = () => button(`Actions for ${item.name}`, () => openItemActions(item), { symbol: "more", compact: true });
    if (category === "trash") {
      const restore = inMenu ? null : button("Restore", async () => {
        try { await app.request(`/files/${encoded}/restore`, json("PATCH", {})); await load(); app.notice("Drive item restored."); }
        catch (error) { visibleError(app, error); }
      });
      if (inCard) return [restore, app.role === "owner" ? more() : null];
      const purge = app.role === "owner" ? button("Delete permanently", () => confirmChange("Permanently delete item?",
        `Delete “${item.name}” and anything inside it? This cannot be undone.`, "Delete permanently", async () => {
          await app.request(`/files/${encoded}/purge`, { method: "DELETE" });
          app.notice("Drive item permanently deleted.");
        }), { symbol: inMenu ? "trash" : undefined }) : null;
      return [restore, purge];
    }
    const quick = inMenu ? [] : [
      button(item.starred ? "Remove star" : "Star item", async () => {
        try { await app.request(`/files/${encoded}/star`, json("PATCH", { starred: !item.starred })); await load(); }
        catch (error) { visibleError(app, error); }
      }, { symbol: "star", compact: true, active: Boolean(item.starred) }),
      item.kind === "file" ? button("Download file", () => download(app, item).catch(error => visibleError(app, error)), { symbol: "download", compact: true }) : null
    ];
    if (inCard) return [...quick, more()];
    return [...quick,
      button("Copy workspace link", () => copyLink(root, app, new URL(app.link("drive", item.id), location.href).href), { symbol: "link", compact: !inMenu }),
      app.canEdit ? button("Rename or move item", () => openFileForm(item), { symbol: "edit", compact: !inMenu }) : null,
      app.canEdit ? button("Move to Trash", () => confirmChange("Move to Trash?", `Move “${item.name}”${item.kind === "folder" ? " and its contents" : ""} to Trash?`,
        "Move to Trash", async () => { await app.request(`/files/${encoded}`, { method: "DELETE" }); app.notice("Drive item moved to Trash."); }),
      { symbol: "trash", compact: !inMenu }) : null
    ];
  }

  function renderList() {
    const visible = visibleItems = matchingFiles();
    itemCount.textContent = `${visible.length} ${visible.length === 1 ? "item" : "items"}`;
    const visibleIds = new Set(visible.map(item => item.id));
    for (const id of picked) if (!visibleIds.has(id)) picked.delete(id);
    if (!visible.length) {
      const title = search ? "No matching files" : category === "trash" ? "Trash is empty" : category === "starred" ? "No starred items" : "This folder is empty";
      const detail = search ? "Try another name or clear the search." : category === "trash" ? "Items moved to Trash appear here." :
        category === "starred" ? "Star a file or folder to find it here later." : app.canEdit ? "Drop files here or create a new folder." : "Your team has not added files here yet.";
      listing.replaceChildren(empty(category === "trash" ? "trash" : category === "starred" ? "star" : "folder", title, detail));
      syncSelection();
      return;
    }
    const grid = view === "grid";
    const rows = element("ul", { class: grid ? "fw-files fw-file-cards" : "fw-files", "aria-label": "Drive items" });
    const columns = grid ? null : element("div", { class: `fw-file-grid fw-file-columns${app.canEdit ? " fw-with-selection" : ""}`,
      "aria-hidden": "true" }, app.canEdit ? element("span") : null,
      element("span", { text: "Name" }), element("span", { text: "Last modified" }), element("span", { text: "Size" }), element("span"));
    for (const item of visible) {
      const checkbox = app.canEdit ? element("input", { type: "checkbox", value: item.id,
        "aria-label": `Select ${item.name}`, "data-file-selection": "" }) : null;
      checkbox?.addEventListener("change", () => {
        if (!checkbox.checked) picked.delete(item.id);
        else if (picked.size < MAX_BULK_ITEMS) picked.add(item.id);
        else app.notice(`Select up to ${MAX_BULK_ITEMS} items at a time.`, true);
        syncSelection();
      });
      const metadata = item.kind === "folder" ? "Folder" : formatSize(item.size);
      const path = search && item.parent ? folderPath(items, item.parent).map(folder => folder.name).join(" / ") : "";
      const title = element("span", { class: "fw-file-title" },
        element("strong", { text: item.name }), element("small", { class: "fw-file-desktop-meta", text: path || item.author || metadata }),
        element("small", { class: "fw-file-mobile-meta", text: `${metadata} · ${path || compactDate(item.updatedAt)}` }));
      const previewControl = element(category === "trash" ? "div" : "button", { class: "fw-file-name", title: item.name },
        element("span", { class: `fw-file-icon ${item.kind === "folder" ? "fw-folder-icon" : ""}` }, icon(item.kind)), title);
      if (category !== "trash") {
        previewControl.type = "button";
        previewControl.addEventListener("click", () => {
          if (item.kind === "folder") setSection("drive", item.id);
          else { selected = item.id; void preview(item).catch(error => visibleError(app, error)); }
        });
      }
      const modified = grid ? null : element("time", { class: "fw-file-date", text: compactDate(item.updatedAt), dateTime: item.updatedAt, title: displayDate(item.updatedAt) });
      const size = grid ? null : element("span", { class: "fw-file-size", text: item.kind === "folder" ? "—" : formatSize(item.size) });
      rows.append(element("li", { class: `${grid ? "fw-file-card" : "fw-file-grid"} fw-file-row${app.canEdit ? " fw-with-selection" : ""}${item.id === selected ? " fw-selected" : ""}` },
        checkbox, previewControl, modified, size, element("div", { class: "fw-row-actions" }, itemActions(item, grid ? "card" : "list"))));
    }
    listing.replaceChildren(...(columns ? [columns, rows] : [rows]));
    syncSelection();
  }

  listing.append(element("p", { class: "fw-loading", text: "Loading Drive…" }));
  try {
    await load();
    const detail = items.find(item => item.id === app.detail && !item.trashedBy);
    if (detail && !app.controller.signal.aborted) {
      setSection("drive", detail.kind === "folder" ? detail.id : detail.parent);
      if (detail.kind === "file") void preview(detail).catch(error => visibleError(app, error));
    } else if (app.detail) {
      app.notice("That file or folder is unavailable.", true);
    }
  } catch (error) {
    const retry = empty("drive", "Drive could not load", "Refresh to try again.");
    retry.append(button("Retry", () => load().catch(error => visibleError(app, error)), { symbol: "refresh" }));
    listing.replaceChildren(retry);
    visibleError(app, error);
  }
}

export async function mountMail(root, app) {
  app = withDriveDemo(app);
  const compose = button("New message", () => composeMessage().catch(error => visibleError(app, error)), { symbol: "plus", primary: true });
  const { rail, content } = shell(root, "Mail", "Private messages between workspace members.", "mail", compose);
  const railTabs = element("nav", { class: "fw-tabs", "aria-label": "Mailbox folders" });
  const toolbar = element("div", { class: "fw-toolbar" });
  const mailboxTitle = element("strong");
  const itemCount = element("span", { class: "fw-item-count" });
  const panel = element("div", { class: "fw-listing" });
  const search = element("input", { type: "search", placeholder: "Search mail", "aria-label": "Search mail" });
  const refresh = button("Refresh mail", async () => { try { await load(); } catch (error) { visibleError(app, error); } },
    { symbol: "refresh", compact: true });
  rail.append(railTabs);
  content.append(toolbar, panel);
  toolbar.append(element("div", { class: "fw-mail-location" }, mailboxTitle, itemCount),
    element("div", { class: "fw-mail-tools" }, element("label", { class: "fw-search" }, icon("search"), search), refresh));
  let folder = "inbox";
  let messages = [];
  let drafts = [];
  let opened = null;
  let composeOpening = false;
  let loadGeneration = 0;
  let detailGeneration = 0;
  const locations = [["inbox", "Inbox", "inbox"], ["drafts", "Drafts", "edit"], ["sent", "Sent", "send"], ["archive", "Archive", "archive"]];

  function paintTabs() {
    const unread = messages.filter(message => message.isRecipient && !message.readAt && !message.archivedAt).length;
    railTabs.replaceChildren(...locations.map(([key, label, symbol]) => button(
      key === "inbox" && unread ? `${label} (${unread})` : key === "drafts" && drafts.length ? `${label} (${drafts.length})` : label,
      () => {
        folder = key;
        opened = null;
        detailGeneration++;
        paint();
      }, { symbol, active: folder === key }
    )));
  }

  async function load() {
    const generation = ++loadGeneration;
    const [mailbox, saved] = await Promise.all([app.request("/mail"), app.request("/mail/drafts")]);
    if (generation !== loadGeneration || app.controller.signal.aborted) return;
    messages = mailbox.messages;
    drafts = saved.drafts;
    if (opened) paintTabs();
    else paint();
  }

  function paint() {
    paintTabs();
    toolbar.hidden = false;
    mailboxTitle.textContent = locations.find(([key]) => key === folder)[1];
    const query = search.value.trim().toLocaleLowerCase();
    if (folder === "drafts") {
      const matches = drafts.filter(draft => [draft.subject, draft.preview].some(value => value.toLocaleLowerCase().includes(query)));
      itemCount.textContent = `${matches.length} ${matches.length === 1 ? "draft" : "drafts"}`;
      if (!matches.length) {
        panel.replaceChildren(empty("edit", query ? "No matching drafts" : "No drafts", query ?
          "Try another search." : "Choose Save draft while writing a message to finish it later."));
        return;
      }
      const rows = element("ul", { class: "fw-mails", "aria-label": "Draft messages" });
      for (const draft of matches) {
        const edit = element("button", { type: "button", class: "fw-message-select" },
          element("span", { class: "fw-mail-from" },
            element("span", { class: "fw-person-mark fw-draft-mark" }, icon("edit")), element("span", { class: "fw-contact-name", text: "Draft" })),
          element("span", { class: "fw-mail-summary" },
            element("strong", { text: draft.subject || "(No subject)" }), element("small", { text: draft.preview })),
          element("span", { class: "fw-mail-meta" },
            element("time", { dateTime: draft.updatedAt, title: displayDate(draft.updatedAt), text: compactDate(draft.updatedAt, true) })));
        edit.addEventListener("click", () => composeMessage(null, false, draft.id).catch(error => visibleError(app, error)));
        rows.append(element("li", {}, edit));
      }
      panel.replaceChildren(rows);
      return;
    }
    const selected = messages.filter(message => {
      const correctFolder = folder === "archive" ? Boolean(message.archivedAt) : !message.archivedAt &&
        (folder === "sent" ? message.senderId === app.person.id : Boolean(message.isRecipient));
      return correctFolder && (!query || [message.subject, message.preview, message.sender, ...message.recipients.map(person => person.name)]
        .some(value => value.toLocaleLowerCase().includes(query)));
    });
    itemCount.textContent = `${selected.length} ${selected.length === 1 ? "message" : "messages"}`;
    if (!selected.length) {
      panel.replaceChildren(empty("inbox", query ? "No matching messages" : folder === "inbox" ? "Inbox is empty" :
        folder === "archive" ? "Archive is empty" : "No sent messages", query ? "Try another search." :
        "Workspace messages appear here as your team sends them."));
      return;
    }
    const rows = element("ul", { class: "fw-mails", "aria-label": "Messages" });
    for (const message of selected) {
      const contact = folder === "sent" || message.senderId === app.person.id ? message.recipients.map(person => person.name).join(", ") : message.sender;
      const unread = Boolean(message.isRecipient && !message.readAt);
      const select = element("button", { type: "button", class: `fw-message-select${unread ? " fw-unread" : ""}` },
        element("span", { class: "fw-mail-from" }, personMark(contact),
          element("span", { class: "fw-contact-name", text: contact }), unread ? element("span", { class: "fw-mail-dot", title: "Unread", "aria-label": "Unread" }) : null),
        element("span", { class: "fw-mail-summary" }, element("strong", { text: message.subject }), element("small", { text: message.preview })),
        element("span", { class: "fw-mail-meta" },
          message.attachments.length ? element("span", { class: "fw-mail-attachment", title: "Has attachments", "aria-label": "Has attachments" }, icon("link")) : null,
          element("time", { text: compactDate(message.sentAt, true), title: displayDate(message.sentAt), dateTime: message.sentAt })));
      select.addEventListener("click", () => openMessage(message.id).catch(error => visibleError(app, error)));
      rows.append(element("li", {}, select));
    }
    panel.replaceChildren(rows);
  }

  async function openMessage(id) {
    const generation = ++detailGeneration;
    opened = id;
    const existing = messages.find(message => message.id === id);
    const { messages: thread } = await app.request(`/mail/${encodeURIComponent(id)}`);
    if (generation !== detailGeneration || app.controller.signal.aborted) return;
    const focus = thread.find(message => message.id === id) ?? thread.at(-1);
    if (!focus) return;
    if (focus.isRecipient && !focus.readAt) {
      await app.request(`/mail/${encodeURIComponent(focus.id)}`, json("PATCH", { read: true }));
      focus.readAt = new Date().toISOString();
      if (existing) existing.readAt = focus.readAt;
    }
    if (generation !== detailGeneration || app.controller.signal.aborted) return;
    paintTabs();
    toolbar.hidden = true;
    const back = button("Back to messages", () => { opened = null; detailGeneration++; paint(); });
    const archive = button(focus.archivedAt ? "Restore to mailbox" : "Archive message", async () => {
      try {
        await app.request(`/mail/${encodeURIComponent(focus.id)}`, json("PATCH", { archived: !focus.archivedAt }));
        opened = null;
        detailGeneration++;
        await load();
        app.notice(focus.archivedAt ? "Message restored." : "Message archived.");
      } catch (error) { visibleError(app, error); }
    }, { symbol: "archive" });
    const unread = focus.isRecipient ? button("Mark unread", async () => {
      try {
        await app.request(`/mail/${encodeURIComponent(focus.id)}`, json("PATCH", { read: false }));
        opened = null;
        detailGeneration++;
        await load();
      } catch (error) { visibleError(app, error); }
    }) : null;
    const top = element("div", { class: "fw-thread-head" },
      element("div", { class: "fw-action-row" }, back, archive, unread),
      element("h3", { text: focus.subject }));
    const threadPanel = element("div", { class: "fw-thread" }, top);
    for (const message of thread) {
      const canReply = message.senderId !== app.person.id;
      const detail = element("article", { class: "fw-mail-detail" },
        element("header", { class: "fw-mail-detail-head" },
          element("div", { class: "fw-mail-sender" }, personMark(message.sender),
            element("div", {}, element("strong", { text: message.sender }),
              element("p", { text: `To ${message.recipients.map(person => person.name).join(", ")}` }))),
          element("time", { text: displayDate(message.sentAt), dateTime: message.sentAt })),
        element("p", { class: "fw-mail-body", text: message.message }));
      if (message.attachments.length) {
        const attached = element("div", { class: "fw-attachments" });
        for (const file of message.attachments) attached.append(button(file.name, () => download(app, file).catch(error => visibleError(app, error)), { symbol: "download" }));
        detail.append(attached);
      }
      if (canReply) detail.append(element("div", { class: "fw-action-row" },
        button("Reply", () => composeMessage(message).catch(error => visibleError(app, error))),
        message.recipients.filter(person => person.id !== app.person.id).length ?
          button("Reply all", () => composeMessage(message, true).catch(error => visibleError(app, error))) : null));
      threadPanel.append(detail);
    }
    panel.replaceChildren(threadPanel);
  }

  async function composeMessage(reply = null, replyAll = false, draftId = null) {
    if (composeOpening || root.querySelector("dialog[data-compose]")) return;
    composeOpening = true;
    try {
      const [roster, drive, draft] = await Promise.all([app.members(), app.request("/files"),
        draftId ? app.request(`/mail/drafts/${encodeURIComponent(draftId)}`) : null]);
      if (draft?.replyTo) {
        const { messages: thread } = await app.request(`/mail/${encodeURIComponent(draft.replyTo)}`);
        reply = thread.find(message => message.id === draft.replyTo) ?? null;
      }
      if (app.controller.signal.aborted) return;
      showComposer(roster, drive, reply, replyAll, draft);
    } finally { composeOpening = false; }
  }

  function showComposer(roster, drive, reply, replyAll, draft) {
    const eligible = roster.filter(person => person.id !== app.person.id);
    const chosen = new Set(draft?.recipients ?? (reply ? [reply.senderId, ...(replyAll ? reply.recipients.map(person => person.id) : [])] : []));
    const possible = reply ? eligible.filter(person => person.id === reply.senderId || reply.recipients.some(recipient => recipient.id === person.id)) : eligible;
    let busy = false;
    let original = "";
    const subject = element("input", { name: "subject", maxLength: 120, required: true,
      value: draft?.subject ?? (reply ? (/^Re:/i.test(reply.subject) ? reply.subject : `Re: ${reply.subject}`).slice(0, 120) : "") });
    const message = element("textarea", { name: "message", required: true, maxLength: 8000, rows: 7,
      placeholder: "Write your message", value: draft?.message ?? "" });
    const submit = element("button", { type: "submit", class: "fw-button fw-primary", disabled: !possible.length }, icon("send"), "Send message");
    const errorStatus = element("p", { class: "fw-error", role: "status" });
    const to = element("fieldset", { class: "fw-recipients" }, element("legend", { text: "Recipients" }));
    const recipientOptions = element("div", { class: "fw-recipient-options" });
    for (const person of possible) {
      recipientOptions.append(element("label", { "data-filter": `${person.name} ${person.email ?? ""}`.toLocaleLowerCase() },
        element("input", { type: "checkbox", name: "recipient", value: person.id, checked: chosen.has(person.id) }),
        element("span", {}, element("strong", { text: person.name }), person.email ? element("small", { text: person.email }) : null)));
    }
    if (possible.length > 5) to.append(filterOptions(recipientOptions, "Find a teammate"));
    if (!possible.length) to.append(element("p", { class: "fw-muted", text: reply ?
      "There are no reachable recipients for this reply." : "Invite a teammate before sending workspace mail." }));
    to.append(recipientOptions);
    const savedAttachments = new Set(draft?.attachments ?? []);
    const attachmentCaption = element("summary", { text: "Attach files from Drive" });
    const attachmentList = element("details", { class: "fw-attach-picker", open: savedAttachments.size > 0 }, attachmentCaption);
    const files = drive.items.filter(file => file.kind === "file" && !file.trashedBy).slice(0, 1000);
    if (!files.length) attachmentList.append(element("p", { class: "fw-muted", text: "No files are available in Drive." }));
    else {
      const choices = element("div", { class: "fw-attachment-options" });
      for (const file of files) choices.append(element("label", { "data-filter": file.name.toLocaleLowerCase() },
        element("input", { type: "checkbox", value: file.id, name: "attachment", checked: savedAttachments.has(file.id) }), file.name));
      if (files.length > 4) attachmentList.append(filterOptions(choices, "Find a Drive file"));
      attachmentList.append(choices);
    }
    const form = element("form", { class: "fw-form" }, to, field("Subject", subject), field("Message", message), attachmentList, errorStatus);
    const readCompose = () => {
      const fields = new FormData(form);
      return {
        subject: subject.value, message: message.value, recipients: fields.getAll("recipient"),
        attachments: fields.getAll("attachment"), replyTo: reply?.id ?? null
      };
    };
    const popup = modal(root, draft ? "Edit draft" : reply ? "Reply to message" : "New workspace message",
      () => !busy && (JSON.stringify(readCompose()) === original || confirm("Discard your unsaved changes?")));
    popup.dialog.setAttribute("data-compose", "");
    original = JSON.stringify(readCompose());
    const updateAttachments = () => {
      const count = readCompose().attachments.length;
      attachmentCaption.textContent = count ? `Attach files from Drive (${count})` : "Attach files from Drive";
    };
    updateAttachments();
    attachmentList.addEventListener("change", updateAttachments);
    if (draft && (readCompose().recipients.length < chosen.size || readCompose().attachments.length < savedAttachments.size)) {
      errorStatus.textContent = "Some saved recipients or attachments are no longer available.";
    }
    const discard = draft ? button("Discard draft", () => {
      if (confirm("Permanently discard this draft?")) void saveCompose("discard");
    }) : null;
    const saveDraft = button("Save draft", () => saveCompose("save"));
    const cancel = button("Cancel", popup.close);
    form.append(element("div", { class: "fw-form-actions" }, discard, cancel, saveDraft, submit));

    function filterOptions(options, label) {
      const search = element("input", { type: "search", placeholder: label, "aria-label": label, class: "fw-option-search" });
      search.addEventListener("input", () => {
        const query = search.value.trim().toLocaleLowerCase();
        for (const option of options.children) option.hidden = !option.getAttribute("data-filter").includes(query);
      });
      return search;
    }

    async function saveCompose(action) {
      if (busy) return;
      const data = readCompose();
      if (action !== "discard" && (data.recipients.length > 20 || data.attachments.length > 8 ||
        (action === "send" && !data.recipients.length))) {
        errorStatus.textContent = action === "send" ? "Choose 1 to 20 recipients and up to 8 attachments." : "Choose up to 20 recipients and 8 attachments.";
        return;
      }
      busy = true;
      for (const input of form.elements) input.disabled = true;
      errorStatus.textContent = "";
      try {
        const path = draft ? `/mail/drafts/${encodeURIComponent(draft.id)}` : "/mail/drafts";
        if (action === "discard") {
          await app.request(path, json("DELETE", { revision: draft.revision }));
          drafts = drafts.filter(item => item.id !== draft.id);
        } else if (action === "save") {
          const saved = await app.request(path, json(draft ? "PATCH" : "POST", { ...data, revision: draft?.revision }));
          drafts = [{ ...saved, preview: saved.message.slice(0, 220) }, ...drafts.filter(item => item.id !== saved.id)];
        } else {
          await app.request("/mail", json("POST", { ...data, draftId: draft?.id, draftRevision: draft?.revision }));
          if (draft) drafts = drafts.filter(item => item.id !== draft.id);
        }
        popup.dialog.close();
        folder = action === "send" ? "sent" : "drafts";
        opened = null;
        detailGeneration++;
        paint();
        if (action === "send") {
          await load().catch(error => visibleError(app, error));
          app.notice(app.demo ? "Demo message saved." : "Workspace message sent.");
        } else app.notice(action === "save" ? "Draft saved." : "Draft discarded.");
      } catch (error) {
        errorStatus.textContent = error.message;
      } finally {
        for (const input of form.elements) input.disabled = false;
        submit.disabled = !possible.length;
        busy = false;
      }
    }
    form.addEventListener("submit", async event => {
      event.preventDefault();
      await saveCompose("send");
    });
    popup.body.append(form);
    popup.show();
  }

  search.addEventListener("input", () => { if (!opened) paint(); });
  panel.append(element("p", { class: "fw-loading", text: "Loading mail…" }));
  let timer;
  app.controller.signal.addEventListener("abort", () => clearInterval(timer), { once: true });
  try {
    await load();
    if (app.detail && !app.controller.signal.aborted) await openMessage(app.detail);
    if (!app.controller.signal.aborted) timer = setInterval(() => {
      if (!document.hidden && !opened) void load().catch(() => {});
    }, 15000);
  } catch (error) {
    opened = null;
    paint();
    visibleError(app, error);
  }
}
