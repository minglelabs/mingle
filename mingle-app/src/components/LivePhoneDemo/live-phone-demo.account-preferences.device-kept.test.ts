import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildHydratedAccountPreferences, keepDeviceAccountPreferences } from './live-phone-demo.account-preferences'

const liveDemoSource = readFileSync(new URL('./LivePhoneDemo.tsx', import.meta.url), 'utf8')

// QA 12-12 (iPhone 3/3, then Galaxy): keyboard mode was not kept. The app's API
// answers without an input mode, which was read as the default and written
// over the phone's own choice; the next open of a room took "voice" from there.
describe('what the account preferences answer does not carry', () => {
  // The app's versioned API: no inputMode, speakerEnabled or echoAllowed.
  const appAnswer = { textSizeLevel: 3, bubbleDisplayMode: 'expanded' }

  it('stays as this phone has it', () => {
    const hydrated = buildHydratedAccountPreferences(appAnswer, false)
    expect(hydrated.inputMode).toBe('voice')
    const kept = keepDeviceAccountPreferences(hydrated, appAnswer, { inputMode: 'text', speakerEnabled: true, echoAllowed: false })
    expect(kept.inputMode).toBe('text')
    expect(kept.speakerEnabled).toBe(true)
    expect(kept.echoAllowed).toBe(false)
    // Everything the answer did carry is the server's.
    expect(kept.textSizeLevel).toBe(3)
  })

  it('is the server\'s when the answer carries it (the web API)', () => {
    const webAnswer = { ...appAnswer, inputMode: 'voice', speakerEnabled: false, echoAllowed: true }
    const kept = keepDeviceAccountPreferences(buildHydratedAccountPreferences(webAnswer, false), webAnswer, { inputMode: 'text', speakerEnabled: true, echoAllowed: false })
    expect(kept.inputMode).toBe('voice')
    expect(kept.speakerEnabled).toBe(false)
    expect(kept.echoAllowed).toBe(true)
  })

  it('falls back to the default only when the phone has nothing either', () => {
    const hydrated = buildHydratedAccountPreferences(appAnswer, false)
    expect(keepDeviceAccountPreferences(hydrated, appAnswer, null)).toEqual(hydrated)
    expect(keepDeviceAccountPreferences(hydrated, appAnswer, { inputMode: undefined })).toEqual(hydrated)
  })

  it('is what the room writes to the phone\'s cache after reading the server', () => {
    const start = liveDemoSource.indexOf('const hydratedPreferences = keepDeviceAccountPreferences(')
    expect(start).toBeGreaterThan(0)
    const before = liveDemoSource.slice(start - 420, start)
    expect(before).toContain('readCachedAccountPreferencesSnapshot(')
    expect(before).toContain('?.preferences ?? { inputMode: persistedInputModeRef.current ?? undefined }')
    expect(liveDemoSource.slice(start, start + 700)).toContain('preferences: hydratedPreferences,')
  })
})
