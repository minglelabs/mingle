import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ setting: vi.fn(), save: vi.fn(), staff: vi.fn(), answered: vi.fn(), push: vi.fn() }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    adminSetting: { findUnique: db.setting, upsert: db.save },
    adminNotifyTarget: { findMany: db.staff },
    adminAuditLog: { findFirst: db.answered },
  },
}))
vi.mock('@/server/push-notifications', async (original) => ({ ...(await original<object>()), sendPushToUsers: db.push }))

import { resolvePushCopy, type PushMessage } from '@/server/push-notifications'
import { CLI_WRITER_KEY } from './cli-writer'
import { LATE_REPLY_ALERT_KEY, REPLY_STATUS_PATH, tellStaffOfLateReplies } from './late-replies'

const NOW = new Date('2026-12-30T05:00:00.000Z')
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000)

/** The rows of `app_admin_settings`: when staff were told, and the Mac's last word. */
function settings({ toldAt, macHeardAt = minutesAgo(23), macSays = null }: { toldAt?: Date; macHeardAt?: Date; macSays?: Date | null }) {
  db.setting.mockImplementation(async ({ where }: { where: { key: string } }) => {
    if (where.key === LATE_REPLY_ALERT_KEY) return toldAt ? { value: { toldAt: toldAt.toISOString() } } : null
    if (where.key === CLI_WRITER_KEY) return { value: { seenAt: macSays?.toISOString() ?? null }, updatedAt: macHeardAt }
    return null
  })
}

async function pushed(language: string) {
  const [ids, build] = db.push.mock.calls[0] as [string[], (to: { userId: string; language: string }) => PushMessage]
  const message = build({ userId: ids[0], language })
  return { ids, message, copy: resolvePushCopy(message) }
}

// Owner, 2026-12-30: "중간중간에 어떻게 확인하지.."
describe('replies that stopped going out', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    // They have been late for three minutes already.
    await tellStaffOfLateReplies(0, NOW)
    await tellStaffOfLateReplies(1, minutesAgo(3))
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    settings({})
    db.staff.mockResolvedValue([{ userId: 'staff_1' }])
    db.answered.mockResolvedValue(null)
  })

  it('are told to staff, with the likely reason and the page that shows them', async () => {
    expect(await tellStaffOfLateReplies(3, NOW)).toBe(true)
    expect(db.save).toHaveBeenCalledWith(expect.objectContaining({ where: { key: LATE_REPLY_ALERT_KEY }, update: { value: { toldAt: NOW.toISOString() } } }))
    const { ids, message, copy } = await pushed('ko')
    expect(ids).toEqual(['staff_1'])
    expect(message.navigationUrl).toBe(REPLY_STATUS_PATH)
    expect(copy).toEqual({
      title: '운영 계정 답장이 밀리고 있어요',
      body: '답장 3개가 15분 넘게 못 나갔어요. 맥이 23분째 조용해요. 꺼졌거나 잠들었는지 확인해 주세요.',
    })
    expect((await pushed('en')).copy.body).toBe('3 replies are over 15 minutes late. The Mac has been silent for 23 min: is it off or asleep?')
  })

  it('point to Claude when the Mac is on', async () => {
    settings({ macHeardAt: minutesAgo(0), macSays: NOW })
    await tellStaffOfLateReplies(1, NOW)
    expect((await pushed('ko-KR')).copy.body).toBe('답장 1개가 15분 넘게 못 나갔어요. 맥은 켜져 있어요. 클로드 사용 한도나 로그인을 확인해 주세요.')
  })

  it('are told once per stop: again only after the CLI answered somebody in between', async () => {
    settings({ toldAt: minutesAgo(20) })
    db.answered.mockResolvedValue({ id: 'log' })
    expect(await tellStaffOfLateReplies(3, NOW)).toBe(false)

    settings({ toldAt: minutesAgo(90) })
    db.answered.mockResolvedValue(null)
    expect(await tellStaffOfLateReplies(3, NOW)).toBe(false)
    expect(db.answered.mock.calls.at(-1)![0].where).toMatchObject({ createdAt: { gt: minutesAgo(90) } })
    expect(db.push).not.toHaveBeenCalled()

    db.answered.mockResolvedValue({ id: 'log' })
    expect(await tellStaffOfLateReplies(3, NOW)).toBe(true)
  })

  it('are not one missed try: they have to stay late for three minutes', async () => {
    expect(await tellStaffOfLateReplies(0, minutesAgo(2))).toBe(false)
    for (const minute of [2, 1, 0]) expect(await tellStaffOfLateReplies(1, minutesAgo(minute))).toBe(false)
    expect(db.setting).not.toHaveBeenCalled()
    expect(await tellStaffOfLateReplies(1, new Date(NOW.getTime() + 60_000))).toBe(true)
  })

  it('cost nothing while none is late, and never break the run', async () => {
    expect(await tellStaffOfLateReplies(0, NOW)).toBe(false)
    expect(db.setting).not.toHaveBeenCalled()
    await tellStaffOfLateReplies(2, minutesAgo(3))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    db.push.mockRejectedValueOnce(new Error('apns down'))
    expect(await tellStaffOfLateReplies(2, NOW)).toBe(false)
  })
})
