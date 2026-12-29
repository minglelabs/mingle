import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { writeAdminAudit } from '@/server/admin/audit'
import type { AdminContext } from '@/server/admin/guard'
import { sendOperatorMessage } from '@/server/operator-inbox/send'
import { sqlUtcTimestamp } from '@/server/operator-posts/sql'
import { CliReplyMissed, noteCliMiss, planCliReply } from '@/server/llm/cli-writer'
import { generateAutoReply, loadAutoReplyContext, resolveAutoReplyModel } from './generate'
import { getAutoReplySettings } from './settings'
import { operatorSleepState } from './sleep'

/**
 * A reason to come back the next day (owner, 2026-12-16: weekly retention 40 %
 * by the end of the month). When a new member's one-to-one room with an
 * operator account has gone quiet for about a day, the account writes first:
 * a late answer if the member's message was left unanswered, otherwise a
 * light question or a small update. It goes out as a normal operator message,
 * so it reaches the member as a push.
 *
 * - Only members who joined in the last 60 days and can get a push.
 * - Only rooms where both have written already (a real conversation).
 * - The room's latest message is 20-48 hours old, so it lands about when the
 *   member was around the day before.
 * - Never twice after the same quiet spell, one per member per day, and at
 *   most `FOLLOW_UP_MAX_PER_MEMBER` in 30 days.
 * - Only while the account is up and not about to go to bed (`./sleep.ts`).
 * - Off while auto-reply is off.
 */
/** Members up to this old (owner's goal of 2026-12-16: older members with a push kept 3 of 12 a week later). */
export const FOLLOW_UP_MEMBER_DAYS = 60
/** The cap counts follow-ups in this window. */
export const FOLLOW_UP_CAP_WINDOW_DAYS = 30
export const FOLLOW_UP_QUIET_MIN_MS = 20 * 60 * 60_000
export const FOLLOW_UP_QUIET_MAX_MS = 48 * 60 * 60_000
export const FOLLOW_UP_MAX_PER_MEMBER = 3
export const FOLLOW_UP_MAX_PER_RUN = 5
const DAY_MS = 24 * 60 * 60_000
/** clientRequestId prefix; the stored clientMessageId is `op-followup-…`. */
export const FOLLOW_UP_REQUEST_PREFIX = 'followup-'
const FOLLOW_UP_MESSAGE_PATTERN = 'op-followup-%'

const WORKER_CONTEXT: AdminContext = { sessionId: null, ip: null, userAgent: 'operator-follow-up' }

export type FollowUpCandidate = {
  conversationId: string
  sessionKey: string
  operatorUserId: string
  memberId: string
  latestMessageId: string
  latestAt: Date
  personaCountry?: string | null
  locationCountry?: string | null
}

/** The account is up and not about to go to bed: a good time to write first. */
export function isOperatorAround(candidate: Pick<FollowUpCandidate, 'operatorUserId' | 'personaCountry' | 'locationCountry'>, now: Date): boolean {
  return operatorSleepState({ userId: candidate.operatorUserId, personaCountry: candidate.personaCountry, locationCountry: candidate.locationCountry }, now).phase === 'awake'
}

/** The request id is tied to the quiet spell (the room's latest message), so it can go out once. */
export function followUpRequestId(latestMessageId: string): string {
  return `${FOLLOW_UP_REQUEST_PREFIX}${latestMessageId.replace(/[^A-Za-z0-9-]/g, '')}`.slice(0, 64)
}

/** One room per member, the most recently quiet first; keeps the order given otherwise. */
export function pickOnePerMember(candidates: FollowUpCandidate[], limit: number = FOLLOW_UP_MAX_PER_RUN): FollowUpCandidate[] {
  const seen = new Set<string>()
  const picked: FollowUpCandidate[] = []
  for (const candidate of candidates) {
    if (seen.has(candidate.memberId)) continue
    seen.add(candidate.memberId)
    picked.push(candidate)
    if (picked.length >= limit) break
  }
  return picked
}

