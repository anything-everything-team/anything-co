import {
  action, asData, clean, csvValue, dateKey, dialog, empty, field, fileDownload, formatDay, input, make, mountScope, noEdit,
  pill, report, saveAndRefresh, select, textarea, titleBar
} from "./team-ui.js"

export { mountCalendar } from "./team-calendar.js"
export { mountTime } from "./team-time.js"

const projectStatuses = ["Planning", "Active", "On hold", "Complete"]
const stages = ["To do", "In progress", "Review", "Done"]
const priorities = ["Low", "Normal", "High", "Urgent"]
const colors = ["indigo", "green", "amber", "rose"]
const optionNames = values => values.map(value => [value, value])
const stageFor = item => stages.includes(asData(item).stage) ? asData(item).stage : stages[0]
const priorityFor = item => priorities.includes(asData(item).priority) ? asData(item).priority : "Normal"
const overdue = item => Boolean(asData(item).dueDate && asData(item).dueDate < dateKey() && stageFor(item) !== "Done")
const projectColor = item => colors.includes(asData(item).color) ? asData(item).color : colors[0]
function checks(data) {
  return Array.isArray(data.checklist) ? data.checklist.slice(0, 30)
    .filter(entry => typeof entry?.text === "string")
    .map(entry => ({ id: typeof entry.id === "string" ? entry.id : crypto.randomUUID(), text: entry.text, done: Boolean(entry.done) })) : []
}

function titleInput(title, app) {
  return noEdit(input(title || "", { required: true, maxLength: 120 }), app)
}

function assureTitle(control) {
  const title = clean(control)
  if (!title) throw new Error("Enter a name.")
  return title
}

function descriptionField(data, app) {
  return noEdit(textarea(data.description || "", { maxLength: 3500 }), app)
}

function currentSelection(options, current, fallbackTitle) {
  if (!current || options.some(([id]) => id === current)) return options
  return [...options, [current, fallbackTitle]]
}

function taskEditor(root, app, item, projects, members, reload, initial = {}) {
  const data = item ? asData(item) : initial
  const title = titleInput(item?.title ?? initial.title, app)
  const description = descriptionField(data, app)
  const stage = noEdit(select(optionNames(stages), stages.includes(data.stage) ? data.stage : stages[0]), app)
  const priority = noEdit(select(optionNames(priorities), priorities.includes(data.priority) ? data.priority : "Normal"), app)
  const project = noEdit(select(currentSelection([["", "No project"], ...projects.map(item => [item.id, item.title])],
    data.projectId, "Archived or unavailable project"), data.projectId || ""), app)
  const assignee = noEdit(select(currentSelection([["", "Unassigned"], ...members.map(member => [member.id, member.name || member.email])],
    data.assigneeId, "Former member"), data.assigneeId || ""), app)
  const dueDate = noEdit(input(data.dueDate || "", { type: "date" }), app)
  const checklist = checks(data)
  const list = make("div", { class: "tm-checklist" })
  const add = action("Add checklist item", () => {
    checklist.push({ id: crypto.randomUUID(), text: "", done: false })
    drawChecklist()
    list.lastElementChild?.querySelector('input[type="text"]')?.focus()
  })
  add.hidden = !app.canEdit
  function drawChecklist() {
    list.replaceChildren()
    add.disabled = checklist.length >= 30
    for (const [index, entry] of checklist.entries()) {
      const value = noEdit(input(entry.text, { type: "text", placeholder: "Checklist item", maxLength: 200, "aria-label": `Checklist item ${index + 1}` }), app)
      value.oninput = () => { entry.text = value.value }
      const done = noEdit(input("", { type: "checkbox", checked: Boolean(entry.done), "aria-label": `Mark checklist item ${index + 1} complete` }), app)
      done.onchange = () => { entry.done = done.checked }
      const remove = action("Remove", () => { checklist.splice(index, 1); drawChecklist() })
      remove.hidden = !app.canEdit
      list.append(make("div", { class: "tm-checkrow" }, done, value, remove))
    }
  }
  drawChecklist()
  const conditions = make("div", { class: "tm-form-grid" }, field("Project", project), field("Assignee", assignee),
    field("Status", stage), field("Priority", priority), field("Due date", dueDate))
  const contents = [
    field("Task name", title),
    field("Description", description),
    conditions,
    make("div", { class: "tm-subsection" }, make("h3", { text: "Checklist" }), list, add)
  ]
  const view = dialog(root, app, item ? app.canEdit ? "Edit task" : "Task details" : "New task", contents, {
    submitLabel: item ? "Save task" : "Create task",
    submit: app.canEdit ? async () => {
      const next = {
        description: clean(description), stage: stage.value, priority: priority.value, projectId: project.value,
        assigneeId: assignee.value, dueDate: dueDate.value, checklist: checklist.filter(row => row.text.trim()).map(row => ({ ...row, text: row.text.trim() }))
      }
      if (item) await app.update(item, assureTitle(title), next)
      else await app.create("task", assureTitle(title), next)
      app.notice(item ? "Task saved." : "Task created.")
      void reload()
    } : undefined
  })
  if (item && app.canEdit) {
    const remove = action("Delete task", async () => {
      if (!confirm(`Delete “${item.title}”?`)) return
      await saveAndRefresh(app, remove, async () => {
        await app.remove(item)
        view.close()
        await reload()
      }, "Task deleted.")
    }, "tm-danger")
    view.querySelector(".tm-dialog-actions").prepend(remove)
  }
}

