import { button, download, element, field, filename, htmlEscape, toolGroup } from "./editor-ui.js"

const TAGS = new Set(["A", "B", "BLOCKQUOTE", "BR", "CODE", "DIV", "EM", "H1", "H2", "H3", "I", "LI", "OL", "P", "PRE", "S", "STRIKE", "STRONG", "U", "UL"])
const DISCARD = new Set(["SCRIPT", "STYLE", "SVG", "MATH", "TEMPLATE", "IFRAME", "OBJECT", "EMBED", "NOFRAMES", "NOSCRIPT"])
const cleanText = text => text.replaceAll("\u0000", "")
const safeHref = value => {
  try {
    const url = new URL(value)
    return ["https:", "http:", "mailto:"].includes(url.protocol) ? url.href : ""
  } catch { return "" }
}

function readHtml(html) {
  const template = document.createElement("template")
  template.innerHTML = String(html ?? "").slice(0, 150000)
  return template.content
}

function cleanHtml(parent) {
  const output = document.createDocumentFragment()
  for (const child of parent.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) output.append(document.createTextNode(cleanText(child.data)))
    if (child.nodeType !== Node.ELEMENT_NODE || DISCARD.has(child.tagName)) continue
    if (!TAGS.has(child.tagName)) { output.append(cleanHtml(child)); continue }
    const tag = child.tagName === "DIV" ? "p" : child.tagName.toLowerCase()
    const clean = element(tag)
    if (tag === "a") {
      const href = safeHref(child.getAttribute("href"))
      if (href) {
        clean.setAttribute("href", href)
        clean.setAttribute("target", "_blank")
        clean.setAttribute("rel", "noopener noreferrer")
      }
    }
    clean.append(cleanHtml(child))
    output.append(clean)
  }
  return output
}

function normalized(container) {
  const scratch = element("div")
  scratch.append(cleanHtml(container))
  return scratch.innerHTML
}

function blockText(container) {
  const paragraphs = new Set(["BLOCKQUOTE", "DIV", "H1", "H2", "H3", "LI", "OL", "P", "PRE", "UL"])
  let text = ""
  for (const child of container.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) text += child.data
    if (child.nodeType !== Node.ELEMENT_NODE) continue
    text += child.tagName === "BR" ? "\n" : blockText(child)
    if (paragraphs.has(child.tagName)) text += "\n"
  }
  return text.trimEnd()
}

export function documentText(data) {
  return blockText(cleanHtml(readHtml(data?.html)))
}

