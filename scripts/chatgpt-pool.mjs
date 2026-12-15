#!/usr/bin/env node
/**
 * ChatGPT through the staff's own Chrome profiles, used like an API.
 *
 * Each Chrome profile signed in to chatgpt.com runs the small extension in
 * scripts/chatgpt-pool-extension (loaded once per profile). The extension
 * asks this server for work, does it in a background chatgpt.com tab of that
 * profile (type, send, wait, read the answer or the drawn image) and sends the
 * result back. Requests go to the next free account; one at its image limit
 * or signed out is skipped until it recovers. The staff's everyday Chrome is
 * the one doing it: no second Chrome, no API key, no paid API.
 *
 *   node scripts/chatgpt-pool.mjs serve             HTTP API on 127.0.0.1:10320 (also where the extensions connect)
 *   node scripts/chatgpt-pool.mjs install|uninstall keep `serve` running (launchd on macOS, Task Scheduler on Windows)
 *   node scripts/chatgpt-pool.mjs accounts          the connected profiles
 *   node scripts/chatgpt-pool.mjs chat [--search] "question"   one answer, printed (needs `serve`)
 *   node scripts/chatgpt-pool.mjs image [--ref photo.jpg] [--out file.png] "prompt"
 *   node scripts/chatgpt-pool.mjs mcp               MCP server on stdio (tools chatgpt_chat, chatgpt_image, chatgpt_accounts), a client of `serve`
 *
 * Gemini too: the same profiles lend gemini.google.com (signed in with the profile's
 * Google account). A request whose model (or "provider") names Gemini
 * ("gemini-web", "gemini-web/image") goes to a profile's Gemini instead of its
 * ChatGPT. Each profile has one worker per site, with its own account, pacing and limits.
 *
 * HTTP, in the OpenAI shape so existing clients work:
 *   POST /v1/chat/completions  model "chatgpt-web" answers in text; an image model
 *                              ("chatgpt-web/image", "chatgpt-app/…") answers with the
 *                              picture as a markdown data URL. An image_url part in the
 *                              last user message is attached as a reference photo.
 *   POST /v1/images/generations  { prompt, reference?: data URL } -> { data: [{ b64_json }] }
 *   Add "async": true to either POST to get 202 { id } at once, then poll
 *   GET /v1/jobs/:id -> { status: pending | done (+ result) | error (+ error) }.
 *   Use it through a tunnel: ngrok cuts a request at 300s and images can take longer.
 *   GET  /health, GET /accounts
 *   Optional `account` field (email) pins a request to one account.
 *   Optional `"search": true` (ChatGPT text only) asks in a normal, saved chat
 *   instead of the default temporary one; ChatGPT searches the web there when the
 *   prompt asks it to.
 *
 * Env: CHATGPT_POOL_PORT (10320), CHATGPT_POOL_HOST (127.0.0.1), CHATGPT_POOL_KEY
 * (bearer token for the API on the public port, or on the main port when HOST is not
 * loopback; the extensions only ever talk to 127.0.0.1).
 * CHATGPT_POOL_PUBLIC_PORT opens a second listener, for a reverse proxy or tunnel (Caddy, cloudflared)
 * to point at, so people elsewhere can use the API: it requires CHATGPT_POOL_KEY and
 * never serves the extensions' /agent endpoints. A tunnel's requests arrive from
 * 127.0.0.1 too, so the main port must never be the one exposed.
 *
 * Where it runs: the pool lives on the home Windows PC, behind
 * https://chatgpt-pool.minglelabs.app. On a Mac, `serve` and `install` refuse to
 * start (a Mac pool made the staff's own Chrome open ChatGPT tabs by itself);
 * CHATGPT_POOL_ALLOW_MAC=1 overrides. The clients (`mcp`, `accounts`, `chat`,
 * `image`) talk to CHATGPT_POOL_URL, which on a Mac defaults to the Windows pool,
 * with CHATGPT_POOL_KEY or the key in ~/.mingle/chatgpt-pool/api-key.
 *
 * CHATGPT_POOL_EXCLUDE (default namhk5741@gmail.com): comma-separated emails whose
 * profiles the pool never uses, opens or closes.
 *
 * Profile rotation (on by default on Windows; CHATGPT_POOL_ROTATE=1/0 to force):
 * every open profile costs a Chrome profile's memory, so only
 * CHATGPT_POOL_MIN_OPEN (5) stay open. A profile idle for
 * CHATGPT_POOL_IDLE_CLOSE_MS (15 min) beyond that is told to close its own
 * windows (the extension does it, only when every tab in it is ChatGPT); when
 * jobs wait and the open ones cannot take them, the least recently used closed
 * profile is opened in the same running Chrome (`chrome.exe
 * --profile-directory=…`, never a second Chrome). Profiles the pool has seen
 * are remembered in profiles.json next to this script, so a restart (or a
 * reboot, when Chrome opens no profile by itself) opens them again.
 */
import { execFile, spawn } from 'node:child_process'
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { promisify } from 'node:util'

const run = promisify(execFile)
const PORT = Number(process.env.CHATGPT_POOL_PORT || 10320)
const HOST = process.env.CHATGPT_POOL_HOST || '127.0.0.1'
const KEY = process.env.CHATGPT_POOL_KEY?.trim() || ''
const PUBLIC_PORT = Number(process.env.CHATGPT_POOL_PUBLIC_PORT || 0)
const LOOPBACK_HOSTS = ['127.0.0.1', '::1', 'localhost']
const POLL_HOLD_MS = Number(process.env.CHATGPT_POOL_POLL_HOLD_MS || 20_000)
const AGENT_STALE_MS = Number(process.env.CHATGPT_POOL_AGENT_STALE_MS || 75_000)
const TEXT_TIMEOUT_MS = 5 * 60_000
const IMAGE_TIMEOUT_MS = 8 * 60_000
/** More waiting jobs than this are refused (503 queue_full) instead of piling up for hours. */
const MAX_QUEUE = Number(process.env.CHATGPT_POOL_MAX_QUEUE || 100)
/** A job still waiting for an account after this long fails (504 queue_timeout); its caller has given up. */
const TEXT_QUEUE_WAIT_MS = 10 * 60_000
const IMAGE_QUEUE_WAIT_MS = 20 * 60_000
/**
 * Per-account pacing, so no ChatGPT account works back to back like a bot.
 * On 2026-11-04 ChatGPT signed out 10 accounts and flagged the last for "unusual
 * activity" after each ran hundreds of chats in a row. An account rests
 * ACCOUNT_GAP_MS (up to 1.5x, randomized) after each job, and takes at most
 * ACCOUNT_PER_HOUR / ACCOUNT_PER_DAY jobs; past that it is skipped, and when every
 * account is at its cap the request fails at once with 429 account_quota.
 * Counts are kept in memory, so a restart starts them over.
 */
