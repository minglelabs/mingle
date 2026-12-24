import { prisma } from '@/lib/prisma'

/** A member's "last seen" is written at most this often; "online" is the last five minutes (server/people-discovery). */
export const USER_SEEN_WRITE_INTERVAL_MS = 60_000
const MAX_REMEMBERED = 10_000

const writtenAt = new Map<string, number>()

/**
 * Notes that this member is using the app now. Called for every signed-in
 * request (lib/auth-options, `session`): only a few of them (a message, the
 * event log, the preferences) used to move `last_seen_at`, so someone reading
 * the feed or profiles went offline five minutes after signing up (owner,
 * 2026-12-24). Never waits and never throws.
 */
export function noteUserSeen(userId: string, now: number = Date.now()): void {
  const last = writtenAt.get(userId)
  if (last !== undefined && now - last < USER_SEEN_WRITE_INTERVAL_MS) return
  if (writtenAt.size >= MAX_REMEMBERED) writtenAt.clear()
  writtenAt.set(userId, now)
  void write(userId, new Date(now))
}

async function write(userId: string, now: Date): Promise<void> {
  try {
    // Raw, so that being seen does not count as a change of the profile (`updated_at`).
    await prisma.$executeRaw`
      UPDATE app.app_users SET last_seen_at = (${now.toISOString()}::timestamptz AT TIME ZONE 'UTC')
      WHERE id = ${userId} AND is_active AND NOT is_deleted
        AND last_seen_at < (${now.toISOString()}::timestamptz AT TIME ZONE 'UTC')
    `
  } catch (error) {
    console.warn('[user-presence] write_failed', error instanceof Error ? error.name : 'unknown')
  }
}

export function resetUserSeenForTests(): void {
  writtenAt.clear()
}
