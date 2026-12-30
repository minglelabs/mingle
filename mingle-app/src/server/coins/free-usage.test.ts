import { beforeEach, describe, expect, it, vi } from 'vitest'

// Translation and interpreting are free up to a day's limit (owner, 2026-12-30).

const db = vi.hoisted(() => ({ usedMicro: 0n, charges: [] as Array<Record<string, unknown>>, transactions: 0, walletMicro: 0n }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    $queryRaw: async () => [{ used: db.usedMicro }],
    $transaction: async () => { db.transactions += 1; throw new Error('wallet touched') },
    appCoinWallet: { findUnique: async () => ({ balanceMicro: db.walletMicro }) },
    appCoinPricingRate: {
      findMany: async () => [{ id: 'r', kind: 'translation', model: '*', unit: 'message', usdMicroPerMillionUnits: 200_000_000n, marginBps: 15_000, effectiveFrom: new Date(0), effectiveTo: null }],
    },
    appCoinUsageCharge: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        if (db.charges.some((row) => row.idempotencyKey === data.idempotencyKey)) throw Object.assign(new Error('unique'), { code: 'P2002' })
        db.charges.push(data)
        return { id: 'c' }
      },
    },
  },
}))

import { describeFreeUsage, isUsageFreeFor, resolveFreeUsageLimits } from './free-usage'
import { canSpendCoins, chargeCoinUsage } from './wallet'

const COIN = 1_000_000n
const message = (key: string) => ({ userId: 'u', kind: 'translation' as const, units: { message: 1 }, idempotencyKey: key })

beforeEach(() => {
  db.usedMicro = 0n; db.charges = []; db.transactions = 0; db.walletMicro = 0n
  vi.stubEnv('COIN_BILLING_ENABLED', '1')
  vi.stubEnv('COIN_FREE_USAGE_COINS', '')
  vi.stubEnv('COIN_FREE_USAGE_MAX_COINS', '')
})

describe('free usage', () => {
  it('reads its limits, and can be turned off', () => {
    expect(resolveFreeUsageLimits({})).toEqual({ dailyMicro: 1_000n * COIN, maxMicro: 3_000n * COIN })
    expect(resolveFreeUsageLimits({ COIN_FREE_USAGE_COINS: '500', COIN_FREE_USAGE_MAX_COINS: '200' })).toEqual({ dailyMicro: 500n * COIN, maxMicro: 500n * COIN })
    expect(resolveFreeUsageLimits({ COIN_FREE_USAGE_COINS: 'off' })).toBeNull()
    expect(resolveFreeUsageLimits({ COIN_FREE_USAGE_COINS: '0' })).toBeNull()
  })

  it('tops up past the usual day, and ends past the most', () => {
    const limits = resolveFreeUsageLimits({})!
    expect(describeFreeUsage(565n * COIN, limits)).toEqual({ usedCoins: 565, extended: false, over: false })
    expect(describeFreeUsage(1_000n * COIN, limits)).toEqual({ usedCoins: 1_000, extended: true, over: false })
    expect(describeFreeUsage(3_000n * COIN, limits)).toEqual({ usedCoins: 3_000, extended: false, over: true })
  })

  it('writes the use down with its cost and leaves an empty wallet alone', async () => {
    expect(await canSpendCoins('u')).toBe(true)
    const result = await chargeCoinUsage(message('a'))
    expect(result).toMatchObject({ applied: true, chargedMicro: 0n, uncollectedMicro: 0n, balanceExhausted: false, wallet: null })
    expect(db.charges).toHaveLength(1)
    expect(db.charges[0]).toMatchObject({ userId: 'u', chargedMicro: 0n, costUsdMicro: 200n, marginBps: 15_000 })
    expect(db.transactions).toBe(0)
    expect(await chargeCoinUsage(message('a'))).toMatchObject({ applied: false, duplicate: true })
  })

  it('goes back to the wallet once the most is used, or when it is turned off', async () => {
    db.usedMicro = 3_000n * COIN
    expect(await isUsageFreeFor('u')).toBe(false)
    await expect(chargeCoinUsage(message('b'))).rejects.toThrow('wallet touched')
    db.walletMicro = 5n * COIN
    expect(await canSpendCoins('u')).toBe(true)
    db.usedMicro = 0n
    vi.stubEnv('COIN_FREE_USAGE_COINS', 'off')
    await expect(chargeCoinUsage(message('c'))).rejects.toThrow('wallet touched')
  })
})
