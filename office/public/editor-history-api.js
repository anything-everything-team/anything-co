const demoKey = "anything-office-editor-history-v1"
const recent = rows => rows.slice(0, 18)
const details = ({ rev, title, updatedAt }) => ({ rev, title, updatedAt })

export function editorHistory(app) {
  const path = item => `/items/${encodeURIComponent(item.id)}/revisions`
  if (!app.demo) return {
    list: item => app.request(path(item)),
    preview: (item, version) => app.request(`${path(item)}/${version}`),
    restore: (item, version) => app.request(`${path(item)}/${version}`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rev: item.rev })
    }),
    remember() {}
  }

  let cache = []
  function snapshots() {
    try {
      const stored = JSON.parse(localStorage.getItem(demoKey))
      if (Array.isArray(stored)) cache = stored
    } catch {}
    return cache
  }
  function remember(item, saved) {
    if (item.title === saved.title && JSON.stringify(item.data) === JSON.stringify(saved.data)) return
    const remaining = snapshots().filter(row => row.id !== item.id || row.rev !== item.rev)
    cache = recent([structuredClone(item), ...remaining])
    try { localStorage.setItem(demoKey, JSON.stringify(cache)) } catch {}
  }
  function preview(item, version) {
    const saved = snapshots().find(row => row.id === item.id && row.rev === version)
    if (!saved) throw new Error("This version is no longer available.")
    return structuredClone(saved)
  }
  return {
    async list(item) {
      const current = await app.get(item.id)
      return {
        current: details(current ?? item),
        revisions: snapshots().filter(row => row.id === item.id).sort((a, b) => b.rev - a.rev).map(details)
      }
    },
    async preview(item, version) { return preview(item, version) },
    async restore(item, version) {
      const saved = preview(item, version)
      const updated = await app.update(item, saved.title, saved.data)
      remember(item, updated)
      return updated
    },
    remember
  }
}
