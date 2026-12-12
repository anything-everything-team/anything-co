// Run with Node before rebuilding Everyday's offline cache (cd everyday && node build.mjs).
import {readFile, writeFile, copyFile} from "node:fs/promises"
import {scene} from "./illustrations.mjs"

const suites = {
  "creative-studio": ["#ffdfd6", "#db5743", 5.1, 4.15, "poster captions audio portfolio releases status map"],
  "data-desk": ["#dbeaff", "#4079e6", 5.55, 4.45, "csv charts feeds hooks status quickforms"],
  "home-kit": ["#d8f5e5", "#15825f", 5.4, 4.2, "pantry garden inventory lending shelf map"],
  "everyday": ["#e7e2ff", "#8058e4", 5.75, 4.65, "pdf images wifi time receipts packing"],
  "operations": ["#ffedb9", "#c17716", 4.7, 3.9, "quote pickup shifts lending shelf repairs stock appointments"],
  "club-kit": ["#ccf2f4", "#0c91a4", 4.8, 3.8, "study groups timer shifts checkin appointments handoff"]
}

const themes = {
  blue: ["#2453db", "#e1ebff"],
  coral: ["#ca3d36", "#ffe5dd"],
  gold: ["#a75c04", "#fff1c7"],
  mint: ["#0a7c60", "#d5f6e9"],
  sky: ["#087692", "#d7f4ff"],
  violet: ["#7042ce", "#ece3ff"],
  pink: ["#c52c75", "#ffe0ef"]
}

