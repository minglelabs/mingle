import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { writeAdminAudit } from '@/server/admin/audit'
import type { AdminContext } from '@/server/admin/guard'
import { CLI_LATE_MS, CliReplyMissed, noteCliMiss, planCliReply } from '@/server/llm/cli-writer'
import { sendOperatorMessage } from '@/server/operator-inbox/send'
import { seededRandom } from '@/server/operator-avatars/taxonomy'
import { sqlUtcTimestamp } from '@/server/operator-posts/sql'
import { generateAutoReply, loadAutoReplyContext, resolveAutoReplyModel } from './generate'
import { getAutoReplySettings } from './settings'
import { NIGHT_ANSWER_SHARE, NIGHT_ANSWER_SHARE_NEW, operatorSleepState, sleepAdjustedDue, sleptOnSkips, upAtNightFor } from './sleep'

/**
 * Answers for staff when they did not: a one-to-one room whose latest message
 * is from a real user and has waited long enough gets one AI-written reply as
 * the room's operator account.
 *
 * - How long is long enough differs per message (`autoReplyDelayMs`): the
 *   staff-set delay is the typical wait, a popular account (followers, rooms
 *   with real people this week) answers more slowly, about one reply in five
 *   comes almost at once, and now and then one takes much longer, as
 *   people's do. Every account leaves more than half of the messages
 *   unanswered, a popular one far more (`autoReplySkipChance`). A burst of messages gets one reply: only the
 *   room's latest message is ever answered, and its wait starts when it was
 *   sent. The wait and the skip are seeded by the message id,
 *   so every run agrees on when a message is due.
 * - When a message is answered at all, someone still waiting for their
 *   first answer in the room, or who joined in the last 24 hours, hears back
 *   in 1-3 minutes whatever the account's popularity (`autoReplyFastPath`):
 *   new members leave within the hour when nothing comes back.
 * - Someone who wrote to two or more accounts is never left with no answer at
 *   all (`autoReplyRescues`, staff 2026-12-12): when every one of their
 *   waiting messages has come due and drawn a skip, and no operator account
 *   has written to them since, the oldest one is answered. One reply, not
 *   one per room: after it, the person has heard back. A member of under 14
 *   days needs only one room, once its message has waited 2 hours (owner's
 *   goal of 2026-12-16: 7 of the 18 new members who heard back from nobody
 *   had written to an operator account).
 * - The account sleeps (`./sleep.ts`): a message that comes due then is less
 *   likely to be answered at once, and otherwise waits for the morning. The
 *   rule above holds at night too: someone every account sleeps on hears from
 *   one of them the same night.
 * - Only 1:1 rooms with an active operator account, only messages that
 *   arrived after auto-reply was turned on, and never ones older than a day.
 * - A staff reply (or any operator message) makes the room's latest message
 *   an operator's, so the room stops being a candidate; it is re-checked
 *   right before sending.
 * - The request id is derived from the answered message, so two runs (or two
 *   replicas) can never answer the same message twice.
 * - A message that fails 3 times in this process is left to staff.
 * - While the staff Mac that writes them is off or asleep, due messages wait
 *   for it, about two hours at most (`llm/cli-writer.ts`); no attempt is used.
 */
export const AUTO_REPLY_MAX_ROOMS_PER_RUN = 20
/** Rooms read per run to find the due ones: most waiting rooms are not due yet. */
const AUTO_REPLY_SCAN_LIMIT = 300
export const AUTO_REPLY_MAX_AGE_MS = 24 * 60 * 60_000
/** No reply waits longer than this, whatever the popularity and the draw. */
export const AUTO_REPLY_MAX_DELAY_MS = 12 * 60 * 60_000
const POPULARITY_WINDOW_MS = 7 * 24 * 60 * 60_000
/** The shortest any message waits: an instant answer still looks typed. */
export const AUTO_REPLY_MIN_WAIT_MS = 20_000
export const AUTO_REPLY_MAX_ATTEMPTS = 3
/** The fast path: a reply between these two, drawn per message. */
export const AUTO_REPLY_FAST_MIN_MS = 60_000
export const AUTO_REPLY_FAST_MAX_MS = 3 * 60_000
/** How long after joining every message of a member takes the fast path. */
export const AUTO_REPLY_NEW_MEMBER_MS = 24 * 60 * 60_000
const MAX_TRACKED_MESSAGES = 2_000

