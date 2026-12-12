import { createServer } from 'node:http'
import { fork } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { timingSafeEqual } from 'node:crypto'

const MAX_BYTES = 96 * 1024
const ROOT = import.meta.dirname

// Give the SDK neither access to the deployment environment nor the app's files.
// Run each request in its own home and cwd to avoid shared caches or credentials.
export async function runIsolated(input, signal, preload = []) {
  signal.throwIfAborted()
  const home = await mkdtemp(join(tmpdir(), 'anything-ai-'))
  try {
    return await new Promise((resolve, reject) => {
      signal.throwIfAborted()
      const child = fork(join(ROOT, 'runner.mjs'), [], {
        cwd: home,
        env: { HOME: home, TMPDIR: home },
        execArgv: [
          '--permission', '--max-old-space-size=192',
          '--allow-fs-read=' + home,
          '--allow-fs-read=' + join(ROOT, 'node_modules'),
          '--allow-fs-read=' + join(ROOT, 'package.json'),
          ...preload,
        ],
        stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
        signal, killSignal: 'SIGKILL',
      })
      let result
      child.once('message', data => { result = data })
      child.on('error', reject)
      child.once('exit', code => {
        if (code === 0 && result?.reply) resolve(result)
        else reject(Error('SDK unavailable'))
      })
      child.send(input)
    })
  } finally {
    await rm(home, { recursive: true, force: true })
  }
}

async function readBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BYTES) throw Error('Too large')
    chunks.push(chunk)
  }
  const { system, messages } = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  if (typeof system !== 'string' || system.length > 8000 ||
      !Array.isArray(messages) || !messages.length || messages.length > 12 ||
      messages.at(-1)?.role !== 'user') throw Error('Invalid prompt')
  let length = 0
  const clean = messages.map(({ role, content }) => {
    if (!['user', 'assistant'].includes(role) || typeof content !== 'string' ||
        !content.trim() || (length += content.length) > 12000) throw Error('Invalid messages')
    return { role, content }
  })
  return { system, messages: clean }
}

export function makeServer({ AI_BRIDGE_TOKEN: token, CODEBUFF_API_KEY: apiKey, CODEBUFF_MODEL: model }, run = runIsolated) {
  if (!apiKey?.trim() || !/^[\x21-\x7e]{32,256}$/.test(token ?? '') || token === apiKey ||
      !/^[A-Za-z0-9_.:/-]{1,140}$/.test(model ?? '')) {
    throw Error('Set AI_BRIDGE_TOKEN (32+ random characters), CODEBUFF_API_KEY and CODEBUFF_MODEL.')
  }
  const expected = Buffer.from('Bearer ' + token)
  let active = 0
  return createServer({ requestTimeout: 10000, headersTimeout: 5000 }, async (req, res) => {
    const send = (status, data) => {
      if (res.destroyed) return
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
      res.end(JSON.stringify(data))
    }
    if (req.url !== '/v1/chat' || req.method !== 'POST') return send(404, { error: 'Not found.' })
    const supplied = Buffer.from(req.headers.authorization || '')
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      return send(401, { error: 'Unauthorized.' })
    }
    if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return send(415, { error: 'Expected JSON.' })
    }
    const body = await readBody(req).catch(() => null)
    if (!body) return send(400, { error: 'Invalid conversation.' })
    if (active >= 3) return send(429, { error: 'Busy. Try again shortly.' })
    const controller = new AbortController()
    res.once('close', () => controller.abort())
    active++
    try {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(40000)])
      const { reply } = await run({ apiKey, model, ...body }, signal)
      send(200, { reply, model })
    } catch {
      send(502, { error: 'Codebuff did not return a response.' })
    } finally {
      active--
    }
  })
}

if (import.meta.main) {
  makeServer(process.env).listen(Number(process.env.PORT || 8789), process.env.HOST || '127.0.0.1')
}