export async function findFollowUpCandidates(now: Date): Promise<FollowUpCandidate[]> {
  const newest = new Date(now.getTime() - FOLLOW_UP_QUIET_MIN_MS)
  const oldest = new Date(now.getTime() - FOLLOW_UP_QUIET_MAX_MS)
  const joinedSince = new Date(now.getTime() - FOLLOW_UP_MEMBER_DAYS * DAY_MS)
  const dayAgo = new Date(now.getTime() - DAY_MS)
  const capSince = new Date(now.getTime() - FOLLOW_UP_CAP_WINDOW_DAYS * DAY_MS)
  return prisma.$queryRaw<FollowUpCandidate[]>(Prisma.sql`
    SELECT
      channel.id AS "conversationId",
      channel.session_key AS "sessionKey",
      op_member.user_id AS "operatorUserId",
      member.id AS "memberId",
      latest.id AS "latestMessageId",
      latest.created_at AS "latestAt",
      operator_user.location_country AS "locationCountry",
      (SELECT account.persona_country FROM app.app_operator_accounts AS account WHERE account.user_id = op_member.user_id) AS "personaCountry"
    FROM app.app_users AS member
    JOIN app.app_conversation_channel_members AS mine ON mine.user_id = member.id AND mine.left_at IS NULL
    JOIN app.app_conversation_channels AS channel
      ON channel.id = mine.channel_id AND (channel.is_deleted = false OR channel.is_deleted IS NULL)
    JOIN app.app_conversation_channel_members AS op_member
      ON op_member.channel_id = channel.id AND op_member.user_id <> member.id AND op_member.left_at IS NULL
    JOIN app.app_users AS operator_user
      ON operator_user.id = op_member.user_id AND operator_user.is_operator = true
      AND operator_user.is_deleted = false AND operator_user.is_active = true
    JOIN LATERAL (
      SELECT message.id, message.user_id, message.created_at, message.client_message_id
      FROM app.app_messages AS message
      WHERE message.session_key = channel.session_key
        AND (message.is_deleted = false OR message.is_deleted IS NULL)
      ORDER BY message.created_at DESC
      LIMIT 1
    ) AS latest ON true
    WHERE member.is_operator = false
      AND member.is_official = false
      AND member.is_deleted = false
      AND member.created_at > ${sqlUtcTimestamp(joinedSince)}
      AND EXISTS (SELECT 1 FROM app.app_user_push_tokens AS token WHERE token.user_id = member.id)
      AND EXISTS (
        SELECT 1 FROM app.app_operator_accounts AS account
        WHERE account.user_id = op_member.user_id AND account.persona_country IS NOT NULL
      )
      AND (
        SELECT COUNT(*) FROM app.app_conversation_channel_members AS other
        WHERE other.channel_id = channel.id AND other.left_at IS NULL
      ) = 2
      AND latest.created_at <= ${sqlUtcTimestamp(newest)}
      AND latest.created_at > ${sqlUtcTimestamp(oldest)}
      -- The quiet spell did not start with a follow-up already.
      AND (latest.client_message_id IS NULL OR latest.client_message_id NOT LIKE ${FOLLOW_UP_MESSAGE_PATTERN})
      -- Both have written in the room.
      AND EXISTS (SELECT 1 FROM app.app_messages AS m WHERE m.session_key = channel.session_key AND m.user_id = member.id)
      AND EXISTS (SELECT 1 FROM app.app_messages AS m WHERE m.session_key = channel.session_key AND m.user_id = op_member.user_id)
      -- One per member per day, and a few a month.
      AND NOT EXISTS (
        SELECT 1 FROM app.app_conversation_channel_members AS any_room
        JOIN app.app_conversation_channels AS room ON room.id = any_room.channel_id
        JOIN app.app_messages AS sent ON sent.session_key = room.session_key
        WHERE any_room.user_id = member.id
          AND sent.client_message_id LIKE ${FOLLOW_UP_MESSAGE_PATTERN}
          AND sent.created_at > ${sqlUtcTimestamp(dayAgo)}
      )
      AND (
        SELECT COUNT(*) FROM app.app_conversation_channel_members AS any_room
        JOIN app.app_conversation_channels AS room ON room.id = any_room.channel_id
        JOIN app.app_messages AS sent ON sent.session_key = room.session_key
        WHERE any_room.user_id = member.id
          AND sent.client_message_id LIKE ${FOLLOW_UP_MESSAGE_PATTERN}
          AND sent.created_at > ${sqlUtcTimestamp(capSince)}
      ) < ${FOLLOW_UP_MAX_PER_MEMBER}
    ORDER BY latest.created_at DESC
    LIMIT 50
  `)
}

