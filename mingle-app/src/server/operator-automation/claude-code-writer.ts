import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'

/**
 * Operator comments, replies under posts and new posts are written by a
 * scheduled Claude Code task on the staff Mac (owner, 2026-12-29), every two
 * hours in the daytime. This server only steps in for what that task left:
 * while the task ran lately, a comment waits `COMMENT_GRACE_MS` past its time
 * before the server writes it (Claude Haiku 5.5), and the daily posts are left
 * to the task. When the Mac sleeps or the task stops, the mark goes stale and
 * the server writes everything on time again.
 *
 * Chat replies and Hamzzi are not part of this: someone waits for them, so
 * each goes to the Claude CLI the moment it is due (src/server/llm/cli-writer.ts).
 */
export const CLAUDE_CODE_WRITER_KEY = 'operator_claude_code_writer'
/** One run every two hours, plus the scheduler's delay and the run itself. */
export const COMMENT_GRACE_MS = 150 * 60_000
/** Posts go to staff review, so a night without a run is no reason to write them here. */
export const POSTS_GRACE_MS = 26 * 60 * 60_000

/** When the task last finished a run; null when it never did. */
export async function lastClaudeCodeRun(): Promise<Date | null> {
  const row = await prisma.adminSetting.findUnique({ where: { key: CLAUDE_CODE_WRITER_KEY }, select: { value: true } })
  const at = (row?.value as { lastRunAt?: unknown } | null)?.lastRunAt
  const date = typeof at === 'string' ? new Date(at) : null
  return date && Number.isFinite(date.getTime()) ? date : null
}

export async function markClaudeCodeRun(now: Date = new Date()): Promise<void> {
  const value = { lastRunAt: now.toISOString() } as Prisma.InputJsonValue
  await prisma.adminSetting.upsert({ where: { key: CLAUDE_CODE_WRITER_KEY }, create: { key: CLAUDE_CODE_WRITER_KEY, value }, update: { value } })
}

export function claudeCodeCovers(lastRun: Date | null, now: Date, windowMs: number): boolean {
  if (!lastRun) return false
  const age = now.getTime() - lastRun.getTime()
  return age >= 0 && age < windowMs
}
