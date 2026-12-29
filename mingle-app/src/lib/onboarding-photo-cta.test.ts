import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(join(__dirname, path), 'utf8')

// Owner, 2026-12-04: the photo screen has one button. No photo: it picks one;
// then it continues. The photo itself changes the photo at any time.
describe('onboarding photo screen', () => {
  const modal = read('../components/LivePhoneDemo/LanguageOnboardingModal.tsx')

  it('names its one button after what comes next', () => {
    expect(modal).toContain('step === "profile-photo" && !photoDataUrl ? "pick" : null')
    expect(modal).toContain('{photoAction === "pick"\n              ? extraCopy.photoPick')
    expect(modal).not.toContain('>\n              {photoDataUrl ? extraCopy.photoChange : extraCopy.photoPick}')
  })

  // Owner, 2026-12-29: "남성 셀피 확인 필수요소에서 없애자 … 화면 자체를 남자쪽도 없애줘".
  it('asks nobody for a selfie, in the onboarding or right after sign-up', () => {
    expect(modal).toContain('target === "profile-photo" ? Boolean(photoDataUrl)\n')
    for (const source of [modal, read('../components/pending-profile-sync.tsx'), read('../components/first-message-gate.tsx'), read('../components/dormant-account-gate.tsx')]) {
      expect(source).not.toContain('SelfieVerifyScreen')
    }
  })
})