const envNumber = (name, fallback) => { const value = Number(process.env[name]); return Number.isFinite(value) && value >= 0 ? value : fallback }
const ACCOUNT_GAP_MS = envNumber('CHATGPT_POOL_ACCOUNT_GAP_MS', 20_000)
const ACCOUNT_PER_HOUR = envNumber('CHATGPT_POOL_ACCOUNT_PER_HOUR', 30)
const ACCOUNT_PER_DAY = envNumber('CHATGPT_POOL_ACCOUNT_PER_DAY', 200)
const HOUR_MS = 3_600_000
const DAY_MS = 24 * HOUR_MS
const LABEL = 'app.mingle.chatgpt-pool'
const ROTATE = process.env.CHATGPT_POOL_ROTATE ? process.env.CHATGPT_POOL_ROTATE === '1' : process.platform === 'win32'
const MIN_OPEN = envNumber('CHATGPT_POOL_MIN_OPEN', 5)
const IDLE_CLOSE_MS = envNumber('CHATGPT_POOL_IDLE_CLOSE_MS', 15 * 60_000)
/** A job waiting this long with no open account free opens another profile. */
const WAKE_AFTER_WAIT_MS = envNumber('CHATGPT_POOL_WAKE_AFTER_MS', 30_000)
/** Between two profile openings, and before giving up on one that did not connect. */
const WAKE_GAP_MS = envNumber('CHATGPT_POOL_WAKE_GAP_MS', 20_000)
const WAKE_CONNECT_MS = envNumber('CHATGPT_POOL_WAKE_CONNECT_MS', 3 * 60_000)
const ROTATE_TICK_MS = envNumber('CHATGPT_POOL_ROTATE_TICK_MS', 15_000)
/**
 * Accounts the pool never uses, opens or closes (comma-separated emails). Their
 * profiles may still connect; they just get no jobs and don't count as open.
 */
const EXCLUDED_EMAILS = new Set((process.env.CHATGPT_POOL_EXCLUDE ?? 'namhk5741@gmail.com')
  .split(',').map((email) => email.trim().toLowerCase()).filter(Boolean))
const excludedEmail = (agent) => Boolean(agent.email) && EXCLUDED_EMAILS.has(agent.email.toLowerCase())
/** The whole profile is left out when either of its workers is signed in with an excluded email. */
const excluded = (agent) => excludedEmail(agent) || siblings(agent).some(excludedEmail)

const log = (...args) => console.error(new Date().toISOString(), ...args)

class PoolError extends Error {
  constructor(status, code, detail) {
    super(detail ? `${code}: ${detail}` : code)
    this.status = status
    this.code = code
  }
}

// ---- agents (one per Chrome profile) and jobs --------------------------

/**
 * workerId -> { id, base, provider, email, profile, lastSeen, lastUsed, busy, limitedUntil, limitMessage, signedOut, hold }.
 * A worker is one site in one Chrome profile: the ChatGPT worker's id is the
 * profile's agentId, the Gemini worker's is `<agentId>#gemini`. Profile rotation
 * works on the ChatGPT workers, which stand for their profiles.
 */
const agents = new Map()
const PROVIDERS = ['chatgpt', 'gemini']
const SITE_NAME = { chatgpt: 'ChatGPT', gemini: 'Gemini' }
const providerOf = (value) => (value === 'gemini' ? 'gemini' : 'chatgpt')
const workerIdOf = (agentId, provider) => (providerOf(provider) === 'chatgpt' ? agentId : `${agentId}#${provider}`)
const providerOfWorker = (agent) => agent.provider ?? 'chatgpt'
/** The other site's worker in the same profile, if the pool knows it. */
const siblings = (agent) => [...agents.values()].filter((other) => other !== agent && (other.base ?? other.id) === (agent.base ?? agent.id))
/** Jobs waiting for an agent, oldest first. */
const queue = []
/** jobId -> job handed to an agent, waiting for its result. */
const running = new Map()

const online = (agent) => Date.now() - agent.lastSeen < AGENT_STALE_MS

/** Start times of this account's jobs in the last day, oldest first. */
function recentStarts(agent, now = Date.now()) {
  agent.starts ??= []
  while (agent.starts.length && now - agent.starts[0] >= DAY_MS) agent.starts.shift()
  return agent.starts
}

/** When this account may take a job again because of its hourly or daily cap; 0 when it is under both. */
function quotaFreeAt(agent, now = Date.now()) {
  const starts = recentStarts(agent, now)
  let freeAt = 0
  if (ACCOUNT_PER_DAY > 0 && starts.length >= ACCOUNT_PER_DAY) freeAt = starts[starts.length - ACCOUNT_PER_DAY] + DAY_MS
  const lastHour = starts.filter((at) => now - at < HOUR_MS)
  if (ACCOUNT_PER_HOUR > 0 && lastHour.length >= ACCOUNT_PER_HOUR) freeAt = Math.max(freeAt, lastHour[lastHour.length - ACCOUNT_PER_HOUR] + HOUR_MS)
  return freeAt > now ? freeAt : 0
}

const resting = (agent, now = Date.now()) => now < (agent.restUntil ?? 0)

let restWake = null
/** Dispatches again when the soonest resting account is free, instead of waiting for its next poll. */
function wakeAfterRest() {
  const now = Date.now()
  const soonest = Math.min(...[...agents.values()].map((agent) => agent.restUntil ?? 0).filter((at) => at > now))
  if (!Number.isFinite(soonest)) return
  clearTimeout(restWake)
  restWake = setTimeout(() => { restWake = null; failUnservable(); dispatch() }, soonest - now + 50)
  restWake.unref?.()
}
const accepts = (job, agent) => (job.provider ?? 'chatgpt') === providerOfWorker(agent)
  && (!job.account || job.account === agent.email || job.account === agent.id || job.account === agent.base)

function eligible(agent, job) {
  if (agent.busy || agent.parking || agent.signedOut || !agent.email || excluded(agent) || job.tried.has(agent.id) || !accepts(job, agent)) return false
  if (siblings(agent).some((other) => other.parking)) return false // its profile is closing
  if (Date.now() < (agent.pausedUntil ?? 0)) return false
  if (resting(agent) || quotaFreeAt(agent)) return false
  return job.kind !== 'image' || Date.now() >= agent.limitedUntil
}

/** Hands queued jobs to idle agents that are waiting in a poll, least recently used first. */
function dispatch() {
  for (const job of [...queue]) {
    const agent = [...agents.values()]
      .filter((candidate) => candidate.hold && online(candidate) && eligible(candidate, job))
      .sort((a, b) => a.lastUsed - b.lastUsed)[0]
    if (!agent) continue
    queue.splice(queue.indexOf(job), 1)
    agent.busy = true
    agent.lastUsed = Date.now()
    recentStarts(agent).push(agent.lastUsed)
    job.agent = agent
    job.tried.add(agent.id)
    running.set(job.id, job)
    job.timer = setTimeout(() => finish(job.id, { error: { code: 'timeout', message: 'took too long' } }), job.kind === 'image' ? IMAGE_TIMEOUT_MS : TEXT_TIMEOUT_MS)
    const hold = agent.hold
    agent.hold = null
    hold({ job: { id: job.id, kind: job.kind, prompt: job.prompt, reference: job.reference, ...(job.search ? { search: true } : {}) } })
  }
}

