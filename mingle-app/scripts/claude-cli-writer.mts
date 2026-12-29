/**
 * Writes the chat replies of operator accounts and Hamzzi with the Claude CLI
 * (owner, 2026-12-29); the server side is src/server/llm/cli-writer.ts.
 * Runs for good on the staff Mac, under launchd (docs/claude-cli-writer.md):
 *
 *   railway run -- npx tsx scripts/claude-cli-writer.mts
 *
 * - The CLI gets no tools, no MCP servers, no settings and an empty folder: the
 *   input is written by members, and all it can do is answer with text.
 * - It gets a clean environment. ANTHROPIC_API_KEY above all must not reach
 *   it, or it would bill the API instead of the subscription.
 * - After FAILS_BEFORE_REST failures in a row (a usage limit, signed out) it
 *   says it is gone, so the server writes on the API without waiting for it.
 * - No text is ever logged.
 */
import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const MODEL = 'claude-opus-5-6'
const LANES = 4
const POLL_MS = 1_000
const CALL_TIMEOUT_MS = 40_000
const FAILS_BEFORE_REST = 3
const REST_MS = 10 * 60_000
/** launchd starts it again, with the code the checkout has by then. */
const LIFETIME_MS = 12 * 60 * 60_000

// A small pool of its own: the app needs the database's connections.
if (process.env.DATABASE_URL) {
  const url = new URL(process.env.DATABASE_URL)
  url.searchParams.set('connection_limit', '2')
  process.env.DATABASE_URL = url.toString()
}
const load = <T,>(module: T): T => (module as { default?: T }).default ?? module
const { prisma } = load(await import('../src/lib/prisma'))
const { CLI_BEAT_MS, CLI_STALE_MS, markCliWriter } = load(await import('../src/server/llm/cli-writer'))

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const log = (event: string, data: object = {}) => console.log(new Date().toISOString(), event, JSON.stringify(data))
const emptyFolder = mkdtempSync(path.join(os.tmpdir(), 'claude-cli-writer-'))

type Job = { id: string; instructions: string; input: string; schema: string; effort: string }

function write(job: Job): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.CLAUDE_CLI || path.join(os.homedir(), '.local/bin/claude'), [
      '-p', '--model', MODEL, '--effort', job.effort, '--output-format', 'json', '--json-schema', job.schema,
      '--system-prompt', job.instructions,
      '--tools', '', '--strict-mcp-config', '--setting-sources', '', '--disable-slash-commands', '--no-session-persistence',
    ], {
      cwd: emptyFolder,
      stdio: ['pipe', 'pipe', 'ignore'],
      env: {
        HOME: os.homedir(), USER: os.userInfo().username, PATH: '/usr/bin:/bin:/usr/sbin:/sbin', LANG: 'en_US.UTF-8',
        CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_AUTOUPDATER: '1',
      } as unknown as NodeJS.ProcessEnv,
    })
    const timer = setTimeout(() => child.kill('SIGKILL'), CALL_TIMEOUT_MS)
    let output = ''
    child.stdout.setEncoding('utf8').on('data', (part: string) => { output += part })
    child.stdin.on('error', () => {})
    child.on('error', (error) => { clearTimeout(timer); reject(error) })
    child.on('close', (code, signal) => {
      clearTimeout(timer)
      try {
        if (signal) throw new Error('cli_timeout')
        const result = JSON.parse(output) as { is_error?: boolean; subtype?: string; api_error_status?: number | null; result?: string; structured_output?: unknown }
        if (code !== 0 || result.is_error) throw new Error(`cli_${result.api_error_status ?? result.subtype ?? code}`)
        const answer = result.structured_output === undefined ? result.result : JSON.stringify(result.structured_output)
        if (!answer) throw new Error('cli_empty')
        resolve(answer)
      } catch (error) {
        reject(error instanceof SyntaxError ? new Error(`cli_exit_${code}`) : error)
      }
    })
    child.stdin.end(job.input)
  })
}

let busy = 0
let fails = 0
let restUntil = 0
let stopping = false

async function answer(job: Job) {
  const started = Date.now()
  try {
    const text = await write(job)
    fails = 0
    await prisma.llmCliJob.updateMany({ where: { id: job.id }, data: { state: 'done', answer: text } })
    log('written', { ms: Date.now() - started })
  } catch (error) {
    fails += 1
    log('failed', { ms: Date.now() - started, reason: error instanceof Error ? error.message.slice(0, 60) : 'unknown' })
    await prisma.llmCliJob.updateMany({ where: { id: job.id }, data: { state: 'failed' } }).catch(() => {})
    if (fails >= FAILS_BEFORE_REST) {
      fails = 0
      restUntil = Date.now() + REST_MS
      log('resting')
      await markCliWriter(null).catch(() => {})
    }
  } finally {
    busy -= 1
  }
}

for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => { stopping = true })

const born = Date.now()
let beatAt = 0
log('started', { model: MODEL })
while (!stopping && Date.now() - born < LIFETIME_MS) {
  try {
    if (Date.now() < restUntil) {
      await sleep(POLL_MS)
      continue
    }
    if (Date.now() - beatAt >= CLI_BEAT_MS) {
      await markCliWriter(new Date())
      await prisma.llmCliJob.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - CLI_STALE_MS) } } })
      beatAt = Date.now()
    }
    if (busy < LANES) {
      const jobs = await prisma.$queryRaw<Job[]>`
        UPDATE app.app_llm_cli_jobs SET state = 'writing'
        WHERE id IN (
          SELECT id FROM app.app_llm_cli_jobs WHERE state = 'waiting' ORDER BY created_at LIMIT ${LANES - busy} FOR UPDATE SKIP LOCKED
        )
        RETURNING id, instructions, input, schema, effort`
      busy += jobs.length
      for (const job of jobs) void answer(job)
    }
    await sleep(POLL_MS)
  } catch (error) {
    log('database', { reason: error instanceof Error ? error.name : 'unknown' })
    await sleep(5_000)
  }
}
await markCliWriter(null).catch(() => {})
while (busy > 0) await sleep(200)
await prisma.$disconnect()
log('stopped')
process.exit(0)
