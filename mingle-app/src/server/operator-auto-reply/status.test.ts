import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ setting: vi.fn(), queryRaw: vi.fn(), run: vi.fn(), tell: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: { adminSetting: { findUnique: db.setting }, $queryRaw: db.queryRaw } }))
vi.mock('@/server/llm/late-replies', () => ({ tellStaffOfLateReplies: db.tell }))
vi.mock('./worker', () => ({ runOperatorAutoReplies: db.run }))
vi.mock('./follow-up', () => ({ runOperatorFollowUps: vi.fn(async () => ({ candidates: 0 })) }))
vi.mock('./opener', () => ({ runOperatorOpeners: vi.fn(async () => ({ candidates: 0 })) }))

import { describeReplyStatus } from '@/app/admin/settings/_lib/reply-status-copy'
import { runOperatorAutoReplyWorker } from './scheduler'
import { loadAutoReplyStatus, type AutoReplyStatus } from './status'

const NOW = new Date('2026-12-30T05:00:00.000Z')
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000)
const good: AutoReplyStatus = { enabled: true, writer: 'alive', heardAt: minutesAgo(0), today: { cli: 84, api: 0 }, lastReplyAt: minutesAgo(3), late: 0 }

describe('how the replies are doing', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    db.setting.mockImplementation(async ({ where }: { where: { key: string } }) => (where.key === 'claude_cli_writer'
      ? { value: { seenAt: NOW.toISOString() }, updatedAt: NOW }
      : { value: { enabled: true, delayMinutes: 5, enabledAt: '2026-12-01T00:00:00.000Z' } }))
    db.queryRaw.mockResolvedValue([{ cli: 84, api: 1, lastReplyAt: minutesAgo(3) }])
  })

  it('reads the Mac, what went out since midnight in Korea, and what is late', async () => {
    expect(await loadAutoReplyStatus({ now: NOW })).toEqual({
      enabled: true, writer: 'alive', heardAt: NOW, today: { cli: 84, api: 1 }, lastReplyAt: minutesAgo(3), late: null,
    })
    expect(JSON.stringify(db.queryRaw.mock.calls[0])).toContain('2026-12-29T15:00:00.000Z')
    // What the last run could not send is what the page shows and what staff are told of.
    db.run.mockResolvedValue({ candidates: 2, waiting: 2, late: 2 })
    await runOperatorAutoReplyWorker()
    expect(db.tell).toHaveBeenCalledWith(2)
    expect((await loadAutoReplyStatus({ now: NOW })).late).toBe(2)
  })

  it('says it in one line', () => {
    const line = (change: Partial<AutoReplyStatus>) => {
      const { tone, headline } = describeReplyStatus({ ...good, ...change }, NOW)
      return [tone, headline]
    }
    expect(line({})).toEqual(['good', '잘 나가고 있어요'])
    expect(line({ late: 2 })).toEqual(['bad', '답장이 밀리고 있어요'])
    expect(line({ writer: 'away', heardAt: minutesAgo(12) })).toEqual(['waiting', '맥이 조용해요'])
    expect(line({ writer: 'gone', heardAt: minutesAgo(200) })).toEqual(['waiting', 'Haiku가 대신 답하고 있어요'])
    expect(line({ enabled: false })).toEqual(['off', 'AI 자동 답장이 꺼져 있어요'])
  })

  it('gives the numbers', () => {
    expect(describeReplyStatus(good, NOW).rows).toEqual([
      ['마지막 답장', '3분 전'],
      ['오늘 나간 답장', '84개 (모두 클로드 CLI)'],
      ['15분 넘게 밀린 답장', '0개'],
      ['맥의 마지막 신호', '방금'],
    ])
    expect(describeReplyStatus({ ...good, today: { cli: 80, api: 4 }, lastReplyAt: null, late: null }, NOW).rows.slice(0, 2)).toEqual([
      ['마지막 답장', '없음'],
      ['오늘 나간 답장', '84개 (클로드 CLI 80 · Haiku 4)'],
    ])
  })
})
