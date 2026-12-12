(() => {
  const key = "anything-co.theme"
  const options = ["System", "Light", "Dark"]
  const system = matchMedia("(prefers-color-scheme: dark)")
  let choice = "System"
  try {
    const stored = localStorage.getItem(key)
    if (options.includes(stored)) choice = stored
  } catch {}
  function apply() {
    document.documentElement.dataset.appearance = choice === "System" ? (system.matches ? "dark" : "light") : choice.toLowerCase()
  }
  apply()
  system.addEventListener("change", apply)
  document.addEventListener("DOMContentLoaded", () => {
    const header = document.querySelector(".topbar-inner") || document.querySelector("header")
    const main = document.querySelector("main")
    if (!header || !main) return
    if (!main.id) main.id = "main-content"
    main.tabIndex = -1
    const skip = document.createElement("a")
    skip.className = "ac-skip"
    skip.href = "#" + main.id
    skip.textContent = "Skip to content"
    skip.addEventListener("click", event => {
      event.preventDefault()
      main.focus()
      main.scrollIntoView()
    })
    header.before(skip)
    const select = document.createElement("select")
    select.className = "ac-theme"
    select.setAttribute("aria-label", "Color theme")
    for (const name of options) select.add(new Option(name === "System" ? "Theme: system" : name, name))
    select.value = choice
    select.addEventListener("change", () => {
      choice = select.value
      try { localStorage.setItem(key, choice) } catch {}
      apply()
    })
    header.append(select)
    const search = document.getElementById("product-search")
    if (search) {
      const cards = [...document.querySelectorAll("#products .product")]
      const feedback = document.getElementById("product-count")
      search.addEventListener("input", () => {
        const terms = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean)
        let shown = 0
        for (const card of cards) {
          card.hidden = !terms.every(term => card.textContent.toLowerCase().includes(term))
          if (!card.hidden) shown++
        }
        feedback.textContent = terms.length ? (shown ? `${shown} matching tools` : "No tools match your search.") : ""
      })
    }
  })
})()
