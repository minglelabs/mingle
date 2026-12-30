import { describe, expect, it, vi } from 'vitest'

vi.mock('sonner', () => ({ toast: vi.fn() }))
const wallet = vi.hoisted(() => ({ current: null as unknown, loaded: null as unknown }))
vi.mock('./coin-wallet-client', () => ({
  getCoinWalletState: () => ({ status: 'ready', wallet: wallet.current }),
  isCoinBillingActive: (value: { billingMode?: string } | null) => value?.billingMode === 'enforce',
  isUsageFree: (value: { freeUsage?: { over: boolean } } | null) => Boolean(value?.freeUsage && !value.freeUsage.over),
  refreshCoinWallet: async () => { wallet.current = wallet.loaded },
}))

import { buildCoinRateToast, claimCoinRateToast, coinRatePerMinute, resetCoinRateToastsSeenForTest, showCoinRateToast } from './coin-rate-toast'
import { toast } from 'sonner'

const rates = { sttCoinsPerMinute: 10, voiceWithTtsCoinsPerMinute: 16.4, ttsCoinsPerAudioMinute: 17.5 }

describe('coin rate toast', () => {
  it('prices speech and captions by the voice rate, read-aloud by the audio rate, in whole Hash', () => {
    expect(coinRatePerMinute('speech', rates)).toBe(10)
    expect(coinRatePerMinute('voice_caption', rates)).toBe(10)
    expect(coinRatePerMinute('read_aloud', rates)).toBe(18)
    expect(coinRatePerMinute('voice_listen', rates)).toBe(18)
    expect(coinRatePerMinute('speech', undefined)).toBe(0)
  })

  it('names the switch and its rate when it goes on, and that it stopped when it goes off', () => {
    expect(buildCoinRateToast({ feature: 'speech', on: true, rates, locale: 'ko' })).toBe('음성 인식 켜짐 · 1분에 약 10해씨')
    expect(buildCoinRateToast({ feature: 'speech', on: false, rates, locale: 'ko' })).toBe('음성 인식 꺼짐 · 해씨가 더 빠지지 않아요')
    expect(buildCoinRateToast({ feature: 'read_aloud', on: true, rates, locale: 'en' })).toBe('Translation read aloud on · about 18 Hash a minute')
  })

  it('says nothing about a rate it does not know', () => {
    expect(buildCoinRateToast({ feature: 'speech', on: true, rates: undefined, locale: 'ko' })).toBeNull()
  })

  it('shows each switch and direction once, then never again', () => {
    resetCoinRateToastsSeenForTest()
    expect(claimCoinRateToast('speech', true)).toBe(true)
    expect(claimCoinRateToast('speech', true)).toBe(false)
    expect(claimCoinRateToast('speech', false)).toBe(true)
    expect(claimCoinRateToast('speech', false)).toBe(false)
    expect(claimCoinRateToast('read_aloud', true)).toBe(true)
    expect(claimCoinRateToast('read_aloud', true)).toBe(false)
  })

  it('tells of voice talk translation every time it goes on, also before the wallet is loaded', async () => {
    resetCoinRateToastsSeenForTest()
    vi.mocked(toast).mockClear()
    const paid = { billingMode: 'enforce', exhausted: false, rates }
    wallet.loaded = paid
    showCoinRateToast('voice_caption', true, 'ko')
    await Promise.resolve(); await Promise.resolve()
    expect(toast).toHaveBeenCalledTimes(1)
    showCoinRateToast('voice_caption', true, 'ko')
    expect(toast).toHaveBeenCalledTimes(2)
    showCoinRateToast('voice_caption', false, 'ko')
    showCoinRateToast('voice_caption', false, 'ko')
    expect(toast).toHaveBeenCalledTimes(3)
    showCoinRateToast('speech', true, 'ko')
    showCoinRateToast('speech', true, 'ko')
    expect(toast).toHaveBeenCalledTimes(4)
  })

  it('says no price while use is free (2026-12-30)', () => {
    resetCoinRateToastsSeenForTest()
    vi.mocked(toast).mockClear()
    wallet.current = { billingMode: 'enforce', rates, freeUsage: { over: false } } as never
    showCoinRateToast('speech', true, 'ko')
    expect(toast).not.toHaveBeenCalled()
    wallet.current = { billingMode: 'enforce', rates, freeUsage: { over: true } } as never
    showCoinRateToast('speech', true, 'ko')
    expect(toast).toHaveBeenCalledTimes(1)
  })
})
