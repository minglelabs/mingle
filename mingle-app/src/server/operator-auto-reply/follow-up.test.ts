import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  queryRaw: vi.fn(),
  messageFindFirst: vi.fn(),
  send: vi.fn(),
  audit: vi.fn(),
  generate: vi.fn(),
  loadContext: vi.fn(),
  settings: vi.fn(),
  plan: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({ prisma: { $queryRaw: mocks.queryRaw, appMessage: { findFirst: mocks.messageFindFirst } } }))
vi.mock('@/server/operator-inbox/send', () => ({ sendOperatorMessage: mocks.send }))
vi.mock('@/server/llm/cli-writer', async (original) => ({ ...(await original<object>()), planCliReply: mocks.plan }))
vi.mock('@/server/admin/audit', () => ({ writeAdminAudit: mocks.audit }))
vi.mock('./settings', () => ({ getAutoReplySettings: mocks.settings }))
vi.mock('./generate', () => ({
  generateAutoReply: mocks.generate,
  loadAutoReplyContext: mocks.loadContext,
  resolveAutoReplyModel: () => 'test-model',
}))

import { FOLLOW_UP_MAX_PER_RUN, followUpRequestId, pickOnePerMember, runOperatorFollowUps, type FollowUpCandidate } from './follow-up'

const NOW = new Date('2026-12-16T12:00:00.000Z')
const room = (memberId: string, latestMessageId: string): FollowUpCandidate => ({
  conversationId: `conv-${latestMessageId}`,
  sessionKey: `key-${latestMessageId}`,
  operatorUserId: 'op_1',
  memberId,
  latestMessageId,
  latestAt: new Date(NOW.getTime() - 22 * 3_600_000),
})

describe('operator follow-ups (owner, 2026-12-16: a reason to come back the next day)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.plan.mockResolvedValue('cli')
    mocks.settings.mockResolvedValue({ enabled: true, delayMinutes: 5, enabledAt: '2026-12-01T00:00:00.000Z' })
    mocks.loadContext.mockResolvedValue({ transcript: [{ from: 'me', at: 'x', text: 'hi' }] })
    mocks.generate.mockResolvedValue('did you try the tteokbokki place?')
    mocks.send.mockResolvedValue({ messageId: 'sent_1', duplicate: false })
  })

  it('takes one room per member, a few per run', () => {
    const picked = pickOnePerMember([room('a', 'm1'), room('a', 'm2'), room('b', 'm3'), ...Array.from({ length: 10 }, (_, i) => room(`c${i}`, `n${i}`))])
    expect(picked.map((item) => item.latestMessageId).slice(0, 2)).toEqual(['m1', 'm3'])
    expect(picked).toHaveLength(FOLLOW_UP_MAX_PER_RUN)
  })

  it('ties the request id to the quiet spell, so it goes out once', () => {
    expect(followUpRequestId('cmx_abc')).toBe('followup-cmxabc')
  })

  it('does nothing while auto-reply is off', async () => {
    mocks.settings.mockResolvedValue({ enabled: false, delayMinutes: 5, enabledAt: null })
    expect(await runOperatorFollowUps({ now: () => NOW })).toMatchObject({ enabled: false, candidates: 0 })
    expect(mocks.queryRaw).not.toHaveBeenCalled()
  })

  it('writes first in a quiet room, as the operator, through the normal send', async () => {
    mocks.queryRaw.mockResolvedValue([room('a', 'm1')])
    mocks.messageFindFirst.mockResolvedValue({ id: 'm1' })
    expect(await runOperatorFollowUps({ now: () => NOW })).toMatchObject({ candidates: 1, sent: 1 })
    expect(mocks.generate).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ followUp: true, writer: 'claude-cli' }))
    expect(mocks.send).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ operatorUserId: 'op_1', clientRequestId: 'followup-m1' }))
  })

  it('leaves it for a later run while the staff Mac is off', async () => {
    mocks.queryRaw.mockResolvedValue([room('a', 'm1')])
    mocks.plan.mockResolvedValue('later')
    expect(await runOperatorFollowUps({ now: () => NOW })).toMatchObject({ sent: 0, skipped: 1 })
    expect(mocks.generate).not.toHaveBeenCalled()
  })

  it('stays quiet when someone wrote meanwhile', async () => {
    mocks.queryRaw.mockResolvedValue([room('a', 'm1')])
    mocks.messageFindFirst.mockResolvedValue({ id: 'newer' })
    expect(await runOperatorFollowUps({ now: () => NOW })).toMatchObject({ sent: 0, skipped: 1 })
    expect(mocks.send).not.toHaveBeenCalled()
  })
})
