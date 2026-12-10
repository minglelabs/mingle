import { describe, expect, it } from 'vitest'
import { fillSpeakerCountries } from './speaker-country'

describe('the nationality flag on a bubble avatar', () => {
  it('gives a live bubble the country the same sender already shows', () => {
    const list = [
      { id: 'a', speakerUserId: 'u1', speakerCountry: 'PH' },
      { id: 'b', speakerUserId: 'u1' },
      { id: 'c', speakerUserId: 'u2' },
      { id: 'd', speakerUserId: null },
    ]
    const filled = fillSpeakerCountries(list)
    expect(filled.map((row) => (row as { speakerCountry?: string }).speakerCountry ?? null)).toEqual(['PH', 'PH', null, null])
    expect(filled[0]).toBe(list[0])
    expect(filled[2]).toBe(list[2])
  })

  it('returns the same list when there is nothing to fill', () => {
    const complete = [{ id: 'a', speakerUserId: 'u1', speakerCountry: 'KR' }]
    expect(fillSpeakerCountries(complete)).toBe(complete)
    const unknown = [{ id: 'a', speakerUserId: 'u1' }, { id: 'b', speakerUserId: null }]
    expect(fillSpeakerCountries(unknown)).toBe(unknown)
  })
})
