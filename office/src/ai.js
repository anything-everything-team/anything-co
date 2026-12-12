// Only pass the explicit AI request. Office cookies, workspace records and auth headers stay here.
export async function askAI(request, env) {
  const origin = "https://ai.anything-co.workers.dev"
  const headers = new Headers({ "Origin": origin })
  for (const key of ["Content-Type", "CF-Connecting-IP"]) {
    const value = request.headers.get(key)
    if (value) headers.set(key, value)
  }
  try {
    return await env.ASSISTANT.fetch(origin + "/api/ai", {
      method: request.method, headers, body: request.body
    })
  } catch {
    return Response.json({error:"The AI service is unavailable. Try again later."},
      {status:503,headers:{"Cache-Control":"no-store"}})
  }
}
