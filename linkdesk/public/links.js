import { accountControl, googleSignIn } from "./auth.js"
import {
  confirmDeletion, copyAddress, expiryLabel, fillManagementLink, fillShareLink, find, heading, layout,
  linkPanel, managementActions, message, request
} from "./ui.js"

async function sharePublicLink(url, status) {
  if (navigator.share) {
    try {
      await navigator.share({title:"LinkDesk short link",url})
      return
    } catch (error) {
      if (error.name === "AbortError") return
    }
  }
  await copyAddress(url,status,"Short link copied.")
}

const SHORT_ENDING = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/

export function showLinks(root) {
  root.innerHTML = layout(
    "Shorten a link",
    "Share a shorter address anyone can open.",
    `<form id="link-form">
      <div class="field-group">
        <label for="destination">Destination URL</label>
        <input id="destination" name="destination" type="text" inputmode="url" autocomplete="url" autocapitalize="none" spellcheck="false" maxlength="4096" placeholder="example.com/your-long-link" required>
      </div>
      <fieldset class="field-group">
        <legend>Link ending</legend>
        <div class="mode-switch">
          <label><input type="radio" name="link-mode" value="random" checked><span>Random</span></label>
          <label><input type="radio" name="link-mode" value="custom"><span>Custom</span></label>
        </div>
        <p class="helper" id="mode-help">Guest links expire after 3 days.</p>
      </fieldset>
      <div class="field-group" id="slug-field" hidden>
        <label for="slug">Custom ending</label>
        <input id="slug" name="slug" type="text" maxlength="40" placeholder="my-club" spellcheck="false" autocapitalize="none" disabled>
        <p class="helper">Use 3–40 letters, numbers, or hyphens.</p>
      </div>
      <div class="field-group" id="link-expiry-field" hidden>
        <label for="link-expiry">Link expiration</label>
        <select id="link-expiry">
          <option value="">No expiration</option>
          <option value="3">3 days</option>
          <option value="7">7 days</option>
          <option value="30">30 days</option>
          <option value="90">90 days</option>
        </select>
      </div>
      <button class="text-button" id="keep-link" type="button">Sign in to keep your links</button>
      <div id="google-area" hidden></div>
      <div class="form-actions">
        <button class="primary" type="submit" id="shorten-button">Shorten link</button>
      </div>
      <p class="form-status" id="link-status" role="status"></p>
    </form>`,
    linkPanel("Short link", "Copy and share your new address.", `
      <div id="link-details" class="result-details" hidden>
        <p id="result-expiry"></p>
        <div class="inline-actions">
          <button id="share-short" class="result-action" type="button">Share link</button>
          <a id="save-dashboard" class="result-action" target="_blank" rel="noopener noreferrer" aria-label="Save to dashboard ↗">Save to dashboard <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24"><path d="M5 19 19 5M5 5h14v14" stroke="currentColor" stroke-width="2" fill="none"/></svg></a>
          <a id="peek-link" class="result-action">Preview destination</a>
          <a id="saved-links-link" class="result-action" href="/account/links" hidden>My links</a>
        </div>
      </div>
      ${managementActions()}`)
  )

  const form = find("#link-form")
  const shorten = find("#shorten-button")
  const slug = find("#slug")
  const status = find("#link-status")
  const area = find("#google-area")
  const keep = find("#keep-link")
  const expiry = find("#link-expiry")
  let session = { signedIn: false }
  let wantsLogin = false
  let submitting = false

  const customMode = () => form.elements["link-mode"].value === "custom"
  const signIn = googleSignIn(area, () => {
    session.signedIn = true
    updateMode()
    if (customMode()) slug.focus()
  })
  const showAccount = accountControl(() => {
    session.signedIn = false
    wantsLogin = false
    signIn.reset()
    updateMode()
  }, error => message(status, error.message, true))

  function updateMode() {
    const custom = customMode()
    const signed = session.signedIn
    const showLogin = !signed && (custom || wantsLogin)
    find("#slug-field").hidden = !(custom && signed)
    slug.disabled = !(custom && signed)
    slug.required = custom && signed
    find("#link-expiry-field").hidden = !signed
    keep.hidden = signed || showLogin
    area.hidden = !showLogin
    shorten.disabled = submitting || (custom && !signed)
    showAccount(signed)
    find("#mode-help").textContent = signed
      ? (custom ? "Choose the ending for your short link." : "LinkDesk chooses the ending for you.")
      : (custom ? "Sign in with Google to choose your own ending." : "Guest links expire after 3 days.")
    if (showLogin) void signIn.show(session.googleClientId)
  }

  async function refreshSession() {
    try {
      session = await request("/api/auth/session")
    } catch (error) {
      session = { signedIn: false, googleClientId: null }
      message(status, error.message, true)
    }
    updateMode()
  }

  keep.onclick = () => {
    wantsLogin = true
    updateMode()
  }
  form.addEventListener("change", event => {
    if (event.target.name === "link-mode") {
      message(status)
      updateMode()
    }
  })
  form.addEventListener("submit", async event => {
    event.preventDefault()
    if (submitting || (customMode() && !session.signedIn)) return
    const data = { destination: find("#destination").value.trim() }
    if (customMode()) data.slug = slug.value.trim()
    if (session.signedIn) data.days = expiry.value ? Number(expiry.value) : null
    submitting = true
    message(status)
    updateMode()
    try {
      const link = await request("/api/links", data)
      fillShareLink(`/${link.slug}`)
      find("#share-short").onclick = () => sharePublicLink(new URL(`/${link.slug}`, location.origin).href, status)
      find("#save-dashboard").href = "https://main.anything-co.workers.dev/dashboard#" + new URLSearchParams({url:new URL(`/${link.slug}`, location.origin).href,label:"LinkDesk /" + link.slug})
      find("#link-details").hidden = false
      find("#result-expiry").textContent = expiryLabel(link.expiresAt)
      find("#peek-link").href = `/peek/${link.slug}`
      find("#saved-links-link").hidden = Boolean(link.deleteToken)
      find(".management-actions").hidden = !link.deleteToken
      if (link.deleteToken) fillManagementLink(`/manage/link/${link.slug}#${link.deleteToken}`, "Manage guest link")
      message(status, "Short link ready.")
    } catch (error) {
      message(status, error.message, true)
      if (error.status === 401) {
        signIn.reset()
        void refreshSession()
      }
    } finally {
      submitting = false
      updateMode()
    }
  })
  void refreshSession()
}

