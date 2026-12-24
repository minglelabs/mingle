#!/usr/bin/env node
/**
 * The whole service is slow while the database has little to do: is the
 * server's machine losing packets on the way out?
 *
 *   node scripts/qa-server-network.mjs        (from mingle-app; Railway CLI signed in and linked)
 *
 * Opens 40 connections each to the database and to three large sites from
 * inside the running production container, sends nothing on them, and prints
 * how long they took. A healthy machine takes a few milliseconds every time. A
 * lost packet is sent again after about a second, so connections of a second
 * or more, to every site, mean the machine: `railway redeploy` starts the same
 * version on another one.
 *
 * On 2026-12-24 6 of 40 to the database and 9 of 40 to AWS took over 0.9 s,
 * and every member's requests 1.3 s instead of 0.25.
 */
import { spawnSync } from 'node:child_process'

const SLOW_MS = 900

/** Runs inside the container. */
async function measure(slowMs) {
  const net = process.getBuiltinModule('node:net')
  const dns = process.getBuiltinModule('node:dns').promises
  const database = new URL(process.env.DATABASE_URL)
  const connect = (host, port) => new Promise((resolve) => {
    const from = performance.now()
    const socket = net.connect({ host, port })
    const end = (failed) => { socket.destroy(); resolve(failed ? null : performance.now() - from) }
    socket.setTimeout(4000, () => end(true))
    socket.on('connect', () => end(false))
    socket.on('error', () => end(true))
  })
  const targets = {
    database: [database.hostname, Number(database.port || 5432)],
    cloudflare: ['1.1.1.1', 443],
    google: ['www.google.com', 443],
    aws: ['s3.ap-southeast-1.amazonaws.com', 443],
  }
  const result = {}
  await Promise.all(Object.entries(targets).map(async ([name, [host, port]]) => {
    const address = net.isIP(host) ? host : (await dns.lookup(host)).address
    const took = []
    for (let n = 0; n < 40; n += 1) {
      took.push(await connect(address, port))
      await new Promise((resolve) => setTimeout(resolve, 60))
    }
    const done = took.filter((ms) => ms !== null).sort((a, b) => a - b)
    result[name] = {
      'p50 ms': Math.round(done[done.length >> 1] * 10) / 10,
      'max ms': Math.round(done[done.length - 1]),
      slow: done.filter((ms) => ms > slowMs).length,
      failed: took.length - done.length,
    }
  }))
  console.log(`RESULT ${JSON.stringify(result)}`)
}

const code = Buffer.from(`(${measure})(${SLOW_MS}).catch((error) => console.log('RESULT ' + JSON.stringify({ error: { message: error.message } })))`).toString('base64')
const run = spawnSync('railway', ['ssh', `node -e "eval(Buffer.from('${code}','base64').toString())"`], { encoding: 'utf8', timeout: 120_000 })
const line = `${run.stdout ?? ''}${run.stderr ?? ''}`.match(/RESULT (\{.*\})/)?.[1]
if (!line) {
  console.error('No answer from the container. Is the Railway CLI signed in and linked to the service?')
  process.exit(2)
}
const result = JSON.parse(line)
console.table(result)
const bad = Object.values(result).filter((target) => target.slow + target.failed > 1).length
console.log(bad > 1 ? 'The machine is losing packets.' : 'The machine is fine.')
process.exit(bad > 1 ? 1 : 0)
