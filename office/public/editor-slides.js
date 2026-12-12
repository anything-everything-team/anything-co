import { button, download, element, field, filename, htmlEscape, labeled, toolGroup } from "./editor-ui.js"

const THEMES = {
  "cloud": "Blue Spruce",
  "sunrise": "Apricot",
  "midnight": "Midnight",
  "mint": "Mint"
}
const LAYOUTS = {
  "cover": "Cover",
  "bullets": "Bullet list",
  "quote": "Quote",
  "photo": "Photo with text"
}
const MAX_SLIDES = 36
const newSlide = (heading = "") => ({ heading, body: "", notes: "", layout: "bullets", image: "", alt: "" })
export const newDeck = () => ({ theme: "cloud", slides: [{ ...newSlide("Presentation title"), layout: "cover" }] })
const member = (map, value, fallback) => Object.hasOwn(map, value) ? value : fallback
const available = (data, key, max) => typeof data?.[key] === "string" ? data[key].slice(0, max) : ""
function modelFrom(data) {
  const slides = Array.isArray(data?.slides) ? data.slides.slice(0, MAX_SLIDES).map(slide => ({
    heading: available(slide, "heading", 150),
    body: available(slide, "body", 1800),
    notes: available(slide, "notes", 1800),
    image: available(slide, "image", 1000),
    alt: available(slide, "alt", 160),
    layout: member(LAYOUTS, slide?.layout, "bullets")
  })) : []
  return { theme: member(THEMES, data?.theme, "cloud"), slides: slides.length ? slides : newDeck().slides }
}
function imageHref(value) {
  try {
    const url = new URL(value)
    return url.protocol === "https:" && !url.username && !url.password ? url.href : ""
  } catch { return "" }
}

const SLIDE_STYLE = `.ao-slide{aspect-ratio:16/9;position:relative;display:flex;align-items:center;overflow:auto;max-width:100%;min-width:0;padding:7%;background:#e3f3f2;color:#102e3e;isolation:isolate;container-type:inline-size}.ao-slide:before{content:"";position:absolute;inset:0 0 auto auto;width:31%;height:53%;border-radius:0 0 0 100%;background:#9fd3cf;opacity:.55;z-index:-1}.ao-slide[data-theme="sunrise"]{background:#fff2dc;color:#642a25}.ao-slide[data-theme="sunrise"]:before{background:#f5c0a4}.ao-slide[data-theme="midnight"]{background:#202340;color:#f5f2ff}.ao-slide[data-theme="midnight"]:before{background:#6052a4}.ao-slide[data-theme="mint"]{background:#edf6df;color:#233c2e}.ao-slide[data-theme="mint"]:before{background:#aecb92}.ao-slide[data-layout="cover"]{text-align:left;align-items:center}.ao-slide[data-layout="quote"]{text-align:center}.ao-slide[data-layout="photo"]{display:grid;grid-template-columns:1.15fr 1fr;gap:5%}.ao-slide-copy{min-width:0;overflow-wrap:anywhere;max-height:100%;overflow:auto}.ao-slide h2{color:inherit;font-size:clamp(.9rem,6cqw,3.8rem);line-height:1.08;margin:0 0 .35em;letter-spacing:-.025em}.ao-slide p,.ao-slide ul,.ao-slide blockquote{font-size:clamp(.75rem,3cqw,1.65rem);line-height:1.34;white-space:pre-wrap;color:inherit;margin:.4em 0 .3em}.ao-slide ul{padding-left:1.1em}.ao-slide blockquote{font-style:italic;font-size:clamp(.85rem,4cqw,2.3rem)}.ao-slide-photo{width:100%;height:auto;max-height:90%;aspect-ratio:4/3;object-fit:contain;border-radius:.6em}`

function slideNode(slide, theme) {
  const poster = element("article", null, "ao-slide")
  poster.dataset.theme = theme
  poster.dataset.layout = slide.layout
  const copy = element("div", null, "ao-slide-copy")
  copy.append(element("h2", slide.heading))
  if (slide.body.trim()) {
    if (slide.layout === "bullets") {
      const list = element("ul")
      for (const item of slide.body.split(/\r?\n/).filter(line => line.trim())) list.append(element("li", item))
      copy.append(list)
    } else {
      copy.append(element(slide.layout === "quote" ? "blockquote" : "p", slide.body))
    }
  }
  poster.append(copy)
  if (slide.layout === "photo" && imageHref(slide.image)) {
    const photo = element("img", null, "ao-slide-photo")
    photo.alt = slide.alt
    photo.referrerPolicy = "no-referrer"
    photo.src = imageHref(slide.image)
    poster.append(photo)
  }
  return poster
}