export async function showLinkPreview(root, slug) {
  root.innerHTML = layout("Link preview", "Check the destination before opening the link.", `
    <p class="form-status" id="preview-status" role="status">Loading destination…</p>
    <div id="destination-details" hidden>
      <p class="field-label">Destination</p>
      <p class="destination-host" id="destination-host"></p>
      <p class="destination-address" id="destination-address"></p>
      <p class="helper" id="destination-expiry"></p>
      <div class="inline-actions">
        <a class="primary" id="visit-destination" rel="noreferrer">Open destination</a>
        <button class="secondary" id="copy-preview" type="button">Copy preview link</button>
      </div>
    </div>`)
  const status = find("#preview-status")
  try {
    if (!SHORT_ENDING.test(slug)) throw new Error("Check the short link and try again.")
    const link = await request(`/api/links/${slug}/preview`)
    const destination = new URL(link.destination)
    find("#destination-host").textContent = destination.host
    find("#destination-address").textContent = destination.href
    find("#destination-expiry").textContent = expiryLabel(link.expiresAt)
    find("#visit-destination").href = `/${slug}`
    find("#copy-preview").onclick = () => copyAddress(location.href, status, "Preview link copied.")
    find("#destination-details").hidden = false
    message(status)
  } catch (error) {
    message(status, error.message, true)
  }
}

export async function showMyLinks(root) {
  root.innerHTML = layout("My links", "Find, copy, or delete links saved to your Google account.", `
    <div id="account-gate"></div>
    <p class="form-status" id="account-status" role="status">Checking sign-in…</p>`)
  const status = find("#account-status")
  const showAccount = accountControl(() => location.reload(), error => {
    message(find("#account-status") ?? find("#library-status"), error.message, true)
  })
  try {
    const session = await request("/api/auth/session")
    showAccount(session.signedIn)
    if (session.signedIn) {
      renderLibrary(root)
    } else {
      message(status, "Sign in to see the links you’ve saved.")
      const signIn = googleSignIn(find("#account-gate"), () => {
        showAccount(true)
        renderLibrary(root)
      })
      void signIn.show(session.googleClientId)
    }
  } catch (error) {
    message(status, error.message, true)
  }
}

