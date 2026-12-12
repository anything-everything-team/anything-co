import {
  action, addDays, asData, clean, dateKey, day, dialog, empty, field, fileDownload, formatDay,
  input, localDateTime, make, mountScope, noEdit, report, saveAndRefresh, select, textarea, titleBar
} from "./team-ui.js"
import { calendarOccurrences, eventDates, eventStartDay, frequencies, repeatOf } from "./team-recurrence.js"

const categories = ["General", "Meeting", "Deadline", "Time off", "Focus time"]
const views = ["Month", "Week", "Day", "Agenda"]
const dateTime = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" })
const monthYear = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" })
const longDate = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" })
const currentZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
let chosenView

function overlaps(item, first, last) {
  const { start, end } = eventDates(asData(item))
  return start < last && end > first
}

function when(item, includeDate = false) {
  const data = asData(item)
  if (data.allDay) {
    const days = data.end !== data.start ? `${formatDay(data.start)} to ${formatDay(data.end)}` : formatDay(data.start)
    return includeDate ? `All day · ${days}` : "All day"
  }
  const { start, end } = eventDates(data)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return "Time unavailable"
  const startDate = includeDate ? formatDay(start) + " at " : ""
  const endDate = dateKey(start) === dateKey(end) ? "" : formatDay(end) + " at "
  return `${startDate}${dateTime.format(start)} to ${endDate}${dateTime.format(end)}`
}

function icalText(value) {
  return String(value || "").replace(/\\/g, "\\\\").replace(/[;,]/g, "\\$&").replace(/\r\n?|\n/g, "\\n")
}

function icalTime(value) {
  return new Date(value).toISOString().replace(/[-:]|\.\d{3}/g, "")
}

function foldLine(line) {
  const encoder = new TextEncoder()
  let result = ""
  let length = 0
  for (const char of line) {
    const bytes = encoder.encode(char).length
    if (length + bytes > 75) { result += "\r\n "; length = 1 }
    result += char
    length += bytes
  }
  return result
}

function exportCalendar(events, selected) {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Anything Co//Office Calendar//EN", "CALSCALE:GREGORIAN"]
  const recurring = events.filter(item => repeatOf(asData(item)))
  const nextYear = new Date(selected)
  nextYear.setFullYear(nextYear.getFullYear() + 1)
  const instances = calendarOccurrences(recurring, selected, nextYear)
  const stamp = `DTSTAMP:${icalTime(Date.now())}`
  for (const item of [...events.filter(item => !repeatOf(asData(item))), ...instances]) {
    const data = asData(item)
    const { start, end } = eventDates(data)
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || !(end > start)) continue
    const startProperty = data.allDay ? `DTSTART;VALUE=DATE:${dateKey(start).replaceAll("-", "")}` : `DTSTART:${icalTime(start)}`
    const endProperty = data.allDay ? `DTEND;VALUE=DATE:${dateKey(end).replaceAll("-", "")}` : `DTEND:${icalTime(end)}`
    const uid = [item.id, item.occurrenceKey].filter(Boolean).join("-")
    lines.push("BEGIN:VEVENT", `UID:${icalText(uid)}@anything-office`, stamp,
      startProperty, endProperty, `SUMMARY:${icalText(item.title)}`, `LOCATION:${icalText(data.location)}`,
      `DESCRIPTION:${icalText(data.notes)}`, "END:VEVENT")
  }
  lines.push("END:VCALENDAR", "")
  fileDownload("workspace-calendar.ics", [lines.map(foldLine).join("\r\n")], "text/calendar;charset=utf-8")
}

