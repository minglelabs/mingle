import { existsSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import HashRushHowToPage, { hashRushHowToStrings } from './HashRushHowToPage'
import { HASH_RUSH_GAME_COPIES } from './copy'
import { HASH_RUSH_HOWTO_COPY, hashRushHowToCopy } from './howto-copy'

describe('Hash Rush how to play', () => {
  it('shows the game shots between the lines, in Korean for Korean and English otherwise', () => {
    const ko = renderToStaticMarkup(createElement(HashRushHowToPage, { uiLocale: 'ko' }))
    expect(ko.split('data-qa="hash-rush-howto-shot"').length - 1).toBe(3)
    expect(ko).toContain('/hash-rush/howto/ko-start.jpg')
    const de = renderToStaticMarkup(createElement(HashRushHowToPage, { uiLocale: 'de' }))
    expect(de).toContain('/hash-rush/howto/en-seed.jpg')
  })

  it('captions the shots in the same language as the game lines (zh-TW → zh-Hant)', () => {
    const zhTw = renderToStaticMarkup(createElement(HashRushHowToPage, { uiLocale: 'zh-TW' }))
    expect(zhTw).toContain('帶回窩就贏了')
    const zhCn = renderToStaticMarkup(createElement(HashRushHowToPage, { uiLocale: 'zh-CN' }))
    expect(zhCn).toContain('带回窝就赢了')
  })

  it('reads in the app language where the game has none, lines and captions alike (QA 12-12)', () => {
    const english = hashRushHowToStrings('en')
    const translated = Object.keys(HASH_RUSH_HOWTO_COPY)
    // Every app language is either one the game speaks or has its own how-to.
    const gameSpeaks = ['ko', 'en', 'ja', 'zh-CN', 'zh-TW']
    expect([...gameSpeaks, ...translated].sort()).toEqual(Object.keys(HASH_RUSH_GAME_COPIES).sort())
    for (const locale of translated) {
      const copy = hashRushHowToCopy(locale as keyof typeof HASH_RUSH_GAME_COPIES)
      expect(copy, locale).not.toBeNull()
      // The same 14 rules in the same order, so the shots follow the same lines.
      expect(copy!.how, locale).toHaveLength(english.how.length)
      expect(hashRushHowToStrings(locale).tagline, locale).toBe(copy!.tagline)
      const html = renderToStaticMarkup(createElement(HashRushHowToPage, { uiLocale: locale }))
      expect(html, locale).not.toContain('Grab a sunflower seed')
      expect(html, locale).not.toContain('Stand still')
      expect(html, locale).not.toContain('Every map has its own')
      expect(html.split('data-qa="hash-rush-howto-shot"').length - 1, locale).toBe(3)
      for (const caption of Object.values(copy!.shots)) {
        expect(html, locale).toContain(caption.replace(/&/g, '&amp;'))
      }
      for (const text of [copy!.tagline, ...copy!.how, ...Object.values(copy!.shots)]) {
        expect(text.trim(), locale).not.toBe('')
        // <b> is the only markup, and it is closed.
        expect(text.replace(/<\/?b>/g, ''), locale).not.toMatch(/[<>]/)
        expect(text.split('<b>').length, locale).toBe(text.split('</b>').length)
      }
    }
    // A region tag still finds its language; the game's languages keep the game's words.
    expect(hashRushHowToStrings('pt-BR').tagline).toBe(HASH_RUSH_HOWTO_COPY.pt.tagline)
    expect(hashRushHowToCopy('ko')).toBeNull()
    expect(hashRushHowToStrings('ja').how[0]).not.toBe(english.how[0])
  })

  it('has every shot it points at', () => {
    for (const lang of ['ko', 'en']) {
      for (const file of ['start', 'seed', 'maps']) {
        expect(existsSync(new URL(`../../../public/hash-rush/howto/${lang}-${file}.jpg`, import.meta.url)), `${lang}-${file}`).toBe(true)
      }
    }
  })
})
