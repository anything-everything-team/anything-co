import { mountEditor } from "./editor-ui.js"
import { docsEditor } from "./editor-docs.js"
import { newSheet, sheetEditor } from "./editor-sheets.js"
import { newDeck, slidesEditor } from "./editor-slides.js"

export function mountDocs(root, app) {
  return mountEditor(root, app, {
    kind: "docs", label: "Docs", singular: "document", mark: "D",
    description: "Write and format shared documents.",
    initial: () => ({ html: "" }), edit: docsEditor
  })
}

export function mountSheets(root, app) {
  return mountEditor(root, app, {
    kind: "sheets", label: "Sheets", singular: "spreadsheet", mark: "S",
    description: "Organize data, calculate formulas, and work with CSV files.",
    initial: newSheet, edit: sheetEditor
  })
}

export function mountSlides(root, app) {
  return mountEditor(root, app, {
    kind: "slides", label: "Slides", singular: "presentation", mark: "P",
    description: "Build presentations with slide layouts and speaker notes.",
    initial: newDeck, edit: slidesEditor
  })
}
