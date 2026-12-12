/* Enhance known destinations only. A renamed tool keeps its shortcuts. A
   replacement URL never inherits an unrelated app's links or branding. */
const tools = {
  ai: ["ai", "AI & writing", "assistant artificial intelligence drafting summaries ideas brainstorm planning chat",
    [["Summarize", "#summarize"], ["Write", "#write"], ["Plan", "#plan"], ["Brainstorm", "#brainstorm"]]],
  office: ["office", "Team", "AI assistant writing summarize meeting calendar tasks chat documents mail CRM spreadsheets slides",
    [["Try Office AI", "#demo/ai"], ["Meeting demo", "#demo/meetings"]]],
  textdesk: ["text-desk", "AI & writing", "transcript cleaner captions mask sensitive text redact remove timestamps prompt builder privacy",
    [["Clean transcript", "#transcript"], ["Mask text", "#redact"], ["Build prompt", "#prompt"]]],
  whatchanged: ["what-changed", "AI & writing", "diff changes documents"],
  arcade: ["arcade", "Games", "play"],
  linkdesk: ["linkdesk", "Everyday", "url link shortener"],
  quickpages: ["quick-pages", "Create", "website"],
  printfit: ["print-fit", "Create", "print images posters"],
  fixlog: ["fix-log", "Everyday", "maintenance"],
  batchrename: ["batch-rename", "Everyday", "batch files"],
  clubcalendar: ["club-calendar", "Team", "schedule"],
  borrowlog: ["borrow-log", "Everyday", "lend"],
  budgetsplit: ["budget-split", "Everyday", "money expenses"],
  quickforms: ["quick-forms", "Create", "surveys polls"],
  business: ["business-lineup", "Business"],
  restaurantshift: ["restaurant-shift", "Business"],
  storecounts: ["store-counts", "Business", "inventory"],
  repairboard: ["repair-board", "Business", "mechanic"],
  shops: ["custom-shops", "Business", "store"],
  sitestudio: ["site-studio", "Create", "site builder"],
  workspaces: ["shared-workspaces", "Team"],
  "workspaces/rsvp": ["shared-workspaces", "Team"],
  "workspaces/ideas": ["shared-workspaces", "Team"],
  everyday: ["everyday", "Everyday", "wifi time zones combine pdf crop convert pictures",
    [["PDF tools", "pdf/"], ["Images", "images/"], ["Time zones", "time/"]]],
  clubkit: ["club-kit", "Team", "study timer",
    [["Study", "study/"], ["Check in", "checkin/"], ["Shifts", "shifts/"]]],
  creative: ["creative", "Create", "sound subtitles",
    [["Poster", "poster/"], ["Captions", "captions/"], ["Audio", "audio/"]]],
  operations: ["operations", "Business", "inventory",
    [["Quote", "quote/"], ["Stock", "stock/"], ["Pickup", "pickup/"]]],
  homekit: ["home-kit", "Everyday", "plants",
    [["Pantry", "pantry/"], ["Garden", "garden/"], ["Inventory", "inventory/"]]],
  datadesk: ["data-desk", "Business", "tables graphs",
    [["CSV", "csv/"], ["Charts", "charts/"], ["Feeds", "feeds/"]]]
}
export const escape = value => value.replace(/[&<>"']/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[char])

function describe({title, description, url}) {
  const match = /^https:\/\/([a-z0-9-]+)\.anything-co\.workers\.dev(\/[a-z0-9-]+)?\/?$/.exec(url)
  const id = match ? match[1] + (match[2] ?? "") : null
  const [logo, category, keywords="", links=[]] = Object.hasOwn(tools, id) ? tools[id] : [null, "Other"]
  const icon = logo === "ai" ? "/logos/ai.svg" : logo === "office" ? "/logos/office.svg" : logo ? "/logos/" + logo + ".png" : "/anything.svg"
  return {id, art:logo ? id.replace("/", "-") : "custom", title:escape(title), description:escape(description), url:escape(url), icon, category, keywords, links}
}

const arrow = '<svg width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" viewBox="0 0 24 24"><path d="M5 19 19 5M5 5h14v14"/></svg>'
const star = '<svg width="19" height="19" aria-hidden="true" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="1.7" viewBox="0 0 24 24"><path d="m12 2 3.06 6.56L22 9.64l-5 5.04L18.2 22 12 18.5 5.8 22 7 14.68 2 9.64l6.94-1.08Z"/></svg>'

function shortcuts(product) {
  if (!product.links.length) return ""
  const root = product.url.replace(/\/$/, "") + "/"
  return `<div class="tool-shortcuts">${product.links.map(([label,path]) =>
    `<a href="${root}${path}">${label}</a>`).join("")}</div>`
}

function card(product) {
  const {title, description, art, url, category, keywords} = product
  return `<section class="product" data-category="${escape(category)}" data-keywords="${keywords}" data-art="${art}">
    <div class="product-copy">
      <div class="card-top">
        <svg class="card-illustration" width="218" height="144" viewBox="0 0 218 144" aria-hidden="true"><use href="/tools.svg#${art}"/></svg>
        <button type="button" hidden class="favorite" title="Save to favorites on this device" aria-label="Favorite ${title}" aria-pressed="false">${star}</button>
      </div>
      <h2><a href="${url}" aria-label="Open ${title}">${title} ${arrow}</a></h2>
      <p>${description}</p>
      ${shortcuts(product)}
    </div>
  </section>`
}

const filters = {
  "All tools":"M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  "AI & writing":"M10 4Q9 13 2 14Q9 15 10 22Q11 15 18 14Q11 13 10 4ZM19 2v7m-3.5-3.5h7",
  Team:"M16 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM17 3q6 4 0 8M18 14q5 1 4 7",
  Games:"M7 6h10q3 0 4 4l1 6q0 6-6-1H8q-6 7-6 1l1-6q1-4 4-4ZM6 10.5h4m-2-2v4M15 11v.1m3-2v.1",
  Everyday:"M3 11 12 3l9 8m-16-1v11h5v-7h4v7h5V10",
  Create:"M4 16 17 3q1-1 2 0l2 2q1 1 0 2L8 20l-5 1ZM14 6l4 4",
  Business:"M2 7h20v14H2zM8 7V3h8v4M2 12h20m-10 0v3"
}
function filterGlyph(label) {
  if(label === "Favorites") return star
  if(!filters[label]) return ""
  return `<svg aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="${filters[label]}"/></svg>`
}

export function renderDirectory(content) {
  const products = content.products.map(describe)
  const heading = escape(content.heading)
  const split = heading.lastIndexOf(" ")
  const headline = split < 0 ? heading : `${heading.slice(0,split)}<span>${heading.slice(split)}</span>`
  const categories = ["All tools", ...new Set(products.map(product => product.category)), "Favorites"]
  return `
    <div class="directory-intro">
      <section class="hero">
        <h1>${headline}</h1>
        <p>${escape(content.intro)}</p>
        <label class="search-box" hidden>
          <svg width="21" height="21" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/></svg>
          <input id="product-search" type="search" aria-label="Find a tool" placeholder="Search by tool or task" autocomplete="off" enterkeyhint="search">
          <kbd aria-hidden="true">/</kbd>
        </label>
      </section>
      <img src="/toolbox.svg" width="570" height="330" class="toolbox" fetchpriority="high" alt="">
    </div>
    <div id="directory">
      <div class="directory-filters" hidden role="group" aria-label="Filter tools">
        ${categories.map((label,i) => `<button aria-pressed="${i===0}" type="button" data-filter="${escape(label)}">${filterGlyph(label)}${escape(label)}</button>`).join("")}
      </div>
      <div class="directory-status">
        <p id="product-count" role="status">${products.length} tools</p>
        <button type="button" hidden id="clear-filters">Clear filters</button>
      </div>
      <div id="products">${products.map(card).join("")}</div>
    </div>`
}

export function renderLaunchpad(content) {
  const products = content.products.map(describe)
  const quick = ["ai","office","textdesk"].map(id=>products.find(tool=>tool.id===id)).filter(Boolean)
  if(!quick.length) return ""
  return `<section class="launchpad">
    <div class="launchpad-heading"><h2>Quick launch</h2><a href="/#directory">All tools →</a></div>
    <div class="launchpad-items">
      ${quick.map(tool => `<div class="launch-tool">
        <a class="launch-main" href="${tool.url}"><img src="${tool.icon}" width="34" height="34" alt="">${tool.title} ${arrow}</a>
        ${shortcuts(tool)}
      </div>`).join("")}
    </div>
  </section>`
}