async function latestMessageId(sessionKey: string): Promise<string | null> {
  const latest = await prisma.appMessage.findFirst({
    where: { sessionKey, OR: [{ isDeleted: false }, { isDeleted: null }] },
    orderBy: { createdAt: 'desc' },
    select: { id: true },
  })
  return latest?.id ?? null
}

export type FollowUpRunSummary = { enabled: boolean; candidates: number; sent: number; skipped: number; failed: number }

async function followUpOne(candidate: FollowUpCandidate, now: Date): Promise<'sent' | 'skipped' | 'failed'> {
  const cliKey = `follow-up:${candidate.latestMessageId}`
  try {
    // Nobody waits for this one: while the staff Mac is off it is looked at again on a later run.
    const plan = await planCliReply(cliKey, 0, now)
    if (plan === 'later') return 'skipped'
    const context = await loadAutoReplyContext({ operatorUserId: candidate.operatorUserId, sessionKey: candidate.sessionKey, now })
    if (!context) return 'skipped'
    const model = resolveAutoReplyModel()
    const text = await generateAutoReply(context, { model, followUp: true, writer: plan === 'cli' ? 'claude-cli' : undefined })
    if (!text) return 'skipped'
    // Someone wrote while the model was thinking: the room is not quiet any more.
    if ((await latestMessageId(candidate.sessionKey)) !== candidate.latestMessageId) return 'skipped'
    const result = await sendOperatorMessage(WORKER_CONTEXT, {
      operatorUserId: candidate.operatorUserId,
      conversationId: candidate.conversationId,
      text,
      clientRequestId: followUpRequestId(candidate.latestMessageId),
    })
    if (result.duplicate) return 'skipped'
    await writeAdminAudit(WORKER_CONTEXT, {
      action: 'inbox.follow_up',
      operatorUserId: candidate.operatorUserId,
      targetType: 'message',
      targetId: result.messageId,
      metadata: { conversationId: candidate.conversationId, quietMs: now.getTime() - new Date(candidate.latestAt).getTime(), model: plan === 'cli' ? 'claude-cli' : model },
    })
    return 'sent'
  } catch (error) {
    if (error instanceof CliReplyMissed) {
      noteCliMiss(cliKey, error)
      return 'skipped'
    }
    console.warn('[operator-follow-up] failed', {
      conversationId: candidate.conversationId,
      error: error instanceof Error ? (error as { code?: string }).code ?? error.name : 'unknown',
    })
    return 'failed'
  }
}

/** One run: a few follow-ups at most, one at a time. Nothing while auto-reply is off. */
export async function runOperatorFollowUps(options: { now?: () => Date } = {}): Promise<FollowUpRunSummary> {
  const now = options.now ?? (() => new Date())
  const settings = await getAutoReplySettings()
  const summary: FollowUpRunSummary = { enabled: settings.enabled, candidates: 0, sent: 0, skipped: 0, failed: 0 }
  if (!settings.enabled) return summary
  const checkedAt = now()
  const picked = pickOnePerMember((await findFollowUpCandidates(checkedAt)).filter((candidate) => isOperatorAround(candidate, checkedAt)))
  summary.candidates = picked.length
  for (const candidate of picked) summary[await followUpOne(candidate, now())] += 1
  return summary
}