/** Fails a waiting job that no connected account can take. */
function failUnservable() {
  for (const job of [...queue]) {
    if (Date.now() - job.queuedAt > (job.kind === 'image' ? IMAGE_QUEUE_WAIT_MS : TEXT_QUEUE_WAIT_MS)) {
      queue.splice(queue.indexOf(job), 1)
      job.reject(job.lastError ?? new PoolError(504, 'queue_timeout', `no account took the job within ${Math.round((Date.now() - job.queuedAt) / 60_000)} min`))
      continue
    }
    const candidates = [...agents.values()].filter((agent) => online(agent) && agent.email && !excluded(agent) && !job.tried.has(agent.id) && accepts(job, agent))
    let error = null
    const paused = candidates.filter((agent) => Date.now() < (agent.pausedUntil ?? 0))
    const capped = candidates.filter((agent) => quotaFreeAt(agent))
    if (candidates.length > 0 && paused.length === candidates.length) {
      const soonest = Math.min(...paused.map((agent) => agent.pausedUntil))
      error = job.lastError ?? new PoolError(429, 'rate_limited', `${SITE_NAME[job.provider ?? 'chatgpt']} is throttling every connected account, the first until ${new Date(soonest).toISOString()}`)
    } else if (candidates.length > 0 && candidates.every((agent) => paused.includes(agent) || capped.includes(agent))) {
      const soonest = Math.min(...candidates.map((agent) => (paused.includes(agent) ? agent.pausedUntil : quotaFreeAt(agent))))
      error = new PoolError(429, 'account_quota', `every account is resting or at its hourly/daily cap (${ACCOUNT_PER_HOUR}/h, ${ACCOUNT_PER_DAY}/day), the first free at ${new Date(soonest).toISOString()}`)
    } else if (candidates.length === 0) {
      error = job.lastError ?? new PoolError(503, 'no_account', job.account ? `${job.account} is not connected` : `no Chrome profile signed in to ${SITE_NAME[job.provider ?? 'chatgpt']} is connected`)
    } else if (job.kind === 'image' && candidates.every((agent) => Date.now() < agent.limitedUntil)) {
      const soonest = Math.min(...candidates.map((agent) => agent.limitedUntil))
      error = new PoolError(429, 'image_limit', `every account is at its image limit, the first until ${new Date(soonest).toISOString()}`)
    }
    if (!error) continue
    // A closed profile could take it: open one and keep the job waiting.
    if (wakeFor(job)) continue
    queue.splice(queue.indexOf(job), 1)
    job.reject(error)
  }
}

/** Failures that belong to the account (it is limited or signed out), not to the job. */
const ACCOUNT_CODES = new Set(['image_limit', 'rate_limited', 'signed_out'])

/** An agent's answer (or a timeout): resolve, or try the job on another account. */
function finish(jobId, outcome) {
  const job = running.get(jobId)
  if (!job) return
  running.delete(jobId)
  clearTimeout(job.timer)
  const agent = job.agent
  agent.busy = false
  saveProfiles()
  // Every finished job, answered or not, used the account: let it rest before the next one.
  if (ACCOUNT_GAP_MS > 0) {
    agent.restUntil = Date.now() + Math.round(ACCOUNT_GAP_MS * (1 + Math.random() * 0.5))
    wakeAfterRest()
  }
  if (!outcome.error) {
    job.resolve({ account: agent.email, profile: agent.profile ?? null, ...outcome })
    return
  }
  const { code, message, retryAfterMs } = outcome.error
  log('fail', who(agent), code, message ?? '')
  // An account at its limit says nothing about the job: only other failures use up its tries.
  if (!ACCOUNT_CODES.has(code)) job.failures = (job.failures ?? 0) + 1
  if (code === 'image_limit') {
    agent.limitedUntil = Date.now() + (retryAfterMs || 3_600_000)
    agent.limitMessage = message ?? ''
  }
  if (code === 'signed_out') agent.signedOut = true
  // ChatGPT answered with its own "try again later" error: rest the account for every kind of job.
  if (code === 'rate_limited') {
    agent.pausedUntil = Date.now() + Math.min(retryAfterMs || 30 * 60_000, 3 * 3_600_000)
    agent.pauseMessage = message ?? ''
  }
  const error = new PoolError(code === 'image_refused' ? 422 : code === 'image_limit' || code === 'rate_limited' ? 429 : 502, code, `${agent.email}: ${message ?? ''}`)
  // A refusal is about the prompt; a pinned job has nowhere else to go.
  if (code === 'image_refused' || code === 'bad_reference' || job.account || job.failures >= 4) {
    job.reject(error)
    return
  }
  job.lastError = error
  queue.unshift(job)
  failUnservable()
  dispatch()
}

/** Identical requests (same kind, account, prompt and reference) waiting or running: key -> { job, promise, waiters }. */
const shared = new Map()

/**
 * Queues a job, or joins an identical one already waiting or running, so a caller
 * that repeats itself does not fill the queue. `signal` aborts when the caller's
 * connection closes; a waiting job nobody waits for any more leaves the queue.
 */
function submit({ kind, prompt, reference = null, account = null, provider = 'chatgpt', search = false }, signal = null) {
  const key = JSON.stringify([provider, kind, account, prompt, reference && createHash('sha256').update(reference).digest('hex'), search])
  let entry = shared.get(key)
  if (entry) {
    log('same', entry.job.id.slice(0, 8), `joins a ${running.has(entry.job.id) ? 'running' : 'waiting'} identical job`)
  } else {
    if (queue.length >= MAX_QUEUE) throw new PoolError(503, 'queue_full', `${queue.length} jobs are already waiting`)
    const job = { id: randomUUID(), provider, kind, prompt, reference, account, search, tried: new Set(), queuedAt: Date.now() }
    const promise = new Promise((resolveJob, rejectJob) => { job.resolve = resolveJob; job.reject = rejectJob })
    entry = { job, promise, waiters: 0 }
    shared.set(key, entry)
    const forget = () => { if (shared.get(key) === entry) shared.delete(key) }
    promise.then(forget, forget)
    queue.push(job)
    failUnservable()
    dispatch()
  }
  entry.waiters += 1
  signal?.addEventListener('abort', () => {
    entry.waiters -= 1
    const at = queue.indexOf(entry.job)
    if (entry.waiters > 0 || at < 0) return
    queue.splice(at, 1)
    log('cancel', entry.job.id.slice(0, 8), 'the caller left before an account took it')
    entry.job.reject(new PoolError(499, 'cancelled', 'the caller closed the connection'))
  }, { once: true })
  return entry.promise
}

/**
 * The extension version on disk next to this script (the installed copy keeps it in
 * ./extension, the repo in ./chatgpt-pool-extension). Sent with every poll so an
 * extension running older code reloads itself instead of waiting for a Chrome restart.
 */
async function extensionVersion() {
  const here = dirname(resolve(process.argv[1]))
  for (const folder of ['extension', 'chatgpt-pool-extension']) {
    try { return JSON.parse(await readFile(join(here, folder, 'manifest.json'), 'utf8')).version } catch {}
  }
  return null
}

const IS_WINDOWS = process.platform === 'win32'

/**
 * Where Chrome keeps its profiles. Mac and Windows put "User Data" in different
 * places; on Windows it lives under %LOCALAPPDATA%\Google\Chrome\User Data.
 */
