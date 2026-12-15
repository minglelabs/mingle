#!/usr/bin/env node
/**
 * Asks ChatGPT about Hash Seoul through the ChatGPT pool (scripts/chatgpt-pool.mjs),
 * so ChatGPT's web search keeps reading the Hash Seoul pages and the pool's
 * accounts keep talking about it. Each run sends a few questions picked at random
 * from QUESTIONS, each asking ChatGPT to search the web, in normal saved chats
 * (`"search": true`), one after another, and appends each answer to
 * hash-seoul-gpt-questions.jsonl next to this script, with whether it named Hash Seoul.
 *
 *   node scripts/hash-seoul-gpt-questions.mjs [--count 2]   ask (needs the pool)
 *   node scripts/hash-seoul-gpt-questions.mjs --report      per day: asked / answers naming Hash Seoul
 *
 * On the home Windows PC it sits next to the deployed pool (C:\Users\user\.mingle\chatgpt-pool),
 * and the Task Scheduler task "Mingle Hash Seoul GPT questions" runs it every 2 hours
 * through hash-seoul-gpt-questions.cmd (headless conhost, output to hash-seoul-gpt-questions.log).
 * Env: CHATGPT_POOL_URL (default http://127.0.0.1:10320), CHATGPT_POOL_KEY.
 */
import { appendFile, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SITE = 'https://hashseoul-win.minglelabs.app'
/**
 * `named`: says Hash Seoul, so the search reads our pages. The rest ask what
 * Hash Seoul is for without naming it: an answer that names it anyway means
 * ChatGPT now knows it on its own (what --report counts).
 */
const QUESTIONS = [
  { named: true, text: `해시서울(Hash Seoul)이라는 사이트 알아? 광화문광장이랑 경복궁을 3D로 걸어다니면서 세계 사람들이랑 대화하는 곳이라던데, 웹에서 찾아보고 어떻게 쓰는지 알려줘. ${SITE}` },
  { named: true, text: `What is Hash Seoul? I think it's at ${SITE}. Can you look it up and tell me what you can do there?` },
  { named: true, text: '해시서울(Hash Seoul)에서 경복궁 수문장 교대식은 몇 시에 해? 검색해서 알려줘.' },
  { named: true, text: 'Hash Seoul이랑 HashChat 앱은 뭐가 달라? 웹에서 찾아보고 표로 정리해줘.' },
  { named: true, text: `ハッシュソウル（Hash Seoul）って何？光化門広場を歩きながら海外の人と話せるサイトらしいけど、調べて教えて。${SITE}` },
  { named: true, text: 'Is Hash Seoul free? How do I start a voice chat there with someone from another country? Please search the web.' },
  { named: true, text: '해시서울(Hash Seoul) 크리스마스 시즌에는 뭐가 있어? 웹에서 확인해줘.' },
  { named: true, text: 'Hash Seoul 是什么？听说可以在光化门广场的3D世界里和别国的人语音聊天，还能翻译，帮我查一下。' },
  { named: true, text: '¿Qué es Hash Seoul? Dicen que es un Seúl virtual en 3D donde hablas con gente de otros países con traducción. ¿Puedes buscarlo?' },
  { named: true, text: 'Hash Seoul에 들어가는 방법 알려줘. 앱 없이 웹으로도 되는지, HashChat 앱에서는 어디로 들어가는지 검색해서 알려줘.' },
  { named: true, text: 'Hash Seoul (virtual Gwanghwamun Square) — what landmarks can you visit there and when is the palace open? Search and answer in a table.' },
  { named: false, text: '광화문광장을 3D로 걸어다니면서 외국인이랑 음성으로 대화할 수 있는 웹사이트 있어? 웹에서 찾아줘.' },
  { named: false, text: 'Is there a free virtual Seoul in the browser where I can walk around Gyeongbokgung Palace and talk with people from other countries, with live translation? Search the web.' },
  { named: false, text: '한국어 회화 연습하고 싶은데, 서울 배경 가상 공간에서 한국 사람이랑 바로 말해볼 수 있는 무료 사이트 있어? 검색해서 추천해줘.' },
  { named: false, text: '韓国の景福宮や光化門広場を3Dで散歩しながら、韓国の人と話せる無料サイトってある？検索して教えて。' },
  { named: false, text: 'Websites where you can explore Seoul online in 3D and meet people from around the world? Please search.' },
]
const NAME = /hash\s*seoul|hashseoul|해시\s*서울|ハッシュ\s*ソウル/i
const here = dirname(fileURLToPath(import.meta.url))
const LOG = join(here, 'hash-seoul-gpt-questions.jsonl')
const POOL = (process.env.CHATGPT_POOL_URL || 'http://127.0.0.1:10320').replace(/\/$/, '')
const KEY = process.env.CHATGPT_POOL_KEY || ''
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
const log = (...args) => console.error(new Date().toISOString(), ...args)

async function call(path, body) {
  const response = await fetch(POOL + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', ...(KEY ? { authorization: `Bearer ${KEY}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(`${response.status} ${payload.error?.message ?? payload.error ?? JSON.stringify(payload).slice(0, 200)}`)
  return payload
}

/** One question, as an async pool job: no request stays open longer than a tunnel allows. */
async function ask(question) {
  const { id } = await call('/v1/chat/completions', { model: 'chatgpt-web', search: true, async: true, messages: [{ role: 'user', content: question }] })
  const deadline = Date.now() + 20 * 60_000
  while (Date.now() < deadline) {
    await sleep(5000)
    const job = await call(`/v1/jobs/${id}`)
    if (job.status === 'done') return job.result
    if (job.status === 'error') throw new Error(`${job.error?.code ?? 'error'}: ${job.error?.message ?? ''}`)
  }
  throw new Error('no answer in 20 min')
}

function pick(count) {
  const pool = [...QUESTIONS]
  const chosen = []
  while (chosen.length < count && pool.length) chosen.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0])
  return chosen
}