function openEvent(root, app, item, selected, refresh) {
  const data = asData(item)
  const rule = repeatOf(data)
  const title = noEdit(input(item?.title || "", { required: true, maxLength: 120 }), app)
  const allDay = noEdit(input("", { type: "checkbox", checked: Boolean(data.allDay) }), app)
  const start = noEdit(input("", { required: true }), app)
  const end = noEdit(input("", { required: true }), app)
  const location = noEdit(input(data.location || "", { maxLength: 190 }), app)
  const notes = noEdit(textarea(data.notes || "", { maxLength: 2500 }), app)
  const category = noEdit(select(categories.map(value => [value, value]), categories.includes(data.category) ? data.category : categories[0]), app)
  const repeat = noEdit(select([["", "Does not repeat"], ...frequencies], rule?.frequency || ""), app)
  const interval = noEdit(input(String(rule?.interval || 1), { type: "number", min: 1, max: 52, step: 1, required: true }), app)
  const repeatUntil = noEdit(input(rule?.until || "", { type: "date" }), app)
  const repeatHint = make("small", { class: "tm-muted" })
  const skipped = Array.isArray(rule?.skip) ? rule.skip : []
  const restore = noEdit(input("", { type: "checkbox" }), app)
  const repeatFields = make("div", { class: "tm-form-grid" }, field("Repeat every (interval)", interval),
    field("Repeat through", repeatUntil, "Leave blank to repeat indefinitely."), repeatHint,
    skipped.length && app.canEdit ? make("label", { class: "tm-checklabel tm-repeat-hint" }, restore,
      `Restore ${skipped.length} skipped occurrence${skipped.length === 1 ? "" : "s"}`) : null)
  const date = dateKey(selected)
  const initialStart = data.start && !data.allDay ? localDateTime(data.start) : `${data.start || date}T09:00`
  const initialEnd = data.end && !data.allDay ? localDateTime(data.end) : `${data.end || date}T10:00`
  function pickMode(on, begin, finish) {
    start.type = end.type = on ? "date" : "datetime-local"
    start.value = on ? begin.slice(0, 10) : begin.includes("T") ? begin : begin + "T09:00"
    end.value = on ? finish.slice(0, 10) : finish.includes("T") ? finish : finish + "T10:00"
  }
  const endField = field(allDay.checked ? "Last day" : "Ends", end)
  pickMode(allDay.checked, initialStart, initialEnd)
  function refreshRepeat() {
    repeatFields.hidden = !repeat.value
    interval.disabled = repeatUntil.disabled = !app.canEdit || !repeat.value
    const units = { daily: "days", weekly: "weeks", monthly: "months", yearly: "years" }
    repeatHint.textContent = repeat.value ? `${units[repeat.value][0].toUpperCase() + units[repeat.value].slice(1)} between events.` +
      (allDay.checked ? "" : ` The time of day stays fixed in ${rule?.timeZone || currentZone}.`) : ""
  }
  repeat.onchange = refreshRepeat
  refreshRepeat()
  allDay.onchange = () => {
    pickMode(allDay.checked, start.value || date, end.value || date)
    endField.firstElementChild.textContent = allDay.checked ? "Last day" : "Ends"
    end.setAttribute("aria-label", endField.firstElementChild.textContent)
    refreshRepeat()
  }
  start.onchange = () => {
    if (start.value && (!end.value || (allDay.checked ? end.value < start.value : end.value <= start.value))) {
      end.value = allDay.checked ? start.value : localDateTime(new Date(start.value).getTime() + 3600000)
    }
  }
  const view = dialog(root, app, item ? app.canEdit ? rule ? "Edit series" : "Edit event" : "Event details" : "New event", [
    field("Event name", title),
    make("label", { class: "tm-checklabel" }, allDay, "All day"),
    make("div", { class: "tm-form-grid" }, field("Starts", start), endField),
    make("div", { class: "tm-form-grid" }, field("Category", category), field("Location or meeting link", location)),
    field("Repeats", repeat), repeatFields, field("Notes", notes)
  ], {
    submitLabel: item ? rule ? "Save series" : "Save event" : "Create event",
    submit: app.canEdit ? async () => {
      if (!clean(title)) throw new Error("Enter an event name.")
      const startDate = allDay.checked ? day(start.value) : new Date(start.value)
      const endDate = allDay.checked ? day(end.value) : new Date(end.value)
      if (!Number.isFinite(startDate.getTime()) || !Number.isFinite(endDate.getTime()) ||
          (allDay.checked ? endDate < startDate : endDate <= startDate)) {
        throw new Error(allDay.checked ? "Choose a last day on or after the starting day." : "Choose an end time after the start.")
      }
      if (!allDay.checked && (localDateTime(startDate) !== start.value || localDateTime(endDate) !== end.value)) {
        throw new Error("This local time is unavailable. Choose a different time.")
      }
      const next = {
        ...data, start: allDay.checked ? start.value : startDate.toISOString(), end: allDay.checked ? end.value : endDate.toISOString(),
        allDay: allDay.checked, category: category.value, location: clean(location), notes: clean(notes)
      }
      delete next.repeat
      if (repeat.value) {
        const days = allDay.checked ? (Date.parse(end.value) - Date.parse(start.value)) / 86400000 + 1 : (endDate - startDate) / 86400000
        if (days > 31) throw new Error("A recurring event can last up to 31 days.")
        const timeZone = rule?.timeZone || currentZone
        if (repeatUntil.value && repeatUntil.value < eventStartDay(next, timeZone)) {
          throw new Error("Choose a repeat end date on or after the first event.")
        }
        const samePattern = repeat.value === rule?.frequency && Number(interval.value) === rule.interval && next.start === data.start
        next.repeat = {
          frequency: repeat.value, interval: Number(interval.value), until: repeatUntil.value, timeZone,
          skip: samePattern && !restore.checked ? skipped : []
        }
      }
      if (item) await app.update(item, clean(title), next)
      else await app.create("event", clean(title), next)
      app.notice(item ? "Event saved." : "Event created.")
      void refresh(startDate)
    } : undefined
  })
  if (item && app.canEdit) {
    const remove = action(rule ? "Delete series" : "Delete event", async () => {
      if (!confirm(rule ? `Delete every occurrence of “${item.title}”?` : `Delete “${item.title}”?`)) return
      await saveAndRefresh(app, remove, async () => {
        await app.remove(item)
        view.close()
        await refresh()
      }, "Event deleted.")
    }, "tm-danger")
    view.querySelector(".tm-dialog-actions").prepend(remove)
  }
}

