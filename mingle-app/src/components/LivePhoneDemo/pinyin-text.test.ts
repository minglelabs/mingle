import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import PinyinText, { readsPinyin } from './PinyinText'

describe('who sees pinyin', () => {
  it('is everybody whose own languages do not include Chinese', () => {
    expect(readsPinyin({ comfortable: ['ko'], interest: ['zh-CN'] }, 'ko')).toBe(true)
    expect(readsPinyin({ comfortable: ['ko', 'zh-CN'], interest: [] }, 'ko')).toBe(false)
    expect(readsPinyin({ comfortable: ['zh-TW'], interest: [] }, 'en')).toBe(false)
    // Own languages not set: the language of the app decides.
    expect(readsPinyin({ comfortable: [], interest: [] }, 'zh-CN')).toBe(false)
    expect(readsPinyin({ comfortable: [], interest: [] }, 'en')).toBe(true)
  })

  it('leaves the text as it is until the reader is known', () => {
    expect(renderToStaticMarkup(createElement(PinyinText, { text: '你好', language: 'zh-CN' }))).toBe('你好')
  })
})
