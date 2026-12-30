import { describe, expect, it } from 'vitest'
import { PRIMARY_UI_LOCALES } from '@/i18n/mingle-locales'
import { fillHashPrice, resolveHashPriceCopy } from './hash-price-copy'

const SLOTS = { oneChat: ['price'], refund: ['hours'], freeTitle: [], freeConfirm: ['coins'], pack: ['price', 'count'], perChat: ['count', 'price'], biggerPacks: [] } as const

describe('what a new chat costs, in words', () => {
  it('has every number in every language', () => {
    for (const locale of PRIMARY_UI_LOCALES) {
      const copy = resolveHashPriceCopy(locale)
      for (const [key, slots] of Object.entries(SLOTS)) {
        const line = copy[key as keyof typeof SLOTS]
        expect([...line.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort(), `${locale} ${key}`).toEqual([...slots].sort())
      }
    }
  })

  it('fills them in', () => {
    expect(fillHashPrice(resolveHashPriceCopy('ko').pack, { price: '₩1,500', count: 10 })).toBe('₩1,500에 새 대화 10번')
  })
})