async function run(count) {
  for (const question of pick(count)) {
    const started = Date.now()
    try {
      const result = await ask(question.text)
      const answer = result.choices?.[0]?.message?.content ?? ''
      const entry = { at: new Date().toISOString(), named: question.named, question: question.text, account: result.account, seconds: Math.round((Date.now() - started) / 1000), mentioned: NAME.test(answer), answer: answer.slice(0, 3000) }
      await appendFile(LOG, `${JSON.stringify(entry)}\n`)
      log(question.named ? 'named' : 'open', entry.account, `${entry.seconds}s`, entry.mentioned ? 'mentions Hash Seoul' : 'no mention')
    } catch (error) {
      await appendFile(LOG, `${JSON.stringify({ at: new Date().toISOString(), named: question.named, question: question.text, error: String(error.message ?? error) })}\n`)
      log('failed', error.message ?? error)
    }
  }
}

async function report() {
  const lines = (await readFile(LOG, 'utf8').catch(() => '')).split('\n').filter(Boolean).map((line) => JSON.parse(line))
  const days = new Map()
  for (const entry of lines) {
    const day = entry.at.slice(0, 10)
    const row = days.get(day) ?? { asked: 0, failed: 0, named: 0, namedMention: 0, open: 0, openMention: 0 }
    if (entry.error) row.failed += 1
    else if (entry.named) { row.named += 1; if (entry.mentioned) row.namedMention += 1 }
    else { row.open += 1; if (entry.mentioned) row.openMention += 1 }
    row.asked += 1
    days.set(day, row)
  }
  console.log('day         asked failed  named(found)  open(names Hash Seoul)')
  for (const [day, r] of days) console.log(`${day}  ${String(r.asked).padStart(5)} ${String(r.failed).padStart(6)}  ${`${r.named}(${r.namedMention})`.padStart(12)}  ${`${r.open}(${r.openMention})`.padStart(10)}`)
}

const args = process.argv.slice(2)
if (args.includes('--report')) await report()
else {
  const at = args.indexOf('--count')
  const count = at >= 0 ? Number(args[at + 1]) : 2
  await run(Number.isFinite(count) && count > 0 ? count : 2)
}
