import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { resolveCoinBillingMode, resolveUserCoinBillingMode } from './config'
import { isInternalCoinRequestAuthorized, mintSttBillingToken, mintSttTrialToken, verifySttBillingToken, verifySttTrialToken } from './stt-token'

describe('STT billing token', () => {
  const previous = process.env.COIN_INTERNAL_SECRET
  beforeEach(() => {
    process.env.COIN_INTERNAL_SECRET = 'test-secret'
  })
  afterEach(() => {
    process.env.COIN_INTERNAL_SECRET = previous
  })

  it('round-trips the user id', () => {
    const token = mintSttBillingToken('user-1', 1_000)
    expect(verifySttBillingToken(token, 2_000)).toEqual({ userId: 'user-1' })
  })

  it('rejects expired, tampered and foreign-secret tokens', () => {
    const token = mintSttBillingToken('user-1', 1_000)!
    expect(verifySttBillingToken(token, 1_000 + 13 * 60 * 60 * 1000)).toBeNull()
    const [body, signature] = token.split('.')
    const forgedBody = Buffer.from(JSON.stringify({ u: 'user-2', exp: 9e15 })).toString('base64url')
    expect(verifySttBillingToken(`${forgedBody}.${signature}`, 2_000)).toBeNull()
    expect(verifySttBillingToken(`${body}.${signature}x`, 2_000)).toBeNull()
    expect(verifySttBillingToken(undefined)).toBeNull()
    process.env.COIN_INTERNAL_SECRET = 'other-secret'
    expect(verifySttBillingToken(token, 2_000)).toBeNull()
  })

  // Owner, 2026-12-01: the speak trial before sign-in stopped at Start, because
  // mingle-stt refuses a connection with no token once billing is enforced.
  it('gives the signed-out speak trial its own short token, never a billing identity', () => {
    const trial = mintSttTrialToken(1_000)!
    expect(verifySttTrialToken(trial, 2_000)).toBe(true)
    expect(verifySttTrialToken(trial, 1_000 + 31 * 60 * 1000)).toBe(false)
    expect(verifySttBillingToken(trial, 2_000)).toBeNull()
    expect(verifySttTrialToken(mintSttBillingToken('user-1', 1_000), 2_000)).toBe(false)
    expect(verifySttTrialToken(`${trial}x`, 2_000)).toBe(false)
    const controller = readFileSync(new URL('../api/controllers/shared/coins-controller.ts', import.meta.url), 'utf8')
    expect(controller).toContain("return json({ error: 'unauthorized', sttBillingToken: trialToken }, 401)")
    expect(controller).toContain('return json({ balanceExhausted: false, billable: false, maxSeconds: STT_TRIAL_MAX_SECONDS })')
    const client = readFileSync(new URL('../../lib/coin-wallet-client.ts', import.meta.url), 'utf8')
    expect(client).toContain('sttBillingToken = typeof data?.sttBillingToken === "string" ? data.sttBillingToken : null;')
  })

  it('is disabled without a secret', () => {
    process.env.COIN_INTERNAL_SECRET = ''
    expect(mintSttBillingToken('user-1')).toBeNull()
    expect(isInternalCoinRequestAuthorized('Bearer ')).toBe(false)
  })

  it('authorizes only the exact bearer secret', () => {
    expect(isInternalCoinRequestAuthorized('Bearer test-secret')).toBe(true)
    expect(isInternalCoinRequestAuthorized('Bearer test-secreT')).toBe(false)
    expect(isInternalCoinRequestAuthorized(null)).toBe(false)
  })
})

describe('resolveCoinBillingMode', () => {
  it('is off unless explicitly enabled', () => {
    expect(resolveCoinBillingMode(undefined)).toBe('off')
    expect(resolveCoinBillingMode('0')).toBe('off')
    expect(resolveCoinBillingMode('shadow')).toBe('shadow')
    expect(resolveCoinBillingMode('1')).toBe('enforce')
    expect(resolveCoinBillingMode('TRUE')).toBe('enforce')
  })
})

describe('resolveUserCoinBillingMode', () => {
  const previous = { mode: process.env.COIN_BILLING_ENABLED, ids: process.env.COIN_ENFORCE_USER_IDS }
  afterEach(() => {
    process.env.COIN_BILLING_ENABLED = previous.mode
    process.env.COIN_ENFORCE_USER_IDS = previous.ids
  })

  it('enforces only the listed accounts while the service is in shadow mode', () => {
    process.env.COIN_BILLING_ENABLED = 'shadow'
    process.env.COIN_ENFORCE_USER_IDS = ' review-user , qa-user'
    expect(resolveUserCoinBillingMode('review-user')).toBe('enforce')
    expect(resolveUserCoinBillingMode('qa-user')).toBe('enforce')
    expect(resolveUserCoinBillingMode('someone-else')).toBe('shadow')
    expect(resolveUserCoinBillingMode(null)).toBe('shadow')
  })

  it('never turns billing on when it is off', () => {
    process.env.COIN_BILLING_ENABLED = ''
    process.env.COIN_ENFORCE_USER_IDS = 'review-user'
    expect(resolveUserCoinBillingMode('review-user')).toBe('off')
  })
})
