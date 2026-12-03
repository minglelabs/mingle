import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(join(__dirname, path), 'utf8')

// Owner, 2026-12-04: the photo screen has one button. No photo: it picks one;
// a photo (men): it verifies the face; then it continues. The photo itself
// changes the photo at any time.
describe('onboarding photo screen', () => {
  const modal = read('../components/LivePhoneDemo/LanguageOnboardingModal.tsx')

  it('names its one button after what comes next', () => {
    expect(modal).toContain(': !photoDataUrl ? "pick"')
    expect(modal).toContain(': selfieAsked && !faceVerified ? "verify"')
    expect(modal).toContain('{photoAction === "pick"\n              ? extraCopy.photoPick')
    expect(modal).toContain(': photoAction === "verify" ? () => setSelfieOpen(true)')
  })

  it('has no second pick or verify button, and waits for the button before the selfie', () => {
    expect(modal).not.toContain('>\n              {photoDataUrl ? extraCopy.photoChange : extraCopy.photoPick}')
    expect(modal.match(/data-qa="onboarding-face-check"/g) ?? []).toHaveLength(0)
    expect(modal).not.toContain('if (selfieAsked) setSelfieOpen(true);')
  })
})
