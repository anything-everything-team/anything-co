import { decrypt, encode, encrypt, liveKeyPair, random, sharedLiveKey } from "./crypto.js"
import { fillShareLink, find, layout, linkPanel, message, request } from "./ui.js"

const INVITE = /^#([A-Za-z0-9_-]{32})\.([A-Za-z0-9_-]{43})$/

function roomMarkup(sender) {
  return `
    <div class="room-status"><span class="status-dot" aria-hidden="true"></span><p id="room-status" role="status">Connecting…</p></div>
    <p class="room-clock helper" id="room-clock" hidden></p>
    <div id="verify-code" class="verification" hidden>
      <p class="field-label">Safety code</p>
      <p id="safety-code" class="safety-code"></p>
      <p class="helper">Compare this code with the other person.</p>
    </div>
    ${sender ? `
      <form id="send-secret" hidden>
        <label for="live-secret">Message</label>
        <textarea id="live-secret" rows="5" maxlength="8192" placeholder="Type your message" required></textarea>
        <div class="form-actions">
          <button class="primary" id="send-button" type="submit">Send message</button>
        </div>
      </form>` : `<pre id="live-message" class="secret-content" hidden></pre>`}
    <p id="live-error" class="form-status" role="status"></p>
    <div class="room-actions">
      <button class="secondary" type="button" id="leave-room">End session</button>
      <a class="secondary" id="new-room" href="/live" hidden>Start a new session</a>
    </div>
  `
}

function connect(roomId, token, secret, sender) {
  const status = find("#room-status")
  const error = find("#live-error")
  const form = find("#send-secret")
  const button = find("#send-button")
  const statusDot = find(".status-dot")
  const output = find("#live-message")
  const clock = find("#room-clock")
  let socket
  let closed = false
  let joined = false
  let keyPromise
  let sessionKey
  let received = false
  let timer

  function finish(text, failed = false) {
    if (closed) return
    closed = true
    clearInterval(timer)
    clock.hidden = true
    message(status, text, failed)
    statusDot.classList.add(failed ? "is-failed" : "is-ended")
    find("#verify-code").hidden = true
    find("#leave-room").hidden = true
    find("#new-room").hidden = false
    if (form) {
      form.hidden = true
      form.reset()
    }
    const copy = find("#copy-link")
    if (copy) {
      copy.disabled = true
      find("#output-link").value = ""
      find("#output-link").placeholder = "Session closed"
    }
    if (socket && socket.readyState < WebSocket.CLOSING) socket.close(1000, "Session ended")
  }

  find("#leave-room").onclick = () => finish("You ended the session.")

  liveKeyPair().then(pair => {
    if (closed) return
    const url = new URL(`/api/live/${roomId}/socket`, location.origin)
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:"
    socket = new WebSocket(url, ["linkdesk.live", `auth.${token}`])
    socket.addEventListener("open", () => socket.send(JSON.stringify({ type: "key", key: pair.publicKey })))
    socket.addEventListener("message", async event => {
      if (closed) return
      try {
        const data = JSON.parse(event.data)
        if (data.type === "joined") {
          joined = true
          message(status, sender ? "Waiting for the recipient…" : "Waiting for the sender…")
          const deadline = performance.now() + data.remainingMs
          const tick = () => {
            const seconds = Math.max(0, Math.ceil((deadline - performance.now()) / 1000))
            clock.textContent = `Expires in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
          }
          if (Number.isFinite(deadline)) {
            clock.hidden = false
            tick()
            timer = setInterval(tick, 1000)
          }
        } else if (data.type === "peer") {
          keyPromise = sharedLiveKey(pair.privateKey, data.key, secret, roomId)
          const result = await keyPromise
          if (closed) return
          sessionKey = result.key
          find("#safety-code").textContent = result.code
          find("#verify-code").hidden = false
          statusDot.classList.add("is-connected")
          message(status, sender ? "Recipient connected." : "Sender connected.")
          if (form) {
            form.hidden = false
            find("#live-secret").focus()
          }
        } else if (data.type === "secret" && !sender && keyPromise) {
          const { key } = await keyPromise
          output.textContent = await decrypt(key, data.ciphertext, data.iv)
          if (closed) return
          output.hidden = false
          received = true
          socket.send(JSON.stringify({ type: "received" }))
        } else if (data.type === "delivered") {
          if (!sender) history.replaceState(null, "", location.pathname)
          finish(sender ? "Message delivered. Session closed." : "Message received. Session closed.")
        } else if (data.type === "ended") {
          finish(received ? "Message received. Session closed." : data.message, !received)
        }
      } catch {
        finish("The secure live session could not continue.", true)
      }
    })
    socket.addEventListener("close", () => {
      const text = joined ? "The live connection closed." : "This invite is already open, expired, or unavailable."
      finish(received ? "Message received. Session closed." : text, !received)
    })
    window.addEventListener("pagehide", () => socket.close(1000, "Page closed"), { once: true })
  }).catch(() => finish("A secure connection could not be started.", true))

  form?.addEventListener("submit", async event => {
    event.preventDefault()
    if (!sessionKey || socket?.readyState !== WebSocket.OPEN || button.disabled) return
    const secretField = find("#live-secret")
    message(error)
    button.disabled = true
    try {
      const payload = await encrypt(sessionKey, secretField.value)
      if (closed) return
      socket.send(JSON.stringify({ type: "send", ...payload }))
      form.hidden = true
      secretField.value = ""
      message(status, "Waiting for delivery confirmation…")
    } catch (err) {
      message(error, err.message, true)
      button.disabled = false
    }
  })
}

function sendRoom(root, data, secret) {
  root.innerHTML = layout(
    "Live share",
    "Send one message while you’re both connected.",
    roomMarkup(true),
    linkPanel("Invite link", "Share this with the person you want to send the message to.")
  )
  fillShareLink(`/live/${data.roomId}#${data.recipientToken}.${secret}`)
  connect(data.roomId, data.senderToken, secret, true)
}

export function showLive(root, roomId) {
  if (roomId) {
    const match = INVITE.exec(location.hash)
    if (!match || !/^[A-Za-z0-9_-]{22}$/.test(roomId)) {
      root.innerHTML = layout("Live share", "This invite needs its complete link.", `<a class="secondary" href="/live">Start a live share</a>`)
      return
    }
    root.innerHTML = layout("Live share", "Stay on this page to receive one encrypted message.", roomMarkup(false))
    connect(roomId, match[1], match[2], false)
    return
  }

  root.innerHTML = layout(
    "Live share",
    "Invite someone, wait for them to join, and share an encrypted message.",
    `<div class="field-group">
       <h2>Start a session</h2>
       <p class="helper">The invite is for one person and expires in 10 minutes. The session closes after the message arrives or when either person leaves.</p>
     </div>
     <button class="primary" id="start-room" type="button">Start live share</button>
     <p class="form-status" id="start-error" role="status"></p>`,
    `<aside class="result-panel live-info" aria-label="How to connect">
       <div class="result-mark" aria-hidden="true"></div>
       <div class="result-content">
         <h2>Two people, one message</h2>
         <p class="result-description">Both browsers show a safety code. Compare it with the other person before sending.</p>
       </div>
     </aside>`
  )
  const start = find("#start-room")
  start.onclick = async () => {
    start.disabled = true
    message(find("#start-error"))
    try {
      const secret = encode(random(32))
      const data = await request("/api/live", {})
      sendRoom(root, data, secret)
    } catch (error) {
      message(find("#start-error"), error.message, true)
      start.disabled = false
    }
  }
}
