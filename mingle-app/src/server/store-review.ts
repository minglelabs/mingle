import { prisma } from '@/lib/prisma'

/**
 * When to ask for a store rating (owner 2026-12-08: App Store search ranking
 * leans on ratings; the app had 5 in all). Only someone who has really used it:
 * an account at least 2 days old that sent 10+ messages and got a reply from
 * someone, and was not asked in the last 90 days. The store decides whether its
 * sheet actually shows (iOS: at most 3 times a year).
 */
export const STORE_REVIEW_EVENT = 'store_review_prompted'
export const STORE_REVIEW_MIN_ACCOUNT_AGE_MS = 2 * 24 * 60 * 60 * 1000
export const STORE_REVIEW_MIN_SENT = 10
export const STORE_REVIEW_REPEAT_MS = 90 * 24 * 60 * 60 * 1000

export async function isStoreReviewDue(userId: string, now = new Date()): Promise<boolean> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { createdAt: true } })
  if (!user || now.getTime() - user.createdAt.getTime() < STORE_REVIEW_MIN_ACCOUNT_AGE_MS) return false

  const asked = await prisma.appEventLog.findFirst({
    where: { userId, eventType: STORE_REVIEW_EVENT, createdAt: { gt: new Date(now.getTime() - STORE_REVIEW_REPEAT_MS) } },
    select: { id: true },
  })
  if (asked) return false

  // One look per room (LATERAL … LIMIT 1): as `session_key IN (…)` the planner
  // read all of app_messages, 6 s each time a member opened the app.
  const rows = await prisma.$queryRaw<{ sent: bigint; replied: boolean }[]>`
    SELECT
      (SELECT count(*) FROM (SELECT 1 FROM app.app_messages WHERE user_id = ${userId} LIMIT ${STORE_REVIEW_MIN_SENT}) s) AS sent,
      EXISTS (
        SELECT 1
        FROM (
          SELECT DISTINCT recent.session_key FROM (
            SELECT session_key FROM app.app_messages
            WHERE user_id = ${userId} AND session_key IS NOT NULL
            ORDER BY created_at DESC LIMIT 50
          ) recent
        ) room
        CROSS JOIN LATERAL (
          SELECT 1 FROM app.app_messages o
          WHERE o.session_key = room.session_key AND o.user_id IS NOT NULL AND o.user_id <> ${userId}
          LIMIT 1
        ) reply
      ) AS replied`
  const row = rows[0]
  return Boolean(row && Number(row.sent) >= STORE_REVIEW_MIN_SENT && row.replied)
}

export async function recordStoreReviewPrompt(userId: string, platform: string | null): Promise<void> {
  await prisma.appEventLog.create({ data: { userId, eventType: STORE_REVIEW_EVENT, platform } })
}
