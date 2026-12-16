import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { readMessageFinalTranslations } from '@/server/conversation-message-push'
import { sqlUtcTimestamp } from '@/server/operator-posts/sql'
import { sendPushNotificationForReplyReminder } from '@/server/push-notifications'

/**
 * One more push for a message a member has not opened (owner, 2026-12-16: new
 * members' conversation success 80 %). Members with a push token answered
 * 27 of 65 first messages; many of the rest never came back to see them.
 *
 * - Between two real members only, in a one-to-one room. An operator account's
 *   message is never chased.
 * - The room's latest message, unread for 3-20 hours. One that was opened is
 *   left alone: not answering is a choice.
 * - 9:00-21:59 where the recipient is.
 * - Once per message, and one a day per recipient. The claim is an
 *   `app_event_logs` row (unique per message and event type), written before
 *   the push, so a crash loses a reminder instead of sending it twice.
 */
export const REPLY_REMINDER_EVENT_TYPE = 'reply_reminder_sent'
export const REPLY_REMINDER_MIN_MS = 3 * 60 * 60_000
export const REPLY_REMINDER_MAX_MS = 20 * 60 * 60_000
export const REPLY_REMINDER_MAX_PER_RUN = 20
const DAY_MS = 24 * 60 * 60_000
const FIRST_HOUR = 9
const LAST_HOUR = 21
const DEFAULT_TIMEZONE = 'Asia/Seoul'

export type ReplyReminderCandidate = {
  messageId: string
  sessionKey: string
  senderUserId: string
  recipientUserId: string
  timezone: string | null
}

/** Whether a push is welcome now where the recipient is (unknown time zone: Seoul). */
export function isReminderHour(timezone: string | null, now: Date): boolean {
  const hourIn = (timeZone: string) => Number(new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(now))
  let hour: number
  try {
    hour = hourIn(timezone?.trim() || DEFAULT_TIMEZONE)
  } catch {
    hour = hourIn(DEFAULT_TIMEZONE)
  }
  return hour >= FIRST_HOUR && hour <= LAST_HOUR
}

export function pickReminders(candidates: ReplyReminderCandidate[], now: Date, limit: number = REPLY_REMINDER_MAX_PER_RUN): ReplyReminderCandidate[] {
  const seen = new Set<string>()
  const picked: ReplyReminderCandidate[] = []
  for (const candidate of candidates) {
    if (picked.length >= limit) break
    if (seen.has(candidate.recipientUserId) || !isReminderHour(candidate.timezone, now)) continue
    seen.add(candidate.recipientUserId)
    picked.push(candidate)
  }
  return picked
}

export function buildReminderCandidatesSql(now: Date): Prisma.Sql {
  const newest = new Date(now.getTime() - REPLY_REMINDER_MIN_MS)
  const oldest = new Date(now.getTime() - REPLY_REMINDER_MAX_MS)
  const dayAgo = new Date(now.getTime() - DAY_MS)
  return Prisma.sql`
    SELECT
      latest.id AS "messageId",
      channel.session_key AS "sessionKey",
      sender.id AS "senderUserId",
      recipient.id AS "recipientUserId",
      recipient.timezone AS "timezone"
    FROM app.app_users AS recipient
    JOIN app.app_conversation_channel_members AS mine ON mine.user_id = recipient.id AND mine.left_at IS NULL
    JOIN app.app_conversation_channels AS channel
      ON channel.id = mine.channel_id AND (channel.is_deleted = false OR channel.is_deleted IS NULL)
      AND channel.is_duo_call = false
    JOIN app.app_conversation_channel_members AS theirs
      ON theirs.channel_id = channel.id AND theirs.user_id <> recipient.id AND theirs.left_at IS NULL
    JOIN app.app_users AS sender
      ON sender.id = theirs.user_id AND sender.is_operator = false AND sender.is_official = false
      AND sender.is_deleted = false AND sender.is_active = true
      AND sender.moderation_hidden_at IS NULL AND sender.moderation_restricted_at IS NULL
    JOIN LATERAL (
      SELECT message.id, message.user_id, message.created_at
      FROM app.app_messages AS message
      WHERE message.session_key = channel.session_key
        AND (message.is_deleted = false OR message.is_deleted IS NULL)
      ORDER BY message.created_at DESC
      LIMIT 1
    ) AS latest ON latest.user_id = sender.id
    WHERE recipient.is_operator = false
      AND recipient.is_official = false
      AND recipient.is_deleted = false
      AND recipient.is_active = true
      AND EXISTS (SELECT 1 FROM app.app_user_push_tokens AS token WHERE token.user_id = recipient.id)
      AND (
        SELECT COUNT(*) FROM app.app_conversation_channel_members AS other
        WHERE other.channel_id = channel.id AND other.left_at IS NULL
      ) = 2
      AND latest.created_at <= ${sqlUtcTimestamp(newest)}
      AND latest.created_at > ${sqlUtcTimestamp(oldest)}
      AND (mine.last_read_at IS NULL OR mine.last_read_at < latest.created_at)
      AND NOT EXISTS (
        SELECT 1 FROM app.app_user_blocks AS block
        WHERE (block.blocker_id = recipient.id AND block.blocked_id = sender.id)
           OR (block.blocker_id = sender.id AND block.blocked_id = recipient.id)
      )
      AND NOT EXISTS (
        SELECT 1 FROM app.app_event_logs AS reminded
        WHERE reminded.user_id = recipient.id
          AND reminded.event_type = ${REPLY_REMINDER_EVENT_TYPE}
          AND (reminded.created_at > ${sqlUtcTimestamp(dayAgo)} OR reminded.message_id = latest.id)
      )
    ORDER BY latest.created_at ASC
    LIMIT 200
  `
}

/** False when this message was already claimed. */
async function claimReminder(candidate: ReplyReminderCandidate): Promise<boolean> {
  const created = await prisma.appEventLog.createMany({
    data: [{
      userId: candidate.recipientUserId,
      messageId: candidate.messageId,
      sessionKey: candidate.sessionKey,
      eventType: REPLY_REMINDER_EVENT_TYPE,
    }],
    skipDuplicates: true,
  })
  return created.count > 0
}

export type ReplyReminderSummary = { candidates: number; sent: number; failed: number }

export async function runReplyReminders({ now = new Date() }: { now?: Date } = {}): Promise<ReplyReminderSummary> {
  const candidates = pickReminders(await prisma.$queryRaw<ReplyReminderCandidate[]>(buildReminderCandidatesSql(now)), now)
  const summary: ReplyReminderSummary = { candidates: candidates.length, sent: 0, failed: 0 }
  for (const candidate of candidates) {
    try {
      const [source, translations] = await Promise.all([
        prisma.appMessageContent.findFirst({
          where: { messageId: candidate.messageId, contentType: 'SOURCE', OR: [{ isDeleted: false }, { isDeleted: null }] },
          select: { text: true, language: true },
        }),
        readMessageFinalTranslations(candidate.messageId),
      ])
      if (!source?.text.trim() || !(await claimReminder(candidate))) continue
      await sendPushNotificationForReplyReminder({
        messageId: candidate.messageId,
        sessionKey: candidate.sessionKey,
        sourceText: source.text,
        sourceLanguage: source.language,
        translations,
        senderUserId: candidate.senderUserId,
        memberUserIds: [candidate.recipientUserId],
      })
      summary.sent += 1
    } catch (error) {
      summary.failed += 1
      console.error('[reply-reminder] send_failed', { error: error instanceof Error ? error.name : 'unknown' })
    }
  }
  return summary
}
