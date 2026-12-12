const get = id => document.getElementById(id)
const split = value => value ? value.split(/\r?\n/) : []
let changes = []
get("compare").onclick = () => {
  const a = split(get("before").value)
  const b = split(get("after").value)
  const status = get("status")
  get("results").hidden = true
  get("copy").disabled = true
  if (a.length > 1500 || b.length > 1500) { status.textContent = "Compare up to 1,500 lines per version."; return }
  const lengths = Array.from({length:a.length + 1}, () => new Uint16Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      lengths[i][j] = a[i] === b[j] ? 1 + lengths[i+1][j+1] : Math.max(lengths[i+1][j], lengths[i][j+1])
  let i = 0
  let j = 0
  let added = 0
  let removed = 0
  changes = []
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { changes.push([" ",a[i++],"same"]); j++; continue }
    if (i < a.length && (j === b.length || lengths[i+1][j] >= lengths[i][j+1])) {
      changes.push(["-",a[i++],"remove"])
      removed++
    } else {
      changes.push(["+",b[j++],"add"])
      added++
    }
  }
  const rows = document.createDocumentFragment()
  for (const [sign, line, className] of changes) {
    const row = document.createElement("span")
    row.className = className
    row.textContent = sign + " " + line
    rows.append(row)
  }
  get("diff").replaceChildren(rows)
  get("results").hidden = !changes.length
  get("copy").disabled = !(added || removed)
  status.textContent = added || removed ? `${added} added · ${removed} removed` : "No differences."
}
get("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(changes.map(([sign, line]) => sign + " " + line).join("\n"))
    get("status").textContent = "Comparison copied."
  } catch { get("status").textContent = "Select the comparison to copy it manually." }
}
