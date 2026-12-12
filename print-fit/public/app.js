const get = id => document.getElementById(id)
const form = document.querySelector("form")
const tiles = get("tiles")
const status = get("status")
const print = get("print")
let image
let selection = 0

function render() {
  tiles.replaceChildren()
  print.disabled = true
  if (!image || !form.checkValidity()) return
  const paper = get("paper").value
  let [width, height] = paper === "a4" ? [210, 297] : [215.9, 279.4]
  if (get("orientation").value === "landscape") [width, height] = [height, width]
  const margin = Number(get("margin").value)
  const columns = Number(get("columns").value)
  const tileWidth = width - 2 * margin
  const tileHeight = height - 2 * margin
  const posterWidth = columns * tileWidth
  const posterHeight = posterWidth * image.height / image.width
  const rows = Math.ceil(posterHeight / tileHeight - Number.EPSILON)
  if (columns * rows > 36) {
    status.textContent = "This layout needs more than 36 sheets. Use fewer sheets across or change the orientation."
    return
  }
  get("print-rule").textContent = `@page { size: ${width}mm ${height}mm; margin: ${margin}mm; }`
  tiles.style.setProperty("--columns", columns)
  tiles.style.setProperty("--print-width", `${tileWidth - .2}mm`)
  tiles.style.setProperty("--print-height", `${tileHeight - .2}mm`)
  const pixelsPerMillimeter = 5
  const fragment = document.createDocumentFragment()
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const canvas = document.createElement("canvas")
      canvas.width = Math.round(tileWidth * pixelsPerMillimeter)
      canvas.height = Math.round(tileHeight * pixelsPerMillimeter)
      canvas.setAttribute("aria-label", `Sheet ${row * columns + column + 1}`)
      const context = canvas.getContext("2d", {alpha:false})
      context.fillStyle = "white"
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.scale(canvas.width / tileWidth, canvas.height / tileHeight)
      context.drawImage(image, -column * tileWidth, -row * tileHeight, posterWidth, posterHeight)
      fragment.append(canvas)
    }
  }
  tiles.append(fragment)
  status.textContent = `${columns * rows} sheets · Approx. ${Math.round(posterWidth)} × ${Math.round(posterHeight)} mm assembled`
  print.disabled = false
}

get("image").addEventListener("change", async event => {
  const pick = ++selection
  image?.close()
  image = undefined
  tiles.replaceChildren()
  print.disabled = true
  const file = event.target.files[0]
  status.textContent = file ? "Opening image…" : "Choose an image to see the layout."
  if (!file) return
  try {
    const bitmap = await createImageBitmap(file)
    if (pick !== selection) { bitmap.close(); return }
    image = bitmap
    render()
  } catch {
    if (pick === selection) status.textContent = "Choose a supported image file."
  }
})
form.addEventListener("submit", event => event.preventDefault())
for (const name of ["paper","orientation","columns","margin"]) get(name).addEventListener("input", render)
print.addEventListener("click", () => window.print())
