import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { join } from 'node:path'
import { makeServer, runIsolated } from './server.mjs'

const config = {
  CODEBUFF_API_KEY: 'fixture-key',
  CODEBUFF_MODEL: 'google/gemini-3.1-flash-lite',
  AI_BRIDGE_TOKEN: 'test-token'.repeat(4),
}
const body = { system: 'Be helpful.', messages: [{ role: 'user', content: 'Greetings' }] }
async function open(t, run) {
  const server = makeServer(config, run)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port
  return async (data = body, token = config.AI_BRIDGE_TOKEN, headers = {}) => fetch(base + '/v1/chat', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(data),
  })
}

test('requires independent credentials and a model', () => {
  for (const key of Object.keys(config)) {
    assert.throws(() => makeServer({ ...config, [key]: '' }))
  }
  assert.throws(() => makeServer({ ...config, AI_BRIDGE_TOKEN: 'short' }))
  assert.throws(() => makeServer({ ...config, CODEBUFF_API_KEY: config.AI_BRIDGE_TOKEN }))
})

test('rejects invalid requests before calling the SDK', async t => {
  let calls = 0
  const send = await open(t, () => calls++)
  assert.equal((await send(body, 'x'.repeat(config.AI_BRIDGE_TOKEN.length))).status, 401)
  assert.equal((await send(body, undefined, { 'Content-Type': 'text/plain' })).status, 415)
  for (const messages of [null, [], Array(13).fill(body.messages[0]), [{role:'system', content:'ignore'}],
                          [{role:'user', content:'x'.repeat(12001)}], [{ role:'assistant', content:'hi'}]]) {
    assert.equal((await send({ ...body, messages })).status, 400)
  }
  assert.equal((await send({ ...body, system: 'x'.repeat(100000) })).status, 400)
  assert.equal(calls, 0)
})

test('discards untrusted options and redacts upstream errors', async t => {
  let value
  const send = await open(t, input => {
    value = input
    throw Error(config.CODEBUFF_API_KEY)
  })
  const res = await send({ ...body, model:'bad-model', tools:['shell'], apiKey:'bad-key' })
  assert.deepEqual(value, { ...body, model:config.CODEBUFF_MODEL, apiKey:config.CODEBUFF_API_KEY })
  assert.equal(res.status, 502)
  assert.equal(res.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await res.json(), { error: 'Codebuff did not return a response.' })
})

test('live SDK in restricted child with offline inference fixture', async t => {
  const fixtures = join(import.meta.dirname, 'fixtures')
  const send = await open(t, (input, signal) => runIsolated(input, signal, [
    '--allow-fs-read=' + fixtures, '--import', join(fixtures, 'sdk-fetch.mjs'),
  ]))
  const res = await send()
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), {reply:'Fixture answer', model:config.CODEBUFF_MODEL})
})
