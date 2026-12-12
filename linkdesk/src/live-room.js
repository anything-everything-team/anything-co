import { DurableObject } from "cloudflare:workers"
import { ACCESS_TOKEN, CIPHERTEXT, IV, hashToken, send } from "./shared.js"

const PUBLIC_KEY = /^[A-Za-z0-9_-]{87}$/
const PROTOCOL = "linkdesk.live"

export class LiveRoom extends DurableObject {
  async initialize(senderHash, recipientHash, expiresAt) {
    if (await this.ctx.storage.get("room")) return false
    await this.ctx.storage.put("room", { senderHash, recipientHash, expiresAt, phase: "open" })
    await this.ctx.storage.setAlarm(expiresAt)
    return true
  }

  async fetch(request) {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("A WebSocket connection is required.", { status: 426 })
    }

    const protocols = (request.headers.get("Sec-WebSocket-Protocol") ?? "").split(/,\s*/)
    const token = protocols.find(protocol => protocol.startsWith("auth."))?.slice(5) ?? ""
    if (!protocols.includes(PROTOCOL) || !ACCESS_TOKEN.test(token)) {
      return new Response("Invalid invite.", { status: 403 })
    }

    const tokenHash = await hashToken(token)
    const room = await this.ctx.storage.get("room")
    if (!room || room.phase !== "open" || room.expiresAt <= Date.now()) {
      return new Response("This session has ended.", { status: 410 })
    }

    const role = tokenHash === room.senderHash ? "sender" : tokenHash === room.recipientHash ? "recipient" : null
    if (!role) return new Response("Invalid invite.", { status: 403 })
    if (this.peer(role)) return new Response("This spot has already been taken.", { status: 409 })

    const { 0: client, 1: server } = new WebSocketPair()
    this.ctx.acceptWebSocket(server, [role])
    server.serializeAttachment({ role, publicKey: null })
    send(server, { type: "joined", expiresAt: room.expiresAt, remainingMs: Math.max(0, room.expiresAt - Date.now()) })

    return new Response(null, {
      status: 101,
      webSocket: client,
      headers: { "Sec-WebSocket-Protocol": PROTOCOL }
    })
  }

  peer(role) {
    return this.ctx.getWebSockets(role).find(socket => socket.readyState === WebSocket.OPEN)
  }

  async webSocketMessage(socket, raw) {
    if (typeof raw !== "string" || raw.length > 12000) {
      await this.end("This session received an invalid message.")
      return
    }

    const room = await this.ctx.storage.get("room")
    if (!room) return
    if (room.expiresAt <= Date.now()) {
      await this.end("This session expired.")
      return
    }

    let message
    try {
      message = JSON.parse(raw)
    } catch {
      await this.end("This session received an invalid message.")
      return
    }

    const participant = socket.deserializeAttachment()
    const other = this.peer(participant.role === "sender" ? "recipient" : "sender")
    const otherKey = other?.deserializeAttachment()?.publicKey

    switch (message?.type) {
      case "key": {
        if (room.phase !== "open" || participant.publicKey || typeof message.key !== "string" || !PUBLIC_KEY.test(message.key)) break
        socket.serializeAttachment({ ...participant, publicKey: message.key })
        if (otherKey) {
          send(socket, { type: "peer", key: otherKey })
          send(other, { type: "peer", key: message.key })
        }
        return
      }
      case "send": {
        if (room.phase !== "open" || participant.role !== "sender" || !participant.publicKey || !otherKey) break
        if (typeof message.ciphertext !== "string" || typeof message.iv !== "string") break
        if (!CIPHERTEXT.test(message.ciphertext) || !IV.test(message.iv)) break

        await this.ctx.storage.put("room", { ...room, phase: "sent" })
        if (!send(other, { type: "secret", ciphertext: message.ciphertext, iv: message.iv })) {
          await this.end("The recipient disconnected before confirming delivery.")
        }
        return
      }
      case "received": {
        if (room.phase !== "sent" || participant.role !== "recipient") break
        await this.end("", "delivered")
        return
      }
    }

    await this.end("This session received an invalid message.")
  }

  async webSocketClose(socket) {
    try {
      socket.close(1000, "Session closed")
    } catch {
      // The client can already have closed its side of the connection.
    }
    await this.end("The other person left the session.")
  }

  async webSocketError() {
    await this.end("The live connection was interrupted.")
  }

  async alarm() {
    await this.end("This session expired.")
  }

  async end(message, type = "ended") {
    if (!(await this.ctx.storage.get("room"))) return
    await this.ctx.storage.deleteAll()
    await this.ctx.storage.deleteAlarm()
    for (const socket of this.ctx.getWebSockets()) {
      send(socket, { type, message })
      try {
        socket.close(1000, "Session closed")
      } catch {
        // A disconnected peer does not need a close frame.
      }
    }
  }
}
