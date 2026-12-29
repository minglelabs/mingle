#!/usr/bin/env node
/**
 * Operator comments, replies and posts written by a Claude Code session
 * (owner, 2026-12-29). From mingle-app, with the Railway CLI signed in:
 *
 *   node scripts/operator-writer.mjs start   finds what is due and prints the texts to write
 *   node scripts/operator-writer.mjs answer  reads {"<id>": <answer JSON>, …} on stdin, then prints what is next
 *   node scripts/operator-writer.mjs next    waits again (after AGAIN)
 *
 * Output ends with one of: WRITE (texts to write follow above it), AGAIN (still
 * working, run `next`), DONE <result>, FAILED <reason>.
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const DIR = process.env.OPERATOR_WRITER_DIR || path.join(os.tmpdir(), 'hashchat-operator-writer')
/** One tool call may last ten minutes at most. */
const WAIT_MS = 8 * 60_000
/** Texts of one run come in together: wait until no new one has come for this long. */
const SETTLE_MS = 4_000
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const file = (name) => path.join(DIR, name)

const alive = () => {
  try {
    process.kill(Number(readFileSync(file('pid'), 'utf8')), 0)
    return true
  } catch {
    return false
  }
}

/** Jobs without an answer. */
export function waitingJobs(dir = DIR) {
  const names = readdirSync(dir)
  return names
    .filter((name) => name.endsWith('.job.json') && !names.includes(name.replace('.job.json', '.answer.json')))
    .sort()
    .map((name) => JSON.parse(readFileSync(path.join(dir, name), 'utf8')))
}

/** The same instructions are printed once, with the jobs they are for under them. */
export function describeJobs(jobs) {
  const groups = new Map()
  for (const job of jobs) {
    const key = JSON.stringify([job.instructions, job.schema])
    groups.set(key, [...(groups.get(key) ?? []), job])
  }
  return [...groups.values()].map((group) => [
    '=== INSTRUCTIONS',
    group[0].instructions,
    `Answer schema: ${JSON.stringify(group[0].schema)}`,
    ...group.map((job) => `--- id ${job.id}\n${JSON.stringify(job.input)}`),
  ].join('\n')).join('\n\n')
}

async function next() {
  const stop = Date.now() + WAIT_MS
  let count = 0
  let since = Date.now()
  while (Date.now() < stop) {
    if (existsSync(file('result.json'))) {
      const result = readFileSync(file('result.json'), 'utf8')
      while (alive() && Date.now() < stop) await sleep(300)
      // The texts of the run are members' and operators' words: nothing is kept.
      rmSync(DIR, { recursive: true, force: true })
      console.log(`${JSON.parse(result).ok ? 'DONE' : 'FAILED'} ${result}`)
      return
    }
    const jobs = waitingJobs()
    if (jobs.length !== count) {
      count = jobs.length
      since = Date.now()
    }
    if (count > 0 && Date.now() - since >= SETTLE_MS) {
      console.log(describeJobs(jobs))
      console.log(`\nWRITE ${count}`)
      return
    }
    if (!alive()) {
      const log = existsSync(file('run.log')) ? readFileSync(file('run.log'), 'utf8').trim().split('\n').slice(-5).join('\n') : ''
      console.log(`FAILED the run stopped early\n${log}`)
      return
    }
    await sleep(500)
  }
  console.log('AGAIN')
}

async function start() {
  if (existsSync(file('pid')) && alive()) return console.log('FAILED another run is still going')
  rmSync(DIR, { recursive: true, force: true })
  mkdirSync(DIR, { recursive: true, mode: 0o700 })
  const log = openSync(file('run.log'), 'a')
  const child = spawn('railway', ['run', '--', 'npx', 'tsx', 'scripts/operator-writer.mts'], {
    detached: true, stdio: ['ignore', log, log], env: { ...process.env, LLM_JSON_HANDOFF_DIR: DIR },
  })
  child.on('error', () => {})
  writeFileSync(file('pid'), String(child.pid ?? 0))
  child.unref()
  await next()
}

async function answer() {
  const answers = JSON.parse(readFileSync(0, 'utf8'))
  const waiting = new Set(waitingJobs().map((job) => job.id))
  for (const [id, value] of Object.entries(answers)) {
    if (!waiting.has(id)) {
      console.log(`no text is waiting for id ${id}`)
      continue
    }
    writeFileSync(file(`${id}.tmp`), JSON.stringify(value))
    renameSync(file(`${id}.tmp`), file(`${id}.answer.json`))
  }
  await next()
}

const commands = { start, next, answer }
if (process.argv[1]?.endsWith('operator-writer.mjs')) {
  const command = commands[process.argv[2]]
  if (!command) throw new Error('usage: operator-writer.mjs start | answer | next')
  if (process.argv[2] !== 'start' && !existsSync(DIR)) console.log('FAILED no run is going')
  else await command()
}