const CHROME_DIR = process.env.CHATGPT_POOL_CHROME_DIR || (IS_WINDOWS
  ? join(process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'), 'Google', 'Chrome', 'User Data')
  : join(homedir(), 'Library/Application Support/Google/Chrome'))

/**
 * Which Chrome profile an agent runs in, e.g. "Profile 2 (Somi is so cute)". An
 * extension cannot read its profile's name, but it keeps its agentId in
 * chrome.storage, which lives in that profile's folder; so the folder holding
 * the id is the profile. Null when not found (another OS, another Chrome).
 */
async function chromeProfileOf(agentId) {
  try {
    const names = JSON.parse(await readFile(join(CHROME_DIR, 'Local State'), 'utf8'))?.profile?.info_cache ?? {}
    for (const folder of Object.keys(names)) {
      const settings = join(CHROME_DIR, folder, 'Local Extension Settings')
      for (const extension of await readdir(settings).catch(() => [])) {
        for (const file of await readdir(join(settings, extension)).catch(() => [])) {
          if (!/\.(log|ldb)$/.test(file)) continue
          const path = join(settings, extension, file)
          // Chrome holds these files open (especially on Windows), so a read can
          // fail with EBUSY/EPERM. Skip the locked file and keep going; never let
          // one busy file crash the lookup.
          try {
            if ((await stat(path)).size > 5_000_000) continue
            if ((await readFile(path, 'latin1')).includes(agentId)) return `${folder} (${names[folder]?.name ?? ''})`
          } catch {}
        }
      }
    }
  } catch {}
  return null
}

const who = (agent) => (agent?.profile ? `${agent.email} [${agent.profile}]` : agent?.email ?? '?')

/**
 * An extension asking for work: held open until a job comes or POLL_HOLD_MS passes.
 * A hold whose connection has closed (Chrome stopped the extension's worker while it
 * waited) is dropped, so a job is never handed to a request nobody will read.
 */
async function poll(body, response) {
  const base = String(body.agentId ?? '')
  if (!base) throw new PoolError(400, 'agent_id_required')
  const provider = providerOf(body.provider)
  const id = workerIdOf(base, provider)
  const agent = agents.get(id) ?? { id, base, provider, email: null, busy: false, limitedUntil: 0, limitMessage: '', signedOut: false, lastUsed: 0, hold: null }
  agents.set(id, agent)
  agent.base = base
  agent.provider = provider
  if (!online(agent)) { agent.openedAt = Date.now(); agent.wokenAt = 0 }
  // It polls again after being told to close: it kept its windows (a tab other than ChatGPT is open).
  if (agent.parking) { agent.parking = false; if (body.keepOpen) { agent.keepOpen = true; log('keep', who(agent), 'has other tabs open, stays open') } }
  const email = typeof body.email === 'string' && body.email ? body.email : null
  if (!agent.profileLookup) {
    const known = siblings(agent).find((other) => other.profile)
    agent.profileLookup = known
      ? Promise.resolve().then(() => { agent.profile ??= known.profile; agent.folder ??= known.folder })
      : chromeProfileOf(base).then((profile) => {
        if (profile) { agent.profile = profile; agent.folder = profile.split(' (')[0]; log('profile', id.slice(0, 8), agent.email ?? '', profile); saveProfiles() }
      })
  }
  if (email !== agent.email || !agent.lastSeen) log('agent', id.slice(0, 8), ...(provider === 'chatgpt' ? [] : [`[${provider}]`]), email ?? '(signed out)', agent.profile ?? '')
  agent.email = email
  agent.signedOut = !email
  agent.profile = body.profile ?? agent.profile ?? null
  agent.lastSeen = Date.now()
  // A new poll means the agent is idle: a job it still holds was lost (its worker
  // restarted mid-job, or never got the job), so it goes to another account now
  // instead of after the timeout.
  if (agent.busy && body.idle) {
    const lost = [...running.values()].find((job) => job.agent === agent)
    if (lost) finish(lost.id, { error: { code: 'lost', message: 'the extension restarted before answering' } })
    agent.busy = false
  }
  agent.hold?.({})
  const version = await extensionVersion()
  return new Promise((resolveHold) => {
    const answer = (payload) => resolveHold({ ...payload, extensionVersion: version })
    agent.hold = answer
    response.on('close', () => { if (agent.hold === answer && !response.writableEnded) agent.hold = null })
    setTimeout(() => { if (agent.hold === answer) { agent.hold = null; answer({}) } }, POLL_HOLD_MS)
    failUnservable()
    dispatch()
  })
}

// ---- profile rotation --------------------------------------------------

const PROFILES_FILE = process.env.CHATGPT_POOL_PROFILES_FILE || join(dirname(resolve(process.argv[1])), 'profiles.json')

/** chrome.exe of the installed Chrome (the one already running), or null. */
function chromePath() {
  if (process.env.CHATGPT_POOL_CHROME) return process.env.CHATGPT_POOL_CHROME
  if (!IS_WINDOWS) return null
  const roots = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean)
  return roots.map((root) => join(root, 'Google', 'Chrome', 'Application', 'chrome.exe')).find((file) => existsSync(file)) ?? null
}

/** An account's limits still in force, as saved in profiles.json. */
function limitsOf(agent) {
  const now = Date.now()
  return {
    ...(agent.limitedUntil > now ? { limitedUntil: agent.limitedUntil, limitMessage: agent.limitMessage } : {}),
    ...((agent.pausedUntil ?? 0) > now ? { pausedUntil: agent.pausedUntil, pauseMessage: agent.pauseMessage } : {}),
  }
}

/** The limits saved for an account in profiles.json. */
const savedLimits = (entry) => ({
  limitedUntil: Number(entry.limitedUntil) || 0, limitMessage: entry.limitMessage ?? '', pausedUntil: Number(entry.pausedUntil) || 0, pauseMessage: entry.pauseMessage ?? '',
})

let saving = null
/** Remembers every profile the pool has seen, so it can open them again after a restart. */
function saveProfiles() {
  if (!ROTATE) return
  clearTimeout(saving)
  saving = setTimeout(() => {
    const known = Object.fromEntries([...agents.values()].filter((agent) => agent.folder && providerOfWorker(agent) === 'chatgpt')
      .map((agent) => {
        const gemini = siblings(agent).find((other) => providerOfWorker(other) === 'gemini')
        return [agent.folder, { agentId: agent.id, email: agent.email, profile: agent.profile, lastUsed: agent.lastUsed, ...limitsOf(agent), ...(gemini?.email ? { gemini: { email: gemini.email, lastUsed: gemini.lastUsed, ...limitsOf(gemini) } } : {}) }]
      }))
    writeFile(PROFILES_FILE, JSON.stringify(known, null, 2)).catch((error) => log('profiles', 'save failed', error.message))
  }, 1000)
  saving.unref?.()
}

async function loadProfiles() {
  const known = JSON.parse(await readFile(PROFILES_FILE, 'utf8').catch(() => '{}'))
  for (const [folder, entry] of Object.entries(known)) {
    if (!entry?.agentId || agents.has(entry.agentId)) continue
    agents.set(entry.agentId, {
      id: entry.agentId, base: entry.agentId, provider: 'chatgpt', email: entry.email ?? null, profile: entry.profile ?? folder, folder, busy: false, ...savedLimits(entry),
      signedOut: false, lastUsed: Number(entry.lastUsed) || 0, lastSeen: 0, hold: null, profileLookup: Promise.resolve(),
    })
    if (entry.gemini?.email) {
      const id = workerIdOf(entry.agentId, 'gemini')
      agents.set(id, {
        id, base: entry.agentId, provider: 'gemini', email: entry.gemini.email, profile: entry.profile ?? folder, folder, busy: false, ...savedLimits(entry.gemini),
        signedOut: false, lastUsed: Number(entry.gemini.lastUsed) || 0, lastSeen: 0, hold: null, profileLookup: Promise.resolve(),
      })
    }
  }
}

const isOpen = (agent) => online(agent) && !agent.parking
/** Opened by the pool and not connected yet. */
const waking = (agent) => !online(agent) && Date.now() - (agent.wokenAt ?? 0) < WAKE_CONNECT_MS
/** A profile the pool may open: known folder, last seen signed in, not open, not just opened. */
const closedCandidates = () => [...agents.values()]
  .filter((agent) => agent.folder && agent.email && !excluded(agent) && !agent.signedOut && !online(agent) && !waking(agent) && !siblings(agent).some(online))
  .sort((a, b) => a.lastUsed - b.lastUsed)

let lastWakeAt = 0
let rotationStarted = false
/** Opens one closed profile in the running Chrome. */
function wake(agent, why) {
  const chrome = chromePath()
  if (!chrome) return false
  lastWakeAt = Date.now()
  for (const worker of [agent, ...siblings(agent)]) worker.wokenAt = lastWakeAt
  log('open', who(agent), why)
  try {
    const url = providerOfWorker(agent) === 'gemini' ? 'https://gemini.google.com/app' : 'https://chatgpt.com/'
    const child = spawn(chrome, [`--profile-directory=${agent.folder}`, url], { detached: true, stdio: 'ignore', windowsHide: false })
    child.on('error', (error) => log('open', who(agent), 'failed', error.message))
    child.unref()
  } catch (error) {
    log('open', who(agent), 'failed', error.message)
  }
  return true
}

