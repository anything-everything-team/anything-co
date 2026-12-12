const headers = {"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"}
const json = (value, status = 200) => Response.json(value, {status,headers})
const error = (message, status) => json({error:message},status)
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2,"0")).join("")
const random = size => hex(crypto.getRandomValues(new Uint8Array(size)))
const digest = async value => hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))))
const trim = value => typeof value === "string" ? value.trim() : ""
async function body(request) {
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") return null
  let size = 0
  const chunks = []
  for await (const chunk of request.body ?? []) {
    size += chunk.length
    if (size > 24000) return null
    chunks.push(chunk)
  }
  return new Response(new Blob(chunks)).json().catch(() => null)
}
function questionDetails(question) {
  if (typeof question === "string") return {label:trim(question),required:true,choices:[]}
  if (!question || typeof question !== "object") return null
  const label=trim(question.label)
  if (!Array.isArray(question.choices) || typeof question.required !== "boolean") return null
  const choices=question.choices.map(trim)
  if (choices.length === 1 || choices.length > 10 || new Set(choices).size !== choices.length ||
    choices.some(choice => !choice || choice.length > 80)) return null
  const depends=question.depends
  if (depends !== undefined && (!Number.isInteger(depends?.index) || depends.index<0 || !trim(depends?.value) || trim(depends.value).length>160)) return null
  return {label,required:question.required,choices,...(depends ? {depends:{index:depends.index,value:trim(depends.value)}} : {})}
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const path = url.pathname.match(/^\/api(?:\/([a-f0-9]{24})(?:\/(answer|results))?)?$/)
    if (!path) return error("Form unavailable.",404)
    const [,id,action] = path
    const {method} = request
    if (method !== "GET") {
      if (request.headers.get("Origin") !== url.origin) return error("Open Quick Forms to make changes.",403)
      const {success} = await env.WRITES.limit({key:request.headers.get("CF-Connecting-IP") ?? "local"})
      if (!success) return error("Too many requests. Try again in a minute.",429)
    }
    if (!id && method === "POST") {
      const data = await body(request)
      const title = trim(data?.title)
      const questions = Array.isArray(data?.questions) ? data.questions.map(question => typeof question === "string" ? trim(question) : questionDetails(question)) : []
      if (!title || title.length > 100 || !questions.length || questions.length > 12 ||
        questions.some((question,index) => {
          const details=questionDetails(question)
          if(!details?.label||details.label.length>150) return true
          if(!details.depends) return false
          const {index:source,value}=details.depends
          const previous=questionDetails(questions[source])
          return source>=index||!previous||(previous.choices.length>0&&!previous.choices.includes(value))
        })) return error("Enter a title and 1–12 short questions.",400)
      const newId = random(12)
      const key = random(32)
      await env.DB.prepare("INSERT INTO forms (id,owner_hash,title,questions) VALUES (?,?,?,?)")
        .bind(newId,await digest(key),title,JSON.stringify(questions)).run()
      return json({id:newId,key},201)
    }
    if (!id) return error("Form unavailable.",404)
    const form = await env.DB.prepare("SELECT title, questions, open, owner_hash FROM forms WHERE id=?").bind(id).first()
    if (!form) return error("Form unavailable.",404)
    const questions = JSON.parse(form.questions)
    if (!action && method === "GET") return json({title:form.title,questions,open:Boolean(form.open)})
    if (action === "answer" && method === "POST") {
      const data = await body(request)
      if (!Array.isArray(data?.answers) || data.answers.length!==questions.length) return error("Send an answer for each question.",400)
      const answers=[]
      for (const [index,source] of questions.entries()) {
        const question=questionDetails(source)
        const answer=data.answers[index]
        const value=trim(answer)
        if(question.depends && answers[question.depends.index]!==question.depends.value){answers.push("");continue}
        if(typeof answer!=="string" || value.length>500 || (question.required&&!value) ||
          (value && question.choices.length && !question.choices.includes(value))) return error("Complete each visible required question and use the listed choices.",400)
        answers.push(value)
      }
      const result = await env.DB.prepare(`INSERT INTO responses (form_id,answers)
        SELECT id,? FROM forms WHERE id=? AND open=1
        AND (SELECT COUNT(*) FROM responses WHERE form_id=?)<500`)
        .bind(JSON.stringify(answers),id,id).run()
      return result.meta.changes ? json({ok:true},201) : error("This form is no longer accepting answers.",409)
    }
    if (action !== "results") return error("Form unavailable.",404)
    const key = request.headers.get("X-Form-Key") ?? ""
    if (!/^[a-f0-9]{64}$/.test(key) || await digest(key) !== form.owner_hash) return error("Open your private results link.",403)
    if (method === "PUT") {
      const data = await body(request)
      if (typeof data?.open !== "boolean") return error("Choose whether to accept responses.",400)
      await env.DB.prepare("UPDATE forms SET open=? WHERE id=?").bind(Number(data.open),id).run()
      return json({ok:true})
    }
    if (method === "GET") {
      const {results} = await env.DB.prepare("SELECT submitted_at,answers FROM responses WHERE form_id=? ORDER BY id").bind(id).all()
      return json({title:form.title,questions,open:Boolean(form.open),
        responses:results.map(row => ({submittedAt:row.submitted_at,answers:JSON.parse(row.answers)}))})
    }
    return error("Method unavailable.",405)
  }
}