/** Audit context of the worker: no admin session is involved. */
const WORKER_CONTEXT: AdminContext = { sessionId: null, ip: null, userAgent: 'operator-auto-reply' }

export type AutoReplyCandidate = {
  conversationId: string
  sessionKey: string
  operatorUserId: string
  messageId: string
  createdAt: Date
  /** People following the operator account. */
  followers: number
  /** The account's rooms where a real person wrote in the last 7 days. */
  activeRooms: number
  /** The operator account has not written since this person's first message in the room. */
  unanswered?: boolean
  /** When the person who wrote joined. */
  senderJoinedAt?: Date | null
  /** The person who wrote. */
  senderId?: string
  /** The latest message any operator account wrote in this person's rooms, within the scan window. */
  lastOperatorReplyAt?: Date | null
  /** Answered although it drew a skip: the person would otherwise hear from no account. */
  rescue?: boolean
  /** Where the account lives, for its sleep (`./sleep.ts`). */
  personaCountry?: string | null
  locationCountry?: string | null
  /** It came due while the account slept: answered as a morning reply. */
  sleptOn?: boolean
  /** When the answer was due: how long it has waited for the staff Mac since. */
  dueAt?: Date
}

/** Whether this message, if answered, is answered within 1-3 minutes: a first message in the room, or a member of under a day. */
export function autoReplyFastPath(candidate: Pick<AutoReplyCandidate, 'createdAt' | 'unanswered' | 'senderJoinedAt'>): boolean {
  if (candidate.unanswered === true) return true
  if (!candidate.senderJoinedAt) return false
  const joinedAt = new Date(candidate.senderJoinedAt).getTime()
  return Number.isFinite(joinedAt) && new Date(candidate.createdAt).getTime() - joinedAt < AUTO_REPLY_NEW_MEMBER_MS
}

/** 1 for an account nobody follows or talks to, about 2.6 at 20 points, 4 at 100, 5.6 at 500 (a room counts 3). */
export function popularityFactor(followers: number, activeRooms: number): number {
  const score = Math.max(0, followers) + 3 * Math.max(0, activeRooms)
  return 1 + Math.log(1 + score / 5)
}

/**
 * The share of messages an account leaves unanswered. Staff 2026-12-12 kept
 * it over half; the owner raised the reply rate on 2026-12-16 (goal: a new
 * member's first conversations get an answer, weekly retention 40 %):
 * 30% for an account nobody follows or talks to, about 37% at 10 points, 54%
 * at 100, 64% at 300, at most 65% (a room counts 3). A popular account still
 * answers less than a quiet one.
 */
export const AUTO_REPLY_MIN_SKIP = 0.3
export const AUTO_REPLY_MAX_SKIP = 0.65
export function autoReplySkipChance(followers: number, activeRooms: number): number {
  const score = Math.max(0, followers) + 3 * Math.max(0, activeRooms)
  return Math.min(AUTO_REPLY_MAX_SKIP, AUTO_REPLY_MIN_SKIP + 0.1 * Math.log(1 + score / 10))
}

/** Whether this message is one the account leaves unanswered (fixed per message). */
export function autoReplySkips(candidate: Pick<AutoReplyCandidate, 'messageId' | 'followers' | 'activeRooms'>): boolean {
  return seededRandom(`auto-reply-skip:${candidate.messageId}`)() < autoReplySkipChance(candidate.followers, candidate.activeRooms)
}

/** How many accounts someone must be waiting on before they are sure of one answer. */
export const AUTO_REPLY_RESCUE_MIN_ROOMS = 2
/** A member this new is sure of one answer with a single room... */
export const AUTO_REPLY_RESCUE_NEW_MEMBER_MS = 14 * 24 * 60 * 60_000
/** ...once that message has waited this long, so the answer does not look automatic. */
export const AUTO_REPLY_RESCUE_SINGLE_WAIT_MS = 2 * 60 * 60_000

function sleepAccount(candidate: AutoReplyCandidate) {
  return { userId: candidate.operatorUserId, personaCountry: candidate.personaCountry, locationCountry: candidate.locationCountry }
}

/** How likely the account is up for this message at night: more for someone new. */
function nightShare(candidate: AutoReplyCandidate): number {
  return autoReplyFastPath(candidate) ? NIGHT_ANSWER_SHARE_NEW : NIGHT_ANSWER_SHARE
}