/**
 * For a job no open account can take: true while a profile is being opened for it
 * (one now, or one already on its way), false when no closed profile could take it.
 */
function wakeFor(job) {
  if (!ROTATE || !rotationStarted) return false
  const fits = (agent) => accepts(job, agent) && !job.tried.has(agent.id) && Date.now() >= (agent.pausedUntil ?? 0) && !quotaFreeAt(agent)
    && (job.kind !== 'image' || Date.now() >= agent.limitedUntil)
  if ([...agents.values()].some((agent) => waking(agent) && fits(agent))) return true
  const next = closedCandidates().find(fits)
  if (!next || !chromePath()) return false
  if (Date.now() - lastWakeAt < WAKE_GAP_MS) return true
  return wake(next, `for a waiting ${job.kind} job`)
}

/** Keeps MIN_OPEN profiles open, opens more while jobs wait, and closes the idle extra ones. */
function rotate() {
  const now = Date.now()
  // Count and close profiles through their ChatGPT workers; a Gemini worker shares its profile's windows.
  const all = [...agents.values()].filter((agent) => providerOfWorker(agent) === 'chatgpt' && !excluded(agent))
  const open = all.filter(isOpen)
  // Too few open (after a restart or a reboot): open the next one.
  if (open.length + all.filter(waking).length < MIN_OPEN && now - lastWakeAt >= WAKE_GAP_MS) {
    const next = closedCandidates().filter((agent) => providerOfWorker(agent) === 'chatgpt').at(-1) // the most recently used first, they are the warmest
    if (next && chromePath()) { wake(next, `to keep ${MIN_OPEN} open`); return }
  }
  // A job has waited and no open account is free for it: open one more.
  const stuck = queue.find((job) => now - job.queuedAt >= WAKE_AFTER_WAIT_MS && ![...agents.values()].some((agent) => isOpen(agent) && eligible(agent, job)))
  if (stuck && now - lastWakeAt >= WAKE_GAP_MS) { wakeFor(stuck); return }
  // Nothing waiting: close the profile idle the longest, one per tick, down to MIN_OPEN.
  if (queue.length || open.length <= MIN_OPEN) return
  const idle = open
    .filter((agent) => agent.hold && !agent.busy && !agent.keepOpen && agent.folder && now - lastActive(agent) >= IDLE_CLOSE_MS && !siblings(agent).some((other) => other.busy))
    .sort((a, b) => lastActive(a) - lastActive(b))[0]
  if (!idle || !chromePath()) return
  idle.parking = true
  const hold = idle.hold
  idle.hold = null
  log('close', who(idle), `idle ${Math.round((now - lastActive(idle)) / 60_000)} min, ${open.length - 1} stay open`)
  hold({ park: true })
  // Its Gemini worker goes with the windows.
  for (const other of siblings(idle)) { other.hold?.({}); other.hold = null; other.lastSeen = 0 }
}

/** When this profile last did anything, on either site. */
const lastActive = (agent) => Math.max(agent.lastUsed, agent.openedAt ?? 0, ...siblings(agent).map((other) => other.lastUsed))

function accountsStatus() {
  return [...agents.values()].filter(online).map((agent) => ({
    provider: providerOfWorker(agent), email: agent.email, profile: agent.profile, agentId: agent.base ?? agent.id, busy: agent.busy, signedOut: agent.signedOut, excluded: excluded(agent),
    imageLimitedUntil: agent.limitedUntil > Date.now() ? new Date(agent.limitedUntil).toISOString() : null,
    limitMessage: agent.limitedUntil > Date.now() ? agent.limitMessage : null,
    pausedUntil: (agent.pausedUntil ?? 0) > Date.now() ? new Date(agent.pausedUntil).toISOString() : null,
    pauseMessage: (agent.pausedUntil ?? 0) > Date.now() ? agent.pauseMessage : null,
    restingUntil: resting(agent) ? new Date(agent.restUntil).toISOString() : null,
    jobsLastHour: recentStarts(agent).filter((at) => Date.now() - at < HOUR_MS).length,
    jobsLastDay: recentStarts(agent).length,
    cappedUntil: quotaFreeAt(agent) ? new Date(quotaFreeAt(agent)).toISOString() : null,
  }))
}

// ---- HTTP --------------------------------------------------------------

function readBody(request) {
  return new Promise((done, fail) => {
    let body = ''
    request.on('data', (chunk) => { body += chunk; if (body.length > 30_000_000) request.destroy() })
    request.on('end', () => { try { done(body ? JSON.parse(body) : {}) } catch { fail(new PoolError(400, 'bad_json')) } })
    request.on('error', fail)
  })
}

const partsText = (content) => (Array.isArray(content) ? content.map((part) => part?.text ?? '').join('\n') : String(content ?? ''))

/** A chat request as one message: ChatGPT's web UI has no system role, so instructions go first. */
function chatPrompt(messages) {
  const system = messages.filter((m) => m.role === 'system').map((m) => partsText(m.content)).join('\n\n')
  const turns = messages.filter((m) => m.role !== 'system')
  const history = turns.slice(0, -1).map((m) => `${m.role === 'assistant' ? 'Assistant' : 'User'}: ${partsText(m.content)}`).join('\n\n')
  return [system && `Instructions:\n${system}`, history && `Conversation so far:\n${history}`, partsText(turns.at(-1)?.content)].filter(Boolean).join('\n\n')
}

function referenceIn(messages) {
  const last = [...(messages ?? [])].reverse().find((m) => m.role === 'user')?.content
  const url = Array.isArray(last) ? last.find((part) => part?.type === 'image_url')?.image_url?.url : null
  return typeof url === 'string' && url.startsWith('data:image/') ? url : null
}

/** Compares the Authorization header with the key in constant time. */
function keyMatches(header) {
  if (!KEY || typeof header !== 'string') return false
  const given = createHash('sha256').update(header).digest()
  const wanted = createHash('sha256').update(`Bearer ${KEY}`).digest()
  return timingSafeEqual(given, wanted)
}

function reply(response, status, payload) {
  response.writeHead(status, { 'content-type': 'application/json' })
  response.end(JSON.stringify(payload))
}

/**
 * Requests sent with "async": true, kept for an hour after they finish. A tunnel
 * (ngrok's free plan) cuts a request at 300s and an image can take longer, so the
 * caller gets an id at once and polls GET /v1/jobs/:id.
 */
const asyncJobs = new Map()
const ASYNC_KEEP_MS = 60 * 60_000

function startAsync(path, body) {
  const id = `job_${randomUUID()}`
  const entry = { id, status: 'pending', created: Math.floor(Date.now() / 1000), result: null, error: null, finishedAt: 0 }
  asyncJobs.set(id, entry)
  handleApi(path, body).then(
    (result) => { entry.status = 'done'; entry.result = result; entry.finishedAt = Date.now() },
    (error) => {
      entry.status = 'error'
      entry.error = { status: error instanceof PoolError ? error.status : 500, code: error.code ?? 'internal', message: error.message }
      entry.finishedAt = Date.now()
      log('error', entry.error.status, error.message)
    },
  )
  for (const [key, old] of asyncJobs) if (old.finishedAt && Date.now() - old.finishedAt > ASYNC_KEEP_MS) asyncJobs.delete(key)
  return { id, object: 'job', status: 'pending', created: entry.created }
}

function asyncStatus(id) {
  const entry = asyncJobs.get(id)
  if (!entry) throw new PoolError(404, 'job_not_found')
  return { id, object: 'job', status: entry.status, created: entry.created, ...(entry.result ? { result: entry.result } : {}), ...(entry.error ? { error: entry.error } : {}) }
}

