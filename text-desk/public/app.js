import {transforms, cleanTranscript, maskDetails, buildPrompt} from "./tools.js"

const tools = {
  format: {
    title: "Clean up text.",
    intro: "Change case, fix spacing, and organize lines. Undo any formatting step.",
    sample: "  APPLES  and    grapes\nlemons\nBlueberries\nlemons\n\n   Cherries  "
  },
  transcript: {
    title: "Clean a transcript.",
    intro: "Paste a conversation or open an SRT or VTT file. Choose what to remove.",
    sample: "[00:03] Maya: Um, where are we with the launch?\n[00:08] Sam: The new site goes live on Monday.\n[00:14] Maya: I'll, uh, send the announcement at 9.",
    output: "Clean transcript",
    run: cleanTranscript
  },
  redact: {
    title: "Mask private details.",
    intro: "Replace likely matches with labels. Check the result for missed details before sharing.",
    sample: "Contact Kai at kai@example.org or (415) 555-0123.\n\nVisit https://example.org/start for the schedule. Send edits to kai@example.org.",
    output: "Masked text",
    run: maskDetails
  },
  prompt: {
    title: "Build a prompt.",
    intro: "Turn notes into instructions for an AI app. Review and copy the prompt when it’s ready.",
    sample: "Launch meeting\n\nWe agreed to release the new site on Monday. Sam will test the checkout on Friday. Maya will send an announcement just before launch. We still need someone to update the help page.",
    output: "Your prompt",
    run: buildPrompt
  }
}

const byId = id => document.getElementById(id)
const text = byId("text"), result = byId("result")
const undo = byId("undo"), redo = byId("redo")
const copy = byId("copy"), download = byId("download")
const history = [], future = []
let mode
let timeout
function notify(message) {
  clearTimeout(timeout)
  byId("status").textContent = message
  if (message) timeout = setTimeout(() => notify(""), 4000)
}

function activateTool() {
  const key = location.hash.slice(1)
  mode = Object.hasOwn(tools, key) ? key : "format"
  const tool = tools[mode]
  for (const link of document.querySelectorAll("nav a")) {
    if (link.hash === "#" + mode) link.setAttribute("aria-current", "page")
    else link.removeAttribute("aria-current")
  }
  document.querySelector(".layout").dataset.mode = mode
  byId("title").textContent = tool.title
  byId("description").textContent = tool.intro
  byId("settings").hidden = byId("preview").hidden = mode === "format"
  for (const item of Object.keys(tools)) byId("tool-" + item).hidden = item !== mode
  byId("output-title").textContent = tool.output || "Result"
  copy.querySelector("span").textContent = mode === "format" ? "Copy text" : "Copy result"
  const container = mode === "format" ? ".sheet .actions" : "#preview .actions"
  document.querySelector(container).append(byId("export"))
  refresh()
}

function refresh() {
  notify("")
  const value = text.value
  const words = value.match(/\S+/g)?.length ?? 0
  const lines = value ? value.split("\n").length : 0
  const count = (n, label) => n.toLocaleString() + " " + label + (n === 1 ? "" : "s")
  byId("counts").textContent = [
    count(words,"word"), count(Array.from(value).length,"character"), count(lines,"line")
  ].join(" · ")
  undo.disabled = !history.length
  redo.disabled = !future.length
  byId("example").hidden = !!value
  result.value = ""
  byId("summary").textContent = ""
  if (mode !== "format" && value.trim()) {
    const options = {}
    for (const field of byId("tool-" + mode).elements) {
      options[field.id] = field.type === "checkbox" ? field.checked : field.value
    }
    const output = tools[mode].run(value, options)
    result.value = output.text
    byId("summary").textContent = output.summary
  }
  byId("apply").disabled = !result.value || result.value === value
  copy.disabled = download.disabled = !exportField().value
}

function replace(value, message) {
  if (value === text.value) return notify("No changes needed.")
  if (history.length === 20) history.shift()
  history.push(text.value)
  future.length = 0
  text.value = value
  refresh()
  notify(message)
}
text.addEventListener("input", () => {
  history.length = 0
  future.length = 0
  refresh()
})
byId("settings").addEventListener("input", refresh)
byId("settings").addEventListener("submit", event => event.preventDefault())
for (const button of document.querySelectorAll("[data-action]")) {
  button.onclick = () => {
    if (!text.value) return notify("Add text first or try the example.")
    replace(transforms[button.dataset.action](text.value), "Text updated.")
  }
}
byId("example").onclick = () => replace(tools[mode].sample,"Example loaded.")
byId("apply").onclick = () => {
  replace(result.value, "Result applied.")
  location.hash = "format"
  text.focus()
}
function restore(from, to, message) {
  if (!from.length) return
  to.push(text.value)
  text.value = from.pop()
  refresh()
  notify(message)
}
undo.onclick = () => restore(history, future, "Last edit undone.")
redo.onclick = () => restore(future, history, "Last edit reapplied.")
byId("reset").onclick = () => {
  if (!confirm("Clear the text, tool settings, and edit history in this tab? This can’t be undone.")) return
  byId("settings").reset()
  text.value = ""
  history.length = future.length = 0
  refresh()
  text.focus()
  notify("Text and history cleared.")
}

const file = byId("file")
byId("open").onclick = () => file.click()
file.onchange = async () => {
  const item = file.files[0]
  if (!item) return
  file.value = ""
  if (!/\.(txt|md|srt|vtt)$/i.test(item.name)) return notify("Choose a TXT, MD, SRT, or VTT file.")
  if (item.size > 512 * 1024) return notify("Choose a file up to 512 KB.")
  try {
    const value = await item.text()
    if (value.includes("\0")) return notify("Choose a UTF-8 text file.")
    if (text.value && !confirm("Replace the current text with this file? You can undo this change.")) return
    replace(value, "File opened in this tab.")
  } catch {
    notify("Couldn’t open that file. Try pasting the text instead.")
  }
}

function exportField() {
  return mode === "format" ? text : result
}
copy.onclick = async () => {
  const field = exportField()
  try {
    await navigator.clipboard.writeText(field.value)
    notify(field === text ? "Text copied." : "Result copied.")
  } catch {
    field.focus()
    field.select()
    notify("Text selected. Use your browser’s copy command.")
  }
}
download.onclick = () => {
  const url = URL.createObjectURL(new Blob([exportField().value], {type:"text/plain;charset=utf-8"}))
  const link = document.createElement("a")
  link.href = url
  link.download = mode === "format" ? "text-desk.txt" : mode + ".txt"
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
window.addEventListener("hashchange", activateTool)
activateTool()