/** When this message comes due by its delay alone, whatever the hour. */
function plainDueAt(candidate: AutoReplyCandidate, delayMinutes: number): Date {
  return new Date(new Date(candidate.createdAt).getTime() + autoReplyDelayMs(candidate, delayMinutes))
}

/** When this message is answered, if it is: its delay, pushed past the night when the account sleeps through it. */
export function autoReplyDueAt(candidate: AutoReplyCandidate, delayMinutes: number): { dueAt: Date; sleptOn: boolean } {
  return sleepAdjustedDue(sleepAccount(candidate), candidate.messageId, plainDueAt(candidate, delayMinutes), nightShare(candidate))
}

/** Awake now, or up for this message although it is night. */
function isUpFor(candidate: AutoReplyCandidate, now: Date): boolean {
  return operatorSleepState(sleepAccount(candidate), now).phase !== 'asleep' || upAtNightFor(candidate.messageId, nightShare(candidate))
}

function isAutoReplyDue(candidate: AutoReplyCandidate, now: Date, delayMinutes: number): boolean {
  return autoReplyDueAt(candidate, delayMinutes).dueAt.getTime() <= now.getTime() && isUpFor(candidate, now)
}

/** Left unanswered: the account's usual skip, or a message it slept on and never got back to. */
export function autoReplyLeftUnanswered(candidate: AutoReplyCandidate, delayMinutes: number): boolean {
  if (autoReplySkips(candidate)) return true
  return autoReplyDueAt(candidate, delayMinutes).sleptOn && sleptOnSkips(candidate.messageId)
}

/** Its time has come and no answer is coming now: it drew a skip, or the account sleeps on it until morning. */
function isLeftForNow(candidate: AutoReplyCandidate, now: Date, delayMinutes: number): boolean {
  if (plainDueAt(candidate, delayMinutes).getTime() > now.getTime()) return false
  if (!isUpFor(candidate, now)) return true
  return isAutoReplyDue(candidate, now, delayMinutes) && autoReplyLeftUnanswered(candidate, delayMinutes)
}

/**
 * The messages answered although they drew a skip or the night, one per
 * person: someone waiting on two or more accounts, every one of those messages
 * due and left for now, and no operator account has written to them since the
 * first of them. The oldest waiting message is the one answered.
 */
export function autoReplyRescues(waiting: AutoReplyCandidate[], now: Date, delayMinutes: number): AutoReplyCandidate[] {
  const bySender = new Map<string, AutoReplyCandidate[]>()
  for (const candidate of waiting) {
    if (!candidate.senderId) continue
    const rooms = bySender.get(candidate.senderId) ?? []
    rooms.push(candidate)
    bySender.set(candidate.senderId, rooms)
  }
  const rescued: AutoReplyCandidate[] = []
  for (const rooms of bySender.values()) {
    if (rooms.length < AUTO_REPLY_RESCUE_MIN_ROOMS) {
      const [room] = rooms
      const joinedAt = room.senderJoinedAt ? new Date(room.senderJoinedAt).getTime() : NaN
      const isNew = Number.isFinite(joinedAt) && now.getTime() - joinedAt < AUTO_REPLY_RESCUE_NEW_MEMBER_MS
      if (!isNew || now.getTime() - new Date(room.createdAt).getTime() < AUTO_REPLY_RESCUE_SINGLE_WAIT_MS) continue
    }
    if (rooms.some((room) => !isLeftForNow(room, now, delayMinutes))) continue
    const oldest = rooms.reduce((a, b) => (new Date(b.createdAt).getTime() < new Date(a.createdAt).getTime() ? b : a))
    const lastReply = Math.max(...rooms.map((room) => (room.lastOperatorReplyAt ? new Date(room.lastOperatorReplyAt).getTime() : 0)))
    if (lastReply > new Date(oldest.createdAt).getTime()) continue
    rescued.push(oldest)
  }
  return rescued
}

/**
 * One draw in five is an almost instant answer (0-0.2x). The rest have a long
 * tail: half stay under 1.6x, one in ten passes 5x (capped at 12x).
 */
export const INSTANT_REPLY_SHARE = 0.2
export function replyDelayFactor(random: () => number): number {
  const roll = random()
  if (roll < INSTANT_REPLY_SHARE) return roll
  return Math.min(12, (1 - (roll - INSTANT_REPLY_SHARE) / (1 - INSTANT_REPLY_SHARE)) ** -0.7)
}

