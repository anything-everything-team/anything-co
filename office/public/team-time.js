import {
  action, addDays, asData, clean, csvValue, dateKey, dialog, empty, field, fileDownload, formatDay, input,
  localDateTime, make, mountScope, pill, report, saveAndRefresh, select, textarea, titleBar
} from "./team-ui.js"

const secondsBetween = (start, end = Date.now()) => Math.max(0, Math.floor((new Date(end) - new Date(start)) / 1000)) || 0
const isRunning = item => Boolean(asData(item).startedAt && !asData(item).endedAt)
const elapsed = item => secondsBetween(asData(item).startedAt, asData(item).endedAt || Date.now())
const canModify = (app, item) => app.canEdit && (app.role === "owner" || asData(item).personId === app.person.id)
const secondsText = (seconds, precision = false) => {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor(seconds % 3600 / 60)
  if (precision) return [hours, minutes, seconds % 60].map(value => String(value).padStart(2, "0")).join(":")
  return hours ? `${hours}h ${minutes}m` : `${minutes}m`
}

function projectAndTask(projects, tasks, projectId = "", taskId = "") {
  const project = select([["", "No project"], ...projects.map(item => [item.id, item.title])], projectId)
  if (projectId && !projects.some(item => item.id === projectId)) {
    project.append(new Option("Unavailable project", projectId))
    project.value = projectId
  }
  const task = select([["", "No task"]])
  function adjust(retain) {
    const visible = tasks.filter(item => !project.value || asData(item).projectId === project.value)
    task.replaceChildren(new Option("No task", ""), ...visible.map(item => new Option(item.title, item.id)))
    if (retain && !visible.some(item => item.id === retain)) task.append(new Option("Unavailable task", retain))
    task.value = retain || ""
  }
  adjust(taskId)
  project.onchange = () => adjust("")
  task.onchange = () => {
    const parent = asData(tasks.find(candidate => candidate.id === task.value)).projectId
    if (parent && !project.value && projects.some(item => item.id === parent)) {
      project.value = parent
      adjust(task.value)
    }
  }
  return { project, task }
}

