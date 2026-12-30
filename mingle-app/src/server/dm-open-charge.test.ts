import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ count: vi.fn(), createMany: vi.fn(), users: vi.fn(), user: vi.fn(), follow: vi.fn(), wallet: vi.fn(), locked: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: {
  dmOpenCharge: { count: m.count, createMany: m.createMany },
  user: { findMany: m.users, findUnique: m.user },
  userFollow: { findFirst: m.follow },
} }))
vi.mock('@/server/coins/config', () => ({ resolveUserCoinBillingMode: () => 'enforce' }))
vi.mock('@/server/coins/wallet', () => ({ getCoinWallet: m.wallet }))
vi.mock('@/server/coins/ledger', () => ({ grantLot: vi.fn(), takeFromLots: vi.fn(), withLockedWallet: m.locked }))

import { chargeDmOpen, isBeforeFirstPaidRoom, quoteDmOpen, readNewChatPrice } from './dm-open-charge'

const person = (id: string, gender: string) => ({ id, gender, isOperator: false, isOfficial: false })

describe('a man\'s first rooms with women', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    m.users.mockResolvedValue([person('man', 'male'), person('woman', 'female')])
    m.follow.mockResolvedValue(null)
    m.wallet.mockResolvedValue({ balance: 0, freeBalance: 0 })
  })

  it('are free three times, with an empty wallet too; the fourth has a price', async () => {
    for (const opened of [0, 1, 2]) {
      m.count.mockResolvedValue(opened)
      expect((await quoteDmOpen('man', 'woman'))?.coins, String(opened)).toBe(0)
    }
    m.count.mockResolvedValue(3)
    expect(await quoteDmOpen('man', 'woman')).toEqual({ coins: 100, refundHours: 48, balance: 0, freeBalance: 0 })
    // Only the free ones are counted, not rooms he paid for before.
    expect(m.count).toHaveBeenCalledWith({ where: { senderUserId: 'man', outcome: 'free' } })
  })

  it('use none up when the room was free anyway', async () => {
    m.count.mockResolvedValue(0)
    m.follow.mockResolvedValue({ id: 'f' })
    expect(await quoteDmOpen('man', 'woman')).toBeNull()
    m.follow.mockResolvedValue(null)
    m.users.mockResolvedValue([person('man', 'female'), person('woman', 'female')])
    expect(await quoteDmOpen('man', 'woman')).toBeNull()
  })

  it('are written down once, settled, without touching the wallet', async () => {
    const now = new Date('2026-12-31T00:00:00Z')
    await chargeDmOpen({ userId: 'man', targetUserId: 'woman', channelId: 'room', coins: 0, now })
    expect(m.locked).not.toHaveBeenCalled()
    expect(m.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ channelId: 'room', chargedMicro: 0n, settledAt: now, outcome: 'free' })],
      skipDuplicates: true,
    })
  })

  it('have a price in the store for men only', async () => {
    m.user.mockResolvedValue({ gender: 'male' })
    expect(await readNewChatPrice('man')).toEqual({ coins: 100, refundHours: 48 })
    m.user.mockResolvedValue({ gender: 'female' })
    expect(await readNewChatPrice('woman')).toBeNull()
  })

  it('keep the stamp card away until they are used, from men only', async () => {
    m.user.mockResolvedValue({ gender: 'male' })
    m.count.mockResolvedValue(2)
    expect(await isBeforeFirstPaidRoom('man')).toBe(true)
    m.count.mockResolvedValue(3)
    expect(await isBeforeFirstPaidRoom('man')).toBe(false)
    m.user.mockResolvedValue({ gender: 'female' })
    m.count.mockResolvedValue(0)
    expect(await isBeforeFirstPaidRoom('woman')).toBe(false)
  })
})