export async function mountProjects(root, app) {
  mountScope(root, app)
  const results = make("div", { class: "tm-projects" })
  const filter = select([["", "All statuses"], ...optionNames(projectStatuses)])
  filter.setAttribute("aria-label", "Filter project status")
  const search = input("", { type: "search", placeholder: "Search projects", "aria-label": "Search projects" })
  let projects = []
  let tasks = []
  let members = []
  let link = app.detail
  async function reload() {
    try {
      ;[projects, tasks, members] = await Promise.all([app.list("project"), app.list("task"), app.members()])
      if (!app.controller.signal.aborted) {
        render()
        if (link) {
          const item = projects.find(project => project.id === link)
          link = null
          if (item) edit(item)
        }
      }
    } catch (error) {
      if (!app.controller.signal.aborted) {
        results.replaceChildren(empty("Could not load projects", "Try refreshing this view."))
        report(app, error)
      }
    }
  }
  function edit(item) {
    const data = asData(item)
    const name = titleInput(item?.title, app)
    const description = descriptionField(data, app)
    const status = noEdit(select(optionNames(projectStatuses), projectStatuses.includes(data.status) ? data.status : "Planning"), app)
    const due = noEdit(input(data.dueDate || "", { type: "date" }), app)
    const color = noEdit(select(optionNames(colors).map(([value]) => [value, value[0].toUpperCase() + value.slice(1)]), projectColor(item)), app)
    const view = dialog(root, app, item ? app.canEdit ? "Edit project" : "Project details" : "New project", [
      field("Project name", name), field("Description", description),
      make("div", { class: "tm-form-grid" }, field("Status", status), field("Due date", due), field("Accent", color))
    ], {
      submitLabel: item ? "Save project" : "Create project",
      submit: app.canEdit ? async () => {
        const next = { description: clean(description), status: status.value, dueDate: due.value, color: color.value }
        if (item) await app.update(item, assureTitle(name), next)
        else await app.create("project", assureTitle(name), next)
        app.notice(item ? "Project saved." : "Project created.")
        void reload()
      } : undefined
    })
    if (item && app.canEdit) {
      const remove = action("Delete project", async () => {
        if (tasks.some(task => asData(task).projectId === item.id)) {
          app.notice("Move or delete the project’s tasks before deleting this project.", true)
          return
        }
        if (!confirm(`Delete “${item.title}”?`)) return
        await saveAndRefresh(app, remove, async () => {
          await app.remove(item)
          view.close()
          await reload()
        }, "Project deleted.")
      }, "tm-danger")
      view.querySelector(".tm-dialog-actions").prepend(remove)
    }
  }
  function showTasks(project) {
    const linked = tasks.filter(task => asData(task).projectId === project.id)
    let view
    const buttons = linked.map(task => action(`${task.title} · ${stageFor(task)}`, () => {
      view.close()
      taskEditor(root, app, task, projects, members, reload)
    }, "", "tm-linked-task"))
    if (app.canEdit) buttons.push(action("Add project task", () => {
      view.close()
      taskEditor(root, app, null, projects, members, reload, { projectId: project.id })
    }, "tm-primary"))
    view = dialog(root, app, `${project.title} tasks`, [
      linked.length ? make("div", { class: "tm-link-list" }, ...buttons) :
        make("div", { class: "tm-link-list" }, make("p", { text: "This project has no tasks yet." }), ...buttons)
    ])
  }
  function render() {
    const query = clean(search).toLowerCase()
    const filtered = projects.filter(project => {
      const data = asData(project)
      return (!filter.value || (data.status || "Planning") === filter.value) &&
        (!query || `${project.title} ${data.description || ""}`.toLowerCase().includes(query))
    })
    results.replaceChildren()
    if (!filtered.length) {
      const state = empty(projects.length ? "No matching projects" : "No projects yet",
        projects.length ? "Change the search or status filter." : "Use projects to organize tasks and track their progress.")
      if (projects.length) state.append(action("Clear project filters", () => {
        search.value = filter.value = ""
        render()
        search.focus()
      }))
      results.append(state)
      return
    }
    for (const project of filtered) {
      const data = asData(project)
      const linked = tasks.filter(task => asData(task).projectId === project.id)
      const done = linked.filter(task => stageFor(task) === "Done").length
      const meter = make("progress", { value: done, max: linked.length || 1, "aria-label": `${project.title} task completion` })
      const count = linked.length ? `${done} of ${linked.length} complete` : "No tasks yet"
      const projectActions = make("div", { class: "tm-actions" }, action("View tasks", () => app.navigate ? app.navigate("tasks", project.id) : showTasks(project), "tm-primary"),
        action(app.canEdit ? "Edit" : "Details", () => edit(project)))
      const state = projectStatuses.includes(data.status) ? data.status : "Planning"
      const ratio = make("span", { class: "tm-project-ratio", "aria-hidden": "true" },
        make("span", { text: linked.length ? Math.round(100 * done / linked.length) + "%" : "–" }))
      ratio.style.setProperty("--completion", Math.round(100 * done / (linked.length || 1)) + "%")
      const card = make("article", { class: `tm-card tm-project-card tm-accent-${projectColor(project)}` },
        make("div", { class: "tm-card-top" }, make("span", { class: "tm-project-mark", "aria-hidden": "true" }),
          pill(state, `tm-status-${state.toLowerCase().replaceAll(" ", "-")}`), ratio),
        make("h2", { text: project.title }),
        data.description ? make("p", { class: "tm-project-desc", text: data.description }) : null,
        make("div", { class: "tm-progress" }, make("div", { class: "tm-progress-label" },
          make("span", { text: count }), data.dueDate ? make("span", { text: "Due " + formatDay(data.dueDate) }) : null),
        meter), projectActions)
      results.append(card)
    }
  }
  const controls = make("div", { class: "tm-toolbar tm-project-filters" }, search, filter)
  search.oninput = filter.onchange = render
  root.replaceChildren(titleBar("Projects", "Organize work into projects and see what’s finished.", app.canEdit ?
    [action("New project", () => edit(), "tm-primary")] : []), controls, results)
  results.append(empty("Loading projects", "Fetching project and task records."))
  await reload()
}

