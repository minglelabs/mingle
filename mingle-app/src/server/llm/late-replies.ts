import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { sendPushToUsers } from '@/server/push-notifications'
import { readCliWriter, type CliWriterState } from './cli-writer'

/**
 * Tells staff when the Claude CLI stops writing chat replies, so nobody has to
 * look now and then (owner, 2026-12-30: "중간중간에 어떻게 확인하지.."). It goes by
 * what members notice, replies that should have gone out `CLI_LATE_MS` ago, so
 * it does not matter why: the Mac asleep, the program gone, a usage limit.
 *
 * One push per stop. The next comes only after the CLI has answered somebody
 * again, and never within `ALERT_GAP_MS`. After two hours without the Mac the
 * API answers on time (`CLI_GONE_MS`) and nothing is late any more.
 */
export const LATE_REPLY_ALERT_KEY = 'claude_cli_writer_alert'
/** Where the push leads: the page that shows how the replies are doing. */
export const REPLY_STATUS_PATH = '/admin/settings/auto-reply'
const ALERT_GAP_MS = 60 * 60_000
/**
 * They have to stay late this long. After a deploy the server asks again for
 * replies the model had declined hours ago; one missed try at such a one is
 * no stop, and the next run settles it.
 */
const SURE_AFTER_MS = 3 * 60_000

export function lateReplyCopy(late: number, writer: CliWriterState, quietMinutes: number | null, language: string): { title: string; body: string } {
  if (language.toLowerCase().startsWith('ko')) {
    const cause = writer === 'alive'
      ? '맥은 켜져 있어요. 클로드 사용 한도나 로그인을 확인해 주세요.'
      : `맥이 ${quietMinutes === null ? '' : `${quietMinutes}분째 `}조용해요. 꺼졌거나 잠들었는지 확인해 주세요.`
    return { title: '운영 계정 답장이 밀리고 있어요', body: `답장 ${late}개가 15분 넘게 못 나갔어요. ${cause}` }
  }
  const cause = writer === 'alive'
    ? 'The Mac is on: check the Claude usage limit and sign-in.'
    : `The Mac has been silent${quietMinutes === null ? '' : ` for ${quietMinutes} min`}: is it off or asleep?`
  return { title: 'HashChat-run accounts have stopped replying', body: `${late} ${late === 1 ? 'reply is' : 'replies are'} over 15 minutes late. ${cause}` }
}

/** Whether staff know about this stop already. */
async function alreadyTold(now: Date): Promise<boolean> {
  const row = await prisma.adminSetting.findUnique({ where: { key: LATE_REPLY_ALERT_KEY }, select: { value: true } })
  const toldAt = Date.parse(String((row?.value as { toldAt?: unknown } | null)?.toldAt))
  if (Number.isNaN(toldAt)) return false
  if (now.getTime() - toldAt < ALERT_GAP_MS) return true
  const answeredSince = await prisma.adminAuditLog.findFirst({
    where: { action: 'inbox.auto_reply', createdAt: { gt: new Date(toldAt) }, metadata: { path: ['model'], equals: 'claude-cli' } },
    select: { id: true },
  })
  return !answeredSince
}

let telling = false
let lateSince: number | null = null

/** Called after every run. `late`: the replies it could not send that were due `CLI_LATE_MS` ago or longer. Returns whether staff were told now. Never throws. */
export async function tellStaffOfLateReplies(late: number, now: Date = new Date()): Promise<boolean> {
  if (late <= 0) {
    lateSince = null
    return false
  }
  lateSince ??= now.getTime()
  if (telling || now.getTime() - lateSince < SURE_AFTER_MS) return false
  telling = true
  try {
    if (await alreadyTold(now)) return false
    const value = { toldAt: now.toISOString() } as Prisma.InputJsonValue
    // Written first: a push that fails is better than one every 30 seconds.
    await prisma.adminSetting.upsert({ where: { key: LATE_REPLY_ALERT_KEY }, create: { key: LATE_REPLY_ALERT_KEY, value }, update: { value } })
    const [writer, staff] = await Promise.all([
      readCliWriter(now),
      prisma.adminNotifyTarget.findMany({
        where: { user: { isActive: true, isDeleted: false, deletedAt: null, withdrawnAt: null, isOperator: false } },
        select: { userId: true },
      }),
    ])
    const quietMinutes = writer.heardAt ? Math.floor((now.getTime() - writer.heardAt.getTime()) / 60_000) : null
    console.warn('[late-replies] told_staff', { late, writer: writer.state, quietMinutes })
    await sendPushToUsers(staff.map(({ userId }) => userId), ({ language }) => {
      const copy = lateReplyCopy(late, writer.state, quietMinutes, language)
      return {
        notificationId: `late-replies:${now.getTime()}`,
        type: 'staff_alert',
        actorId: '',
        actorLabel: '',
        recipientLanguage: language,
        noticeTitle: copy.title,
        messagePreview: copy.body,
        navigationUrl: REPLY_STATUS_PATH,
        collapseKey: 'late-replies',
      }
    })
    return true
  } catch (error) {
    console.error('[late-replies] failed', { error: error instanceof Error ? error.name : 'unknown' })
    return false
  } finally {
    telling = false
  }
}
