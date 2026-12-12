const get = id => document.getElementById(id)
const files = get("files")
const preview = get("preview")
const status = get("status")
const saveAll = get("save-all")
const options = ["find","replace","prefix","suffix","letter-case","numbering"].map(get)
let plan = []

function renamed(file, index, total) {
  const dot = file.name.lastIndexOf(".")
  const hasExtension = dot > 0 && dot < file.name.length - 1
  const extension = hasExtension ? file.name.slice(dot) : ""
  let name = hasExtension ? file.name.slice(0, dot) : file.name
  const [find, replace, prefix, suffix, letterCase, numbering] = options.map(input => input.value)
  if (find) name = name.replaceAll(find, () => replace)
  name = prefix + name + suffix
  if (letterCase === "lower") name = name.toLowerCase()
  if (letterCase === "upper") name = name.toUpperCase()
  if (numbering === "on") name += "-" + String(index + 1).padStart(String(total).length, "0")
  return name.trim() + extension
}

function download(file, name) {
  const url = URL.createObjectURL(file)
  const anchor = Object.assign(document.createElement("a"), {href:url, download:name})
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function render() {
  const selected = Array.from(files.files)
  plan = selected.map((file, index) => ({file, name:renamed(file, index, selected.length)}))
  const counts = new Map()
  for (const {name} of plan) counts.set(name.toLowerCase(), (counts.get(name.toLowerCase()) ?? 0) + 1)
  preview.replaceChildren()
  let problems = 0
  for (const {file, name} of plan) {
    const row = preview.insertRow()
    row.insertCell().textContent = file.name
    row.insertCell().textContent = name || "Empty name"
    const invalid = !name || name.length > 240 || /[<>:"/\\|?*\x00-\x1F]|[. ]$/.test(name) ||
      /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name) || counts.get(name.toLowerCase()) > 1
    const action = row.insertCell()
    if (invalid) { problems++; action.textContent = "Fix name"; continue }
    const button = document.createElement("button")
    button.textContent = "Save copy"
    button.onclick = () => download(file, name)
    action.append(button)
  }
  saveAll.hidden = !window.showDirectoryPicker
  saveAll.disabled = !plan.length || Boolean(problems)
  status.textContent = !plan.length ? "Choose files to start." : problems ? `Fix ${problems} invalid or duplicate names.` : `${plan.length} files ready.`
}

files.addEventListener("change", render)
for (const option of options) option.addEventListener("input", render)
saveAll.addEventListener("click", async () => {
  if (saveAll.disabled) return
  const batch = plan.slice()
  let saved = 0
  try {
    const folder = await window.showDirectoryPicker({mode:"readwrite"})
    const existing = new Set()
    for await (const name of folder.keys()) existing.add(name.toLowerCase())
    const collision = batch.find(entry => existing.has(entry.name.toLowerCase()))
    if (collision) { status.textContent = `The folder already contains ${collision.name}. Choose another folder or change the name.`; return }
    for (const {file, name} of batch) {
      const handle = await folder.getFileHandle(name, {create:true})
      const stream = await handle.createWritable()
      await file.stream().pipeTo(stream)
      saved++
    }
    status.textContent = `${saved} copies saved.`
  } catch (error) {
    if (error.name !== "AbortError") status.textContent = `${saved} copies saved before an error. Check the destination folder.`
  }
})
render()
