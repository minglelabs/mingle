import { describe, expect, it } from 'vitest'
import { PRIMARY_UI_LOCALES } from '@/i18n/mingle-locales'
import { resolveComposePhotoCopy } from './compose-photo-copy'

describe('compose photo copy', () => {
  it('has every line in all 15 UI locales', () => {
    expect(PRIMARY_UI_LOCALES).toHaveLength(15)
    const keys = Object.keys(resolveComposePhotoCopy('en')) as Array<keyof ReturnType<typeof resolveComposePhotoCopy>>
    for (const locale of PRIMARY_UI_LOCALES) {
      const copy = resolveComposePhotoCopy(locale)
      for (const key of keys) expect(copy[key].trim(), `${locale}.${key}`).not.toBe('')
    }
  })

  it('says in each language that a draft keeps one photo and that Edit post leaves the others (QA 12-12)', () => {
    const english = resolveComposePhotoCopy('en')
    expect(english.draftFirstPhotoOnly).toBe('only the first photo is kept')
    expect(english.editOtherPhotos).toBe('The other photos can’t be changed here')
    for (const locale of PRIMARY_UI_LOCALES) {
      if (locale === 'en') continue
      const copy = resolveComposePhotoCopy(locale)
      expect(copy.draftFirstPhotoOnly, locale).not.toBe(english.draftFirstPhotoOnly)
      expect(copy.editOtherPhotos, locale).not.toBe(english.editOtherPhotos)
    }
  })
})
