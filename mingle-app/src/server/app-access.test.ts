import { describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ findUnique: vi.fn(), updateMany: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: { user: { findUnique: db.findUnique, updateMany: db.updateMany } } }))
vi.mock('@/server/referral', () => ({ ReferralError: class extends Error {}, redeemReferralCode: vi.fn() }))

import { readRequestCountry } from '@/server/request-country'
import { isPhoneRequiredGender, isReviewAccount, needsPhoneNumber, readAppAccess, resolveAppAccess } from '@/server/app-access'

// Owner, 2026-12-04: Korean men verify their number at sign-up; women are not asked.
describe('required number by gender', () => {
  it('is for men by default, everyone with "*"', () => {
    const env = {} as NodeJS.ProcessEnv
    expect(isPhoneRequiredGender('male', env)).toBe(true)
    expect(isPhoneRequiredGender('female', env)).toBe(false)
    expect(isPhoneRequiredGender(null, env)).toBe(false)
    expect(isPhoneRequiredGender('female', { PHONE_REQUIRED_GENDERS: '*' } as unknown as NodeJS.ProcessEnv)).toBe(true)
  })
})

const newUser = {
  createdAt: new Date('2026-12-01T00:00:00Z'),
  referredByUserId: null,
  isOperator: false,
  isOfficial: false,
  phoneE164: '+821012345678',
  email: null,
}
const gate = { INVITE_GATE: 'on', INVITE_GATE_SINCE: '2026-11-20T00:00:00Z' } as unknown as NodeJS.ProcessEnv

describe('invite gate', () => {
  it('lets everyone in while it is off', () => {
    expect(resolveAppAccess(newUser, {} as NodeJS.ProcessEnv)).toEqual({ allowed: true, reason: 'gate_off' })
  })

  it('asks a new account without an invite for one', () => {
    expect(resolveAppAccess(newUser, gate)).toEqual({ allowed: false, reason: 'needs_invite' })
  })

  it('lets in invited, earlier and staff accounts', () => {
    expect(resolveAppAccess({ ...newUser, referredByUserId: 'u1' }, gate).reason).toBe('invited')
    expect(resolveAppAccess({ ...newUser, createdAt: new Date('2026-11-01T00:00:00Z') }, gate).reason).toBe('existing')
    expect(resolveAppAccess({ ...newUser, isOperator: true }, gate).reason).toBe('staff')
  })

  it('keeps a waitlisted account out until an admin lets it in', () => {
    const waiting = { ...newUser, waitlistedAt: new Date('2026-12-02T00:00:00Z') }
    expect(resolveAppAccess(waiting, gate)).toEqual({ allowed: false, reason: 'waitlisted' })
    expect(resolveAppAccess({ ...waiting, accessGrantedAt: new Date('2026-12-03T00:00:00Z') }, gate))
      .toEqual({ allowed: true, reason: 'granted' })
  })

  it('asks only people using the app in Korean, by default', () => {
    expect(resolveAppAccess(newUser, gate, 'ko').reason).toBe('needs_invite')
    expect(resolveAppAccess(newUser, gate, 'ko-KR').reason).toBe('needs_invite')
    expect(resolveAppAccess(newUser, gate, 'en')).toEqual({ allowed: true, reason: 'other_locale' })
    expect(resolveAppAccess(newUser, gate, 'ja').reason).toBe('other_locale')
    // No language sent: gated, so an old app cannot slip past.
    expect(resolveAppAccess(newUser, gate, null).reason).toBe('needs_invite')
  })

  it('follows INVITE_GATE_LOCALES, where * means every language', () => {
    const jaToo = { ...gate, INVITE_GATE_LOCALES: 'ko, ja' } as unknown as NodeJS.ProcessEnv
    expect(resolveAppAccess(newUser, jaToo, 'ja').reason).toBe('needs_invite')
    expect(resolveAppAccess(newUser, jaToo, 'en').reason).toBe('other_locale')
    const everyone = { ...gate, INVITE_GATE_LOCALES: '*' } as unknown as NodeJS.ProcessEnv
    expect(resolveAppAccess(newUser, everyone, 'en').reason).toBe('needs_invite')
  })

  it('never asks a store reviewer for an invite', () => {
    const env = { ...gate, PHONE_REVIEW_LOGINS: '+821000000000:123456', REVIEW_ACCOUNT_EMAILS: 'Review@HashChat.app' } as unknown as NodeJS.ProcessEnv
    expect(resolveAppAccess({ ...newUser, phoneE164: '+821000000000' }, env).reason).toBe('review')
    expect(isReviewAccount({ phoneE164: null, email: 'review@hashchat.app' }, env)).toBe(true)
    expect(isReviewAccount({ phoneE164: '+821012345678', email: 'other@hashchat.app' }, env)).toBe(false)
  })
})