/** Which site a request is for: "gemini" in its model ("gemini-web", "gemini-web/image") or provider field. */
const requestProvider = (body) => (/gemini/i.test(`${body.provider ?? ''} ${body.model ?? ''}`) ? 'gemini' : 'chatgpt')

async function handleApi(path, body, signal = null) {
  const provider = requestProvider(body)
  const image = path === '/v1/images/generations' || /image/i.test(body.model ?? '')
  const lastUser = partsText([...(body.messages ?? [])].reverse().find((m) => m.role === 'user')?.content)
  const prompt = path === '/v1/images/generations' ? String(body.prompt ?? '') : image ? lastUser.replace(/^Generate this image\.\s*/i, '') : chatPrompt(body.messages ?? [])
  if (!prompt.trim()) throw new PoolError(400, 'empty_prompt')
  const reference = path === '/v1/images/generations' ? (typeof body.reference === 'string' ? body.reference : null) : referenceIn(body.messages)
  const started = Date.now()
  log(image ? 'image' : 'chat', ...(provider === 'chatgpt' ? [] : [`[${provider}]`]), JSON.stringify(prompt.slice(0, 70)))
  const search = !image && provider === 'chatgpt' && body.search === true
  const result = await submit({ kind: image ? 'image' : 'text', prompt: prompt.trim(), reference, account: body.account ?? null, provider, search }, signal)
  log('done', result.profile ? `${result.account} [${result.profile}]` : result.account, `${Math.round((Date.now() - started) / 1000)}s`)
  if (path === '/v1/images/generations') return { created: Math.floor(Date.now() / 1000), provider, account: result.account, profile: result.profile, data: [{ b64_json: result.image.base64 }] }
  const content = image ? `![image](data:${result.image.type};base64,${result.image.base64})` : result.text
  return {
    id: `chatcmpl-${randomUUID()}`,
    object: 'chat.completion',
    created: Math.floor(Date.now() / 1000),
    model: body.model ?? (provider === 'gemini' ? 'gemini-web' : 'chatgpt-web'),
    provider,
    account: result.account,
    profile: result.profile,
    choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content } }],
  }
}

function serve() {
  const handler = (exposed) => async (request, response) => {
    const path = new URL(request.url ?? '/', 'http://pool').pathname
    try {
      // The extensions, only ever from this machine and never through the public port.
      if (path === '/agent/poll' || path === '/agent/result' || path === '/agent/progress') {
        if (exposed) return reply(response, 404, { error: { code: 'not_found' } })
        const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress ?? '')
        if (!local || request.method !== 'POST') return reply(response, 403, { error: { code: 'forbidden' } })
        const body = await readBody(request)
        if (path === '/agent/poll') return reply(response, 200, await poll(body, response))
        if (path === '/agent/progress') {
          const agent = agents.get(workerIdOf(String(body.agentId ?? ''), body.provider))
          if (agent) agent.lastSeen = Date.now()
          log('step', who(agent), String(body.jobId ?? '').slice(0, 8), String(body.step ?? '').slice(0, 700))
          return reply(response, 200, { ok: true })
        }
        const agent = agents.get(workerIdOf(String(body.agentId ?? ''), body.provider))
        if (agent) agent.lastSeen = Date.now()
        finish(String(body.jobId ?? ''), body.error ? { error: body.error } : body.image ? { image: body.image } : { text: String(body.text ?? '') })
        return reply(response, 200, { ok: true })
      }
      // The main port stays keyless while it listens only on this machine, so the local CLI and MCP need no key.
      const keyed = exposed || (KEY && !LOOPBACK_HOSTS.includes(HOST))
      if (keyed && !keyMatches(request.headers.authorization)) return reply(response, 401, { error: { code: 'unauthorized' } })
      if (request.method === 'GET' && path === '/health') {
        const status = accountsStatus()
        const site = (provider) => {
          const mine = status.filter((a) => a.provider === provider)
          return { accounts: mine.length, ready: mine.filter((a) => a.email && !a.excluded && !a.signedOut && !a.pausedUntil && !a.cappedUntil).length }
        }
        // The top-level counts stay ChatGPT's, as before Gemini was added.
        return reply(response, 200, { ok: true, ...site('chatgpt'), queued: queue.length, running: running.size, gemini: site('gemini') })
      }
      if (request.method === 'GET' && path === '/accounts') return reply(response, 200, { accounts: accountsStatus(), closed: [...agents.values()].filter((agent) => agent.folder && !online(agent)).map((agent) => ({
        provider: providerOfWorker(agent), email: agent.email, profile: agent.profile, opening: waking(agent),
        imageLimitedUntil: agent.limitedUntil > Date.now() ? new Date(agent.limitedUntil).toISOString() : null,
        pausedUntil: (agent.pausedUntil ?? 0) > Date.now() ? new Date(agent.pausedUntil).toISOString() : null,
      })) })
      if (request.method === 'GET' && path.startsWith('/v1/jobs/')) return reply(response, 200, asyncStatus(decodeURIComponent(path.slice('/v1/jobs/'.length))))
      if (request.method === 'POST' && (path === '/v1/chat/completions' || path === '/v1/images/generations')) {
        const body = await readBody(request)
        if (body.async === true) return reply(response, 202, startAsync(path, body))
        // A caller that gives up (its own timeout) closes the connection; its job then leaves the queue.
        const left = new AbortController()
        response.on('close', () => { if (!response.writableEnded) left.abort() })
        return reply(response, 200, await handleApi(path, body, left.signal))
      }
      return reply(response, 404, { error: { code: 'not_found' } })
    } catch (error) {
      const status = error instanceof PoolError ? error.status : 500
      log('error', status, error.message)
      return reply(response, status, { error: { code: error.code ?? 'internal', message: error.message } })
    }
  }
  // Image jobs answer after minutes; Node's default 5-minute request timeout would cut them off.
  const server = (exposed) => createServer({ requestTimeout: 0 }, handler(exposed))
  server(false).listen(PORT, HOST, () => log(`ChatGPT pool on http://${HOST}:${PORT}${KEY && !LOOPBACK_HOSTS.includes(HOST) ? ' (key required)' : ''}; waiting for the Chrome extensions`))
  if (ROTATE) {
    // Open profiles reconnect within a poll or two after a restart; wait for them
    // before opening any, or an already open profile would get a second window.
    void loadProfiles().then(() => {
      const startRotation = () => { rotationStarted = true; const tick = setInterval(rotate, ROTATE_TICK_MS); tick.unref?.(); rotate() }
      const grace = setTimeout(startRotation, envNumber('CHATGPT_POOL_ROTATE_GRACE_MS', 90_000))
      grace.unref?.()
      log('rotation', `keeps ${MIN_OPEN} profiles open, closes extra ones after ${Math.round(IDLE_CLOSE_MS / 60_000)} min idle; chrome: ${chromePath() ?? 'not found, rotation idle'}`)
    })
  }
  if (PUBLIC_PORT) {
    if (!KEY) log('CHATGPT_POOL_PUBLIC_PORT is ignored without CHATGPT_POOL_KEY: the API would be open to anyone')
    else server(true).listen(PUBLIC_PORT, '127.0.0.1', () => log(`public API (key required) on http://127.0.0.1:${PUBLIC_PORT}, for a tunnel`))
  }
  setInterval(() => { failUnservable(); dispatch() }, 5_000).unref()
}

// ---- clients of `serve`: CLI and MCP -----------------------------------

const WINDOWS_POOL_URL = 'https://chatgpt-pool.minglelabs.app'
const MAC_ALLOWED = process.env.CHATGPT_POOL_ALLOW_MAC === '1'

