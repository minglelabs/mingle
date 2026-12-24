import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { countRestartTap, ONBOARDING_RESTART_WINDOW_MS, wipeFirstRunState } from '@/lib/onboarding-restart'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

function memoryStorage(initial: Record<string, string>) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    get length() {
      return data.size
    },
    key: (index: number) => [...data.keys()][index] ?? null,
    removeItem: (key: string) => void data.delete(key),
    setItem: (key: string, value: string) => void data.set(key, value),
  }
}

// Owner, 2026-12-01: a phone that already signed in can see the first run again.
describe('onboarding restart (five taps on the sign-in screen icon)', () => {
  it('restarts on the fifth tap in a row, not on slow or fewer taps', () => {
    let taps: number[] = []
    let restart = false
    for (const at of [0, 300, 600, 900]) ({ taps, restart } = countRestartTap(taps, at))
    expect(restart).toBe(false)
    ;({ taps, restart } = countRestartTap(taps, 1200))
    expect(restart).toBe(true)
    expect(taps).toEqual([])

    // Four quick taps, a pause longer than the window, then one more: no restart.
    taps = [0, 300, 600, 900]
    expect(countRestartTap(taps, 900 + ONBOARDING_RESTART_WINDOW_MS + 600).restart).toBe(false)
  })

  it("wipes this install's own state and keeps the keychain note from being applied again", () => {
    const storage = memoryStorage({
      'mingle:last-sign-in-method:v1': 'phone',
      'mingle.firstRun.exploreAfterSignUpAt': '1',
      'mingle_demo_language_onboarding_confirmed_v1': '1',
      'mingle.onboarding.haveAccount.v1': '1',
      'ph_phc_posthog': 'kept',
    })
    expect(wipeFirstRunState(storage)).toBe(4)
    expect([...storage.data.keys()].sort()).toEqual(['mingle.accountHint.applied.v1', 'ph_phc_posthog'])
    expect(storage.data.get('mingle.accountHint.applied.v1')).toBe('1')
    // The same key the keychain note checks before it skips the questions.
    expect(read('./account-hint.ts')).toContain('const APPLIED_KEY = "mingle.accountHint.applied.v1";')
  })

  it('is on the sign-in screen icon only', () => {
    const home = read('../components/mingle-home.tsx')
    expect(home).toContain('data-qa="login-brand-icon"')
    expect(home).toContain('onClick={handleBrandIconTap}')
    expect(home).toContain('restartOnboarding(props.locale)')
  })
})
