import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { FIRST_RUN_ONBOARDING_STEPS } from '@/components/LivePhoneDemo/LanguageOnboardingModal'
import { buildOnboardingFunnel } from './admin-onboarding-funnel'
import { isOnboardingLogStep, isOnboardingRunId, ONBOARDING_FUNNEL_STEPS } from './onboarding-funnel-steps'
import { endOnboardingRun, onboardingRunId } from './onboarding-step-log'

function memoryStorage() {
  const map = new Map<string, string>()
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  }
}

describe('onboarding step log (owner, 2026-12-19)', () => {
  it('lists the questions in the order the onboarding asks them', () => {
    // The men's face check is opened from the photo screen: counted, but no question of its own.
    expect(ONBOARDING_FUNNEL_STEPS.filter((step) => step !== 'selfie-check')).toEqual([...FIRST_RUN_ONBOARDING_STEPS, 'sign-in', 'signed-in'])
    expect(ONBOARDING_FUNNEL_STEPS[ONBOARDING_FUNNEL_STEPS.indexOf('selfie-check') - 1]).toBe('profile-photo')
  })

  it('keeps one run per device until sign-in, and only the questions start one', () => {
    const storage = memoryStorage()
    expect(onboardingRunId(false, storage)).toBeNull()
    const run = onboardingRunId(true, storage)
    expect(isOnboardingRunId(run)).toBe(true)
    expect(onboardingRunId(false, storage)).toBe(run)
    endOnboardingRun(run as string, storage)
    expect(onboardingRunId(false, storage)).toBeNull()
  })

  it('takes only known screens', () => {
    expect(isOnboardingLogStep('have-account')).toBe(true)
    expect(isOnboardingLogStep('anything')).toBe(false)
    expect(isOnboardingRunId("x' or 1=1")).toBe(false)
  })

  it('counts a run where it ended, and a screen it never saw as passed', () => {
    const gender = ONBOARDING_FUNNEL_STEPS.indexOf('gender')
    const done = ONBOARDING_FUNNEL_STEPS.length - 1
    const funnel = buildOnboardingFunnel([
      { group: 'app', last: gender, runs: 2 },
      { group: 'app', last: done, runs: 8 },
      { group: 'web', last: 0, runs: 3 },
    ])
    expect(funnel[0]).toEqual({ step: 'language', app: { reached: 10, left: 0 }, web: { reached: 3, left: 3 } })
    expect(funnel[gender].app).toEqual({ reached: 10, left: 2 })
    expect(funnel[gender + 1].app).toEqual({ reached: 8, left: 0 })
    expect(funnel[done].app).toEqual({ reached: 8, left: 0 })
  })
})
