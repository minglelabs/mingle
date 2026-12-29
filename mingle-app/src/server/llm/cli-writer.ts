import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'

/**
 * Chat replies of operator accounts and Hamzzi are written by the Claude CLI
 * (Opus 5.6) on the staff Mac, one call the moment each is due (owner,
 * 2026-12-29: "트리거 될때마다 cli로 해줘"). The server puts the request in
 * `app_llm_cli_jobs` and waits; `scripts/claude-cli-writer.mts` on the Mac
 * takes it, runs `claude -p` and writes the answer back.
 *
 * While the Mac is off or asleep a reply waits until it is back (owner,
 * 2026-12-29: "맥이 꺼지거나 잠들면 대답을 켜질때까지 늦게 하는거로 하자"). Only when it
 * has been gone for `CLI_GONE_MS`, or this one reply cannot be had from the
 * CLI, does the API write it (Claude Haiku 5.5): `planCliReply`.
 * A row holds members' words and is deleted as soon as it is answered or given up.
 */
export const CLI_WRITER_KEY = 'claude_cli_writer'
/** The Mac says it is there this often … */
export const CLI_BEAT_MS = 15_000
/** … and counts as gone this long after its last word. */
export const CLI_ALIVE_MS = 45_000
/** Gone this long, the API answers; also the longest one reply waits past its time. */
export const CLI_GONE_MS = 2 * 60 * 60_000
/** A reply this long past its time is not just being tried again: replies have stopped, and staff are told (./late-replies.ts). */
export const CLI_LATE_MS = 15 * 60_000
/** The CLI had this many goes at one reply and never wrote a usable one. */
export const CLI_MAX_MISSES = 3
/** A request nobody took by now will not be taken. */
export const CLI_CLAIM_WAIT_MS = 8_000
export const CLI_ANSWER_WAIT_MS = 45_000
/** Rows left by a server that stopped while waiting. */
export const CLI_STALE_MS = 5 * 60_000
const POLL_MS = 500

export type CliTextRequest = { instructions: string; input: unknown; schema: unknown; effort: string }

/** `away`: off, asleep or resting after failures, for less than `CLI_GONE_MS`. `gone`: longer, or never there. */
export type CliWriterState = 'alive' | 'away' | 'gone'

/** `heardAt`: when the Mac last said anything, also its goodbye. */
export async function readCliWriter(now: Date = new Date()): Promise<{ state: CliWriterState; heardAt: Date | null }> {
  const row = await prisma.adminSetting.findUnique({ where: { key: CLI_WRITER_KEY }, select: { value: true, updatedAt: true } })
  if (!row) return { state: 'gone', heardAt: null }
  const seen = (row.value as { seenAt?: unknown } | null)?.seenAt
  const age = typeof seen === 'string' ? now.getTime() - Date.parse(seen) : NaN
  // The two clocks may differ a little.
  if (age > -CLI_ALIVE_MS && age < CLI_ALIVE_MS) return { state: 'alive', heardAt: row.updatedAt }
  return { state: now.getTime() - row.updatedAt.getTime() < CLI_GONE_MS ? 'away' : 'gone', heardAt: row.updatedAt }
}

export async function cliWriterState(now: Date = new Date()): Promise<CliWriterState> {
  return (await readCliWriter(now)).state
}

const MISSES_KEY = Symbol.for('mingle.claudeCli.misses.v1')
const MAX_TRACKED_MISSES = 2_000

/** reply key -> times the CLI took it and wrote nothing usable (process-local). */
function missesByReply(): Map<string, number> {
  const holder = globalThis as typeof globalThis & { [MISSES_KEY]?: Map<string, number> }
  holder[MISSES_KEY] ??= new Map()
  return holder[MISSES_KEY]
}

/** Who writes this reply now: the CLI, the API, or nobody yet. `waitedMs`: how long past its time it is. Never throws. */
export async function planCliReply(key: string, waitedMs: number, now: Date = new Date()): Promise<'cli' | 'api' | 'later'> {
  try {
    const misses = missesByReply().get(key) ?? 0
    const late = waitedMs >= CLI_GONE_MS
    if (misses >= CLI_MAX_MISSES || (misses > 0 && late)) return 'api'
    const state = await cliWriterState(now)
    if (state === 'alive') return 'cli'
    return state === 'gone' || late ? 'api' : 'later'
  } catch {
    return 'later'
  }
}

/** The CLI wrote nothing this time; the reply is tried again on a later run. */
export class CliReplyMissed extends Error {
  readonly code = 'cli_missed'

  constructor(readonly reason: string) {
    super('cli_missed')
    this.name = 'CliReplyMissed'
  }
}

/** Counts a miss, unless the Mac simply was not there to take it. */
export function noteCliMiss(key: string, error: CliReplyMissed): void {
  if (error.reason === 'not_there') return
  const map = missesByReply()
  const misses = (map.get(key) ?? 0) + 1
  map.delete(key)
  map.set(key, misses)
  while (map.size > MAX_TRACKED_MISSES) map.delete(map.keys().next().value as string)
}

export function __resetCliMissesForTests(): void {
  missesByReply().clear()
}

/** Called by the Mac; `seenAt: null` says at once that it stopped. */
export async function markCliWriter(seenAt: Date | null): Promise<void> {
  const value = { seenAt: seenAt?.toISOString() ?? null } as Prisma.InputJsonValue
  await prisma.adminSetting.upsert({ where: { key: CLI_WRITER_KEY }, create: { key: CLI_WRITER_KEY, value }, update: { value } })
}

/** The answer's JSON text. Throws `CliReplyMissed` when the CLI did not write one. */
export async function requestCliText(
  request: CliTextRequest,
  options: { pollMs?: number; claimWaitMs?: number; answerWaitMs?: number } = {},
): Promise<string> {
  let id: string | null = null
  let reason = 'timeout'
  try {
    if ((await cliWriterState()) !== 'alive') throw new CliReplyMissed('not_there')
    const started = Date.now()
    id = (await prisma.llmCliJob.create({
      data: {
        instructions: request.instructions,
        input: JSON.stringify(request.input ?? null),
        schema: JSON.stringify(request.schema),
        effort: request.effort,
      },
      select: { id: true },
    })).id
    while (Date.now() - started < (options.answerWaitMs ?? CLI_ANSWER_WAIT_MS)) {
      await new Promise((resolve) => setTimeout(resolve, options.pollMs ?? POLL_MS))
      const job = await prisma.llmCliJob.findUnique({ where: { id }, select: { state: true, answer: true } })
      if (job?.state === 'done' && job.answer) return job.answer
      if (!job || job.state === 'done' || job.state === 'failed') {
        reason = 'failed'
        break
      }
      if (job.state === 'waiting' && Date.now() - started >= (options.claimWaitMs ?? CLI_CLAIM_WAIT_MS)) {
        reason = 'not_there'
        break
      }
    }
  } catch (error) {
    reason = error instanceof CliReplyMissed ? error.reason : error instanceof Error ? error.name : 'unknown'
  } finally {
    if (id) await prisma.llmCliJob.deleteMany({ where: { id } }).catch(() => {})
  }
  console.warn('[claude-cli] missed', { reason })
  throw new CliReplyMissed(reason)
}