/** Where the clients send requests: CHATGPT_POOL_URL, else the Windows pool on a Mac, else this machine. */
function poolBase() {
  const url = process.env.CHATGPT_POOL_URL?.trim()
  if (url) return url.replace(/\/+$/, '')
  return process.platform === 'darwin' && !MAC_ALLOWED ? WINDOWS_POOL_URL : `http://${HOST}:${PORT}`
}

async function clientKey() {
  if (KEY) return KEY
  try {
    return (await readFile(join(homedir(), '.mingle', 'chatgpt-pool', 'api-key'), 'utf8')).trim()
  } catch {
    return ''
  }
}

async function callPool(path, body) {
  const base = poolBase()
  const key = await clientKey()
  const response = await fetch(`${base}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) },
    // Through the tunnel a long request is cut, so a remote POST is a job that is polled.
    body: body ? JSON.stringify(remote(base) ? { ...body, async: true } : body) : undefined,
  }).catch(() => { throw new Error(`ChatGPT pool is not reachable at ${base}`) })
  const payload = await response.json()
  if (!response.ok) throw new Error(payload.error?.message ?? `pool answered ${response.status}`)
  if (!(body && remote(base) && response.status === 202 && payload.id)) return payload
  const deadline = Date.now() + 10 * 60_000
  while (Date.now() < deadline) {
    await new Promise((done) => setTimeout(done, 5_000))
    const job = await fetch(`${base}/v1/jobs/${encodeURIComponent(payload.id)}`, { headers: key ? { authorization: `Bearer ${key}` } : {} })
      .then((res) => res.json()).catch(() => null)
    if (job?.status === 'done') return job.result
    if (job?.status === 'error') throw new Error(job.error?.message ?? 'pool job failed')
  }
  throw new Error('pool job timed out')
}

function remote(base) {
  return !/^http:\/\/(127\.0\.0\.1|localhost|\[::1\])[:/]/.test(base)
}

const dataUrlOf = async (file) => `data:image/${file.endsWith('.png') ? 'png' : 'jpeg'};base64,${(await readFile(file)).toString('base64')}`

const MCP_TOOLS = [
  {
    name: 'chatgpt_chat',
    description: "Ask ChatGPT through the staff's own Chrome profiles on the home Windows PC pool (no paid API) and get its text answer. Each call is a fresh temporary chat.",
    inputSchema: { type: 'object', properties: { prompt: { type: 'string' }, account: { type: 'string', description: 'Optional account email to use' } }, required: ['prompt'] },
  },
  {
    name: 'chatgpt_image',
    description: "Draw one image with ChatGPT through the staff's Chrome profiles (rotating past image limits; no paid API) and save it as a PNG.",
    inputSchema: {
      type: 'object',
      properties: {
        prompt: { type: 'string' },
        out_path: { type: 'string', description: 'Where to save the PNG (default: a temp file)' },
        reference_path: { type: 'string', description: 'Optional photo of a person to draw again' },
        account: { type: 'string' },
      },
      required: ['prompt'],
    },
  },
  {
    name: 'chatgpt_accounts',
    description: 'The ChatGPT accounts (Chrome profiles) connected to the pool, and which are busy or at their image limit.',
    inputSchema: { type: 'object', properties: {} },
  },
]

async function mcpCall(name, args) {
  if (name === 'chatgpt_chat') {
    const payload = await callPool('/v1/chat/completions', { model: 'chatgpt-web', account: args.account, messages: [{ role: 'user', content: args.prompt }] })
    return `${payload.choices[0].message.content}\n\n(account: ${payload.account})`
  }
  if (name === 'chatgpt_image') {
    const payload = await callPool('/v1/images/generations', { prompt: args.prompt, reference: args.reference_path ? await dataUrlOf(args.reference_path) : undefined, account: args.account })
    const out = resolve(args.out_path || join(tmpdir(), `chatgpt-image-${Date.now()}.png`))
    await writeFile(out, Buffer.from(payload.data[0].b64_json, 'base64'))
    return `saved ${out} (account: ${payload.account})`
  }
  if (name === 'chatgpt_accounts') return JSON.stringify((await callPool('/accounts')).accounts, null, 2)
  throw new Error(`unknown tool ${name}`)
}

function mcp() {
  const write = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`)
  createInterface({ input: process.stdin }).on('line', async (line) => {
    let message
    try { message = JSON.parse(line) } catch { return }
    const { id, method, params } = message
    if (id === undefined) return // notifications
    if (method === 'initialize') return write({ id, result: { protocolVersion: params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'chatgpt-pool', version: '1.0.0' } } })
    if (method === 'tools/list') return write({ id, result: { tools: MCP_TOOLS } })
    if (method === 'ping') return write({ id, result: {} })
    if (method === 'tools/call') {
      try {
        return write({ id, result: { content: [{ type: 'text', text: await mcpCall(params.name, params.arguments ?? {}) }] } })
      } catch (error) {
        return write({ id, result: { isError: true, content: [{ type: 'text', text: error.message }] } })
      }
    }
    write({ id, error: { code: -32601, message: `unknown method ${method}` } })
  })
}

// ---- service install (launchd on macOS, Task Scheduler on Windows) -----

function install() {
  return IS_WINDOWS ? installWindows() : installMac()
}

function uninstall() {
  return IS_WINDOWS ? uninstallWindows() : uninstallMac()
}

// ---- Windows: Task Scheduler at log-on ---------------------------------

const WIN_TASK = 'MingleChatGptPool'

/**
 * Register a Task Scheduler task that runs `serve` at the user's log-on.
 *
 * - Task Scheduler cannot set env vars, and a key on a command line is visible
 *   to other processes and in the Task Scheduler UI. So a small .cmd wrapper
 *   next to the deployed script reads the key file into CHATGPT_POOL_KEY and
 *   starts node. The key never appears on any command line.
 * - The wrapper loops: if node exits, it starts again after 5s.
 * - The task runs the wrapper through `conhost --headless`, so no console
 *   window stays open on the desktop.
 * - The task is created from XML because schtasks flags cannot express a
 *   log-on trigger with no time limit and no battery conditions.
 */