export async function mountTime(root, app) {
  mountScope(root, app)
  let entries = []
  let projects = []
  let tasks = []
  let people = []
  let starting = false
  let link = app.detail
  const results = make("div", { class: "tm-time-list" })
  const timer = make("section", { class: "tm-card tm-timer" })
  const clock = make("span", { class: "tm-clock", "aria-label": "Elapsed time" })
  const summary = make("p", { class: "tm-muted tm-time-summary" })
  const dateFrom = input("", { type: "date" })
  const dateTo = input("", { type: "date" })
  const projectFilter = select([["", "Every project"]])
  const personFilter = select([["", "Everyone"]])
  const billingFilter = select([["", "All entries"], ["billable", "Billable only"], ["nonbillable", "Nonbillable only"]])
  const range = select([["", "Any date"], ["week", "This week"], ["last-week", "Last week"], ["month", "This month"], ["custom", "Custom dates"]])
  const csv = action("Export CSV", exportLog)
  const refresh = action("Refresh", () => reload())

  const titleOf = (collection, id) => collection.find(item => item.id === id)?.title || ""
  const memberName = id => {
    const person = people.find(item => item.id === id)
    return person?.name || person?.email || (id ? "Former member" : "Unknown")
  }

  function visible() {
    return entries.filter(item => {
      const data = asData(item)
      const time = new Date(data.startedAt)
      const date = Number.isNaN(time.getTime()) ? "" : dateKey(time)
      return (!projectFilter.value || data.projectId === projectFilter.value) &&
        (!personFilter.value || data.personId === personFilter.value) &&
        (!billingFilter.value || (Boolean(data.billable) ? "billable" : "nonbillable") === billingFilter.value) &&
        (!dateFrom.value || date >= dateFrom.value) && (!dateTo.value || date <= dateTo.value)
    })
  }

  function exportLog() {
    const rows = [["Activity", "Person", "Project", "Task", "Started (UTC)", "Ended (UTC)", "Duration (minutes)", "Billable", "Notes"]]
    for (const item of visible()) {
      const data = asData(item)
      rows.push([item.title, memberName(data.personId), titleOf(projects, data.projectId), titleOf(tasks, data.taskId),
        data.startedAt, data.endedAt, isRunning(item) ? "" : Math.round(elapsed(item) / 60 * 100) / 100,
        data.billable ? "Yes" : "No", data.notes])
    }
    fileDownload("workspace-time-log.csv", ["\uFEFF", rows.map(row => row.map(csvValue).join(",")).join("\r\n")], "text/csv;charset=utf-8")
  }

  async function reload() {
    refresh.disabled = true
    try {
      ;[entries, projects, tasks, people] = await Promise.all([
        app.list("time-entry"), app.list("project"), app.list("task"), app.members()
      ])
      if (app.controller.signal.aborted) return
      entries.sort((first, second) => String(asData(second).startedAt).localeCompare(String(asData(first).startedAt)))
      const oldProject = projectFilter.value
      const oldPerson = personFilter.value
      projectFilter.replaceChildren(new Option("Every project", ""), ...projects.map(item => new Option(item.title, item.id)))
      personFilter.replaceChildren(new Option("Everyone", ""), ...people.map(person => new Option(person.name || person.email, person.id)))
      projectFilter.value = [...projectFilter.options].some(option => option.value === oldProject) ? oldProject : ""
      personFilter.value = [...personFilter.options].some(option => option.value === oldPerson) ? oldPerson : ""
      drawTimer()
      drawLogs()
      if (link) {
        const item = entries.find(entry => entry.id === link)
        link = null
        if (item && !isRunning(item)) edit(item)
      }
    } catch (error) {
      if (!app.controller.signal.aborted) { results.replaceChildren(empty("Could not load time logs", "Refresh to try again.")); report(app, error) }
    } finally {
      refresh.disabled = false
    }
  }

  function edit(item, running = false, repeatFrom = null) {
    const data = asData(item || repeatFrom)
    const editable = item ? canModify(app, item) : app.canEdit
    const title = input((item || repeatFrom)?.title || "", { required: true, maxLength: 120, disabled: !editable })
    const { project, task } = projectAndTask(projects, tasks, data.projectId, data.taskId)
    project.disabled = task.disabled = !editable
    const notes = textarea(data.notes || "", { maxLength: 1600, disabled: !editable })
    const billable = input("", { type: "checkbox", checked: Boolean(data.billable), disabled: !editable })
    const start = input(item ? localDateTime(data.startedAt) : localDateTime(), {
      type: "datetime-local", required: true, disabled: !editable
    })
    const template = item || repeatFrom
    const minutes = input(template ? String(Math.min(1440, Math.max(0.01, Math.round(elapsed(template) / 60 * 100) / 100))) : "30", {
      type: "number", min: 0.01, max: 1440, step: 0.01, required: true, disabled: !editable
    })
    const contents = [
      field("Activity", title),
      make("div", { class: "tm-form-grid" }, field("Project", project), field("Task", task)),
      running ? null : make("div", { class: "tm-form-grid" }, field("Start time", start), field("Duration (minutes)", minutes)),
      field("Notes", notes),
      make("label", { class: "tm-checklabel" }, billable, "Billable")
    ].filter(Boolean)
    const view = dialog(root, app, running ? "Start timer" : item ? editable ? "Edit time entry" : "Time entry details" : "Log time", contents, {
      submitLabel: running ? "Start timer" : item ? "Save time entry" : "Log time",
      submit: editable ? async () => {
        const label = clean(title)
        if (!label) throw new Error("Enter an activity name.")
        if (running && starting) return
        if (running) starting = true
        try {
          if (running) {
            const current = await app.list("time-entry")
            if (current.some(row => asData(row).personId === app.person.id && isRunning(row))) {
              throw new Error("You already have a running timer. Refresh and stop it first.")
            }
          }
          const started = running ? new Date() : new Date(start.value)
          const duration = Number(minutes.value) * 60000
          if (!Number.isFinite(started.getTime()) || !running && (!Number.isFinite(duration) || duration <= 0 || duration > 86400000)) {
            throw new Error("Enter a valid start time and duration up to 24 hours.")
          }
          if (!running && localDateTime(started) !== start.value) throw new Error("This local time is unavailable. Choose a different time.")
          const next = {
            startedAt: started.toISOString(), endedAt: running ? "" : new Date(started.getTime() + duration).toISOString(),
            projectId: project.value, taskId: task.value, personId: item ? data.personId || app.person.id : app.person.id,
            notes: clean(notes), billable: billable.checked
          }
          if (item) await app.update(item, label, next)
          else await app.create("time-entry", label, next)
          app.notice(running ? "Timer started." : "Time entry saved.")
          void reload()
        } finally {
          starting = false
        }
      } : undefined
    })
    if (item && editable) {
      const remove = action("Delete time entry", async () => {
        if (!confirm(`Delete the time entry “${item.title}”?`)) return
        await saveAndRefresh(app, remove, async () => {
          await app.remove(item)
          view.close()
          await reload()
        }, "Time entry deleted.")
      }, "tm-danger")
      view.querySelector(".tm-dialog-actions").prepend(remove)
    }
  }

  async function stop(item, button) {
    await saveAndRefresh(app, button, async () => {
      await app.update(item, item.title, { ...asData(item), endedAt: new Date().toISOString() })
      await reload()
    }, "Timer stopped and logged.")
  }

  function runningTimer() {
    return entries.find(item => asData(item).personId === app.person.id && isRunning(item))
  }

  function tick() {
    const active = runningTimer()
    clock.textContent = secondsText(active ? elapsed(active) : 0, true)
    results.querySelectorAll("[data-time-running]").forEach(node => {
      const item = entries.find(entry => entry.id === node.dataset.timeRunning)
      if (item) node.textContent = secondsText(elapsed(item), true)
    })
  }

  function drawTimer() {
    timer.hidden = !app.canEdit
    if (!app.canEdit) return
    const active = runningTimer()
    timer.classList.toggle("tm-timer-running", Boolean(active))
    const control = active ? action("Stop timer", () => stop(active, control), "tm-primary") :
      action("Start timer", () => edit(null, true), "tm-primary")
    timer.replaceChildren(make("div", {},
      make("h2", { text: active ? active.title : "Personal timer" }),
      make("p", { text: active ? (titleOf(projects, asData(active).projectId) || "Running") : "Start timing a project or task." })),
    make("div", { class: "tm-timer-controls" }, clock, control))
    tick()
  }

  function drawLogs() {
    const selected = visible()
    const completed = selected.filter(item => !isRunning(item))
    const recorded = completed.reduce((sum, item) => sum + elapsed(item), 0)
    const billable = completed.reduce((sum, item) => sum + (asData(item).billable ? elapsed(item) : 0), 0)
    summary.textContent = `${selected.length} entries · ${secondsText(recorded)} logged · ${secondsText(billable)} billable`
    csv.disabled = !selected.length
    results.replaceChildren()
    if (!selected.length) {
      results.append(empty("No matching time entries", "Start a timer or log time for a completed activity."))
      return
    }
    const table = make("table", { class: "tm-table" })
    table.append(make("thead", {}, make("tr", {}, ...["Activity", "Person", "Project or task", "Date", "Time", "Billing", "Action"]
      .map(label => make("th", { scope: "col", text: label })))))
    const body = make("tbody")
    for (const item of selected) {
      const data = asData(item)
      const running = isRunning(item)
      const date = new Date(data.startedAt)
      const context = [titleOf(projects, data.projectId), titleOf(tasks, data.taskId)].filter(Boolean).join(" · ")
      const time = running ? make("span", { "data-time-running": item.id, text: secondsText(elapsed(item), true) }) :
        make("span", { text: secondsText(elapsed(item)) })
      let control
      if (running && canModify(app, item)) control = action("Stop timer", () => stop(item, control))
      else if (running) control = pill("Running")
      else control = action(canModify(app, item) ? "Edit" : "Details", () => edit(item))
      const repeat = app.canEdit && !running ? action("Log again", () => edit(null, false, item)) : null
      body.append(make("tr", {}, make("td", { text: item.title }), make("td", { text: memberName(data.personId) }),
        make("td", { text: context || "—" }), make("td", { text: formatDay(date) }), make("td", {}, time),
        make("td", {}, pill(data.billable ? "Billable" : "Nonbillable", data.billable ? "tm-pill-tint" : "")),
        make("td", {}, make("div", { class: "tm-actions tm-time-row-actions" }, control, repeat))))
    }
    table.append(body)
    results.append(make("div", { class: "tm-table-scroll" }, table))
  }

  range.onchange = () => {
    const now = new Date()
    const monday = addDays(now, -((now.getDay() + 6) % 7))
    const ranges = {
      "": ["", ""], week: [dateKey(monday), dateKey(addDays(monday, 6))],
      "last-week": [dateKey(addDays(monday, -7)), dateKey(addDays(monday, -1))],
      month: [dateKey(new Date(now.getFullYear(), now.getMonth(), 1)), dateKey(new Date(now.getFullYear(), now.getMonth() + 1, 0))]
    }
    if (range.value !== "custom") [dateFrom.value, dateTo.value] = ranges[range.value]
    drawLogs()
  }
  for (const date of [dateFrom, dateTo]) date.onchange = () => { range.value = "custom"; drawLogs() }
  for (const filter of [projectFilter, personFilter, billingFilter]) filter.onchange = drawLogs
  root.replaceChildren(titleBar("Time tracking", "Track a running activity, log work, and export time for a project.", [
    refresh, csv, app.canEdit ? action("Log time", () => edit(), "tm-primary") : null
  ]), timer,
  make("div", { class: "tm-toolbar tm-time-filters" }, field("Project", projectFilter), field("Person", personFilter),
    field("Billing", billingFilter), field("Date range", range), field("From", dateFrom), field("Through", dateTo)), summary, results)
  results.append(empty("Loading time logs", "Fetching workspace time entries."))
  const interval = setInterval(tick, 1000)
  app.controller.signal.addEventListener("abort", () => clearInterval(interval), { once: true })
  await reload()
}
