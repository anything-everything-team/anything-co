import { DurableObject } from "cloudflare:workers"
import { handle } from "./chat.js"

// One aggregate counter for both sites. No user IDs, addresses or conversations.
export class DailyBudget extends DurableObject {
  async reserve(units) {
    const today = new Date().toISOString().slice(0, 10)
    return this.ctx.storage.transaction(async tx => {
      const last = await tx.get("usage")
      const used = last?.date === today ? last.used : 0
      if (used + units > 800000) return false
      await tx.put("usage", { date: today, used: used + units })
      return true
    })
  }
}

export default { fetch: handle }
