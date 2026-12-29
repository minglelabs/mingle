import { afterEach, describe, expect, it, vi } from 'vitest'
import { keptDateTimeFormat, keptRelativeTimeFormat } from './kept-intl-format'

afterEach(() => vi.restoreAllMocks())

describe('formatters made once', () => {
  it('gives the same one for the same language and shape, whoever asks', () => {
    expect(keptDateTimeFormat('ko', { month: 'numeric', day: 'numeric' }))
      .toBe(keptDateTimeFormat('ko', { month: 'numeric', day: 'numeric' }))
    expect(keptRelativeTimeFormat('ko', { numeric: 'auto' })).toBe(keptRelativeTimeFormat('ko', { numeric: 'auto' }))
  })

  it('keeps languages and shapes apart', () => {
    const at = new Date(2026, 11, 29, 14, 5)
    expect(keptDateTimeFormat('ko', { month: 'numeric', day: 'numeric' }).format(at)).toBe('12. 29.')
    expect(keptDateTimeFormat('en-US', { month: 'numeric', day: 'numeric' }).format(at)).toBe('12/29')
    expect(keptDateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(at)).toMatch(/^2:05\sPM$/)
    expect(keptRelativeTimeFormat('en', { numeric: 'auto' }).format(-1, 'day')).toBe('yesterday')
    expect(keptRelativeTimeFormat('en', { numeric: 'always' }).format(-1, 'day')).toBe('1 day ago')
  })

  it('makes a new one after the phone moved to another time zone', () => {
    const offset = vi.spyOn(Date.prototype, 'getTimezoneOffset')
    offset.mockReturnValue(-540)
    const inSeoul = keptDateTimeFormat('fr', { hour: 'numeric', minute: '2-digit' })
    offset.mockReturnValue(0)
    expect(keptDateTimeFormat('fr', { hour: 'numeric', minute: '2-digit' })).not.toBe(inSeoul)
    offset.mockReturnValue(-540)
    expect(keptDateTimeFormat('fr', { hour: 'numeric', minute: '2-digit' })).toBe(inSeoul)
  })

  it('throws for a language it cannot read, each time, so the caller falls back', () => {
    for (let n = 0; n < 2; n += 1) {
      expect(() => keptDateTimeFormat('not_a_locale!', { hour: 'numeric' })).toThrow(RangeError)
      expect(() => keptRelativeTimeFormat('not_a_locale!', { numeric: 'auto' })).toThrow(RangeError)
    }
  })
})