/** How long this message waits for staff before the account answers it. */
export function autoReplyDelayMs(candidate: Pick<AutoReplyCandidate, 'messageId' | 'followers' | 'activeRooms'> & Partial<Pick<AutoReplyCandidate, 'createdAt' | 'unanswered' | 'senderJoinedAt'>>, delayMinutes: number): number {
  const random = seededRandom(`auto-reply-delay:${candidate.messageId}`)
  if (candidate.createdAt && autoReplyFastPath({ createdAt: candidate.createdAt, unanswered: candidate.unanswered, senderJoinedAt: candidate.senderJoinedAt })) {
    return Math.round(AUTO_REPLY_FAST_MIN_MS + random() * (AUTO_REPLY_FAST_MAX_MS - AUTO_REPLY_FAST_MIN_MS))
  }
  const delay = delayMinutes * 60_000 * popularityFactor(candidate.followers, candidate.activeRooms) * replyDelayFactor(random)
  return Math.min(AUTO_REPLY_MAX_DELAY_MS, Math.max(AUTO_REPLY_MIN_WAIT_MS, Math.round(delay)))
}

export type AutoReplyRunSummary = {
  enabled: boolean
  candidates: number
  /** Due messages the account leaves unanswered. */
  ignored: number
  /** Skipped messages answered anyway, so a person waiting on several accounts hears from one. */
  rescued: number
  sent: number
  declined: number
  skipped: number
  failed: number
  /** Due, but the staff Mac that writes them is off or asleep. */
  waiting: number
  /** Of those, the ones that should have gone out `CLI_LATE_MS` ago. */
  late: number
}

const STATE_KEY = Symbol.for('mingle.operatorAutoReply.attempts.v1')

/** messageId -> attempts used (process-local; `done` once answered or given up). */
function attemptsByMessage(): Map<string, number> {
  const holder = globalThis as typeof globalThis & { [STATE_KEY]?: Map<string, number> }
  holder[STATE_KEY] ??= new Map()
  return holder[STATE_KEY]
}

function recordAttempt(messageId: string, attempts: number): void {
  const map = attemptsByMessage()
  map.delete(messageId)
  map.set(messageId, attempts)
  while (map.size > MAX_TRACKED_MESSAGES) {
    const oldest = map.keys().next().value
    if (oldest === undefined) break
    map.delete(oldest)
  }
}

export function __resetAutoReplyAttemptsForTests(): void {
  attemptsByMessage().clear()
}

/** `auto-<messageId>`, restricted to the characters a reply request id allows. */
export function autoReplyRequestId(messageId: string): string {
  return `auto-${messageId.replace(/[^A-Za-z0-9-]/g, '')}`.slice(0, 64)
}

