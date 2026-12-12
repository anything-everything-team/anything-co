import { editorHistory } from "./editor-history-api.js"
import { editorTemplates } from "./editor-templates.js"

export function element(tag, text, className) {
  const node = document.createElement(tag)
  if (text != null) node.textContent = text
  if (className) node.className = className
  return node
}

export function button(text, click, className = "ao-button") {
  const node = element("button", text, className)
  node.type = "button"
  node.addEventListener("click", click)
  return node
}

export function field(tag, label, value = "") {
  const control = element(tag)
  control.value = value
  control.setAttribute("aria-label", label)
  return control
}

export function labeled(label, control) {
  const group = element("label", label, "ao-editor-field")
  group.append(control)
  return group
}

export function toolGroup(label, ...tools) {
  const group = element("div", null, "ao-editor-tool-group")
  group.setAttribute("role", "group")
  group.setAttribute("aria-label", label)
  group.append(...tools)
  return group
}

export function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = element("a")
  link.download = name
  link.href = url
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const filename = name => name.trim().replace(/[<>:"/\\|?*\u0000-\u001f]+/g, "-").slice(0, 80) || "Untitled"
export const htmlEscape = text => String(text).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch])

export async function mountEditor(root, app, settings) {
  const { label, singular, kind, initial, edit } = settings
  const signal = app.controller?.signal
  const shell = element("section", null, `ao-editors ao-editors-${kind}`)
  root.replaceChildren(shell)
  let dispose = () => {}
  let renderId = 0
  let requestedId = app.detail ?? app.itemId
  const revisions = editorHistory(app)

  async function library(resetRoute = false) {
    dispose()
    if (resetRoute && app.link) history.replaceState(history.state, "", app.link(kind))
    const transaction = ++renderId
    const head = element("header", null, "ao-editors-head")
    const intro = element("p", settings.description)
    const left = element("div")
    left.append(element("h1", label), intro)
    head.append(left)
    shell.replaceChildren(head)
    const search = field("input", `Search ${label.toLowerCase()}`)
    search.type = "search"
    search.placeholder = `Search ${label.toLowerCase()}`
    search.className = "ao-editor-search"
    const grid = element("ul", null, "ao-editor-library")
    const empty = element("p", `Loading ${label.toLowerCase()}…`, "ao-editor-empty")
    empty.setAttribute("role", "status")
    const listHeading = element("h2", "Workspace files")
    listHeading.id = `ao-${kind}-workspace-files`
    const actions = element("div", null, "ao-editor-library-head")
    const sort = field("select", "Sort files")
    sort.append(new Option("Last edited", "updated"), new Option("Title A–Z", "title"))
    const templates = element("details", null, "ao-editor-template-list")
    templates.open = true
    templates.append(element("summary", "Use a template"))
    let entries = []
    const filters = element("div", null, "ao-editor-library-filters")
    filters.append(search, sort)
    actions.append(listHeading, filters)
    if (app.canEdit) {
      let creating = false
      async function create(target, title, data) {
        if (creating) return
        creating = true
        target.disabled = true
        try {
          const item = await app.create(kind, title, data)
          if (!signal?.aborted && transaction === renderId) open(item)
        } catch (error) { app.notice(error.message, true) }
        finally {
          target.disabled = false
          creating = false
        }
      }
      const blank = button(`New ${singular}`, () => create(blank, `Untitled ${singular}`, initial()), "ao-button ao-primary")
      const options = element("div", null, "ao-editor-template-options")
      for (const template of editorTemplates[kind]) {
        const preset = button("", () => create(preset, template.title, structuredClone(template.data)), "ao-editor-file")
        const copy = element("span", null, "ao-editor-file-text")
        copy.append(element("strong", template.title), element("small", template.description))
        const preview = element("span", null, "ao-preset-preview")
        preview.setAttribute("aria-hidden", "true")
        preset.append(preview, copy)
        options.append(preset)
      }
      head.append(blank)
      templates.append(options)
    }
    if (app.canEdit) shell.append(templates)
    const libraryPanel = element("section", null, "ao-editor-library-panel")
    libraryPanel.setAttribute("aria-labelledby", listHeading.id)
    libraryPanel.append(actions, empty, grid)
    shell.append(libraryPanel)
    function draw() {
      const query = search.value.toLowerCase().trim()
      const visible = entries.filter(item => item.title.toLowerCase().includes(query))
      if (sort.value === "title") visible.sort((a, b) => a.title.localeCompare(b.title))
      empty.hidden = visible.length > 0
      empty.textContent = query ? "No matching files." : `No ${label.toLowerCase()} yet.`
      grid.replaceChildren()
      for (const item of visible) {
        const date = formattedDate(item.updatedAt, false)
        const box = button("", () => open(item), "ao-editor-file")
        const icon = element("span", settings.mark, "ao-editor-file-mark")
        icon.setAttribute("aria-hidden", "true")
        const text = element("span", null, "ao-editor-file-text")
        text.append(element("strong", item.title))
        if (date) text.append(element("small", `Updated ${date}`))
        box.append(icon, text)
        const row = element("li")
        row.append(box)
        grid.append(row)
      }
    }
    try {
      entries = await app.list(kind)
      if (signal?.aborted || transaction !== renderId) return
      const requested = requestedId && entries.find(item => item.id === requestedId)
      requestedId = null
      if (requested) { open(requested); return }
      entries = [...entries].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
      search.addEventListener("input", draw)
      sort.addEventListener("change", draw)
      draw()
    } catch (error) {
      if (!signal?.aborted && transaction === renderId) empty.textContent = error.message
    }
  }

  function open(start) {
    dispose()
    if (app.link) history.replaceState(history.state, "", app.link(kind, start.id))
    const transaction = ++renderId
    let item = start
    let changes = 0
    let saved = 0
    let timer
    let inflight
    let closed = false
    let closeHistory = () => {}
    const head = element("header", null, "ao-editor-top")
    const identity = element("div", null, "ao-editor-identity")
    const controls = element("div", null, "ao-editor-actions ao-editor-file-actions")
    controls.setAttribute("role", "group")
    controls.setAttribute("aria-label", "File controls")
    const status = element("span", "All changes saved", "ao-editor-state")
    status.setAttribute("role", "status")
    const title = field("input", `${singular} title`, item.title)
    title.className = "ao-editor-title"
    title.maxLength = 130
    title.readOnly = !app.canEdit
    const save = button("Save", () => { void commit() }, "ao-button ao-primary")
    save.setAttribute("aria-keyshortcuts", "Control+S Meta+S")
    save.title = "Save (Ctrl+S or ⌘S)"
    const name = () => title.value.trim() || `Untitled ${singular}`
    const body = element("div", null, "ao-editor-body")
    const back = button(`All ${label.toLowerCase()}`, async () => {
      clearTimeout(timer)
      if (inflight) await inflight
      if (changes !== saved) await commit()
      if (changes !== saved && !window.confirm("Leave without saving these changes?")) return
      if (!closed) void library(true)
    }, "ao-button ao-editor-back")
    const arrow = element("span", "←", "ao-editor-back-arrow")
    arrow.setAttribute("aria-hidden", "true")
    back.prepend(arrow)
    const mark = element("span", settings.mark, "ao-editor-file-mark")
    mark.setAttribute("aria-hidden", "true")
    const titleGroup = element("div", null, "ao-editor-title-group")
    titleGroup.append(mark, title)
    identity.append(back, titleGroup)
    head.append(identity, controls)
    controls.append(status)
    const focusLabel = element("span", "Focus mode")
    const escapeHint = element("kbd", "Esc", "ao-editor-focus-key")
    escapeHint.hidden = true
    escapeHint.setAttribute("aria-hidden", "true")
    const focusToggle = button("", () => setFocusMode(!shell.hasAttribute("data-focus-mode")), "ao-button ao-editor-focus-toggle")
    focusToggle.title = "Give the editor more room"
    focusToggle.append(focusLabel, escapeHint)
    const fileActions = []
    if (app.canEdit) {
      const remove = button("Delete", async () => {
        if (!window.confirm(`Delete “${name()}”?`)) return
        clearTimeout(timer)
        if (inflight) await inflight
        remove.disabled = true
        try {
          await app.remove(item)
          if (!closed) void library(true)
        } catch (error) { app.notice(error.message, true) }
        finally { remove.disabled = false }
      }, "ao-button ao-editor-delete")
      const copy = button("Make a copy", async () => {
        const nextTitle = `Copy of ${name()}`.slice(0, title.maxLength)
        copy.disabled = true
        try {
          const duplicate = await app.create(kind, nextTitle, readContent(nextTitle))
          if (!closed && !signal?.aborted) open(duplicate)
        } catch (error) { app.notice(error.message, true) }
        finally { copy.disabled = false }
      })
      controls.append(save)
      fileActions.push(copy, remove)
    } else {
      status.textContent = "View only"
    }
    controls.append(focusToggle)
    const historyButton = button("Version history", () => {
      closeHistory = showVersionHistory(shell, {
        item, app, edit, revisions, trigger: historyButton,
        async restore(revision) {
          if (inflight) await inflight
          if (changes !== saved) await commit()
          if (closed || signal?.aborted) return
          if (changes !== saved) throw new Error("Save or recover your current edits before restoring a version.")
          const restored = await revisions.restore(item, revision)
          if (closed || signal?.aborted) return
          open(restored)
          app.notice(`Version ${revision} restored as a new version.`)
        }
      })
    })
    if (app.link) controls.append(button("Copy link", async () => {
      const url = new URL(app.link(kind, item.id), location.origin).href
      try { await navigator.clipboard.writeText(url); app.notice("File link copied.") }
      catch { window.prompt("Copy this file link", url) }
    }, "ao-button ao-editor-share"))
    if (app.canEdit) controls.append(historyButton, ...fileActions)
    shell.replaceChildren(head, body)
    const tool = edit(body, { item, title: name, change, app })
    title.addEventListener("input", change)
    let draftWarning
    const guard = event => {
      if (changes === saved) return
      if (draftWarning) {
        try { sessionStorage.setItem(draftWarning.key, JSON.stringify(draftWarning)) } catch {}
      }
      event.preventDefault()
      event.returnValue = true
    }
    if (app.canEdit) window.addEventListener("beforeunload", guard)
    dispose = () => {
      if (closed) return
      closed = true
      clearTimeout(timer)
      setFocusMode(false)
      closeHistory()
      shell.removeEventListener("keydown", saveKey)
      if (draftWarning && app.canEdit) {
        try { sessionStorage.setItem(draftWarning.key, JSON.stringify(draftWarning)) } catch {}
      }
      if (app.canEdit) window.removeEventListener("beforeunload", guard)
      tool.dispose?.()
    }
    signal?.addEventListener("abort", dispose, { once: true })
    shell.addEventListener("keydown", saveKey)

    function setFocusMode(enabled) {
      if (enabled === shell.hasAttribute("data-focus-mode")) return
      const previousPosition = window.scrollY > 0 && !closed ? body.getBoundingClientRect().top : null
      shell.toggleAttribute("data-focus-mode", enabled)
      focusLabel.textContent = enabled ? "Exit focus mode" : "Focus mode"
      focusToggle.title = enabled ? "Exit focus mode (Esc)" : "Give the editor more room"
      escapeHint.hidden = !enabled
      if (enabled) window.addEventListener("keydown", exitFocusKey)
      else window.removeEventListener("keydown", exitFocusKey)
      if (previousPosition !== null) window.scrollBy(0, body.getBoundingClientRect().top - previousPosition)
    }

    function exitFocusKey(event) {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("dialog[open]")) return
      event.preventDefault()
      setFocusMode(false)
      focusToggle.focus({ preventScroll: true })
    }

    function saveKey(event) {
      if (app.canEdit && !event.defaultPrevented && (event.ctrlKey || event.metaKey) &&
          !event.target.closest("dialog[open]") && event.key.toLowerCase() === "s") {
        event.preventDefault()
        void commit()
      }
    }
    function change() {
      if (!app.canEdit || signal?.aborted || closed) return
      changes++
      status.textContent = "Unsaved changes"
      const key = `anything-office-draft:${app.space?.id}:${item.id}`
      try { draftWarning = { key, title: name(), data: structuredClone(tool.data()), rev: item.rev } } catch {}
      clearTimeout(timer)
      timer = setTimeout(() => { void commit() }, 1000)
    }
    function readContent(nextTitle) {
      const data = structuredClone(tool.data())
      if (new TextEncoder().encode(JSON.stringify({ title: nextTitle, data })).length > 112000) {
        throw new Error("This file is too large to save. Remove some content or split it into two files.")
      }
      return data
    }
    async function commit() {
      if (!app.canEdit || closed || signal?.aborted || changes === saved || inflight) return
      const sequence = changes
      const nextTitle = name()
      let data
      try {
        data = readContent(nextTitle)
      } catch (error) {
        status.textContent = "Unsaved changes"
        app.notice(error.message, true)
        return
      }
      clearTimeout(timer)
      save.disabled = true
      status.textContent = "Saving…"
      let completed = false
      inflight = (async () => {
        try {
          const updated = await app.update(item, nextTitle, data)
          revisions.remember(item, updated)
          if (signal?.aborted || closed || transaction !== renderId) return
          item = updated
          saved = sequence
          completed = true
          if (sequence === changes) {
            try { if (draftWarning) sessionStorage.removeItem(draftWarning.key) } catch {}
            draftWarning = null
          } else if (draftWarning) draftWarning.rev = item.rev
          status.textContent = sequence === changes ? "All changes saved" : "Unsaved changes"
        } catch (error) {
          if (!closed && !signal?.aborted) {
            status.textContent = "Couldn’t save"
            app.notice(error.message, true)
          }
        }
      })()
      await inflight
      inflight = null
      save.disabled = false
      if (completed && !closed && changes !== saved) timer = setTimeout(() => { void commit() }, 150)
    }
    if (app.canEdit) {
      try {
        const draft = JSON.parse(sessionStorage.getItem(`anything-office-draft:${app.space?.id}:${item.id}`))
        if (draft && draft.rev === item.rev && tool.restore) {
          title.value = draft.title ?? item.title
          tool.restore(draft.data)
          draftWarning = draft
          changes++
          status.textContent = "Recovered unsaved draft"
        }
      } catch {}
    }
  }
  return library()
}