function openOccurrence(root, app, item, refresh) {
  const data = asData(item)
  const [frequency, label] = frequencies.find(([value]) => value === data.repeat.frequency)
  const step = { daily: "days", weekly: "weeks", monthly: "months", yearly: "years" }[frequency]
  const recurrence = data.repeat.interval === 1 ? label : `Every ${data.repeat.interval} ${step}`
  const view = dialog(root, app, item.title, [
    make("p", { text: when(item, true) }),
    make("p", { class: "tm-muted", text: `${data.category || "General"} · ${recurrence}` }),
    data.location ? make("p", { class: "tm-event-copy", text: data.location }) : null,
    data.notes ? make("p", { class: "tm-event-copy", text: data.notes }) : null
  ].filter(Boolean))
  if (!app.canEdit) return
  const edit = action("Edit series", () => {
    view.close()
    openEvent(root, app, item.series, eventDates(data).start, refresh)
  }, "tm-primary")
  const skip = action("Skip this occurrence", async () => {
    if (!confirm(`Skip this occurrence of “${item.title}”?`)) return
    await saveAndRefresh(app, skip, async () => {
      const series = asData(item.series)
      const previous = Array.isArray(series.repeat.skip) ? series.repeat.skip : []
      const next = { ...series, repeat: { ...series.repeat, skip: [...new Set([...previous, item.occurrenceKey])].sort() } }
      await app.update(item.series, item.title, next)
      view.close()
      await refresh()
    }, "Occurrence skipped.")
  })
  view.querySelector(".tm-dialog-actions").prepend(skip, edit)
}

