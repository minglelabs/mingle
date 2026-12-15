// Starts the pool with a fake extension agent and checks that `"search": true` reaches it
// for a ChatGPT text job, and nowhere else (plain chats, images).
// Run: node scripts/chatgpt-pool.search.test.mjs
import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('./chatgpt-pool.mjs', import.meta.url))
const PORT = 20000 + Math.floor(Math.random() * 20000)
const base = `http://127.0.0.1:${PORT}`
const server = spawn(process.execPath, [script, 'serve'], {
  env: { ...process.env, CHATGPT_POOL_PORT: String(PORT), CHATGPT_POOL_ACCOUNT_GAP_MS: '0', CHATGPT_POOL_KEY: '', CHATGPT_POOL_ALLOW_MAC: '1', CHATGPT_POOL_ROTATE: '0' },
  stdio: ['ignore', 'ignore', 'pipe'],
})
let serverLog = ''
server.stderr.on('data', (d) => { serverLog += d })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const post = async (path, body) => {
  const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  return { status: r.status, body: await r.json() }
}

let stop = false
const seen = []
async function agentLoop(agentId, email) {
  while (!stop) {
    const { body } = await post('/agent/poll', { agentId, email, idle: true }).catch(() => ({ body: {} }))
    if (!body.job) continue
    seen.push(body.job)
    const answer = body.job.kind === 'image' ? { image: { type: 'image/png', base64: 'AA==' } } : { text: `answer:${body.job.prompt}` }
    await post('/agent/result', { agentId, jobId: body.job.id, ...answer })
  }
}

try {
  for (let i = 0; i < 50; i++) { try { await fetch(base + '/health'); break } catch { await sleep(100) } }
  agentLoop('agent-a', 'a@example.com')
  await sleep(300)
  const chat = (content, extra = {}) => post('/v1/chat/completions', { model: 'chatgpt-web', messages: [{ role: 'user', content }], ...extra })

  const searched = await chat('what is hash seoul', { search: true })
  assert.equal(searched.status, 200, JSON.stringify(searched.body))
  assert.equal(seen.at(-1).search, true)

  const plain = await chat('plain question')
  assert.equal(plain.status, 200, JSON.stringify(plain.body))
  assert.equal(seen.at(-1).search, undefined)

  // The same prompt with and without search are two jobs, not one shared one.
  const again = await chat('what is hash seoul')
  assert.equal(again.status, 200, JSON.stringify(again.body))
  assert.equal(seen.at(-1).prompt, 'what is hash seoul')
  assert.equal(seen.at(-1).search, undefined)

  // Images never search.
  const image = await post('/v1/images/generations', { prompt: 'a hamster', search: true })
  assert.equal(image.status, 200, JSON.stringify(image.body))
  assert.equal(seen.at(-1).kind, 'image')
  assert.equal(seen.at(-1).search, undefined)
  console.log('PASS')
} catch (error) {
  console.error('FAIL', error.message)
  console.error(serverLog.slice(-2000))
  process.exitCode = 1
} finally {
  stop = true
  server.kill()
  setTimeout(() => process.exit(), 200)
}
