import { describe, expect, it } from 'vitest'
import { usesLettersOf } from './language-letters'

describe('usesLettersOf', () => {
  it('finds a text in the wrong language by its letters', () => {
    expect(usesLettersOf('왜요, 무슨 일 있었어요?', 'ja')).toBe(false)
    expect(usesLettersOf('Gosto de música', 'ko')).toBe(false)
    expect(usesLettersOf('안녕', 'vi')).toBe(false)
    expect(usesLettersOf('なんでそうなの？', 'zh-CN')).toBe(false)
  })

  it('leaves names, borrowed words, marks and unknown languages alone', () => {
    expect(usesLettersOf('BTS 좋아해', 'ko')).toBe(true)
    expect(usesLettersOf('今日', 'ja')).toBe(true)
    expect(usesLettersOf('ㅋㅋㅋ', 'ko')).toBe(true)
    expect(usesLettersOf('😂 !!', 'ja')).toBe(true)
    expect(usesLettersOf('www', 'ja')).toBe(true)
    expect(usesLettersOf('haan yaar', 'hi')).toBe(true)
    expect(usesLettersOf('გამარჯობა', 'ka')).toBe(true)
  })
})