export async function mountTasks(root, app) {
  mountScope(root, app)
  const results = make("div", { class: "tm-task-results" })
  const search = input("", { type: "search", placeholder: "Search tasks", "aria-label": "Search tasks" })
  const project = select([["", "All projects"]])
  project.setAttribute("aria-label", "Filter project")
  const assignee = select([["", "Everyone"]])
  assignee.setAttribute("aria-label", "Filter assignee")
  const priority = select([["", "All priorities"], ...optionNames(priorities)])
  priority.setAttribute("aria-label", "Filter priority")
  const status = select([["", "All statuses"], ...optionNames(stages)])
  status.setAttribute("aria-label", "Filter task status")
  const order = select([["updated", "Recently updated"], ["due", "Due date"], ["priority", "Highest priority"], ["name", "Task name"]], "updated")
  order.setAttribute("aria-label", "Sort tasks")
  const summary = make("p", { class: "tm-task-summary tm-muted", "aria-live": "polite", tabIndex: -1 })
  let view = "board"
  let scope = "All tasks"
  let tasks = []
  let projects = []
  let members = []
  let refreshing = false
  let changesDuringRefresh = null
  let dragged = ""
  let link = app.detail
  const moving = new Set()
  const drafts = new Map()
  const boardTab = action("Board", () => { view = "board"; render() })
  const listTab = action("List", () => { view = "list"; render() })
  const refreshButton = action("Refresh", () => reload())
  const exportButton = action("Export CSV", exportTasks)
  exportButton.disabled = true
  const scopes = ["All tasks", "My tasks", "Overdue"].map(label => action(label, () => { scope = label; render() }))
  const filters = [project, assignee, priority, status]
  const filterToggle = action("Filters and sort", () => {
    const expanded = filterToggle.getAttribute("aria-expanded") === "true"
    filterToggle.setAttribute("aria-expanded", String(!expanded))
  }, "", "tm-filter-toggle")
  filterToggle.setAttribute("aria-expanded", "false")
  filterToggle.setAttribute("aria-controls", "tm-task-filters")
  const clearButton = action("Clear filters", () => {
    scope = "All tasks"
    search.value = ""
    for (const selector of filters) selector.value = ""
    render()
  })

  function selectedTasks() {
    const query = clean(search).toLowerCase()
    const matching = tasks.filter(item => {
      const data = asData(item)
      return (!query || `${item.title} ${data.description || ""}`.toLowerCase().includes(query)) &&
        (!project.value || (data.projectId || "none") === project.value) &&
        (!assignee.value || (data.assigneeId || "none") === assignee.value) &&
        (!priority.value || priorityFor(item) === priority.value) &&
        (!status.value || stageFor(item) === status.value) &&
        (scope !== "My tasks" || data.assigneeId === app.person.id) && (scope !== "Overdue" || overdue(item))
    })
    const dateOf = item => asData(item).dueDate || "9999-12-31"
    const dueOrder = (a, b) => dateOf(a).localeCompare(dateOf(b)) || a.title.localeCompare(b.title)
    const priorityOrder = (a, b) => priorities.indexOf(priorityFor(b)) - priorities.indexOf(priorityFor(a)) || dueOrder(a, b)
    const sort = {
      updated: (a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")),
      due: dueOrder, priority: priorityOrder, name: (a, b) => a.title.localeCompare(b.title)
    }
    return matching.sort(sort[order.value])
  }

  function exportTasks() {
    const rows = [["Task", "Project", "Assignee", "Status", "Priority", "Due", "Description", "Checklist completed", "Checklist total"]]
    for (const task of selectedTasks()) {
      const data = asData(task)
      const person = members.find(member => member.id === data.assigneeId)
      const checklist = checks(data)
      rows.push([task.title, projects.find(item => item.id === data.projectId)?.title, person?.name || person?.email,
        stageFor(task), priorityFor(task), data.dueDate, data.description, checklist.filter(entry => entry.done).length, checklist.length])
    }
    fileDownload("workspace-tasks.csv", ["\uFEFF", rows.map(row => row.map(csvValue).join(",")).join("\r\n")], "text/csv;charset=utf-8")
  }

  function syncRefresh() {
    refreshButton.disabled = refreshing || moving.size > 0 || [...drafts.values()].some(draft => draft.pending)
  }

  function rememberTask(saved) {
    if (!saved?.id) return
    const current = tasks.find(item => item.id === saved.id)
    if (current && current.rev > saved.rev) return
    tasks = [saved, ...tasks.filter(item => item.id !== saved.id)]
    changesDuringRefresh?.set(saved.id, saved)
  }

  async function reload() {
    if (refreshing) return
    refreshing = true
    changesDuringRefresh = new Map()
    syncRefresh()
    try {
      const [records, nextProjects, nextMembers] = await Promise.all([app.list("task"), app.list("project"), app.members()])
      if (app.controller.signal.aborted) return
      const latest = new Map(records.map(item => [item.id, item]))
      for (const [id, item] of changesDuringRefresh) {
        if (!latest.has(id) || latest.get(id).rev < item.rev) latest.set(id, item)
      }
      tasks = [...latest.values()]
      projects = nextProjects
      members = nextMembers
      const previousProject = project.value
      const previousAssignee = assignee.value
      project.replaceChildren(new Option("All projects", ""), new Option("No project", "none"),
        ...projects.map(item => new Option(item.title, item.id)))
      assignee.replaceChildren(new Option("Everyone", ""), new Option("Unassigned", "none"),
        ...members.map(member => new Option(member.name || member.email, member.id)))
      if ([...project.options].some(option => option.value === previousProject)) project.value = previousProject
      if ([...assignee.options].some(option => option.value === previousAssignee)) assignee.value = previousAssignee
      const linkedTask = tasks.find(item => item.id === link)
      if (link && !linkedTask && projects.some(item => item.id === link)) project.value = link
      link = null
      render()
      if (linkedTask) open(linkedTask)
    } catch (error) {
      if (!app.controller.signal.aborted) {
        results.replaceChildren(empty("Could not load tasks", "Refresh the view to try again."))
        report(app, error)
      }
    } finally {
      refreshing = false
      changesDuringRefresh = null
      syncRefresh()
    }
  }

  function filteredDefaults(stage = status.value || stages[0]) {
    return {
      stage, priority: priority.value || "Normal",
      projectId: projects.some(row => row.id === project.value) ? project.value : "",
      assigneeId: scope === "My tasks" ? app.person.id : members.some(row => row.id === assignee.value) ? assignee.value : ""
    }
  }

  function open(item, stage, initial = filteredDefaults(stage)) {
    taskEditor(root, app, item, projects, members, reload, initial)
  }

  function selectedMove(id) {
    return results.querySelector(`[data-task-status="${CSS.escape(id)}"]`)
  }

  async function move(item, stage, chooser) {
    if (!app.canEdit || moving.has(item.id) || !stages.includes(stage) || stageFor(item) === stage) return
    const restoreFocus = document.activeElement === chooser
    moving.add(item.id)
    syncRefresh()
    const control = chooser || selectedMove(item.id)
    if (control) control.disabled = true
    results.querySelector(`[data-task-card="${CSS.escape(item.id)}"]`)?.setAttribute("aria-busy", "true")
    try {
      const saved = await app.update(item, item.title, { ...asData(item), stage })
      rememberTask(saved)
      app.notice(`Moved “${item.title}” to ${stage}.`)
    } catch (error) {
      if (!app.controller.signal.aborted) report(app, error)
    } finally {
      moving.delete(item.id)
      syncRefresh()
      if (!app.controller.signal.aborted) {
        const focused = document.activeElement
        render()
        if (restoreFocus && (focused === chooser || focused === document.body)) (selectedMove(item.id) || summary).focus()
      }
    }
  }
  function statusControl(item) {
    const chooser = select(optionNames(stages), stageFor(item))
    chooser.setAttribute("aria-label", `Move ${item.title} to status`)
    chooser.dataset.taskStatus = item.id
    chooser.disabled = moving.has(item.id)
    chooser.onchange = () => void move(item, chooser.value, chooser)
    return chooser
  }

  function draftTitle(stage) {
    return results.querySelector(`[data-quick-task="${CSS.escape(stage)}"] input`)
  }

  function canQuickAdd() {
    return app.canEdit && scope !== "Overdue" && !clean(search) &&
      (scope !== "My tasks" || !assignee.value || assignee.value === app.person.id)
  }

  function openDraft(stage) {
    if (!canQuickAdd()) {
      open(null, stage)
      return
    }
    drafts.set(stage, { ...filteredDefaults(stage), title: "", pending: false, error: "" })
    render()
    draftTitle(stage)?.focus()
  }

  function quickComposer(stage, draft) {
    const form = make("form", { class: "tm-quick-task", "data-quick-task": stage, "aria-label": `Quick add to ${stage}` })
    const name = input(draft.title, { maxLength: 120, required: true, disabled: draft.pending,
      placeholder: "Task name", "aria-label": `Task name for ${stage}` })
    const errorLine = make("p", { class: "tm-error", role: "alert", hidden: !draft.error, text: draft.error })
    const submit = make("button", { type: "submit", class: "tm-button tm-primary", disabled: draft.pending,
      text: draft.pending ? "Adding…" : "Add" })
    const details = action("More options", () => {
      drafts.delete(stage)
      render()
      open(null, stage, draft)
    })
    const cancel = action("Cancel", () => {
      drafts.delete(stage)
      render()
      results.querySelector(`[data-stage="${CSS.escape(stage)}"] .tm-column-add`)?.focus()
    }, "", "tm-quick-cancel")
    details.disabled = cancel.disabled = draft.pending
    name.oninput = () => {
      draft.title = name.value
      draft.error = ""
      errorLine.hidden = true
    }
    form.onkeydown = event => {
      if (event.key !== "Escape" || draft.pending) return
      event.preventDefault()
      cancel.click()
    }
    form.onsubmit = async event => {
      event.preventDefault()
      if (!app.canEdit || draft.pending) return
      const title = clean(name)
      if (!title) {
        errorLine.textContent = "Enter a task name."
        errorLine.hidden = false
        name.focus()
        return
      }
      draft.pending = true
      draft.error = ""
      syncRefresh()
      render()
      try {
        const saved = await app.create("task", title, {
          stage: draft.stage, priority: draft.priority, projectId: draft.projectId,
          assigneeId: draft.assigneeId, description: "", dueDate: "", checklist: []
        })
        rememberTask(saved)
        draft.title = ""
        app.notice("Task added.")
      } catch (error) {
        draft.error = error instanceof Error ? error.message : String(error)
      } finally {
        draft.pending = false
        syncRefresh()
        if (!app.controller.signal.aborted) {
          const active = document.activeElement
          render()
          if (active === document.body || form.contains(active)) draftTitle(stage)?.focus()
        }
      }
    }
    const destination = [projects.find(item => item.id === draft.projectId)?.title,
      members.find(item => item.id === draft.assigneeId)?.name, draft.priority !== "Normal" ? draft.priority : ""].filter(Boolean)
    form.append(name)
    if (destination.length) form.append(make("p", { class: "tm-muted tm-quick-context", text: destination.join(" · ") }))
    form.append(errorLine, make("div", { class: "tm-actions" }, submit, details, cancel))
    return form
  }

  function card(item) {
    const data = asData(item)
    const taskProject = projects.find(project => project.id === data.projectId)
    const member = members.find(member => member.id === data.assigneeId)
    const checklist = checks(data)
    const openButton = action(item.title, () => open(item), "", "tm-task-title")
    const assigned = member?.name || member?.email || (data.assigneeId ? "Former member" : "Unassigned")
    const container = make("article", { class: "tm-task-card", draggable: app.canEdit && !moving.has(item.id),
      "data-task-card": item.id, "aria-busy": String(moving.has(item.id)) },
      make("div", { class: "tm-card-top" }, pill(priorityFor(item), `tm-priority-${priorityFor(item).toLowerCase()}`),
        taskProject ? make("span", { class: "tm-muted", text: taskProject.title }) : null),
      openButton,
      make("div", { class: "tm-task-meta" },
        make("span", { class: "tm-task-person" }, member ? make("span", { class: "tm-task-initial", "aria-hidden": "true",
          text: [...assigned][0].toUpperCase() }) : null, assigned),
        data.dueDate ? make("span", { class: overdue(item) ? "tm-task-overdue" : "",
          text: `${overdue(item) ? "Overdue" : "Due"} ${formatDay(data.dueDate)}` }) : null,
        checklist.length ? make("span", { text: `${checklist.filter(entry => entry.done).length}/${checklist.length} checked` }) : null),
      app.canEdit ? statusControl(item) : null)
    if (app.canEdit) {
      container.ondragstart = event => {
        if (!event.dataTransfer || moving.has(item.id)) return
        dragged = item.id
        event.dataTransfer.effectAllowed = "move"
        event.dataTransfer.setData("text/plain", item.id)
      }
      container.ondragend = () => {
        dragged = ""
        root.querySelectorAll(".tm-drag-over").forEach(column => column.classList.remove("tm-drag-over"))
      }
    }
    return container
  }
  function renderList(filtered) {
    const table = make("table", { class: "tm-table" })
    const headers = ["Task", "Project", "Assignee", "Priority", "Due", "Status"]
    table.append(make("thead", {}, make("tr", {}, ...headers.map(label => make("th", { scope: "col", text: label })))))
    const body = make("tbody")
    for (const item of filtered) {
      const data = asData(item)
      const member = members.find(member => member.id === data.assigneeId)
      body.append(make("tr", {},
        make("td", {}, action(item.title, () => open(item), "", "tm-task-title")),
        make("td", { text: projects.find(project => project.id === data.projectId)?.title || "—" }),
        make("td", { text: member?.name || member?.email || "—" }),
        make("td", { text: priorityFor(item) }),
        make("td", { class: overdue(item) ? "tm-task-overdue" : "", text: data.dueDate ?
          `${overdue(item) ? "Overdue · " : ""}${formatDay(data.dueDate)}` : "—" }),
        make("td", {}, app.canEdit ? statusControl(item) : pill(stageFor(item)))))
    }
    table.append(body)
    results.append(make("div", { class: "tm-table-scroll" }, table))
  }
  function render() {
    boardTab.setAttribute("aria-pressed", String(view === "board"))
    listTab.setAttribute("aria-pressed", String(view === "list"))
    for (const button of scopes) button.setAttribute("aria-pressed", String(button.textContent === scope))
    const filtering = scope !== "All tasks" || clean(search) || filters.some(selector => selector.value)
    const filterCount = filters.filter(selector => selector.value).length
    filterToggle.textContent = filterCount ? `Filters and sort (${filterCount})` : "Filters and sort"
    clearButton.hidden = !filtering
    const filtered = selectedTasks()
    summary.textContent = `${filtered.length} task${filtered.length === 1 ? "" : "s"} · ${filtered.filter(overdue).length} overdue`
    exportButton.disabled = !filtered.length
    const active = document.activeElement
    const currentStatus = results.contains(active) ? active.dataset.taskStatus : ""
    const currentDraft = active?.closest?.("[data-quick-task]")?.dataset.quickTask
    const caret = currentDraft ? [active.selectionStart, active.selectionEnd] : null
    const scrollLeft = results.firstElementChild?.scrollLeft || 0
    results.replaceChildren()

    function restorePosition() {
      results.firstElementChild.scrollLeft = scrollLeft
      if (currentStatus) selectedMove(currentStatus)?.focus({ preventScroll: true })
      if (currentDraft && caret[0] !== undefined) {
        const control = draftTitle(currentDraft)
        if (!control?.disabled) {
          control?.focus({ preventScroll: true })
          control?.setSelectionRange(...caret)
        }
      }
    }
    if (!filtered.length && (view === "list" || filtering && !drafts.size)) {
      const label = scope === "Overdue" && filters.every(control => !control.value) && !clean(search)
        ? "No overdue tasks" : filtering ? "No matching tasks" : "No tasks yet"
      const hint = label === "No matching tasks" ? "Change the filters to see more tasks." : ""
      const state = empty(label, hint)
      if (view === "board" && canQuickAdd()) state.append(action("Quick add task", () => openDraft(status.value || stages[0])))
      results.append(state)
      return
    }
    if (view === "list") {
      renderList(filtered)
      restorePosition()
      return
    }
    const board = make("div", { class: status.value ? "tm-board tm-board-filtered" : "tm-board" })
    for (const stage of status.value ? [status.value] : stages) {
      const found = filtered.filter(item => stageFor(item) === stage)
      const draft = drafts.get(stage)
      const column = make("section", { class: "tm-column", "data-stage": stage, "aria-label": `${stage}, ${found.length} tasks` },
        make("div", { class: "tm-column-heading" }, make("h2", { text: stage }), pill(String(found.length))),
        ...found.map(card), found.length || draft ? null : make("p", { class: "tm-column-empty", text: "No tasks" }),
        app.canEdit ? draft ? quickComposer(stage, draft) : action("Add task", () => openDraft(stage), "", "tm-column-add") : null)
      if (app.canEdit) {
        column.ondragover = event => {
          const item = tasks.find(task => task.id === dragged)
          if (!item || stageFor(item) === stage || moving.has(item.id)) return
          event.preventDefault()
          if (event.dataTransfer) event.dataTransfer.dropEffect = "move"
          column.classList.add("tm-drag-over")
        }
        column.ondragleave = event => { if (!(event.relatedTarget instanceof Node) || !column.contains(event.relatedTarget)) column.classList.remove("tm-drag-over") }
        column.ondrop = event => {
          if (!dragged) return
          event.preventDefault()
          column.classList.remove("tm-drag-over")
          const item = tasks.find(item => item.id === dragged)
          if (item) void move(item, stage)
          dragged = ""
        }
      }
      board.append(column)
    }
    results.append(board)
    restorePosition()
  }
  search.oninput = project.onchange = assignee.onchange = priority.onchange = status.onchange = order.onchange = render
  root.replaceChildren(titleBar("Tasks", "Assign work, track checklists, and move tasks through the board.", [
    refreshButton, exportButton, app.canEdit ? action("New task", () => open(), "tm-primary") : null
  ]), make("div", { class: "tm-task-controls" },
    make("div", { class: "tm-toolbar tm-task-views" }, make("div", { class: "tm-segment", role: "group", "aria-label": "Task scope" }, ...scopes),
      search, make("div", { class: "tm-segment", role: "group", "aria-label": "Task view" }, boardTab, listTab)),
    filterToggle, make("div", { id: "tm-task-filters", class: "tm-toolbar tm-task-filters" }, ...filters, order, clearButton)), summary, results)
  results.append(empty("Loading tasks", "Fetching task records and assignments."))
  await reload()
}
