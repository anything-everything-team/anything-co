function setupDirectory() {
  const search = document.getElementById("product-search")
  if (!search) return
  const favoritesKey = "anything-co.favorites.v1"
  const feedback = document.getElementById("product-count")
  const clear = document.getElementById("clear-filters")
  const filters = [...document.querySelectorAll("[data-filter]")]
  const cards = [...document.querySelectorAll("#products .product")].map(card => ({
    card, favorite:card.querySelector(".favorite"), link:card.querySelector("h2 a"),
    terms:[card.textContent, card.dataset.category, card.dataset.keywords].join(" ").toLowerCase()
  }))
  let selected = "All tools"
  const saved = new Set()
  try {
    const list = JSON.parse(localStorage.getItem(favoritesKey))
    if (Array.isArray(list)) for (const url of list) saved.add(url)
  } catch {}
  function refresh() {
    const terms = search.value.toLowerCase().trim().split(/\s+/).filter(Boolean)
    let count = 0
    for (const {card, link, favorite, terms:haystack} of cards) {
      const starred = saved.has(link.href)
      const matches = selected === "All tools" || card.dataset.category === selected || (selected === "Favorites" && starred)
      card.hidden = !matches || !terms.every(term => term === "ai" ? /\bai\b/.test(haystack) : haystack.includes(term))
      if (!card.hidden) count++
      favorite.setAttribute("aria-pressed", starred)
      favorite.title = starred ? "Remove from favorites" : "Save to favorites on this device"
    }
    for (const button of filters) button.setAttribute("aria-pressed", selected === button.dataset.filter)
    clear.hidden = !terms.length && selected === "All tools"
    feedback.textContent = count ? count + (count === 1 ? " tool" : " tools") + (selected === "Favorites" ? " on this device" : "")
      : selected === "Favorites" && !terms.length ? "Star a tool to keep it here on this device." : "No matching tools. Try a different search or category."
  }
  for (const {favorite, link} of cards) {
    favorite.hidden = false
    favorite.onclick = () => {
      if (saved.has(link.href)) saved.delete(link.href)
      else saved.add(link.href)
      refresh()
      if (selected === "Favorites") document.querySelector('[data-filter="Favorites"]').focus({preventScroll:true})
      try { localStorage.setItem(favoritesKey, JSON.stringify([...saved])) }
      catch {feedback.textContent = "Favorites are only available until this tab closes."}
    }
  }
  for (const button of filters) button.onclick = () => { selected = button.dataset.filter; refresh() }
  clear.onclick = () => {
    search.value = ""
    selected = "All tools"
    refresh()
    search.focus()
  }
  document.addEventListener("keydown", event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.target.matches("input,select,textarea")) return
    if (event.key === "/") {
      event.preventDefault()
      search.select()
    }
  })
  search.addEventListener("input", refresh)
  search.addEventListener("keydown", event => {
    if (event.key !== "Enter" || event.isComposing) return
    const results = cards.filter(({card})=>!card.hidden)
    if (results.length === 1) results[0].link.click()
    else results[0]?.link.focus()
  })
  search.parentElement.hidden = false
  document.querySelector(".directory-filters").hidden = false
  refresh()
}
setupDirectory()