export function docsEditor(root, { item, title, change, app }) {
  const toolbar = element("div", null, "ao-editor-toolbar ao-doc-toolbar")
  toolbar.setAttribute("aria-label", "Document tools")
  const workspace = element("div", null, "ao-doc-workspace")
  const outline = element("details", null, "ao-doc-outline")
  outline.setAttribute("aria-label", "Document outline")
  outline.open = !window.matchMedia("(max-width: 700px)").matches
  const headings = element("div", null, "ao-doc-outline-headings")
  outline.append(element("summary", "Outline"), headings)
  const stage = element("div", null, "ao-doc-stage")
  const page = element("article", null, "ao-doc-page")
  page.setAttribute("aria-label", "Document content")
  if (app.canEdit) {
    page.contentEditable = "true"
    page.setAttribute("role", "textbox")
    page.setAttribute("aria-multiline", "true")
    page.dataset.placeholder = "Start writing…"
    page.spellcheck = true
  }
  const count = element("span", null, "ao-doc-count")
  stage.append(page, count)
  workspace.append(outline, stage)
  root.append(toolbar, workspace)
  let selection

  function setContent(data) {
    page.replaceChildren(cleanHtml(readHtml(data?.html)))
    updateOutline()
  }
  function updateOutline() {
    const titles = [...page.querySelectorAll("h1,h2,h3")].filter(node => node.textContent.trim())
    headings.replaceChildren()
    if (!titles.length) headings.append(element("p", "Add headings to build an outline."))
    for (const target of titles) {
      const jump = button(target.textContent.trim().slice(0, 90), () => target.scrollIntoView({ block: "center" }), "ao-doc-jump")
      jump.dataset.level = target.tagName
      headings.append(jump)
    }
    const plain = blockText(page)
    const words = plain.trim() ? plain.trim().split(/\s+/u).length : 0
    count.textContent = `${words} ${words === 1 ? "word" : "words"} · ${[...plain].length} characters`
  }
  function remember() {
    const current = document.getSelection()
    const range = current?.rangeCount ? current.getRangeAt(0) : null
    if (range && page.contains(range.commonAncestorContainer)) selection = range.cloneRange()
  }
  function restoreSelection() {
    page.focus()
    if (selection && page.contains(selection.commonAncestorContainer)) {
      const current = document.getSelection()
      current.removeAllRanges()
      current.addRange(selection)
    }
  }
  function edited() {
    updateOutline()
    change()
  }
  function command(name, value = null) {
    restoreSelection()
    document.execCommand(name, false, value)
    remember()
    edited()
  }
  function insertPlain(text) {
    document.execCommand("insertText", false, text)
  }

  if (app.canEdit) {
    const formats = field("select", "Paragraph style")
    for (const [value, label] of [["p", "Paragraph"], ["h1", "Heading 1"], ["h2", "Heading 2"], ["h3", "Heading 3"], ["blockquote", "Quote"], ["pre", "Code block"]]) formats.append(new Option(label, value))
    formats.addEventListener("change", () => {
      command("formatBlock", formats.value)
    })
    const formatting = toolGroup("Text style")
    const structure = toolGroup("Lists and links")
    const actions = [
      [formatting, "Bold", "bold"], [formatting, "Italic", "italic"],
      [formatting, "Underline", "underline"], [formatting, "Strike", "strikeThrough"],
      [structure, "Bullets", "insertUnorderedList"], [structure, "Numbered list", "insertOrderedList"],
      [formatting, "Clear style", "removeFormat"]
    ]
    for (const [group, label, name] of actions) {
      const action = button(label, () => command(name))
      action.addEventListener("mousedown", event => event.preventDefault())
      group.append(action)
    }
    const addLink = button("Insert link", () => {
      const target = window.prompt("Enter an HTTPS, HTTP, or email link")
      if (!target) return
      const url = safeHref(target)
      if (!url) { app.notice("Enter a valid link beginning with https://, http://, or mailto:.", true); return }
      restoreSelection()
      const current = document.getSelection()
      if (current?.isCollapsed && current.rangeCount) {
        const range = current.getRangeAt(0)
        const anchor = element("a", url)
        anchor.href = url
        range.insertNode(anchor)
        range.setStartAfter(anchor)
        range.collapse(true)
        current.removeAllRanges()
        current.addRange(range)
      } else document.execCommand("createLink", false, url)
      remember()
      edited()
    })
    addLink.addEventListener("mousedown", event => event.preventDefault())
    structure.append(addLink)
    toolbar.append(toolGroup("Paragraph", formats), formatting, structure)
    for (const action of ["keyup", "mouseup", "blur"]) page.addEventListener(action, () => {
      if (document.getSelection()?.rangeCount) remember()
    })
    page.addEventListener("input", edited)
    page.addEventListener("paste", event => {
      event.preventDefault()
      insertPlain(event.clipboardData?.getData("text/plain") ?? "")
    })
    page.addEventListener("dragover", event => event.preventDefault())
    page.addEventListener("drop", event => {
      event.preventDefault()
      const text = event.dataTransfer?.getData("text/plain")
      if (text) insertPlain(text)
    })
  }
  const ask = button("Ask AI", async () => {
    const selected = selection && page.contains(selection.commonAncestorContainer) ? selection.toString().trim() : ""
    const text = selected || blockText(page)
    const { openAI } = await import("./office-ai.js")
    if (!page.isConnected) return
    openAI(app, {
      text,
      prompt: selected ? "Rewrite this selection for clarity while keeping the original meaning." :
        text ? "Summarize the main points and any open questions in this document." : "Draft a document about ",
      appendLabel: "Append to document",
      append: value => {
        if (!page.isConnected) throw new Error("Reopen the document to continue.")
        for (const paragraph of value.split(/\r?\n/)) {
          const block = element("p", paragraph)
          if (!paragraph) block.append(element("br"))
          page.append(block)
        }
        edited()
        page.lastElementChild?.scrollIntoView({ block: "center" })
      }
    })
  }, "ao-button ai-trigger")
  ask.title = "Review selected text or the full document before sending"
  ask.prepend(element("span", null, "office-icon ai-mark"))
  ask.addEventListener("mousedown", event => { remember(); event.preventDefault() })
  toolbar.prepend(toolGroup("Assistant", ask))
  toolbar.append(toolGroup("Export", button("Download text", () => {
    download(filename(title()) + ".txt", blockText(page), "text/plain;charset=utf-8")
  }), button("Download HTML", () => {
    const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${htmlEscape(title())}</title><style>body{font:18px/1.6 system-ui;margin:2rem auto;max-width:48rem;padding:0 1rem;color:#152332}pre{white-space:pre-wrap}a{color:#23608a}</style><body>${normalized(page)}</body></html>`
    download(filename(title()) + ".html", html, "text/html;charset=utf-8")
  })))
  setContent(item.data)
  return { data: () => ({ html: normalized(page) }), restore: setContent }
}