describe('waitlist', () => {
  it('puts an account the gate stops on the waitlist by itself', async () => {
    vi.stubEnv('INVITE_GATE', 'on')
    vi.stubEnv('INVITE_GATE_SINCE', '2026-11-20T00:00:00Z')
    db.findUnique.mockResolvedValue({ ...newUser, waitlistedAt: null, accessGrantedAt: null })
    db.updateMany.mockResolvedValue({ count: 1 })
    await expect(readAppAccess('u-new', 'ko')).resolves.toEqual({ allowed: false, reason: 'waitlisted' })
    expect(db.updateMany).toHaveBeenCalledWith({ where: { id: 'u-new', waitlistedAt: null }, data: { waitlistedAt: expect.any(Date) } })

    db.updateMany.mockClear()
    db.findUnique.mockResolvedValue({ ...newUser, referredByUserId: 'u1' })
    await expect(readAppAccess('u-invited', 'ko')).resolves.toEqual({ allowed: true, reason: 'invited' })
    expect(db.updateMany).not.toHaveBeenCalled()
    vi.unstubAllEnvs()
  })
})

describe('required phone number', () => {
  const on = { PHONE_REQUIRED: 'on' } as unknown as NodeJS.ProcessEnv
  const noPhone = { ...newUser, phoneE164: null }

  it('asks nobody while the switch is off', () => {
    expect(needsPhoneNumber(noPhone, {} as NodeJS.ProcessEnv, true)).toBe(false)
  })

  it('asks every account without a verified number, old or new', () => {
    expect(needsPhoneNumber(noPhone, on, true)).toBe(true)
    expect(needsPhoneNumber({ ...noPhone, email: 'someone@example.com' }, on, true)).toBe(true)
  })

  it('lets through an account that has a number, staff and review accounts', () => {
    expect(needsPhoneNumber(newUser, on, true)).toBe(false)
    expect(needsPhoneNumber({ ...noPhone, isOperator: true }, on, true)).toBe(false)
    expect(needsPhoneNumber({ ...noPhone, isOfficial: true }, on, true)).toBe(false)
    const review = { ...on, REVIEW_ACCOUNT_EMAILS: 'review@example.com' } as unknown as NodeJS.ProcessEnv
    expect(needsPhoneNumber({ ...noPhone, email: 'Review@example.com' }, review, true)).toBe(false)
  })

  it('asks nobody while the server cannot send a code', () => {
    expect(needsPhoneNumber(noPhone, on, false)).toBe(false)
  })

  // 2026-11-21: Koreans verify their number first (the SMS provider texts Korean numbers only).
  it('asks only Korean-language accounts by default; PHONE_REQUIRED_LOCALES widens it', () => {
    expect(needsPhoneNumber(noPhone, on, true, 'ko')).toBe(true)
    expect(needsPhoneNumber(noPhone, on, true, 'ko-KR')).toBe(true)
    expect(needsPhoneNumber(noPhone, on, true, 'en')).toBe(false)
    expect(needsPhoneNumber(noPhone, on, true, 'ja')).toBe(false)
    const everyone = { ...on, PHONE_REQUIRED_LOCALES: '*' } as unknown as NodeJS.ProcessEnv
    expect(needsPhoneNumber(noPhone, everyone, true, 'en')).toBe(true)
  })

  // 2026-11-28: "I have no Korean number" skips the number only outside Korea.
  it('still asks for the number in Korea after "no Korean number"; outside Korea it does not', () => {
    expect(needsPhoneNumber(noPhone, on, true, 'ko', false, true)).toBe(true)
    expect(needsPhoneNumber(noPhone, on, true, 'en', false, true)).toBe(true)
    expect(needsPhoneNumber(noPhone, on, true, 'ko', false, false)).toBe(false)
    expect(needsPhoneNumber(noPhone, on, true, 'ko', false, null)).toBe(false)
    expect(needsPhoneNumber(newUser, on, true, 'ko', false, true)).toBe(false)
  })

  it('reads the country of a request from a proxy header or its IP', () => {
    const headers = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null })
    expect(readRequestCountry(headers({ 'cf-ipcountry': 'kr' }))).toBe('KR')
    expect(readRequestCountry(headers({ 'x-forwarded-for': '211.234.10.1, 10.0.0.1' }))).toBe('KR')
    expect(readRequestCountry(headers({ 'x-forwarded-for': '8.8.8.8' }))).toBe('US')
    expect(readRequestCountry(headers({ 'x-forwarded-for': '127.0.0.1' }))).toBeNull()
    expect(readRequestCountry(headers({}))).toBeNull()
  })
})

describe('permanent ban', () => {
  it('stops a banned account, and any ordinary account on a banned device, whatever the gates say', async () => {
    db.findUnique.mockResolvedValue({ ...newUser, bannedAt: new Date() })
    await expect(readAppAccess('u-banned', 'en')).resolves.toEqual({ allowed: false, reason: 'banned' })
    db.findUnique.mockResolvedValue({ ...newUser, bannedAt: null })
    await expect(readAppAccess('u-ok', 'en', { deviceBlocked: true })).resolves.toEqual({ allowed: false, reason: 'banned' })
    await expect(readAppAccess('u-ok', 'en')).resolves.toEqual({ allowed: true, reason: 'gate_off' })
    db.findUnique.mockResolvedValue({ ...newUser, isOperator: true, bannedAt: null })
    await expect(readAppAccess('u-staff', 'en', { deviceBlocked: true })).resolves.toEqual({ allowed: true, reason: 'gate_off' })
  })
})
