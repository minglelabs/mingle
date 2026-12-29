import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { GenerateJsonRequest } from './generate-json'

/**
 * Text written by a Claude Code session instead of an API call (owner,
 * 2026-12-29). Only `scripts/operator-writer.mts` sets the folder, on a staff
 * Mac: each request becomes `<id>.job.json` there and the answer is read from
 * `<id>.answer.json`. The server never sets it.
 */
export const HANDOFF_DIR_ENV = 'LLM_JSON_HANDOFF_DIR'
/** A session that stopped answering must not hold the run open. */
export const HANDOFF_TIMEOUT_MS = 20 * 60_000
const POLL_MS = 500

export type HandoffJob = { id: string; instructions: string; schema: unknown; input: unknown }

export function handoffDir(env: NodeJS.ProcessEnv = process.env): string | null {
  return env[HANDOFF_DIR_ENV]?.trim() || null
}

/** Puts the request in the folder and waits for its answer; null when none came in time. */
export async function requestHandoff(
  dir: string,
  request: Pick<GenerateJsonRequest<unknown>, 'instructions' | 'input' | 'responseSchema'>,
  options: { timeoutMs?: number; pollMs?: number } = {},
): Promise<string | null> {
  const id = randomUUID().slice(0, 8)
  const job: HandoffJob = { id, instructions: request.instructions.trim(), schema: request.responseSchema, input: request.input ?? null }
  const file = path.join(dir, `${id}.job.json`)
  // Renamed into place, so a half-written job is never read.
  writeFileSync(`${file}.tmp`, JSON.stringify(job))
  renameSync(`${file}.tmp`, file)
  const answer = path.join(dir, `${id}.answer.json`)
  const deadline = Date.now() + (options.timeoutMs ?? HANDOFF_TIMEOUT_MS)
  while (Date.now() < deadline) {
    if (existsSync(answer)) return readFileSync(answer, 'utf8')
    await new Promise((resolve) => setTimeout(resolve, options.pollMs ?? POLL_MS))
  }
  return null
}
