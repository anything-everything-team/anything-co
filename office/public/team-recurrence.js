import { addDays, asData, dateKey, day } from "./team-ui.js"

const DAY = 86400000
const formatters = new Map()

export const frequencies = [
  ["daily", "Daily"], ["weekly", "Weekly"], ["monthly", "Monthly"], ["yearly", "Yearly"]
]

export function eventDates(data) {
  return data.allDay ? { start: day(data.start), end: addDays(day(data.end), 1) } : {
    start: new Date(data.start), end: new Date(data.end)
  }
}

function dateString(date) { return date.toISOString().slice(0, 10) }

function plainDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(+date) && dateString(date) === value ? date : null
}

function formatterFor(zone) {
  if (typeof zone !== "string" || zone.length > 80) return null
  if (formatters.has(zone)) return formatters.get(zone)
  let format = null
  try {
    format = new Intl.DateTimeFormat("en-CA", {
      timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
      second: "2-digit", hourCycle: "h23"
    })
  } catch { /* Stored timezone is unavailable */ }
  if (formatters.size < 100) formatters.set(zone, format)
  return format
}

// Represent a wall-clock reading as UTC so calendar arithmetic does not depend on the viewer's timezone.
function wallTime(time, format) {
  const parts = Object.fromEntries(format.formatToParts(time).map(part => [part.type, part.value]))
  return Date.parse(`${parts.year.padStart(4, "0")}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}Z`)
}

function instantFor(wall, format) {
  let chosen = Infinity
  // Sampling either side of a clock change handles skipped and repeated local times.
  for (const probe of [+wall - DAY, +wall + DAY]) {
    const time = +wall - (wallTime(probe, format) - probe)
    if (wallTime(time, format) === +wall) chosen = Math.min(chosen, time)
  }
  return chosen
}

export function repeatOf(data) {
  const rule = data.repeat
  if (!rule || !frequencies.some(([value]) => value === rule.frequency) ||
      !Number.isInteger(rule.interval) || rule.interval < 1 || rule.interval > 52 ||
      (!data.allDay && !formatterFor(rule.timeZone)) || (rule.until && !plainDate(rule.until))) return null
  return rule
}

function indexNear(start, threshold, rule) {
  if (rule.frequency === "daily" || rule.frequency === "weekly") {
    const step = rule.interval * (rule.frequency === "weekly" ? 7 : 1)
    return Math.ceil((threshold - start) / (DAY * step))
  }
  const pastYears = threshold.getUTCFullYear() - start.getUTCFullYear()
  if (rule.frequency === "yearly") return Math.floor(pastYears / rule.interval)
  const pastMonths = pastYears * 12 + threshold.getUTCMonth() - start.getUTCMonth()
  return Math.floor(pastMonths / rule.interval)
}

function advance(start, index, rule) {
  const result = new Date(start)
  const count = index * rule.interval
  if (rule.frequency === "daily" || rule.frequency === "weekly") {
    result.setUTCDate(start.getUTCDate() + count * (rule.frequency === "weekly" ? 7 : 1))
  } else if (rule.frequency === "monthly") result.setUTCMonth(start.getUTCMonth() + count)
  else result.setUTCFullYear(start.getUTCFullYear() + count)
  return result
}

function expand(item, rule, first, last, dates) {
  const data = asData(item)
  const format = data.allDay ? null : formatterFor(rule.timeZone)
  const start = data.allDay ? plainDate(data.start) : new Date(wallTime(+dates.start, format))
  const lastDay = data.allDay ? plainDate(data.end) : null
  const length = data.allDay ? (+lastDay - +start) + DAY : dates.end - dates.start
  if (!start || data.allDay && !lastDay || !(length > 0 && length <= 31 * DAY)) {
    return dates.start < last && dates.end > first ? [item] : []
  }
  const through = rule.until || "9999-12-31"
  const skipped = new Set(Array.isArray(rule.skip) ? rule.skip : [])
  const threshold = new Date(+first - length - 2 * DAY)
  const limit = +last + 2 * DAY
  const occurrences = []
  const firstIndex = Math.max(indexNear(start, threshold, rule), 0)
  for (let index = firstIndex; ; index++) {
    const next = advance(start, index, rule)
    if (!Number.isFinite(+next) || +next > limit || next.getUTCFullYear() > 9999) break
    const key = dateString(next)
    // Monthly events on the 29th–31st and leap-day events skip invalid dates.
    if ((rule.frequency === "monthly" || rule.frequency === "yearly") && next.getUTCDate() !== start.getUTCDate()) continue
    if (key > through) break
    if (skipped.has(key)) continue

    let nextStart
    let nextEnd
    if (data.allDay) {
      nextStart = key
      nextEnd = dateString(new Date(+next + length - DAY))
    } else {
      // Preserve the exact original instant when its local clock reading was ambiguous.
      const instant = index ? instantFor(next, format) : +dates.start
      if (!Number.isFinite(instant)) continue
      nextStart = new Date(instant).toISOString()
      nextEnd = new Date(instant + length).toISOString()
    }
    const period = eventDates({ allDay: data.allDay, start: nextStart, end: nextEnd })
    if (period.start < last && period.end > first) occurrences.push({
      ...item, data: { ...data, start: nextStart, end: nextEnd }, series: item, occurrenceKey: key
    })
  }
  return occurrences
}

export function calendarOccurrences(events, first, last) {
  return events.flatMap(item => {
    const data = asData(item)
    const dates = eventDates(data)
    if (!(dates.end > dates.start)) return []
    const rule = repeatOf(data)
    if (rule) return expand(item, rule, first, last, dates)
    return dates.start < last && dates.end > first ? [item] : []
  }).sort((a, b) => eventDates(asData(a)).start - eventDates(asData(b)).start)
}

export function eventStartDay(data, zone) {
  if (data.allDay) return data.start
  const format = formatterFor(zone)
  const start = new Date(data.start)
  return format ? dateString(new Date(wallTime(+start, format))) : dateKey(start)
}