function renderLibrary(root) {
  root.innerHTML = `
    ${heading("My links", "Find, copy, or delete links saved to your Google account.")}
    <section class="form-panel library-panel">
      <form class="library-toolbar" id="library-filters">
        <div>
          <label for="library-query">Search your links</label>
          <input id="library-query" type="search" maxlength="150" placeholder="Destination or ending">
        </div>
        <div>
          <label for="library-filter">Lifetime</label>
          <select id="library-filter">
            <option value="all">All links</option>
            <option value="permanent">No expiration</option>
            <option value="expiring">Expiring</option>
          </select>
        </div>
        <button class="secondary" type="submit">Search</button>
      </form>
      <p class="form-status" id="library-status" role="status"></p>
      <ul class="link-list" id="library-results" aria-label="Saved short links"></ul>
      <div class="inline-actions">
        <button class="secondary" id="load-links" type="button" hidden>Load more</button>
        <button class="secondary" id="export-links" type="button">Export links</button>
        <a class="secondary" href="/">Create a short link</a>
      </div>
    </section>`

  const status = find("#library-status")
  const list = find("#library-results")
  const more = find("#load-links")
  const form = find("#library-filters")
  let next
  let search = new URLSearchParams()
  let revision = 0

  function addRow(link) {
    const row = document.createElement("li")
    row.className = "saved-link"
    row.innerHTML = `
      <div class="saved-info">
        <h2><a class="saved-ending"></a></h2>
        <p class="saved-destination"></p>
        <p class="helper saved-meta"></p>
      </div>
      <div class="inline-actions saved-actions">
        <button class="secondary saved-copy" type="button">Copy</button>
        <button class="secondary saved-share" type="button">Share</button>
        <a class="secondary saved-preview">Preview</a>
        <button class="danger saved-delete" type="button">Delete</button>
      </div>`
    const short = find(".saved-ending", row)
    short.href = `/${link.slug}`
    short.textContent = `/${link.slug}`
    find(".saved-destination", row).textContent = link.destination
    find(".saved-meta", row).textContent = `${link.opens} ${link.opens === 1 ? "open" : "opens"} · ${expiryLabel(link.expiresAt)}`
    find(".saved-preview", row).href = `/peek/${link.slug}`
    find(".saved-copy", row).onclick = () => copyAddress(short.href, status)
    find(".saved-share", row).onclick = () => sharePublicLink(short.href, status)

    const remove = find(".saved-delete", row)
    remove.setAttribute("aria-label", `Delete /${link.slug}`)
    remove.onclick = async () => {
      if (!(await confirmDeletion("link"))) return
      remove.disabled = true
      try {
        await request(`/api/links/${link.slug}/delete`, {})
        row.remove()
        message(status, `/${link.slug} deleted.`)
      } catch (error) {
        message(status, error.message, true)
        remove.disabled = false
      }
    }
    list.append(row)
  }

  async function load(append = false) {
    const marker = ++revision
    const params = new URLSearchParams(search)
    if (append && next) params.set("before", next)
    more.disabled = true
    message(status, "Loading links…")
    try {
      const data = await request(`/api/links/mine?${params}`)
      if (marker !== revision) return
      if (!append) list.replaceChildren()
      data.items.forEach(addRow)
      next = data.next
      more.hidden = !next
      message(status, list.children.length ? "" : "No links match this view.")
    } catch (error) {
      if (marker === revision) message(status, error.message, true)
    } finally {
      if (marker === revision) more.disabled = false
    }
  }

  form.onsubmit = event => {
    event.preventDefault()
    search = new URLSearchParams({ q: find("#library-query").value, filter: find("#library-filter").value })
    void load()
  }
  more.onclick = () => load(true)
  const exportButton = find("#export-links")
  exportButton.onclick = async () => {
    exportButton.disabled = true
    message(status, "Preparing your link export…")
    try {
      const links = []
      let before
      do {
        const query = before ? `?before=${encodeURIComponent(before)}` : ""
        const data = await request(`/api/links/mine${query}`)
        links.push(...data.items.map(link => ({
          shortUrl: new URL(`/${link.slug}`, location.origin).href,
          destination: link.destination,
          createdAt: new Date(link.createdAt).toISOString(),
          expiresAt: link.expiresAt === null ? null : new Date(link.expiresAt).toISOString(),
          opens: link.opens
        })))
        before = data.next
      } while (before)

      const file = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), links }, null, 2)], { type: "application/json" })
      const download = document.createElement("a")
      const href = URL.createObjectURL(file)
      download.href = href
      download.download = "linkdesk-links.json"
      download.click()
      setTimeout(() => URL.revokeObjectURL(href), 1000)
      message(status, "Link export ready.")
    } catch (error) {
      message(status, error.message, true)
    } finally {
      exportButton.disabled = false
    }
  }
  void load()
}