export function slidesEditor(root, { item, title, change, app }) {
  let model = modelFrom(item.data)
  let selected = 0
  let presentationIndex
  const toolbar = element("div", null, "ao-editor-toolbar ao-deck-toolbar")
  toolbar.setAttribute("aria-label", "Presentation tools")
  const deck = element("div", null, "ao-deck-workspace")
  const navigation = element("aside", null, "ao-deck-navigation")
  navigation.setAttribute("aria-label", "Slides")
  const main = element("div", null, "ao-deck-main")
  const stage = element("div", null, "ao-deck-stage")
  const preview = element("section", null, "ao-deck-preview")
  preview.setAttribute("aria-label", "Slide preview")
  const selectedPosition = element("span", null, "ao-deck-position ao-editor-state")
  stage.append(preview, selectedPosition)
  const properties = element("div", null, "ao-deck-properties")
  deck.append(navigation, main)
  main.append(stage, properties)
  root.append(toolbar, deck)

  const present = element("dialog", null, "ao-deck-dialog")
  present.setAttribute("aria-label", "Slide presentation")
  const screen = element("div", null, "ao-deck-screen")
  const speaker = element("details")
  speaker.append(element("summary", "Speaker notes"))
  const notes = element("p")
  notes.className = "ao-deck-notes"
  speaker.append(notes)
  const footer = element("div", null, "ao-editor-actions ao-deck-presentation-controls")
  const position = element("span", "", "ao-editor-state")
  position.setAttribute("role", "status")
  const previous = button("Previous", () => step(-1))
  const next = button("Next", () => step(1))
  footer.append(previous, position, next, button("Exit presentation", () => present.close()))
  present.append(screen, footer, speaker)
  root.append(present)
  const show = button("Present", () => {
    presentationIndex = selected
    drawPresentation()
    present.showModal()
    next.focus()
  }, "ao-button ao-primary")

  function step(delta) {
    presentationIndex = Math.max(0, Math.min(model.slides.length - 1, presentationIndex + delta))
    drawPresentation()
  }
  function drawPresentation() {
    const slide = model.slides[presentationIndex]
    screen.replaceChildren(slideNode(slide, model.theme))
    notes.textContent = slide.notes
    speaker.hidden = !slide.notes.trim()
    previous.disabled = presentationIndex === 0
    next.disabled = presentationIndex === model.slides.length - 1
    position.textContent = `Slide ${presentationIndex + 1} of ${model.slides.length}`
  }
  present.addEventListener("keydown", event => {
    if (event.key === "ArrowRight" || event.key === "PageDown") {
      event.preventDefault(); step(1)
    } else if (event.key === "ArrowLeft" || event.key === "PageUp") {
      event.preventDefault(); step(-1)
    }
  })
  present.addEventListener("close", () => { if (show.isConnected) show.focus() })

  function exportDeck() {
    const posters = model.slides.map(slide => slideNode(slide, model.theme).outerHTML).join("")
    const layout = `body{margin:0;background:#10202a;color:#fff;font:16px system-ui}main{max-width:1100px;margin:1rem auto;padding:0 1rem}nav{display:flex;gap:1rem;align-items:center;justify-content:center;margin:1rem}button{font:inherit;padding:.45rem .8rem;cursor:pointer}section{display:none}article[hidden]{display:none!important}@media print{body{background:#fff}nav{display:none}main{padding:0;margin:0;max-width:none}.ao-slide,.ao-slide[hidden]{display:flex!important;break-after:page;page-break-after:always;print-color-adjust:exact;-webkit-print-color-adjust:exact}.ao-slide[data-layout=photo]{display:grid!important}.ao-slide:last-child{break-after:auto;page-break-after:auto}@page{size:landscape;margin:7mm}}`
    const script = `<script>(()=>{const slides=[...document.querySelectorAll(".ao-slide")],status=document.querySelector("output");let i=0;const show=d=>{i=Math.min(slides.length-1,Math.max(0,i+d));slides.forEach((slide,index)=>slide.hidden=index!==i);status.textContent=(i+1)+" / "+slides.length};document.querySelector("#back").onclick=()=>show(-1);document.querySelector("#next").onclick=()=>show(1);addEventListener("keydown",e=>{if(e.key==="ArrowRight"||e.key==="ArrowLeft"){e.preventDefault();show(e.key==="ArrowRight"?1:-1)}});show(0)})();<\/script>`
    const content = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="referrer" content="no-referrer"><title>${htmlEscape(title())}</title><style>${SLIDE_STYLE}${layout}</style><body><main>${posters}</main><nav aria-label="Presentation controls"><button id="back">Previous</button><output aria-live="polite"></output><button id="next">Next</button></nav>${script}</body></html>`
    download(filename(title()) + ".html", content, "text/html;charset=utf-8")
  }

  toolbar.append(toolGroup("Present and export", show, button("Download presentation", exportDeck)))
  let theme
  if (app.canEdit) {
    theme = field("select", "Theme", model.theme)
    for (const [value, label] of Object.entries(THEMES)) theme.append(new Option(label, value))
    theme.value = model.theme
    theme.addEventListener("change", () => {
      model.theme = theme.value
      refreshPreview()
      change()
    })
    toolbar.append(toolGroup("Appearance", labeled("Theme", theme)))
  }
  const add = button("Add slide", () => {
    if (model.slides.length >= MAX_SLIDES) return
    model.slides.push(newSlide())
    selected = model.slides.length - 1
    draw(true)
    change()
  }, "ao-button ao-primary")
  function refreshPreview() {
    preview.replaceChildren(slideNode(model.slides[selected], model.theme))
    selectedPosition.textContent = `Slide ${selected + 1} of ${model.slides.length}`
  }
  function drawNavigation() {
    const list = element("ol")
    for (const [index, slide] of model.slides.entries()) {
      const row = element("li")
      const entry = button(`${index + 1}. ${slide.heading || "Untitled slide"}`, () => { selected = index; draw() }, "ao-deck-tab")
      if (selected === index) entry.setAttribute("aria-current", "true")
      row.append(entry)
      list.append(row)
    }
    navigation.replaceChildren(element("strong", "Slides"), list)
    if (app.canEdit) {
      add.disabled = model.slides.length >= MAX_SLIDES
      navigation.append(add)
    }
  }
  function draw(focus = false) {
    drawNavigation()
    refreshPreview()
    properties.replaceChildren()
    if (!app.canEdit) return
    if (theme) theme.value = model.theme
    const slide = model.slides[selected]
    const fields = element("div", null, "ao-deck-fields")
    const heading = field("input", "Slide title", slide.heading)
    heading.maxLength = 150
    const layout = field("select", "Layout")
    for (const [value, label] of Object.entries(LAYOUTS)) layout.append(new Option(label, value))
    layout.value = slide.layout
    const body = field("textarea", "Slide text", slide.body)
    body.maxLength = 1800
    body.rows = 3
    const footer = field("textarea", "Speaker notes", slide.notes)
    footer.maxLength = 1800
    footer.rows = 2
    const image = field("input", "HTTPS image URL", slide.image)
    image.type = "url"
    image.maxLength = 1000
    image.placeholder = "https://…"
    const alt = field("input", "Image description", slide.alt)
    alt.maxLength = 160
    const imageFields = element("div", null, "ao-deck-image-fields")
    imageFields.hidden = slide.layout !== "photo"
    imageFields.append(labeled("HTTPS image URL", image), labeled("Image description", alt))
    fields.append(labeled("Slide title", heading), labeled("Layout", layout), labeled("Slide text", body), imageFields, labeled("Speaker notes", footer))
    for (const [property, control] of [["heading", heading], ["layout", layout], ["body", body], ["image", image], ["alt", alt], ["notes", footer]]) {
      control.addEventListener(control.tagName === "SELECT" ? "change" : "input", () => {
        slide[property] = control.value
        if (property === "heading") {
          navigation.querySelector('[aria-current="true"]').textContent = `${selected + 1}. ${slide.heading || "Untitled slide"}`
        }
        if (property === "layout") imageFields.hidden = slide.layout !== "photo"
        if (property !== "notes") refreshPreview()
        change()
      })
    }
    const sort = element("div", null, "ao-editor-actions")
    const move = (label, delta) => {
      const action = button(label, () => {
        const destination = selected + delta
        ;[model.slides[selected], model.slides[destination]] = [model.slides[destination], model.slides[selected]]
        selected = destination
        draw()
        change()
      })
      action.disabled = selected + delta < 0 || selected + delta >= model.slides.length
      return action
    }
    const duplicate = button("Duplicate slide", () => {
      if (model.slides.length >= MAX_SLIDES) return
      model.slides.splice(selected + 1, 0, { ...slide })
      selected++
      draw()
      change()
    })
    duplicate.disabled = model.slides.length >= MAX_SLIDES
    const remove = button("Delete slide", () => {
      if (model.slides.length <= 1 || !window.confirm("Delete this slide?")) return
      model.slides.splice(selected, 1)
      selected = Math.min(selected, model.slides.length - 1)
      draw()
      change()
    })
    remove.disabled = model.slides.length <= 1
    sort.append(move("Move earlier", -1), move("Move later", 1), duplicate, remove)
    properties.append(element("h3", "Slide details"), fields, sort)
    if (focus) heading.focus()
  }
  draw()
  return {
    data: () => model,
    restore(data) { model = modelFrom(data); selected = 0; draw() },
    dispose() { if (present.open) present.close() }
  }
}

export { SLIDE_STYLE }
