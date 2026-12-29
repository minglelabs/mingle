import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { FIRST_RUN_ONBOARDING_STEPS, INVITE_ONBOARDING_STEPS, PROFILE_SETUP_STEPS } from '@/components/LivePhoneDemo/LanguageOnboardingModal'
import { PRIMARY_UI_LOCALES } from '@/i18n/mingle-locales'
import { resolveContactSyncCopy } from '@/i18n/contact-sync-copy'
import { MAJOR_NATIONALITY_CODES, NATIONALITY_COUNTRY_CODES, supportedLanguageNationalityCodes } from '@/lib/nationality'
import { resolvePhoneSignInCopy } from '@/i18n/phone-sign-in-copy'
import { isKoreanAppLocale, resolveIsKorean } from '@/lib/korean-signup'
import { isPhoneRequiredFor } from '@/server/app-access'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

// Who is Korean is asked right after the language, since many Koreans pick
// English. From 2026-11-21 they started with their phone number; since
// 2026-12-30 (owner: "그 필수를 없애줘. 화면도 띄우지 마") nothing asks for it.
describe('Korean sign-up: the nationality is asked, the phone number is not', () => {
  it('asks the nationality with the profile, Korea and the top visitor countries first', () => {
    // Owner, 2026-12-01: the first run asks only what a translation needs; the
    // profile (nationality first) is asked on the first step toward strangers.
    // Owner, 2026-12-02: where they heard of the app is asked here again, and must be answered.
    // Owner, 2026-12-03: one pass again, the whole profile before sign-in.
    // Owner, 2026-12-24: the microphone is asked for when it is first used, not here.
    const profile = ['nationality', 'gender', 'height', 'birth-date']
    expect(FIRST_RUN_ONBOARDING_STEPS).toEqual([
      'language', 'interest-language', ...profile, 'discovery-source', 'profile-photo', 'bio',
    ])
    expect(INVITE_ONBOARDING_STEPS).toEqual(['language', 'interest-language', ...profile, 'profile-photo', 'bio'])
    expect(PROFILE_SETUP_STEPS).toEqual([
      'nationality',
      'gender', 'height', 'birth-date', 'profile-photo', 'bio',
    ])
    // Five on one screen, then the app languages' countries, then the rest.
    expect(MAJOR_NATIONALITY_CODES).toEqual(['KR', 'JP', 'CN', 'TW', 'US'])
    expect(supportedLanguageNationalityCodes(PRIMARY_UI_LOCALES)).toEqual([
      'HK', 'VN', 'PH', 'TH', 'SG', 'ID', 'MY', 'RU', 'AU', 'CA', 'MN', 'IN', 'DE', 'GB', 'FR', 'KZ',
      'ES', 'PT', 'IT', 'SA',
    ])
    for (const code of supportedLanguageNationalityCodes(PRIMARY_UI_LOCALES)) expect(NATIONALITY_COUNTRY_CODES).toContain(code)
  })

  it('goes by the answer, and by the Korean app language only without one', () => {
    expect(resolveIsKorean('yes', 'en')).toBe(true)
    expect(resolveIsKorean('no', 'ko')).toBe(false)
    expect(resolveIsKorean(null, 'ko-KR')).toBe(true)
    expect(resolveIsKorean(null, 'en')).toBe(false)
    expect(isKoreanAppLocale(null)).toBe(false)
  })

  it('means a Korean whatever app language they picked, should the server require a number again', () => {
    const env = {} as NodeJS.ProcessEnv
    expect(isPhoneRequiredFor({ locale: 'en', korean: true }, env)).toBe(true)
    expect(isPhoneRequiredFor({ locale: 'ko', korean: false }, env)).toBe(false)
    expect(isPhoneRequiredFor({ locale: 'en', nationalityCountry: 'KR' }, env)).toBe(true)
    expect(isPhoneRequiredFor({ locale: 'ko', nationalityCountry: 'US' }, env)).toBe(false)
    expect(isPhoneRequiredFor({ locale: 'ko' }, env)).toBe(true)
    expect(isPhoneRequiredFor({ locale: 'en' }, env)).toBe(false)
    expect(isPhoneRequiredFor({ locale: '', korean: false }, env)).toBe(false)
    expect(isPhoneRequiredFor({ locale: 'en', korean: false }, { PHONE_REQUIRED_LOCALES: '*' } as unknown as NodeJS.ProcessEnv)).toBe(true)
  })

  it('has the new labels in every app language', () => {
    for (const locale of PRIMARY_UI_LOCALES) {
      expect(resolvePhoneSignInCopy(locale).button.trim(), locale).not.toBe('')
      expect(resolveContactSyncCopy(locale).next.trim(), locale).not.toBe('')
    }
  })

  it('shows a Korean every way to sign in at once, the phone number after Apple and Google', () => {
    const login = read('../components/mingle-home.tsx')
    expect(login).not.toContain('phoneFirstSignIn')
    expect(login).not.toContain('auth-other-ways')
    const order = ['apple', 'google', 'phone', 'email'].map((way) => login.indexOf(`onClick={() => handleProviderSelect("${way}")}`))
    expect(order.every((at) => at > 0)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
    expect(login).toContain('const isKoreanSignIn = isKoreanUser(props.locale);')
    // No flash of the other buttons while the server is still answering.
    expect(login).toContain('|| (phoneSignInAvailable === null && isKoreanSignIn)')
    // No international SMS yet: no phone button for someone who is not Korean, and +82 only.
    expect(login).toContain('(phoneSignInAvailable === true && (isKoreanSignIn || phoneSignInWorldwide))')
    expect(login).toContain('koreaOnly={!phoneSignInWorldwide}')
  })

  it('does not bring up the contacts screen, which would ask for the number, for a Korean without one', () => {
    const host = read('../components/contacts/contact-sync-host.tsx')
    const withoutNumber = host.slice(host.indexOf('if (!phone.phoneE164) {'), host.indexOf('setPrompt(true);'))
    expect(withoutNumber).toContain('promptSettledRef.current = true;')
    expect(withoutNumber).toContain('markPrompted();')
    expect(withoutNumber).toContain('return;')
    // The way to the number is My page: the card, for women and men alike.
    expect(read('../components/my-page.tsx')).toContain('phone={myPhone && showMyPhoneVerify ? myPhone : null}')
  })

  it('sends the answer to the gate, saves it as the nationality, and keeps the contact sync until answered', () => {
    expect(read('../components/onboarding/phone-gate.tsx')).toContain('?${appAccessQuery(locale)}`')
    expect(read('../components/onboarding/invite-gate.tsx')).toContain('?${appAccessQuery(locale)}`')
    const host = read('../components/contacts/contact-sync-host.tsx')
    expect(host).toContain('nationalityCountry = "KR";')
    expect(host).toContain('if (!requiredHere && isFirstSpeakPending()) return;')
    expect(host).toContain('if (access?.allowed !== true) return;')
    expect(read('../components/onboarding/phone-gate.tsx')).toContain('requestContactSyncPromptCheck()')
    // A foreigner who tapped "Korean" by mistake leaves the number screen with "I'm not Korean".
    expect(read('../components/onboarding/phone-gate.tsx')).toContain('writeKoreanAnswer("no");')
    const screen = read('../components/contacts/contact-sync-screen.tsx')
    expect(screen).toContain('const mustStay = required && !permissionAnswered;')
    expect(screen).toContain('onClose={closeUnlessRequired}')
  })
})
