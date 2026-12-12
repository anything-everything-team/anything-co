// Preloaded only inside the test runner subprocess, before importing the real SDK.
import assert from 'node:assert/strict'
import { homedir } from 'node:os'

assert.equal(homedir(), process.cwd())
assert.equal(process.permission.has('child'), false)
assert.equal(process.permission.has('fs.write'), false)
assert.equal(process.permission.has('fs.read', '/etc/passwd'), false)
assert.equal(process.env.CODEBUFF_API_KEY, undefined)
assert.equal(process.env.AI_BRIDGE_TOKEN, undefined)
globalThis.fetch = async (input, init) => {
  const url = new URL(input)
  const body = JSON.parse(init?.body || '{}')
  assert.equal(url.origin, 'https://www.codebuff.com')
  if (url.pathname === '/api/v1/me') return Response.json({ id: 'test-user' })
  if (url.pathname === '/api/v1/agent-runs') return Response.json({ runId: 'test-run' })
  if (url.pathname.endsWith('/steps')) return Response.json({ stepId: 'test-step' })
  if (url.pathname === '/api/v1/chat/completions') {
    assert.equal(body.model, "google/gemini-3.1-flash-lite")
    assert.match(body.messages[0].content, /Be helpful/)
    assert.match(JSON.stringify(body.messages), /Greetings/)
    assert.equal(body.tools?.length || 0, 0)
    assert.doesNotMatch(JSON.stringify(body), /test-token|fixture-key|development-token/)
    const chunk = (delta, finish_reason = null) => 'data: ' + JSON.stringify({
      id: 'test', model: body.model, object: 'chat.completion.chunk',
      choices: [{ index: 0, delta, finish_reason }],
      usage: { prompt_tokens: 20, completion_tokens: 3, total_tokens: 23, cost: 0 },
    }) + '\n\n'
    const content = chunk({ role: 'assistant', content: 'Fixture answer' }) + chunk({}, 'stop') + 'data: [DONE]\n\n'
    return new Response(content, { headers: { 'Content-Type': 'text/event-stream' } })
  }
  throw Error('Unexpected URL')
}