function formattedDate(value, includeTime = true) {
  const date = new Date(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)
    ? value.replace(" ", "T") + "Z"
    : value)
  if (Number.isNaN(date.getTime())) return ""
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium", ...(includeTime ? { timeStyle: "short" } : {})
  }).format(date)
}

function showVersionHistory(root, { item, app, edit, revisions, trigger, restore }) {
  const dialog = element("dialog", null, "ao-editor-history")
  const head = element("header", null, "ao-editor-history-head")
  const headline = element("h2", "Version history")
  const status = element("p", "Loading versions…", "ao-editor-state")
  status.setAttribute("role", "status")
  const close = button("Close", () => dialog.close())
  const list = element("div", null, "ao-editor-history-list")
  list.setAttribute("aria-label", "Earlier saved versions")
  const area = element("div", null, "ao-editor-history-preview")
  const layout = element("div", null, "ao-editor-history-layout")
  const footer = element("footer", null, "ao-editor-actions")
  const restoreButton = button("Restore this version", applyVersion, "ao-button ao-primary")
  const feedback = element("p", "", "ao-editor-state")
  feedback.setAttribute("role", "status")
  feedback.hidden = true
  restoreButton.disabled = true
  let choice
  let selection = 0
  let rendered
  let working = false
  const choices = []
  const headingGroup = element("div")
  headingGroup.append(headline, status)
  head.append(headingGroup, close)
  layout.append(list, area)
  footer.append(restoreButton, feedback)
  dialog.setAttribute("aria-label", "Version history")
  dialog.append(head, layout, footer)
  layout.hidden = true
  footer.hidden = true
  dialog.addEventListener("cancel", event => { if (working) event.preventDefault() })
  dialog.addEventListener("close", () => {
    cleanup()
    if (root.contains(trigger)) trigger.focus()
  }, { once: true })
  root.append(dialog)
  dialog.showModal()
  void load()

  function cleanup() {
    rendered?.dispose?.()
    rendered = null
    dialog.remove()
  }

  async function load() {
    try {
      const { current, revisions: entries } = await revisions.list(item)
      if (!dialog.open || !dialog.isConnected) return
      status.textContent = `Current version ${current.rev} · ${formattedDate(current.updatedAt)}`
      if (!entries.length) {
        status.textContent = `Current version ${current.rev}. Earlier versions will appear after new edits are saved.`
        return
      }
      layout.hidden = false
      footer.hidden = false
      for (const entry of entries) {
        const option = button("", () => view(entry, option), "ao-editor-file")
        option.setAttribute("aria-pressed", "false")
        const copy = element("span", null, "ao-editor-file-text")
        copy.append(element("strong", `Version ${entry.rev}`), element("small", formattedDate(entry.updatedAt)))
        option.title = entry.title
        option.append(copy)
        choices.push(option)
        list.append(option)
      }
      await view(entries[0], choices[0])
    } catch (error) {
      if (dialog.open && dialog.isConnected) status.textContent = error.message
    }
  }

  async function view(entry, option) {
    const attempt = ++selection
    choice = null
    restoreButton.disabled = true
    feedback.hidden = true
    for (const node of choices) node.setAttribute("aria-pressed", String(node === option))
    rendered?.dispose?.()
    rendered = null
    const loading = element("p", "Loading version…", "ao-editor-state")
    loading.setAttribute("role", "status")
    area.replaceChildren(loading)
    try {
      const file = await revisions.preview(item, entry.rev)
      if (attempt !== selection || !dialog.open || !dialog.isConnected) return
      const body = element("div")
      area.replaceChildren(element("h3", file.title), body)
      rendered = edit(body, { item: file, app: { ...app, canEdit: false }, title: () => file.title, change() {} })
      choice = entry.rev
      restoreButton.disabled = false
    } catch (error) {
      if (attempt === selection && dialog.open && dialog.isConnected) loading.textContent = error.message
    }
  }

  async function applyVersion() {
    if (!choice || working) return
    const version = choice
    working = true
    close.disabled = true
    restoreButton.disabled = true
    for (const option of choices) option.disabled = true
    feedback.textContent = `Restoring version ${version}…`
    feedback.hidden = false
    try { await restore(version) }
    catch (error) { feedback.textContent = error.message }
    finally {
      working = false
      if (dialog.isConnected) {
        close.disabled = false
        restoreButton.disabled = false
        for (const option of choices) option.disabled = false
      }
    }
  }
  return cleanup
}
