import { describe, expect, it } from 'vitest'
import { isManToWoman, readDmOpenCoins, readDmOpenFreeRooms, readDmOpenRefundHours } from '@/server/dm-open-charge'
import { parseDmOpenAnswer } from './dm-open-coins'

describe('dm open coins', () => {
  it('reads the price and the wait, off when asked', () => {
    expect(readDmOpenCoins({} as unknown as NodeJS.ProcessEnv)).toBe(100)
    expect(readDmOpenCoins({ DM_OPEN_COINS: '300' } as unknown as NodeJS.ProcessEnv)).toBe(300)
    expect(readDmOpenCoins({ DM_OPEN_COINS: 'off' } as unknown as NodeJS.ProcessEnv)).toBeNull()
    expect(readDmOpenCoins({ DM_OPEN_COINS: '0' } as unknown as NodeJS.ProcessEnv)).toBeNull()
    expect(readDmOpenRefundHours({} as unknown as NodeJS.ProcessEnv)).toBe(48)
    expect(readDmOpenRefundHours({ DM_OPEN_REFUND_HOURS: '24' } as unknown as NodeJS.ProcessEnv)).toBe(24)
  })

  // Owner, 2026-12-31: "3명 무료로".
  it('leaves the first three rooms free', () => {
    const env = (value?: string) => ({ DM_OPEN_FREE_ROOMS: value } as unknown as NodeJS.ProcessEnv)
    expect([env(), env('5'), env('0'), env('x')].map(readDmOpenFreeRooms)).toEqual([3, 5, 0, 3])
  })

  it('is asked of a man writing to a woman, and of nobody else', () => {
    expect(isManToWoman('male', 'female')).toBe(true)
    expect(isManToWoman('male', 'male')).toBe(false)
    expect(isManToWoman('female', 'female')).toBe(false)
    expect(isManToWoman('female', 'male')).toBe(false)
    expect(isManToWoman(null, 'female')).toBe(false)
  })

  it('reads the server question, and nothing else', () => {
    expect(parseDmOpenAnswer(402, { error: 'dm_open_price', coins: 500, refundHours: 48, balance: 900, freeBalance: 700 })).toEqual({ kind: 'price', coins: 500, refundHours: 48, balance: 900, freeBalance: 700 })
    expect(parseDmOpenAnswer(402, { error: 'dm_open_coins_short', coins: 500, refundHours: 48, balance: 120 })?.kind).toBe('short')
    expect(parseDmOpenAnswer(402, { error: 'coins_insufficient' })).toBeNull()
    expect(parseDmOpenAnswer(429, { error: 'dm_open_price', coins: 500 })).toBeNull()
  })
})
