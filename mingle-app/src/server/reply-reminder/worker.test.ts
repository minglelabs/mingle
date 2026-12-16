import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ queryRaw: vi.fn(), createMany: vi.fn(), findFirst: vi.fn(), push: vi.fn() }))
vi.mock('@/lib/prisma', () => ({
  prisma: { $queryRaw: m.queryRaw, appEventLog: { createMany: m.createMany }, appMessageContent: { findFirst: m.findFirst } },
}))
vi.mock('@/server/conversation-message-push', () => ({ readMessageFinalTranslations: vi.fn(async () => ({})) }))
vi.mock('@/server/push-notifications', () => ({ sendPushNotificationForReplyReminder: m.push }))

import { buildReminderCandidatesSql, isReminderHour, pickReminders, runReplyReminders, type ReplyReminderCandidate } from './worker'

const NOON_SEOUL = new Date('2026-12-16T03:00:00.000Z')
const candidate = (over: Partial<ReplyReminderCandidate> = {}): ReplyReminderCandidate => ({
  messageId: 'm1', sessionKey: 's1', senderUserId: 'a', recipientUserId: 'b', timezone: 'Asia/Seoul', ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  m.createMany.mockResolvedValue({ count: 1 })
  m.findFirst.mockResolvedValue({ text: 'hello', language: 'en' })
})

describe('reply reminders (owner, 2026-12-16)', () => {
  it('only goes out in the recipient’s daytime', () => {
    expect(isReminderHour('Asia/Seoul', NOON_SEOUL)).toBe(true)
    expect(isReminderHour('America/New_York', NOON_SEOUL)).toBe(false)
    expect(isReminderHour('Asia/Seoul', new Date('2026-12-16T15:00:00.000Z'))).toBe(false)
    expect(isReminderHour('Not/AZone', NOON_SEOUL)).toBe(true)
    expect(isReminderHour(null, NOON_SEOUL)).toBe(true)
  })

  it('takes one message per recipient', () => {
    expect(pickReminders([candidate(), candidate({ messageId: 'm2' }), candidate({ messageId: 'm3', recipientUserId: 'c' })], NOON_SEOUL)
      .map((item) => item.messageId)).toEqual(['m1', 'm3'])
  })

  it('never chases an operator account’s message, nor one that was opened', () => {
    const sql = buildReminderCandidatesSql(NOON_SEOUL).sql
    expect(sql).toContain('sender.is_operator = false')
    expect(sql).toContain('mine.last_read_at < latest.created_at')
  })

  it('claims the message before the push, and sends nothing when it was claimed already', async () => {
    m.queryRaw.mockResolvedValue([candidate()])
    expect(await runReplyReminders({ now: NOON_SEOUL })).toEqual({ candidates: 1, sent: 1, failed: 0 })
    expect(m.push).toHaveBeenCalledWith(expect.objectContaining({ messageId: 'm1', memberUserIds: ['b'] }))
    m.push.mockClear()
    m.createMany.mockResolvedValue({ count: 0 })
    expect(await runReplyReminders({ now: NOON_SEOUL })).toEqual({ candidates: 1, sent: 0, failed: 0 })
    expect(m.push).not.toHaveBeenCalled()
  })
})