export async function mountCalendar(root, app) {
  mountScope(root, app)
  let events = []
  let tasks = []
  let leave = []
  let leaveLoading = false
  let displayed = []
  let selected = day(dateKey())
  let view = chosenView || (matchMedia("(max-width: 480px)").matches ? "Agenda" : "Month")
  let link = app.detail
  const results = make("div", { class: "tm-calendar-stage" })
  const period = make("h2", { class: "tm-period-label", "aria-live": "polite" })
  const picker = input(dateKey(selected), { type: "date", "aria-label": "Jump to date" })
  const tabButtons = views.map(mode => action(mode, () => { chosenView = view = mode; render() }))
  const category = select([["", "All event categories"], ...categories.map(value => [value, value])])
  category.setAttribute("aria-label", "Filter calendar category")
  const query = input("", { type: "search", placeholder: "Search calendar", "aria-label": "Search calendar" })
  const noMatches = make("p", { class: "tm-calendar-filter-message tm-muted", text: "No events match these filters in this period.",
    "aria-live": "polite", hidden: true })
  const clearFilters = action("Clear calendar filters", () => {
    query.value = category.value = ""
    render()
    query.focus()
  })
  const hasFilters = () => Boolean(query.value.trim() || category.value)
  const taskDates = input("", { type: "checkbox" })
  const leaveDates = input("", { type: "checkbox" })
  const exportButton = action("Export .ics", () => {
    exportCalendar(events, selected)
    if (events.some(event => repeatOf(asData(event)))) app.notice("Calendar exported with one year of recurring events from the selected date.")
  })
  exportButton.title = "Export all one-time events and one year of recurring events from the selected date."

  async function refresh(nextDate) {
    try {
      ;[events, tasks] = await Promise.all([app.list("event"), app.list("task")])
      if (app.controller.signal.aborted) return
      if (nextDate) selected = day(dateKey(nextDate))
      render()
      if (link) {
        const item = events.find(event => event.id === link)
        link = null
        if (item) open(item)
      }
    } catch (error) {
      if (!app.controller.signal.aborted) { results.replaceChildren(empty("Could not load the calendar", "Try refreshing this view.")); report(app, error) }
    }
  }
  function open(item, date = selected) {
    if (item?.calendarTask) app.navigate("tasks", item.id)
    else if (item?.calendarLeave) {
      const details = dialog(root, app, item.title, [make("p", { text: when(item, true) }),
        make("p", { class: "tm-muted", text: "Approved time off" })])
      details.querySelector(".tm-dialog-actions").append(action("Open Time off", () => app.navigate("leave"), "tm-primary"))
    }
    else if (item?.series) openOccurrence(root, app, item, refresh)
    else openEvent(root, app, item, date, refresh)
  }
  function jump(next) {
    selected = day(dateKey(next))
    render()
  }
  function shift(direction) {
    if (view === "Month") {
      const next = new Date(selected.getFullYear(), selected.getMonth() + direction, 1)
      jump(next)
    } else jump(addDays(selected, direction * (view === "Day" ? 1 : view === "Week" ? 7 : 30)))
  }
  function showDay(date) {
    view = "Day"
    jump(date)
  }
  function dayRecords(date) { return displayed.filter(item => overlaps(item, date, addDays(date, 1))) }
  function eventButton(item) {
    const variant = String(asData(item).category || "").toLowerCase().replaceAll(" ", "-")
    const allowed = categories.some(category => category.toLowerCase().replaceAll(" ", "-") === variant)
    const label = item.calendarTask ? `Due · ${item.title}` : item.series ? `↻ ${item.title}` : item.title
    const button = action(label, () => open(item), "", `tm-event ${item.calendarTask ? "tm-event-task" : allowed ? "tm-event-" + variant : ""}`)
    if (item.series) button.setAttribute("aria-label", `${item.title}, recurring event`)
    return button
  }
  function renderMonth() {
    const first = new Date(selected.getFullYear(), selected.getMonth(), 1)
    const start = addDays(first, -first.getDay())
    const weekHead = make("div", { class: "tm-calendar-grid tm-weeknames", "aria-hidden": "true" },
      ...["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(name => make("span", { text: name })))
    const grid = make("div", { class: "tm-calendar-grid" })
    const today = dateKey()
    for (let i = 0; i < 42; i++) {
      const date = addDays(start, i)
      const key = dateKey(date)
      const found = dayRecords(date)
      const number = action(String(date.getDate()), () => showDay(date), "", "tm-day-number")
      number.setAttribute("aria-label", `${longDate.format(date)}, ${found.length} event${found.length === 1 ? "" : "s"}`)
      if (key === today) number.setAttribute("aria-current", "date")
      const cell = make("section", { class: `tm-calendar-cell${date.getMonth() !== selected.getMonth() ? " tm-other-month" : ""}${key === today ? " tm-today-cell" : ""}` },
        make("div", { class: "tm-day-head" }, number,
          app.canEdit ? action("+", () => open(null, date), "", "tm-day-add") : null),
        ...found.slice(0, 2).map(eventButton),
        found.length > 2 ? action(`+${found.length - 2} more`, () => showDay(date), "", "tm-event-more") : null)
      const add = cell.querySelector(".tm-day-add")
      if (add) add.setAttribute("aria-label", `Add event on ${longDate.format(date)}`)
      grid.append(cell)
    }
    results.append(make("div", { class: "tm-calendar-month" }, weekHead, grid))
  }
  function renderDateGroup(date, found, condensed = false) {
    const heading = make("h3", { text: new Intl.DateTimeFormat(undefined, {
      weekday: condensed ? "short" : "long", month: "short", day: "numeric"
    }).format(date) })
    const group = make("section", { class: "tm-date-group" }, heading)
    if (!found.length) group.append(make("p", { class: "tm-muted", text: hasFilters() ? "No matching events." : "No events." }))
    for (const item of found) {
      const data = asData(item)
      group.append(make("article", { class: "tm-event-detail" }, eventButton(item),
        make("div", { class: "tm-event-meta", text: item.calendarTask ? "Task due" : when(item) }),
        data.location && !condensed ? make("div", { class: "tm-event-meta", text: data.location }) : null))
    }
    if (app.canEdit) group.append(action("Add event", () => open(null, date), "", "tm-date-add"))
    return group
  }
  function renderWeek() {
    const first = addDays(selected, -selected.getDay())
    const grid = make("div", { class: "tm-calendar-week" })
    for (let index = 0; index < 7; index++) {
      const date = addDays(first, index)
      grid.append(renderDateGroup(date, dayRecords(date), true))
    }
    results.append(grid)
  }
  function renderAgenda() {
    const agenda = make("div", { class: "tm-calendar-agenda" })
    for (let index = 0; index < 30; index++) {
      const date = addDays(selected, index)
      const found = dayRecords(date)
      if (found.length) agenda.append(renderDateGroup(date, found))
    }
    if (!agenda.childElementCount) agenda.append(hasFilters() ? empty("No matching events", "Change the filters to see more events.") :
      empty("No events in this period", "The agenda shows 30 days from the date selected."))
    results.append(agenda)
  }
  function render() {
    picker.value = dateKey(selected)
    for (const [index, button] of tabButtons.entries()) button.setAttribute("aria-pressed", String(view === views[index]))
    exportButton.disabled = !events.length
    clearFilters.hidden = !hasFilters()
    let first = selected
    let span = 1
    if (view === "Month") {
      first = new Date(selected.getFullYear(), selected.getMonth(), 1)
      first = addDays(first, -first.getDay())
      span = 42
      period.textContent = monthYear.format(selected)
    }
    else if (view === "Day") period.textContent = longDate.format(selected)
    else {
      first = view === "Week" ? addDays(selected, -selected.getDay()) : selected
      span = view === "Week" ? 7 : 30
      const last = addDays(first, span - 1)
      period.textContent = formatDay(first) + " to " + formatDay(last, { month: "short", day: "numeric", year: "numeric" })
    }
    const search = query.value.trim().toLowerCase()
    const overlapCandidates = events.filter(item => {
      const data = asData(item)
      return (!category.value || (data.category || "General") === category.value) &&
        (!search || `${item.title} ${data.location || ""} ${data.notes || ""}`.toLowerCase().includes(search))
    })
    if (taskDates.checked) {
      for (const item of tasks) {
        const data = asData(item)
        if (!data.dueDate || data.stage === "Done" || search && !item.title.toLowerCase().includes(search)) continue
        overlapCandidates.push({ ...item, calendarTask: true, data: { allDay: true, start: data.dueDate, end: data.dueDate } })
      }
    }
    if (leaveDates.checked && (!category.value || category.value === "Time off")) {
      for (const request of leave) {
        const title = `${request.name || "Teammate"} out of office`
        if (search && !title.toLowerCase().includes(search)) continue
        overlapCandidates.push({ id: request.id, title, calendarLeave: true,
          data: { allDay: true, category: "Time off", start: request.startDate, end: request.endDate } })
      }
    }
    displayed = calendarOccurrences(overlapCandidates, first, addDays(first, span))
    noMatches.hidden = !hasFilters() || displayed.length > 0 || view === "Agenda" || view === "Day"
    results.replaceChildren()
    if (view === "Month") renderMonth()
    else if (view === "Week") renderWeek()
    else if (view === "Day") results.append(renderDateGroup(selected, dayRecords(selected)))
    else renderAgenda()
  }
  if (app.demo || app.request) leaveDates.onchange = async () => {
    if (!leaveDates.checked || leaveLoading) { render(); return }
    leaveLoading = true
    try {
      let data
      if (app.demo) {
        const { leaveDemo } = await import("./people-demo.js")
        data = await leaveDemo(app.person).load()
      } else data = await app.request("/people/leave")
      leave = data.team
    } catch (error) {
      if (!app.controller.signal.aborted) {
        leaveDates.checked = false
        report(app, error)
      }
    } finally {
      leaveLoading = false
      if (!app.controller.signal.aborted) render()
    }
  }
  picker.onchange = () => { if (picker.value) jump(day(picker.value)) }
  query.oninput = category.onchange = taskDates.onchange = render
  const prev = action("‹", () => shift(-1), "", "tm-calendar-step")
  const next = action("›", () => shift(1), "", "tm-calendar-step")
  prev.setAttribute("aria-label", "Previous")
  next.setAttribute("aria-label", "Next")
  const today = action("Today", () => jump(day(dateKey())))
  root.replaceChildren(titleBar("Calendar", `Schedule events and see what’s due. Times appear in ${currentZone}.`, [
    exportButton, app.canEdit ? action("New event", () => open(), "tm-primary") : null
  ]), make("div", { class: "tm-toolbar tm-calendar-filters" }, query, category, clearFilters,
      make("label", { class: "tm-checklabel" }, taskDates, "Show task due dates"),
      app.demo || app.request ? make("label", { class: "tm-checklabel" }, leaveDates, "Show upcoming time off") : null),
    make("section", { class: "tm-calendar-frame" }, make("div", { class: "tm-calendar-toolbar" },
      make("div", { class: "tm-calendar-period" }, period,
        make("div", { class: "tm-actions", role: "group", "aria-label": "Calendar navigation" }, prev, today, next)),
      make("div", { class: "tm-calendar-view" }, picker,
        make("div", { class: "tm-segment", role: "group", "aria-label": "Calendar view" }, ...tabButtons))), noMatches, results))
  results.append(empty("Loading calendar", "Fetching workspace events."))
  await refresh()
}
