import { prisma } from '@/lib/prisma'
import { kstDate } from '@/server/coins/attendance'
import { readCliWriter, type CliWriterState } from '@/server/llm/cli-writer'
import { sqlUtcTimestamp } from '@/server/operator-posts/sql'
import { lateAutoReplies } from './scheduler'
import { getAutoReplySettings, type AutoReplySettings } from './settings'

/** How the operator accounts' chat replies are doing, for staff to see at a glance (owner, 2026-12-30). */
export type AutoReplyStatus = {
  enabled: boolean
  /** The staff Mac that writes them (server/llm/cli-writer.ts). */
  writer: CliWriterState
  heardAt: Date | null
  /** Sent since midnight in Korea: by the Claude CLI, and by the API in its place. */
  today: { cli: number; api: number }
  lastReplyAt: Date | null
  /** Should have gone out 15 minutes ago; null right after a deploy, before the first look. */
  late: number | null
}

type SentRow = { cli: number; api: number; lastReplyAt: Date | null }

export async function loadAutoReplyStatus(options: { settings?: AutoReplySettings; now?: Date } = {}): Promise<AutoReplyStatus> {
  const now = options.now ?? new Date()
  const settings = options.settings ?? await getAutoReplySettings()
  const midnight = new Date(`${kstDate(now)}T00:00:00+09:00`)
  // Early in the day the last reply is yesterday's.
  const since = new Date(Math.min(midnight.getTime(), now.getTime() - 24 * 60 * 60_000))
  const [writer, [row]] = await Promise.all([
    readCliWriter(now),
    prisma.$queryRaw<SentRow[]>`
      SELECT
        COUNT(*) FILTER (WHERE created_at >= ${sqlUtcTimestamp(midnight)} AND metadata->>'model' = 'claude-cli')::int AS "cli",
        COUNT(*) FILTER (WHERE created_at >= ${sqlUtcTimestamp(midnight)} AND metadata->>'model' IS DISTINCT FROM 'claude-cli')::int AS "api",
        MAX(created_at) AS "lastReplyAt"
      FROM app.app_admin_audit_logs
      WHERE created_at >= ${sqlUtcTimestamp(since)} AND action IN ('inbox.auto_reply', 'inbox.follow_up')`,
  ])
  return {
    enabled: settings.enabled,
    writer: writer.state,
    heardAt: writer.heardAt,
    today: { cli: row?.cli ?? 0, api: row?.api ?? 0 },
    lastReplyAt: row?.lastReplyAt ?? null,
    late: lateAutoReplies(),
  }
}
