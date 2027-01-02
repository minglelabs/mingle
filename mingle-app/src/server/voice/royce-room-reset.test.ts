import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ settings: [] as Array<{ key: string; value: unknown }>, update: vi.fn(), upsert: vi.fn(), room: vi.fn() }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    adminSetting: { findMany: async () => mocks.settings, upsert: mocks.upsert },
    appConversationChannel: { findUnique: mocks.room },
    appMessage: { updateMany: mocks.update },
  },
}))

import { forgetRoyceRoomIds, readRoomClearedAtMs } from '@/server/voice/royce-room-id'
import { lastKstMidnight, resetRoyceRoomWhenDue } from '@/server/voice/royce-room-reset'

const kst = (text: string) => Date.parse(`${text}+09:00`)
const settings = (clearedAt?: number) => {
  mocks.settings = [
    { key: 'royce_voice_room_conversation_id', value: 'royce-room' },
    ...(clearedAt ? [{ key: 'royce_voice_room_cleared_at', value: clearedAt }] : []),
  ]
  forgetRoyceRoomIds()
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.update.mockResolvedValue({ count: 3 })
  mocks.room.mockResolvedValue({ sessionKey: 'session' })
})

describe("the daily reset of Royce's voice room", () => {
  it('counts days by midnight in Korea', () => {
    expect(lastKstMidnight(kst('2027-01-04T00:00:00'))).toBe(kst('2027-01-04T00:00:00'))
    expect(lastKstMidnight(kst('2027-01-04T23:59:59'))).toBe(kst('2027-01-04T00:00:00'))
    expect(lastKstMidnight(kst('2027-01-04T08:30:00'))).toBe(kst('2027-01-04T00:00:00'))
  })

  it('empties the room at once the first time', async () => {
    settings()
    const now = kst('2027-01-03T00:40:00')
    expect(await resetRoyceRoomWhenDue(now)).toEqual({ hidden: 3, clearedAtMs: now })
    expect(mocks.update.mock.calls[0][0]).toMatchObject({ where: { sessionKey: 'session', createdAt: { lt: new Date(now) } }, data: { isDeleted: true } })
    expect(mocks.upsert.mock.calls[0][0]).toMatchObject({ update: { value: now } })
  })

  it('waits for the next midnight, then cuts exactly there, also when it runs late', async () => {
    settings(kst('2027-01-03T00:40:00'))
    expect(await resetRoyceRoomWhenDue(kst('2027-01-03T23:59:00'))).toBeNull()
    expect(mocks.update).not.toHaveBeenCalled()
    forgetRoyceRoomIds()
    expect(await resetRoyceRoomWhenDue(kst('2027-01-04T00:12:00'))).toEqual({ hidden: 3, clearedAtMs: kst('2027-01-04T00:00:00') })
  })

  it('is tried again when the messages could not be hidden', async () => {
    settings()
    mocks.update.mockRejectedValue(new Error('down'))
    await expect(resetRoyceRoomWhenDue()).rejects.toThrow('down')
    expect(mocks.upsert).not.toHaveBeenCalled()
  })

  it('touches no other room', async () => {
    settings(5)
    expect(await readRoomClearedAtMs('royce-room')).toBe(5)
    expect(await readRoomClearedAtMs('another')).toBeNull()
  })
})
