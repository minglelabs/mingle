import { describe, expect, it } from 'vitest'
import { getFreeUsageCopy } from '@/i18n/free-usage-copy'
import { isUsageFree, showsCoinBalance, type CoinWallet } from './coin-wallet-client'

const wallet = (extra: Partial<CoinWallet> = {}): CoinWallet => ({
  billingMode: 'enforce', balance: 1000, freeBalance: 1000, paidBalance: 0, nextDailyGrantAt: '', dailyFreeFull: false, dailyFreeCap: 0, lowBalance: false, exhausted: false,
  freeUsage: { usedCoins: 3, extended: false, over: false }, ...extra,
})

describe('while use is free', () => {
  it('shows no balance, except to those who bought Hash', () => {
    expect(isUsageFree(wallet())).toBe(true)
    expect(showsCoinBalance(wallet())).toBe(false)
    expect(showsCoinBalance(wallet({ paidBalance: 10 }))).toBe(true)
  })

  it('shows it again when the free use is over, or not offered', () => {
    expect(showsCoinBalance(wallet({ freeUsage: { usedCoins: 3000, extended: false, over: true } }))).toBe(true)
    expect(showsCoinBalance(wallet({ freeUsage: null }))).toBe(true)
    expect(showsCoinBalance(wallet({ freeUsage: undefined }))).toBe(true)
    expect(showsCoinBalance(wallet({ billingMode: 'off', freeUsage: null }))).toBe(false)
  })

  it('has its words in every store language', () => {
    const korean = getFreeUsageCopy('ko')
    for (const locale of ['en', 'ja', 'zh-CN', 'zh-TW', 'fr', 'de', 'es', 'pt', 'it', 'ru', 'ar', 'hi', 'th', 'vi'] as const) {
      expect(getFreeUsageCopy(locale).toppedUp).toBeTruthy()
      expect(getFreeUsageCopy(locale).storeTitle).not.toBe(korean.storeTitle)
    }
  })
})
