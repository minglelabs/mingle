import { Prisma } from '@prisma/client'
import { findOrCreateDirectConversationSession, materializePendingConversationInvitees } from '@/lib/app-conversations'
import { prisma } from '@/lib/prisma'
import { writeAdminAudit } from '@/server/admin/audit'
import type { AdminContext } from '@/server/admin/guard'
import { isNewRoomBlockedForMen } from '@/server/male-dm-block'
import { sendOperatorMessage } from '@/server/operator-inbox/send'
import { sqlUtcTimestamp } from '@/server/operator-posts/sql'
import { TEAM_USER_IDS } from '@/server/operators/team-follows'
import { operatorSleepState } from './sleep'
import { isReminderHour } from '@/server/reply-reminder/worker'
import { getAutoReplySettings } from './settings'

/**
 * An operator account says hello first to a new member (owner, 2026-12-17:
 * "선톡도 보내봐"). Half of the new members never start a conversation, and
 * none of those who never wrote and had no push came back the next week.
 *
 * - Members who joined 1 hour to 3 days ago, real accounts, with no room
 *   with an operator account yet (the team's welcome rooms do not count).
 *   A phone number alone is a real account: most Koreans sign up that way and
 *   none of them got a hello until 2026-12-29.
 * - One hello per member, ever (claimed in `app_event_logs`).
 * - From an operator account of the other side (a Korean member hears from
 *   a foreigner and the other way round), never one either side blocked, and
 *   never a man to a woman who turned off new rooms from men.
 * - A plain hello on one line in the account's own language ("안녕하세요!",
 *   "hi!"), the way the owner wants first messages here (2026-12-15); the
 *   member reads it translated, and the auto-reply carries on from their answer.
 * - 9:00-21:59 where the member is, a few per run, off while auto-reply is off.
 */
export const OPENER_MIN_AGE_MS = 60 * 60_000
export const OPENER_MAX_AGE_MS = 3 * 24 * 60 * 60_000
export const OPENER_MAX_PER_RUN = 3
export const OPENER_EVENT_TYPE = 'operator_opener_sent'
const OPENER_REQUEST_PREFIX = 'opener-'

const WORKER_CONTEXT: AdminContext = { sessionId: null, ip: null, userAgent: 'operator-opener' }

/** Plain hellos by language: no question, no "nice to meet you", no emoticon. */
const HELLOS: Record<string, string[]> = {
  ko: ['안녕하세요!', '안녕하세요~', '안녕하세요'],
  en: ['hi!', 'hey!', 'hi there!'],
  ja: ['こんにちは〜', 'こんにちは！'],
  zh: ['你好！', '嗨～'],
  es: ['hola!', 'holaa'],
  fr: ['salut !', 'coucou !'],
  de: ['hi!', 'hallo!'],
  pt: ['oi!', 'olá!'],
  it: ['ciao!'],
  ru: ['привет!'],
  vi: ['xin chào!', 'chào bạn!'],
  id: ['halo!', 'hai!'],
}

export type OpenerMember = {
  id: string
  timezone: string | null
  nationalityCountry: string | null
  nationality: string | null
  primaryLanguages: string[]
}

export type OpenerOperator = {
  id: string
  personaCountry: string | null
  primaryLanguages: string[]
}

function seeded(seed: string): number {
  let hash = 2166136261
  for (const char of seed) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
  return (hash >>> 0) / 4294967296
}

/** The hello an account sends, in its own language; English when it has no list. */
export function openerText(language: string | null | undefined, seed: string): string {
  const base = (language ?? '').trim().toLowerCase().split(/[-_]/)[0]
  const options = HELLOS[base] ?? HELLOS.en
  return options[Math.floor(seeded(seed) * options.length)]
}

export function isKoreanMember(member: Pick<OpenerMember, 'nationalityCountry' | 'nationality' | 'primaryLanguages'>): boolean {
  return (member.nationalityCountry ?? '').toUpperCase() === 'KR'
    || (member.nationality ?? '').toLowerCase() === 'ko'
    || member.primaryLanguages.some((code) => code.toLowerCase().startsWith('ko'))
}

export function isKoreanOperator(operator: OpenerOperator): boolean {
  return (operator.personaCountry ?? '').toUpperCase() === 'KR' || operator.primaryLanguages[0]?.toLowerCase().startsWith('ko') === true
}

/** Operators of the other side first, in an order fixed per member; the same side only when the other has none. */
export function rankOpenerOperators(member: OpenerMember, operators: readonly OpenerOperator[], excluded: ReadonlySet<string>): OpenerOperator[] {
  const open = operators.filter((operator) => !excluded.has(operator.id))
  const korean = isKoreanMember(member)
  const order = (list: OpenerOperator[]) => [...list].sort((a, b) => seeded(`${member.id}:${a.id}`) - seeded(`${member.id}:${b.id}`))
  const other = open.filter((operator) => isKoreanOperator(operator) !== korean)
  return other.length > 0 ? order(other) : order(open)
}

export function openerRequestId(memberId: string): string {
  return `${OPENER_REQUEST_PREFIX}${memberId.replace(/[^A-Za-z0-9-]/g, '')}`.slice(0, 64)
}