// Icon names mirror the routes, including cross-site links.
const shapes = {
  poster: ["coral", "M4 2h16v20H4ZM8 18h8M8 14V6h8v8ZM8 13l3-3 2 2 3-4"],
  captions: ["violet", "M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2ZM10 10a2.65 2.65 0 1 0 0 4m8-4a2.65 2.65 0 1 0 0 4"],
  audio: ["blue", "M3 10v4m4-8v12m5-15v18m5-13v8m4-6v4"],
  portfolio: ["mint", "M2 8h20v12H2ZM8 8V4h8v4M2 12q10 5 20 0M12 13v3"],
  releases: ["gold", "M4 3h11l5 5v13H4ZM14 3v6h6M8 13h8M8 17h5M8 8h2"],
  status: ["sky", "M2 12h5l3-8 4 16 3-8h5"],
  map: ["pink", "M2 6l7-3 6 3 7-3v15l-7 3-6-3-7 3ZM9 3v15M15 6v15"],
  csv: ["blue", "M2 4h20v16H2ZM2 9h20M2 15h20M9 9v11M16 9v11"],
  charts: ["mint", "M3 3v18h18M8 17v-4m5 4V6m5 11V9"],
  feeds: ["gold", "M4 4a16 16 0 0 1 16 16M4 10a10 10 0 0 1 10 10M4 18a2 2 0 1 1 4 0 2 2 0 0 1-4 0"],
  hooks: ["violet", "M3 13l3-8h12l3 8v7H3ZM3 13h5l1 3h6l1-3h5M10 10h4"],
  quickforms: ["coral", "M4 3h16v18H4ZM7 9l1 1 2-3M13 9h4M7 15l1 1 2-3M13 15h4"],
  pantry: ["coral", "M6 3v6q0 2 3 2t3-2V3M9 3v18M19 21V3q-4 1-4 11h4"],
  garden: ["mint", "M12 21v-6M3 7q9 0 9 9-9 0-9-9ZM21 3Q11 3 12 13q9 0 9-10ZM7 21h10"],
  inventory: ["blue", "M3 10l9-7 9 7v11H3ZM9 21v-8h6v8"],
  lending: ["violet", "M21 6l-4 4-3-3 4-4a6 6 0 0 0-8 7L3 17a2.8 2.8 0 0 0 4 4l7-7a6 6 0 0 0 7-8Z"],
  shelf: ["gold", "M3 3v18m18-18v18M3 12h18M3 19h18M6 6h5v6H6ZM14 4l3 7"],
  pdf: ["violet", "M7 2h9l4 4v12H7ZM15 2v5h5M11 11h5m-5 3h3M3 6v16h13"],
  images: ["coral", "M3 3h18v18H3ZM3 17l6-6 4 4 4-4 4 4M14 8a1.5 1.5 0 1 1 3 0 1.5 1.5 0 1 1-3 0"],
  wifi: ["blue", "M2 8q10-9 20 0M5 12q7-6 14 0M8 16q4-4 8 0M11 19a1 1 0 1 0 2 0a1 1 0 1 0-2 0"],
  time: ["sky", "M2.5 12a9.5 9.5 0 1 0 19 0 9.5 9.5 0 1 0-19 0M12 6v6l4 2"],
  receipts: ["mint", "M5 2h14v20l-3-2-4 2-4-2-3 2ZM9 7h6M9 11h6M9 15h3"],
  packing: ["gold", "M3 7h18v13H3ZM8 7V3h8v4M7 7v13M17 7v13"],
  quote: ["gold", "M4 2h16v20H4ZM8 7h8M8 11h5M8 16l2 2 5-5"],
  pickup: ["coral", "M5 8h14l2 13H3ZM9 10V6a3 3 0 1 1 6 0v4"],
  shifts: ["blue", "M3 8h17l-5-5M21 16H4l5 5"],
  repairs: ["sky", "M4 13l12-11 6 6-2.5 2.5-3-2.5-10 11a2.2 2.2 0 0 1-3-3L13 7"],
  stock: ["mint", "M3 7l9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5M12 12v10M8 5l8 5v4"],
  appointments: ["pink", "M3 5h18v16H3ZM7 3v4M17 3v4M3 10h18M8 15l3 3 5-5"],
  study: ["sky", "M2 5q5-2 10 1 5-3 10-1v14q-5-2-10 1-5-3-10-1ZM12 6v14"],
  groups: ["violet", "M3 20v-2q0-4 6-4t6 4v2M5.5 7.5a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0M16 4q3 0 3 3.5T16 11m2 4q3 .5 3 4v1"],
  timer: ["coral", "M4 14a8 8 0 1 0 16 0 8 8 0 1 0-16 0M9 2h6M12 2v4M12 14l3-4M18 8l2-2"],
  checkin: ["mint", "M3 7h18v14H3ZM9 10l2 2 4-4M8 17h8M12 3v4"],
  handoff: ["gold", "M2 6h8l2 3h10v12H2ZM7 15h10l-3-3m3 3-3 3"]
}

const source = new URL("./", import.meta.url)
const read = (path) => readFile(new URL(path, source), "utf8")
const css = await read("suite.css")

for (const [name, [tint, accent, size, limit, routes]] of Object.entries(suites)) {
  const folder = new URL("../../" + name + "/public/", source)
  const file = path => new URL(path, folder)
  const lines = [
    "/* Generated from brand-kit/suites by sync.mjs. */",
    "html.ac-tool { --tint: " + tint + "; --accent: " + accent + "; --title-size: " + size + "vw; --title-limit: " + limit + "rem; }"
  ]
  for (const route of routes.split(" ")) {
    const [theme, path] = shapes[route]
    const [stroke, fill] = themes[theme]
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round" fill="none" stroke="' + stroke + '" stroke-width="1.85"><path d="' + path + '"/></svg>'
    const match = route === "quickforms" ? '[href^="https://quickforms."]' : '[href$="/' + route + '/"]'
    lines.push('.tool-card:has(a' + match + ') { --icon-bg: ' + fill + '; --icon: url("data:image/svg+xml,' + encodeURIComponent(svg) + '"); }')
  }
  await writeFile(file("suite.css"), lines.join("\n") + "\n\n" + css)
  await writeFile(file("scene.svg"), scene(name).replace(/[ \t]+$/gm, ""))
  for (const asset of ["manrope.woff2", "manrope-license.txt"]) {
    await copyFile(new URL("../../office/public/office-" + asset, source), file(asset))
  }
}
