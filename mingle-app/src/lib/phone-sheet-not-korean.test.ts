import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

// Owner, 2026-12-07: foreigners typed their own number after +82 and the texts failed.
describe('Korean-only phone verification', () => {
  it('offers "no Korean number" on the +82-only sheet, which corrects the Korean answer', () => {
    const sheet = read('../components/contacts/phone-verify-sheet.tsx')
    expect(sheet).toContain('data-qa="phone-sheet-not-korean"')
    expect(sheet).toMatch(/step\.kind === "phone" && koreaOnly/)
    expect(sheet).toContain('writeKoreanAnswer("no")')
  })

  it('shows the My page number buttons to Koreans, or to anyone with a number or worldwide texts', () => {
    const page = read('../components/my-page.tsx')
    expect(page).toContain('showMyPhoneVerify = Boolean(myPhone?.verified || myPhone?.worldwide || isKoreanUser(locale))')
    expect(page).toContain('phoneState?.available && (phoneState.phoneE164 || phoneState.worldwide || isKoreanUser(locale))')
  })
})
