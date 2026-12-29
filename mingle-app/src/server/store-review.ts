import { prisma } from '@/lib/prisma'

/**
 * When to ask for a store rating (owner 2026-12-08: App Store search ranking
 * leans on ratings). Since 2026-12-29 it is the first reply, not a launch some
 * days later: the member leaves a one-to-one room where the other person
 * answered them, and was not asked in the last 90 days. The store decides
 * whether its sheet actually shows (iOS: at most 3 times a year). No reward
 * for a rating: both stores forbid it.
 */
export const STORE_REVIEW_EVENT = 'store_review_prompted'
export const STORE_REVIEW_REPEAT_MS = 90 * 24 * 60 * 60 * 1000

/** `asked`: already asked in the last 90 days, so no other room needs a look. */
export async function storeReviewState(userId: string, conversationId: string, now = new Date()): Promise<{ due: boolean; asked: boolean }> {
  const asked = await prisma.appEventLog.findFirst({
    where: { userId, eventType: STORE_REVIEW_EVENT, createdAt: { gt: new Date(now.getTime() - STORE_REVIEW_REPEAT_MS) } },
    select: { id: true },
  })
  if (asked) return { due: false, asked: true }

  // Only this one room is read, through its (session_key, created_at) index.
  // An automatic greeting is no message of the member's and no reply either.
  const rows = await prisma.$queryRaw<{ replied: boolean }[]>`
    SELECT EXISTS (
      SELECT 1
      FROM app.app_conversation_channels AS channel
      JOIN app.app_conversation_channel_members AS mine
        ON mine.channel_id = channel.id AND mine.user_id = ${userId} AND mine.left_at IS NULL
      CROSS JOIN LATERAL (
        SELECT m.created_at FROM app.app_messages AS m
        WHERE m.session_key = channel.session_key AND m.user_id = ${userId}
          AND m.is_deleted IS NOT TRUE
          AND (m.client_message_id IS NULL OR m.client_message_id NOT LIKE 'mingle-welcome-%')
        ORDER BY m.created_at LIMIT 1
      ) AS first_sent
      CROSS JOIN LATERAL (
        SELECT 1 FROM app.app_messages AS r
        JOIN app.app_users AS author ON author.id = r.user_id AND author.is_official = false
        WHERE r.session_key = channel.session_key AND r.user_id <> ${userId}
          AND r.created_at > first_sent.created_at
          AND r.is_deleted IS NOT TRUE
          AND (r.client_message_id IS NULL OR r.client_message_id NOT LIKE 'mingle-welcome-%')
        LIMIT 1
      ) AS reply
      WHERE channel.id = ${conversationId}
        AND channel.is_public = false AND channel.is_duo_call = false
        AND (
          SELECT count(*) FROM app.app_conversation_channel_members AS member
          WHERE member.channel_id = channel.id AND member.left_at IS NULL
        ) = 2
    ) AS replied`
  return { due: rows[0]?.replied === true, asked: false }
}

export async function recordStoreReviewPrompt(userId: string, platform: string | null): Promise<void> {
  await prisma.appEventLog.create({ data: { userId, eventType: STORE_REVIEW_EVENT, platform } })
}
