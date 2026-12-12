import { showLinkPreview, showLinks, showMyLinks } from "./links.js"
import { showLive } from "./live.js"
import { showManagement } from "./manage.js"
import { openNote, showNotes } from "./notes.js"
import { find, layout } from "./ui.js"

const root = find("#app")
const path = location.pathname

function highlight(section, title) {
  find(`[data-section="${section}"]`)?.setAttribute("aria-current", "page")
  document.title = `${title} · LinkDesk`
}

function showPrivacy() {
  highlight("privacy", "Privacy")
  root.innerHTML = layout("Privacy", "How LinkDesk handles the information you share.", `
    <div class="policy">
      <h2>Short links</h2>
      <p>LinkDesk stores the destination, short ending, expiration, and a total open count for each link. A signed-in link is associated with the Google account that created it. New guest links expire after 3 days. Deleting a link removes its destination and keeps its ending reserved so old copies cannot point elsewhere.</p>
      <h2>Google sign-in</h2>
      <p>Google handles sign-in. LinkDesk uses the Google account identifier and a session cookie to provide custom endings and link management.</p>
      <h2>Private notes</h2>
      <p>Your browser encrypts the note. The share link contains the information needed to unlock it in a browser. If you add a password, the browser needs that password too. LinkDesk stores encrypted text until the last allowed read, deletion, or cleanup after expiration. Encrypted data can stay in hosting backups until they expire.</p>
      <h2>Live shares</h2>
      <p>LinkDesk relays the encrypted message between the two browsers and discards it after forwarding. The invite stops working when the session ends.</p>
    </div>`)
}

if (path === "/" || path === "/index.html") {
  highlight("links", "Short links")
  showLinks(root)
} else if (path === "/account/links") {
  highlight("account", "My links")
  void showMyLinks(root)
} else if (path.startsWith("/peek/")) {
  highlight("links", "Link preview")
  void showLinkPreview(root, path.slice(6))
} else if (path.startsWith("/manage/")) {
  highlight(path.startsWith("/manage/note/") ? "notes" : "links", "Manage a share")
  void showManagement(root, path)
} else if (path === "/note") {
  highlight("notes", "Private notes")
  showNotes(root)
} else if (path.startsWith("/n/")) {
  highlight("notes", "Read a private note")
  openNote(root, path.slice(3))
} else if (path === "/live" || path.startsWith("/live/")) {
  highlight("live", "Live share")
  showLive(root, path === "/live" ? null : path.slice(6))
} else if (path === "/privacy") {
  showPrivacy()
} else {
  highlight("links", "Link unavailable")
  root.innerHTML = layout("Link unavailable", "It may have expired or been deleted. Check that you copied the complete address.", `<a class="secondary" href="/">Make a short link</a>`)
}