export function buildOpenerCandidatesSql(now: Date): Prisma.Sql {
  const newest = new Date(now.getTime() - OPENER_MIN_AGE_MS)
  const oldest = new Date(now.getTime() - OPENER_MAX_AGE_MS)
  return Prisma.sql`
    SELECT
      u.id,
      u.timezone,
      u.nationality_country AS "nationalityCountry",
      u.nationality,
      u.primary_languages AS "primaryLanguages"
    FROM app.app_users AS u
    WHERE u.is_operator = false
      AND u.is_official = false
      AND u.is_deleted = false
      AND u.is_active = true
      AND u.banned_at IS NULL
      AND u.merged_into_user_id IS NULL
      AND u.moderation_restricted_at IS NULL
      AND u.dormant_at IS NULL
      AND left(lower(u.handle), 5) <> 'anon_'
      AND u.created_at <= ${sqlUtcTimestamp(newest)}
      AND u.created_at > ${sqlUtcTimestamp(oldest)}
      AND (u.password_hash IS NOT NULL OR u.phone_verified_at IS NOT NULL
        OR EXISTS (SELECT 1 FROM app.auth_accounts AS a WHERE a.user_id = u.id))
      AND NOT EXISTS (
        SELECT 1 FROM app.app_event_logs AS sent
        WHERE sent.user_id = u.id AND sent.event_type = ${OPENER_EVENT_TYPE}
      )
      AND NOT EXISTS (
        SELECT 1
        FROM app.app_conversation_channel_members AS mine
        JOIN app.app_conversation_channel_members AS theirs
          ON theirs.channel_id = mine.channel_id AND theirs.user_id <> mine.user_id
        JOIN app.app_users AS op ON op.id = theirs.user_id AND op.is_operator = true
        WHERE mine.user_id = u.id AND op.id NOT IN (${Prisma.join(TEAM_USER_IDS)})
      )
    ORDER BY u.created_at ASC
    LIMIT 50
  `
}

async function loadOperators(now: Date): Promise<OpenerOperator[]> {
  const rows = await prisma.user.findMany({
    where: {
      isOperator: true, isDeleted: false, isActive: true, id: { notIn: TEAM_USER_IDS },
      operatorAccount: { reviewState: 'approved', personaCountry: { not: null } },
    },
    select: { id: true, primaryLanguages: true, locationCountry: true, operatorAccount: { select: { personaCountry: true } } },
  })
  // An account that is asleep or about to go to bed does not say hello (./sleep.ts).
  return rows
    .filter((row) => operatorSleepState({ userId: row.id, locationCountry: row.locationCountry, personaCountry: row.operatorAccount?.personaCountry ?? null }, now).phase === 'awake')
    .map((row) => ({ id: row.id, primaryLanguages: row.primaryLanguages ?? [], personaCountry: row.operatorAccount?.personaCountry ?? null }))
}

async function pickOperator(member: OpenerMember, operators: readonly OpenerOperator[]): Promise<OpenerOperator | null> {
  const blocks = await prisma.userBlock.findMany({
    where: { OR: [{ blockerId: member.id }, { blockedId: member.id }] },
    select: { blockerId: true, blockedId: true },
  })
  const excluded = new Set(blocks.flatMap((row) => [row.blockerId, row.blockedId]))
  for (const operator of rankOpenerOperators(member, operators, excluded).slice(0, 10)) {
    if (!(await isNewRoomBlockedForMen(operator.id, member.id))) return operator
  }
  return null
}

/** False when this member was already claimed. */
async function claimOpener(memberId: string): Promise<boolean> {
  const already = await prisma.appEventLog.findFirst({ where: { userId: memberId, eventType: OPENER_EVENT_TYPE }, select: { id: true } })
  if (already) return false
  await prisma.appEventLog.create({ data: { userId: memberId, eventType: OPENER_EVENT_TYPE } })
  return true
}

async function openOne(member: OpenerMember, operators: readonly OpenerOperator[]): Promise<'sent' | 'skipped' | 'failed'> {
  try {
    const operator = await pickOperator(member, operators)
    if (!operator || !(await claimOpener(member.id))) return 'skipped'
    const room = await findOrCreateDirectConversationSession({ userId: operator.id, targetUserId: member.id, locale: 'en' })
    if (room.reused) return 'skipped'
    await materializePendingConversationInvitees(room.sessionKey)
    const channel = await prisma.appConversationChannel.findUnique({ where: { sessionKey: room.sessionKey }, select: { id: true } })
    if (!channel) return 'failed'
    const result = await sendOperatorMessage(WORKER_CONTEXT, {
      operatorUserId: operator.id,
      conversationId: channel.id,
      text: openerText(operator.primaryLanguages[0], member.id),
      clientRequestId: openerRequestId(member.id),
    })
    if (result.duplicate) return 'skipped'
    await writeAdminAudit(WORKER_CONTEXT, {
      action: 'inbox.opener',
      operatorUserId: operator.id,
      targetType: 'message',
      targetId: result.messageId,
      metadata: { conversationId: channel.id, memberId: member.id },
    })
    return 'sent'
  } catch (error) {
    console.warn('[operator-opener] failed', { error: error instanceof Error ? (error as { code?: string }).code ?? error.name : 'unknown' })
    return 'failed'
  }
}

export type OpenerRunSummary = { enabled: boolean; candidates: number; sent: number; skipped: number; failed: number }

export async function runOperatorOpeners(options: { now?: Date } = {}): Promise<OpenerRunSummary> {
  const now = options.now ?? new Date()
  const settings = await getAutoReplySettings()
  const summary: OpenerRunSummary = { enabled: settings.enabled, candidates: 0, sent: 0, skipped: 0, failed: 0 }
  if (!settings.enabled) return summary
  const members = (await prisma.$queryRaw<OpenerMember[]>(buildOpenerCandidatesSql(now)))
    .filter((member) => isReminderHour(member.timezone, now))
    .slice(0, OPENER_MAX_PER_RUN)
  summary.candidates = members.length
  if (members.length === 0) return summary
  const operators = await loadOperators(now)
  for (const member of members) summary[await openOne({ ...member, primaryLanguages: member.primaryLanguages ?? [] }, operators)] += 1
  return summary
}
