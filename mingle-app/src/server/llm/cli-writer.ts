import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'

/**
 * Chat replies of operator accounts and Hamzzi are written by the Claude CLI
 * (Opus 5.6) on the staff Mac, one call the moment each is due (owner,
 * 2026-12-29: "트리거 될때마다 cli로 해줘"). The server puts the request in
 * `app_llm_cli_jobs` and waits; `scripts/claude-cli-writer.mts` on the Mac
 * takes it, runs `claude -p` and writes the answer back.
 *
 * Someone is waiting for each of these, so the server never waits long: with
 * no sign of the Mac, or no answer in time, the caller's API model writes it.
 * A row holds members' words and is deleted as soon as it is answered or given up.
 */
export const CLI_WRITER_KEY = 'claude_cli_writer'
/** The Mac says it is there this often … */
export const CLI_BEAT_MS = 15_000
/** … and counts as gone this long after its last word. */
export const CLI_ALIVE_MS = 45_000
/** A request nobody took by now will not be taken. */
export const CLI_CLAIM_WAIT_MS = 8_000
export const CLI_ANSWER_WAIT_MS = 45_000
/** Rows left by a server that stopped while waiting. */
export const CLI_STALE_MS = 5 * 60_000
const POLL_MS = 500

export type CliTextRequest = { instructions: string; input: unknown; schema: unknown; effort: string }

export async function cliWriterAlive(now: Date = new Date()): Promise<boolean> {
  const row = await prisma.adminSetting.findUnique({ where: { key: CLI_WRITER_KEY }, select: { value: true } })
  const seen = (row?.value as { seenAt?: unknown } | null)?.seenAt
  const age = typeof seen === 'string' ? now.getTime() - Date.parse(seen) : NaN
  // The two clocks may differ a little.
  return age > -CLI_ALIVE_MS && age < CLI_ALIVE_MS
}

/** Called by the Mac; `seenAt: null` says at once that it stopped. */
export async function markCliWriter(seenAt: Date | null): Promise<void> {
  const value = { seenAt: seenAt?.toISOString() ?? null } as Prisma.InputJsonValue
  await prisma.adminSetting.upsert({ where: { key: CLI_WRITER_KEY }, create: { key: CLI_WRITER_KEY, value }, update: { value } })
}

/** The answer's JSON text, or null when the CLI did not write one. Never throws. */
export async function requestCliText(
  request: CliTextRequest,
  options: { pollMs?: number; claimWaitMs?: number; answerWaitMs?: number } = {},
): Promise<string | null> {
  let id: string | null = null
  let reason = 'timeout'
  try {
    if (!(await cliWriterAlive())) return null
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
        reason = 'not_taken'
        break
      }
    }
  } catch (error) {
    reason = error instanceof Error ? error.name : 'unknown'
  } finally {
    if (id) await prisma.llmCliJob.deleteMany({ where: { id } }).catch(() => {})
  }
  console.warn('[claude-cli] left_to_api', { reason })
  return null
}
