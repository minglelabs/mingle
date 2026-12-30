import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PRIMARY_UI_LOCALES } from '@/i18n/mingle-locales'
import { PUSH_PROMPT_COPY_LOCALES, resolvePushPromptCopy } from '@/i18n/push-prompt-copy'
import { LS_KEY_PUSH_PROMPT_HOLD_UNTIL, PUSH_PROMPT_HOLD_MS, holdPushPrompt, isPushPromptAsked, isPushPromptHeld, markPushDeviceRegistered, markPushPromptAsked, releasePushPrompt } from './push-prompt'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

function memoryStorage() {
  const map = new Map<string, string>()
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  }
}

// Owner decision, 2026-11-20: a new account lands on Home, and notifications
// are asked after the first conversation, with a reason.
describe('notification prompt timing', () => {
  // 2026-12-05: a test account made on the owner's iPhone held it, and his own account had no push token for a day.
  it('never holds a device that has already registered for pushes, and a registration ends a hold', () => {
    const storage = memoryStorage()
    markPushDeviceRegistered(storage)
    holdPushPrompt(1_000, storage)
    expect(isPushPromptHeld(1_000, storage)).toBe(false)

    const held = memoryStorage()
    holdPushPrompt(1_000, held)
    expect(isPushPromptHeld(1_000, held)).toBe(true)
    markPushDeviceRegistered(held)
    expect(isPushPromptHeld(1_000, held)).toBe(false)
  })

  it('holds a new device for a day, and never holds one that did not go through the onboarding here', () => {
    const storage = memoryStorage()
    expect(isPushPromptHeld(1_000, storage)).toBe(false)
    holdPushPrompt(1_000, storage)
    expect(isPushPromptHeld(1_000, storage)).toBe(true)
    expect(isPushPromptHeld(1_000 + PUSH_PROMPT_HOLD_MS - 1, storage)).toBe(true)
    // Never answered: the hold runs out and the app asks at launch as before.
    expect(isPushPromptHeld(1_000 + PUSH_PROMPT_HOLD_MS, storage)).toBe(false)
  })

  it('keeps the first hold and ends it on release', () => {
    const storage = memoryStorage()
    holdPushPrompt(1_000, storage)
    holdPushPrompt(50_000, storage)
    expect(storage.getItem(LS_KEY_PUSH_PROMPT_HOLD_UNTIL)).toBe(String(1_000 + PUSH_PROMPT_HOLD_MS))
    releasePushPrompt(storage)
    expect(isPushPromptHeld(2_000, storage)).toBe(false)
  })

  it('has the sheet in every app language', () => {
    expect([...PUSH_PROMPT_COPY_LOCALES].sort()).toEqual([...PRIMARY_UI_LOCALES].sort())
    for (const locale of PRIMARY_UI_LOCALES) {
      for (const [key, value] of Object.entries(resolvePushPromptCopy(locale))) expect(value.trim(), `${locale}.${key}`).not.toBe('')
    }
  })

  it('is wired: no system prompt while held, the sheet after leaving a room, then the system prompt on a tap', () => {
    const registration = read('../components/native-push-registration.tsx')
    expect(registration).toContain('if (!isPushPromptHeld()) postNativePushRegister();')
    expect(registration).toContain('document.visibilityState === "visible" && !isPushPromptHeld()')
    const list = read('../components/conversation-list.tsx')
    expect(list).toContain('holdPushPrompt();')
    expect(list).toContain('if (leftARoom && requestPushPrompt()) {')
    // Owner, 2026-12-15: also right after the first message goes out, since most people close the app inside the room.
    expect(read('../components/LivePhoneDemo/use-realtime-stt.ts')).toContain('if (options?.isFinal === true) requestPushPromptAfterSend()')
    const sheet = read('../components/push-permission-prompt.tsx')
    expect(sheet).toContain('releasePushPrompt();')
    expect(sheet).toContain('postNativePushRegister();')
    expect(read('../app/layout.tsx')).toContain('<PushPermissionPrompt />')
  })

  it('sends an account to Home once it has signed in (owner, 2026-12-31; Explore from 12-24, the voice tab from 12-16, Chats from 12-01), with no say-something card anywhere', () => {
    const list = read('../components/conversation-list.tsx')
    expect(list).toContain('const startsOnHome = !options.existingAccount && !hasPendingInvite();')
    // Signed out after the last question: the sign-in screen, never a tab that only asks to sign in.
    expect(list).toContain('const goesToHomeNow = startsOnHome && sessionStatus === "authenticated";')
    expect(list).toContain('if (startsOnHome && !goesToHomeNow) markHomeAfterSignUp();')
    expect(list).toContain('if (goesToHomeNow) router.replace(buildPathWithCurrentSearchParams(homeHref(locale)));')
    // A returning account too, once it is known not to be new.
    expect(list).toMatch(/if \(!hasPendingInvite\(\)\) \{\s*markHomeAfterSignUp\(\);\s*goToHomeAfterSignUp\(\);/)
    // The answers are saved first: leaving the tab stops the save.
    expect(list).toMatch(/syncPendingLanguagePreferences\(\)\.finally\(\(\) => \{\s*if \(!cancelled\) goToHomeAfterSignUp\(\);/)
    expect(list).not.toContain('/voice`')
    expect(read('../app/[locale]/feed/page.tsx')).toContain('<HomeFeedLayer locale={locale} />')
    expect(read('../components/home/home-feed-layer.tsx')).toContain('if (sessionStatus === "authenticated") clearHomeAfterSignUp();')
    // Owner, 2026-12-01: the "say something" card confused people.
    expect(list).not.toContain('firstRunCopy.speakButton')
    expect(read('../components/home/home-feed-layer.tsx')).not.toContain('home-first-speak')
  })

  // Owner, 2026-12-24: agreed on 12-11, the voice test before sign-in is gone.
  it('goes from the last question straight to the sign-in screen', () => {
    const list = read('../components/conversation-list.tsx')
    expect(list).not.toMatch(/speak-?trial/i)
    expect(list).toContain('reportOnboardingStep("sign-in");')
  })

  // Owner, 2026-12-02: the sheet came back every time a room was left.
  it('shows the sheet once per device, whatever the answer', () => {
    const data = new Map<string, string>()
    const storage = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
      removeItem: (key: string) => void data.delete(key),
    }
    expect(isPushPromptAsked(storage)).toBe(false)
    markPushPromptAsked(storage)
    expect(isPushPromptAsked(storage)).toBe(true)
    const lib = read('./push-prompt.ts')
    expect(lib).toContain('return isPushPromptHeld() && !isPushPromptAsked()')
    const sheet = read('../components/push-permission-prompt.tsx')
    expect(sheet).toContain('markPushPromptAsked();')
  })
})

describe('push prompt, owner 2026-12-16', async () => {
  const { consumePushPromptOnLanding, isWebInstallPromptDue, markPushPromptOnLanding, markWebInstallPromptShown } = await import('./push-prompt')
  const memory = () => {
    const map = new Map<string, string>()
    return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) }
  }
  it('opens once right after onboarding', () => {
    const storage = memory()
    expect(consumePushPromptOnLanding(storage)).toBe(false)
    markPushPromptOnLanding(storage)
    expect(consumePushPromptOnLanding(storage)).toBe(true)
    expect(consumePushPromptOnLanding(storage)).toBe(false)
  })
  it('asks a phone browser to install the app, once a day, and never a desktop', () => {
    const storage = memory()
    const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'
    const day = new Date('2026-12-16T03:00:00.000Z')
    expect(isWebInstallPromptDue(day, storage, 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe(false)
    expect(isWebInstallPromptDue(day, storage, iphone)).toBe(true)
    markWebInstallPromptShown(day, storage)
    expect(isWebInstallPromptDue(day, storage, iphone)).toBe(false)
    expect(isWebInstallPromptDue(new Date('2026-12-17T03:00:00.000Z'), storage, iphone)).toBe(true)
  })
})