/** Rooms waiting on staff for at least `AUTO_REPLY_MIN_WAIT_MS`, oldest message first. */
export async function findAutoReplyCandidates(args: {
  now: Date
  enabledAt: Date
  limit?: number
}): Promise<AutoReplyCandidate[]> {
  const cutoff = new Date(args.now.getTime() - AUTO_REPLY_MIN_WAIT_MS)
  const since = new Date(Math.max(args.enabledAt.getTime(), args.now.getTime() - AUTO_REPLY_MAX_AGE_MS))
  if (since.getTime() >= cutoff.getTime()) return []
  return prisma.$queryRaw<AutoReplyCandidate[]>(Prisma.sql`
    SELECT
      channel.id AS "conversationId",
      channel.session_key AS "sessionKey",
      member.user_id AS "operatorUserId",
      latest.id AS "messageId",
      latest.created_at AS "createdAt",
      (SELECT COUNT(*)::int FROM app.app_user_follows AS follow WHERE follow.following_id = member.user_id) AS "followers",
      (
        SELECT COUNT(*)::int
        FROM app.app_conversation_channel_members AS own
        JOIN app.app_conversation_channels AS room ON room.id = own.channel_id
        WHERE own.user_id = member.user_id
          AND own.left_at IS NULL
          AND EXISTS (
            SELECT 1 FROM app.app_messages AS recent
            JOIN app.app_users AS writer ON writer.id = recent.user_id AND writer.is_operator = false
            WHERE recent.session_key = room.session_key
              AND recent.created_at > ${sqlUtcTimestamp(new Date(args.now.getTime() - POPULARITY_WINDOW_MS))}
          )
      ) AS "activeRooms",
      sender.created_at AS "senderJoinedAt",
      latest.user_id AS "senderId",
      operator_user.location_country AS "locationCountry",
      (SELECT account.persona_country FROM app.app_operator_accounts AS account WHERE account.user_id = member.user_id) AS "personaCountry",
      (
        SELECT MAX(reply.created_at)
        FROM app.app_conversation_channel_members AS mine
        JOIN app.app_conversation_channels AS room ON room.id = mine.channel_id
        JOIN app.app_messages AS reply
          ON reply.session_key = room.session_key
          AND reply.created_at > ${sqlUtcTimestamp(since)}
          AND (reply.is_deleted = false OR reply.is_deleted IS NULL)
        JOIN app.app_users AS replier ON replier.id = reply.user_id AND replier.is_operator = true
        WHERE mine.user_id = latest.user_id
      ) AS "lastOperatorReplyAt",
      NOT EXISTS (
        SELECT 1 FROM app.app_messages AS reply
        WHERE reply.session_key = channel.session_key
          AND reply.user_id = member.user_id
          AND reply.created_at > (
            SELECT MIN(first.created_at) FROM app.app_messages AS first
            WHERE first.session_key = channel.session_key AND first.user_id = latest.user_id
          )
      ) AS "unanswered"
    FROM app.app_conversation_channel_members AS member
    JOIN app.app_users AS operator_user
      ON operator_user.id = member.user_id
      AND operator_user.is_operator = true
      AND operator_user.is_deleted = false
      AND operator_user.is_active = true
    JOIN app.app_conversation_channels AS channel
      ON channel.id = member.channel_id
      AND (channel.is_deleted = false OR channel.is_deleted IS NULL)
    JOIN LATERAL (
      SELECT message.id, message.user_id, message.created_at
      FROM app.app_messages AS message
      WHERE message.session_key = channel.session_key
        AND (message.is_deleted = false OR message.is_deleted IS NULL)
      ORDER BY message.created_at DESC
      LIMIT 1
    ) AS latest ON true
    JOIN app.app_users AS sender
      ON sender.id = latest.user_id
      AND sender.is_operator = false
      -- Official accounts (the Hamzzi mascot) are bots too: answering them would never end.
      AND sender.is_official = false
    WHERE member.left_at IS NULL
      -- A staff account (no persona country, e.g. @admin) never answers automatically.
      AND EXISTS (
        SELECT 1 FROM app.app_operator_accounts AS account
        WHERE account.user_id = member.user_id AND account.persona_country IS NOT NULL
      )
      AND latest.created_at <= ${sqlUtcTimestamp(cutoff)}
      AND latest.created_at > ${sqlUtcTimestamp(since)}
      AND (
        SELECT COUNT(*) FROM app.app_conversation_channel_members AS other
        WHERE other.channel_id = channel.id AND other.left_at IS NULL
      ) = 2
    ORDER BY latest.created_at ASC
    LIMIT ${args.limit ?? AUTO_REPLY_MAX_ROOMS_PER_RUN}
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

type Outcome = 'sent' | 'declined' | 'skipped' | 'failed' | 'waiting'

/** Answer one candidate. Never throws. */
export async function autoReplyToCandidate(candidate: AutoReplyCandidate, now: Date = new Date()): Promise<Outcome> {
  const used = attemptsByMessage().get(candidate.messageId) ?? 0
  if (used >= AUTO_REPLY_MAX_ATTEMPTS) return 'skipped'
  const plan = await planCliReply(candidate.messageId, candidate.dueAt ? now.getTime() - candidate.dueAt.getTime() : 0, now)
  if (plan === 'later') return 'waiting'
  recordAttempt(candidate.messageId, used + 1)
  try {
    const context = await loadAutoReplyContext({
      operatorUserId: candidate.operatorUserId,
      sessionKey: candidate.sessionKey,
      now,
    })
    if (!context) {
      recordAttempt(candidate.messageId, AUTO_REPLY_MAX_ATTEMPTS)
      return 'skipped'
    }
    const model = resolveAutoReplyModel()
    const text = await generateAutoReply(context, { model, sleptOn: candidate.sleptOn === true, writer: plan === 'cli' ? 'claude-cli' : undefined })
    if (!text) {
      // The model left this one to staff; do not ask again.
      recordAttempt(candidate.messageId, AUTO_REPLY_MAX_ATTEMPTS)
      return 'declined'
    }
    // Staff (or the user) may have written while the model was thinking.
    if ((await latestMessageId(candidate.sessionKey)) !== candidate.messageId) return 'skipped'

    const result = await sendOperatorMessage(WORKER_CONTEXT, {
      operatorUserId: candidate.operatorUserId,
      conversationId: candidate.conversationId,
      text,
      clientRequestId: autoReplyRequestId(candidate.messageId),
    })
    recordAttempt(candidate.messageId, AUTO_REPLY_MAX_ATTEMPTS)
    if (result.duplicate) return 'skipped'
    await writeAdminAudit(WORKER_CONTEXT, {
      action: 'inbox.auto_reply',
      operatorUserId: candidate.operatorUserId,
      targetType: 'message',
      targetId: result.messageId,
      metadata: {
        conversationId: candidate.conversationId,
        answeredMessageId: candidate.messageId,
        waitedMs: now.getTime() - new Date(candidate.createdAt).getTime(),
        fast: autoReplyFastPath(candidate),
        rescue: candidate.rescue === true,
        sleptOn: candidate.sleptOn === true,
        night: operatorSleepState(sleepAccount(candidate), now).phase === 'asleep',
        model: plan === 'cli' ? 'claude-cli' : model,
      },
    })
    return 'sent'
  } catch (error) {
    if (error instanceof CliReplyMissed) {
      noteCliMiss(candidate.messageId, error)
      recordAttempt(candidate.messageId, used)
      return 'waiting'
    }
    // Never the message text: the code or error name only.
    console.warn('[operator-auto-reply] reply_failed', {
      conversationId: candidate.conversationId,
      attempt: used + 1,
      error: error instanceof Error ? (error as { code?: string }).code ?? error.name : 'unknown',
    })
    return 'failed'
  }
}

/** One worker run. Does nothing (one settings read) while auto-reply is off. */
export async function runOperatorAutoReplies(options: { now?: () => Date } = {}): Promise<AutoReplyRunSummary> {
  const now = options.now ?? (() => new Date())
  const settings = await getAutoReplySettings()
  const summary: AutoReplyRunSummary = { enabled: settings.enabled, candidates: 0, ignored: 0, rescued: 0, sent: 0, declined: 0, skipped: 0, failed: 0, waiting: 0, late: 0 }
  if (!settings.enabled || !settings.enabledAt) return summary

  const checkedAt = now()
  const waiting = await findAutoReplyCandidates({
    now: checkedAt,
    enabledAt: new Date(settings.enabledAt),
    limit: AUTO_REPLY_SCAN_LIMIT,
  })
  const due = waiting.filter((candidate) => isAutoReplyDue(candidate, checkedAt, settings.delayMinutes))
  const answered = due
    .filter((candidate) => !autoReplyLeftUnanswered(candidate, settings.delayMinutes))
    .map((candidate) => ({ ...candidate, ...autoReplyDueAt(candidate, settings.delayMinutes) }))
  const rescued = autoReplyRescues(waiting, checkedAt, settings.delayMinutes)
    .map((candidate) => {
      const morning = autoReplyDueAt(candidate, settings.delayMinutes)
      // Rescued the same night, it is no morning reply.
      const sleptOn = morning.sleptOn && morning.dueAt.getTime() <= checkedAt.getTime()
      const dueAt = sleptOn ? morning.dueAt : plainDueAt(candidate, settings.delayMinutes)
      // A rescue comes well after the time it was first due.
      return { ...candidate, rescue: true, sleptOn, dueAt: new Date(dueAt.getTime() + AUTO_REPLY_RESCUE_SINGLE_WAIT_MS) }
    })
  const rescuedIds = new Set(rescued.map((candidate) => candidate.messageId))
  const candidates = [...answered, ...rescued]
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
    .slice(0, AUTO_REPLY_MAX_ROOMS_PER_RUN)
  summary.ignored = due.filter((candidate) => !rescuedIds.has(candidate.messageId)).length - answered.length
  summary.rescued = rescued.length
  summary.candidates = candidates.length
  // One at a time: an operator in several rooms keeps a steady pace, and the model is not flooded.
  for (const candidate of candidates) {
    const outcome = await autoReplyToCandidate(candidate, now())
    summary[outcome] += 1
    if (outcome === 'waiting' && now().getTime() - candidate.dueAt.getTime() >= CLI_LATE_MS) summary.late += 1
  }
  return summary
}