async function installWindows() {
  const scriptPath = resolve(process.argv[1])
  const deployDir = dirname(scriptPath)
  const logFile = join(deployDir, 'pool.log')
  const keyFile = join(deployDir, 'api-key')
  const wrapper = join(deployDir, 'chatgpt-pool-serve.cmd')
  // Without a key, serve skips the public port, and the reverse proxy in front
  // of it would answer 502 with nothing in the way of a hint. Fail here instead.
  const keyText = await readFile(keyFile, 'utf8').catch(() => '')
  if (!keyText.trim()) {
    console.error(`no API key at ${keyFile}: put the key there (one line), then run install again`)
    process.exit(1)
  }
  // `set /p` reads the first line of the key file. Env vars set here are local
  // to this cmd process and its node child. `ping` waits without needing a
  // console for input, unlike `timeout`.
  const cmd = [
    '@echo off',
    'setlocal',
    `set "CHATGPT_POOL_PORT=${PORT}"`,
    `set "CHATGPT_POOL_HOST=${HOST}"`,
    `set "CHATGPT_POOL_PUBLIC_PORT=${PUBLIC_PORT || 10321}"`,
    `if exist "${keyFile}" (set /p CHATGPT_POOL_KEY=<"${keyFile}")`,
    ':loop',
    // Keep one old log: past 20 MB, pool.log becomes pool.log.1.
    `for %%F in ("${logFile}") do if %%~zF GTR 20000000 move /y "${logFile}" "${logFile}.1" >nul`,
    `"${process.execPath}" "${scriptPath}" serve >> "${logFile}" 2>&1`,
    `echo %date% %time% serve exited with %errorlevel%, restarting in 5s >> "${logFile}"`,
    'ping -n 6 127.0.0.1 >nul',
    'goto loop',
    '',
  ].join('\r\n')
  await writeFile(wrapper, cmd)

  const user = `${process.env.USERDOMAIN ?? ''}\\${process.env.USERNAME ?? ''}`
  const escape = (value) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  const xml = `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>Mingle ChatGPT pool server (chatgpt-pool.mjs serve)</Description></RegistrationInfo>
  <Triggers><LogonTrigger><Enabled>true</Enabled><UserId>${escape(user)}</UserId></LogonTrigger></Triggers>
  <Principals><Principal id="Author"><UserId>${escape(user)}</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <RestartOnFailure><Interval>PT1M</Interval><Count>999</Count></RestartOnFailure>
    <StartWhenAvailable>true</StartWhenAvailable>
    <Enabled>true</Enabled>
  </Settings>
  <Actions Context="Author"><Exec>
    <Command>conhost.exe</Command>
    <Arguments>${escape(`--headless cmd.exe /c "${wrapper}"`)}</Arguments>
    <WorkingDirectory>${escape(deployDir)}</WorkingDirectory>
  </Exec></Actions>
</Task>
`
  const xmlFile = join(tmpdir(), `${WIN_TASK}.xml`)
  await writeFile(xmlFile, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(xml, 'utf16le')]))
  try {
    await run('schtasks', ['/Create', '/TN', WIN_TASK, '/XML', xmlFile, '/F'])
  } finally {
    await rm(xmlFile, { force: true })
  }
  if (!rest.includes('--no-start')) await run('schtasks', ['/Run', '/TN', WIN_TASK])
  console.log(`installed Task Scheduler task ${WIN_TASK}\nwrapper: ${wrapper}\nlog: ${logFile}`)
}

/**
 * The wrapper cmd and the node `serve` it started, found by their exact command
 * lines (this script's path / this wrapper's path), never by process name alone.
 */
async function windowsServeProcesses(scriptPath, wrapper) {
  const ps = "Get-CimInstance Win32_Process -Filter \"Name='node.exe' OR Name='cmd.exe'\" | Select-Object ProcessId,Name,CommandLine | ConvertTo-Json -Compress"
  const { stdout } = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { maxBuffer: 64 * 1024 * 1024 }).catch(() => ({ stdout: '' }))
  const all = stdout.trim() ? [].concat(JSON.parse(stdout)) : []
  const has = (line, part) => (line ?? '').toLowerCase().includes(part.toLowerCase())
  return {
    wrappers: all.filter((p) => p.Name === 'cmd.exe' && has(p.CommandLine, wrapper)),
    servers: all.filter((p) => p.Name === 'node.exe' && has(p.CommandLine, scriptPath) && /\sserve\b/.test(p.CommandLine ?? '')),
  }
}

async function uninstallWindows() {
  const scriptPath = resolve(process.argv[1])
  const wrapper = join(dirname(scriptPath), 'chatgpt-pool-serve.cmd')
  await run('schtasks', ['/End', '/TN', WIN_TASK]).catch(() => {})
  await run('schtasks', ['/Delete', '/TN', WIN_TASK, '/F']).catch(() => {})
  // Stop the wrapper first so its loop cannot start serve again, then serve.
  // `/End` stops only the task's own process and leaves these children running.
  const { wrappers, servers } = await windowsServeProcesses(scriptPath, wrapper)
  for (const p of [...wrappers, ...servers]) {
    if (p.ProcessId === process.pid) continue
    try { process.kill(p.ProcessId); console.log(`stopped ${p.Name} ${p.ProcessId}`) } catch {}
  }
  await rm(wrapper, { force: true })
  console.log(`uninstalled ${WIN_TASK}`)
}

// ---- macOS: launchd ----------------------------------------------------

async function installMac() {
  const plist = join(homedir(), 'Library/LaunchAgents', `${LABEL}.plist`)
  const logFile = join(homedir(), 'Library/Logs', `${LABEL}.log`)
  const env = { CHATGPT_POOL_PORT: String(PORT), CHATGPT_POOL_HOST: HOST, PATH: process.env.PATH ?? '/usr/bin:/bin' }
  if (KEY) env.CHATGPT_POOL_KEY = KEY
  if (PUBLIC_PORT) env.CHATGPT_POOL_PUBLIC_PORT = String(PUBLIC_PORT)
  const escape = (value) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  await mkdir(join(homedir(), 'Library/LaunchAgents'), { recursive: true })
  await writeFile(plist, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key><array><string>${escape(process.execPath)}</string><string>${escape(resolve(process.argv[1]))}</string><string>serve</string></array>
  <key>EnvironmentVariables</key><dict>${Object.entries(env).map(([k, v]) => `<key>${k}</key><string>${escape(v)}</string>`).join('')}</dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>${escape(logFile)}</string>
  <key>StandardErrorPath</key><string>${escape(logFile)}</string>
</dict></plist>
`)
  await run('launchctl', ['bootout', `gui/${process.getuid()}/${LABEL}`]).catch(() => {})
  await run('launchctl', ['bootstrap', `gui/${process.getuid()}`, plist])
  console.log(`installed ${plist}\nlog: ${logFile}`)
}

async function uninstallMac() {
  const plist = join(homedir(), 'Library/LaunchAgents', `${LABEL}.plist`)
  await run('launchctl', ['bootout', `gui/${process.getuid()}/${LABEL}`]).catch(() => {})
  await rm(plist, { force: true })
  console.log('uninstalled')
}

// ---- CLI ---------------------------------------------------------------

const [command, ...rest] = process.argv.slice(2)
const option = (name) => { const at = rest.indexOf(name); return at >= 0 ? rest.splice(at, 2)[1] : null }
if ((!command || command === 'serve' || command === 'install') && process.platform === 'darwin' && !MAC_ALLOWED) {
  console.error(`The ChatGPT pool runs on the home Windows PC (${WINDOWS_POOL_URL}), not on this Mac: a Mac pool makes this Chrome open ChatGPT by itself. Use it through \`mcp\`, \`chat\` or \`image\`; set CHATGPT_POOL_ALLOW_MAC=1 only if staff asked for a Mac pool.`)
  process.exit(1)
}
if (!command || command === 'serve') serve()
else if (command === 'mcp') mcp()
else if (command === 'install') await install()
else if (command === 'uninstall') await uninstall()
else if (command === 'accounts') console.log(JSON.stringify((await callPool('/accounts')).accounts, null, 2))
else if (command === 'chat') {
  const account = option('--account')
  const search = rest.includes('--search')
  if (search) rest.splice(rest.indexOf('--search'), 1)
  const payload = await callPool('/v1/chat/completions', { model: 'chatgpt-web', account, search, messages: [{ role: 'user', content: rest.join(' ') }] })
  console.log(payload.choices[0].message.content)
  log('account', payload.account)
} else if (command === 'image') {
  const account = option('--account')
  const refPath = option('--ref')
  const out = resolve(option('--out') ?? 'chatgpt-image.png')
  const payload = await callPool('/v1/images/generations', { prompt: rest.join(' '), reference: refPath ? await dataUrlOf(refPath) : undefined, account })
  await writeFile(out, Buffer.from(payload.data[0].b64_json, 'base64'))
  console.log(out)
  log('account', payload.account)
} else {
  console.error('usage: chatgpt-pool.mjs serve | install | uninstall | accounts | mcp | chat "…" | image [--ref photo] [--out file] "…"')
  process.exit(1)
}
