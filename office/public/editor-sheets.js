import { button, download, element, field, filename, toolGroup } from "./editor-ui.js"
import { columnName, readDelimited, sheetCalculator, writeCsv } from "./editor-formulas.js"

const MAX_ROWS = 60
const MAX_COLUMNS = 18
const MAX_CELL = 2000
const clampSize = (input, fallback, limit) => Number.isInteger(input) ? Math.max(1, Math.min(limit, input)) : fallback

export function newSheet() { return { rows: 20, columns: 8, cells: {} } }

function loadSheet(data) {
  const rows = clampSize(data?.rows, 20, MAX_ROWS)
  const columns = clampSize(data?.columns, 8, MAX_COLUMNS)
  const cells = Object.create(null)
  for (let row = 1; row <= rows; row++) {
    for (let col = 0; col < columns; col++) {
      const key = columnName(col) + row
      const value = data?.cells?.[key]
      if (typeof value === "string" && value) cells[key] = value.slice(0, MAX_CELL)
    }
  }
  return { rows, columns, cells }
}

export function sheetEditor(root, { item, title, change, app }) {
  let model = loadSheet(item.data)
  let selected = [0, 0]
  let active
  let formulaActive = false
  let grid = new Map()
  const toolbar = element("div", null, "ao-editor-toolbar ao-sheet-toolbar")
  toolbar.setAttribute("aria-label", "Spreadsheet tools")
  const transfers = toolGroup("Import and export")
  const formulaBar = element("div", null, "ao-sheet-formula")
  const address = element("span", "A1", "ao-sheet-address")
  const fx = element("span", "fx", "ao-sheet-fx")
  fx.setAttribute("aria-hidden", "true")
  const formula = field("input", "Formula or cell value")
  formula.maxLength = MAX_CELL
  formula.readOnly = !app.canEdit
  formula.placeholder = "Enter a value or formula"
  formulaBar.append(address, fx, formula)
  const wrap = element("div", null, "ao-sheet-scroll")
  const dimensions = element("p", null, "ao-sheet-dimensions")
  const canvas = element("div", null, "ao-sheet-canvas")
  const footer = element("div", null, "ao-sheet-footer")
  footer.append(dimensions)
  canvas.append(formulaBar, wrap, footer)
  root.append(toolbar, canvas)

  function reference(row = selected[0], column = selected[1]) { return columnName(column) + (row + 1) }

  function refresh() {
    const calc = sheetCalculator(model.cells, model.rows, model.columns)
    for (const [key, input] of grid) {
      const result = calc(key)
      if (input === active && app.canEdit) continue
      input.value = result.text
      input.classList.toggle("ao-cell-error", result.error)
      input.title = result.error ? result.text : ""
    }
    dimensions.textContent = `${model.rows} rows · ${model.columns} columns · ${Object.keys(model.cells).length} populated`
  }

  function selection(row, column, focus = false) {
    const previous = grid.get(reference())
    if (previous) {
      previous.classList.remove("ao-cell-selected")
      previous.tabIndex = -1
    }
    selected = [row, column]
    const key = reference()
    const input = grid.get(key)
    input.classList.add("ao-cell-selected")
    input.tabIndex = 0
    address.textContent = key
    if (!formulaActive) formula.value = model.cells[key] ?? ""
    if (focus) input.focus()
  }

  function apply(row, column, value) {
    const key = reference(row, column)
    if (value === (model.cells[key] ?? "")) return
    if (value) model.cells[key] = value
    else delete model.cells[key]
    refresh()
    change()
  }

  function move(row, column) {
    selection(Math.max(0, Math.min(model.rows - 1, row)), Math.max(0, Math.min(model.columns - 1, column)), true)
  }

  function draw(focus = false) {
    active = undefined
    const table = element("table", null, "ao-sheet-grid")
    table.setAttribute("aria-label", "Spreadsheet")
    table.style.setProperty("--sheet-columns", String(model.columns))
    const top = element("thead")
    const titles = element("tr")
    titles.append(element("th", "#"))
    for (let col = 0; col < model.columns; col++) {
      const header = element("th", columnName(col))
      header.scope = "col"
      titles.append(header)
    }
    top.append(titles)
    const body = element("tbody")
    grid = new Map()
    for (let row = 0; row < model.rows; row++) {
      const entry = element("tr")
      const index = element("th", String(row + 1))
      index.scope = "row"
      entry.append(index)
      for (let col = 0; col < model.columns; col++) {
        const key = reference(row, col)
        const cell = element("td")
        const input = field("input", `Cell ${key}`)
        input.maxLength = MAX_CELL
        input.tabIndex = -1
        input.readOnly = !app.canEdit
        input.spellcheck = false
        input.addEventListener("focus", () => {
          active = input
          selection(row, col)
          if (!app.canEdit) return
          input.value = model.cells[key] ?? ""
          input.classList.remove("ao-cell-error")
          input.select()
        })
        input.addEventListener("blur", () => {
          if (input === active) active = undefined
          refresh()
        })
        input.addEventListener("input", () => {
          formula.value = input.value
          apply(row, col, input.value)
        })
        input.addEventListener("keydown", event => {
          if (event.key === "Enter" || event.key === "Tab") {
            const heading = event.key === "Enter" ? row + (event.shiftKey ? -1 : 1) : row
            const column = event.key === "Tab" ? col + (event.shiftKey ? -1 : 1) : col
            if (heading < 0 || heading >= model.rows || column < 0 || column >= model.columns) return
            event.preventDefault()
            move(heading, column)
          } else if (event.altKey || !app.canEdit) {
            const delta = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[event.key]
            if (delta) {
              event.preventDefault()
              move(row + delta[0], col + delta[1])
            }
          }
        })
        if (app.canEdit) input.addEventListener("paste", event => {
          const value = event.clipboardData?.getData("text/plain") ?? ""
          if (!/[\r\n\t]/.test(value)) return
          event.preventDefault()
          try { putBlock(readDelimited(value, "\t"), row, col) }
          catch (error) { app.notice(error.message, true) }
        })
        grid.set(key, input)
        cell.append(input)
        entry.append(cell)
      }
      body.append(entry)
    }
    table.append(top, body)
    wrap.replaceChildren(table)
    selection(...selected, focus)
    refresh()
    if (app.canEdit) {
      addRow.disabled = model.rows >= MAX_ROWS
      addColumn.disabled = model.columns >= MAX_COLUMNS
    }
  }

  function putBlock(entries, row, column) {
    const width = entries.reduce((value, line) => Math.max(value, line.length), 0)
    if (row + entries.length > MAX_ROWS || column + width > MAX_COLUMNS) throw new Error(`A sheet can hold up to ${MAX_ROWS} rows and ${MAX_COLUMNS} columns.`)
    if (entries.some(entry => entry.some(value => value.length > MAX_CELL))) throw new Error(`Each cell can hold up to ${MAX_CELL.toLocaleString()} characters.`)
    for (const [y, line] of entries.entries()) {
      for (const [x, content] of line.entries()) {
        const key = reference(row + y, column + x)
        if (content) model.cells[key] = content
        else delete model.cells[key]
      }
    }
    model.rows = Math.max(model.rows, row + entries.length)
    model.columns = Math.max(model.columns, column + width)
    draw()
    change()
  }

  function exportRows() {
    const calculate = sheetCalculator(model.cells, model.rows, model.columns)
    let rowCount = 1, columnCount = 1
    for (let row = 0; row < model.rows; row++) {
      for (let column = 0; column < model.columns; column++) {
        if (!model.cells[reference(row, column)]) continue
        rowCount = Math.max(rowCount, row + 1)
        columnCount = Math.max(columnCount, column + 1)
      }
    }
    return Array.from({ length: rowCount }, (_, row) => Array.from({ length: columnCount }, (_, col) => calculate(reference(row, col)).text))
  }

  const addRow = button("Add row", () => {
    if (model.rows < MAX_ROWS) { model.rows++; draw(); change() }
  })
  const addColumn = button("Add column", () => {
    if (model.columns < MAX_COLUMNS) { model.columns++; draw(); change() }
  })
  if (app.canEdit) {
    const uploader = element("input")
    uploader.type = "file"
    uploader.accept = ".csv,.tsv,text/csv,text/tab-separated-values"
    uploader.hidden = true
    uploader.addEventListener("change", async () => {
      const file = uploader.files?.[0]
      uploader.value = ""
      if (!file) return
      try {
        if (file.size > 150000) throw new Error("Choose a CSV or TSV under 150 KB.")
        const entries = readDelimited((await file.text()).replace(/^\uFEFF/, ""), file.name.toLowerCase().endsWith(".tsv") ? "\t" : ",")
        if (Object.keys(model.cells).length && !window.confirm("Replace this sheet’s cells with the imported data?")) return
        const previous = model
        const priorSelection = selected
        model = newSheet()
        selected = [0, 0]
        try { putBlock(entries, 0, 0) }
        catch (error) { model = previous; selected = priorSelection; throw error }
        app.notice("Spreadsheet imported.")
      } catch (error) { app.notice(error.message, true) }
    })
    toolbar.append(toolGroup("Grid tools", addRow, addColumn, button("Clear cell", () => {
      formula.value = ""
      apply(...selected, "")
      grid.get(reference())?.focus()
    })))
    transfers.append(button("Import CSV", () => uploader.click()), uploader)
    formula.addEventListener("focus", () => { formulaActive = true })
    formula.addEventListener("blur", () => { formulaActive = false })
    formula.addEventListener("input", () => apply(...selected, formula.value))
    formula.addEventListener("keydown", event => {
      if (event.key === "Enter") {
        event.preventDefault()
        grid.get(reference())?.focus()
      }
    })
  }
  transfers.append(button("Download CSV", () => download(filename(title()) + ".csv", writeCsv(exportRows()), "text/csv;charset=utf-8")))
  toolbar.append(transfers)
  const help = element("details", null, "ao-sheet-help")
  help.append(element("summary", "Formulas and keyboard shortcuts"), element("p", "Try =SUM(A1:A5), =A1*B1, or =IF(A1>0, \"Yes\", \"No\"). Supported functions include SUM, AVERAGE, MIN, MAX, COUNT, COUNTA, IF, AND, OR, NOT, ABS, and ROUND. Use Tab or Enter to move between cells, or Alt + arrow keys. Paste multiple cells from a tab-separated selection."))
  footer.append(help)
  draw()
  return {
    data: () => model,
    restore(data) {
      model = loadSheet(data)
      selected = [0, 0]
      draw()
    }
  }
}
