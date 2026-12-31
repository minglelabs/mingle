import { beforeEach, describe, expect, it, vi } from 'vitest'

const findFirst = vi.hoisted(() => vi.fn())
vi.mock('@/lib/prisma', () => ({ prisma: { appVoiceCall: { findFirst } } }))

import { startedVoiceCallJustBefore } from './voice-call-push-repeat'

const now = new Date('2027-01-01T00:00:00.000Z')
const ask = () => startedVoiceCallJustBefore({ channelId: 'room', starterUserId: 'guest', callId: 'new', now })

describe('a voice talk started again right away', () => {
  beforeEach(() => findFirst.mockReset())

  it('looks for another call of the same person in the room in the last 5 minutes', async () => {
    findFirst.mockResolvedValue({ id: 'old' })
    expect(await ask()).toBe(true)
    expect(findFirst).toHaveBeenCalledWith({
      where: { channelId: 'room', startedByUserId: 'guest', id: { not: 'new' }, startedAt: { gte: new Date('2026-12-31T23:55:00.000Z') } },
      select: { id: true },
    })
  })

  it('is false for the first one', async () => {
    findFirst.mockResolvedValue(null)
    expect(await ask()).toBe(false)
  })
})
