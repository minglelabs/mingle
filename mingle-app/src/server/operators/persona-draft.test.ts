import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: { user: { findMany: vi.fn(async () => []) } } }))

import type { GenerateJsonRequest } from '@/server/llm/generate-json'
import { LlmError } from '@/server/llm/generate-json'
import { generatePersonaDrafts, parsePersonaDraftRequest, pickLatinCountryNameStyle, planPersonaSlots, type PersonaDraftDeps, type PersonaDraftRequest } from './persona-draft'
import { findPersonaCountry } from './persona-countries'

const NOW = new Date('2026-09-30T00:00:00Z')

/** Deterministic Park-Miller sequence in [0, 1). */
function seeded(seed = 7): () => number {
  let state = seed
  return () => {
    state = (state * 16807) % 2147483647
    return (state - 1) / 2147483646
  }
}

type ModelPersona = { slot: number; country: string; city: string; age: number; gender: string; nameStyle: string; languages: string[] }
type ModelInput = { toneNote: string; avoidNames: string[]; avoidHandles: string[]; personas: ModelPersona[] }

/** A bio in the letters of the persona's language. */
const bioIn = (language: string) => (language === 'ja' ? '休日は散歩と映画 ☕' : language === 'ko' ? '주말엔 산책 ☕' : 'Coffee, films and weekend walks ☕')

/** A fake model: answers every slot with valid content unless `override` changes an item. */
function fakeModel(override?: (persona: ModelPersona, call: number) => Record<string, unknown> | null) {
  let calls = 0
  const spy = vi.fn(async (request: GenerateJsonRequest<unknown>): Promise<unknown> => {
    calls += 1
    const input = request.input as ModelInput
    const personas = input.personas.map(persona => {
      const base = {
        slot: persona.slot,
        name: `Aoi ${persona.slot}`,
        handle: `aoi.${persona.slot}`,
        bio: bioIn(persona.languages[0]),
        primaryLanguage: persona.languages[0],
        gender: 'female',
      }
      return override ? override(persona, calls) ?? base : base
    })
    return request.validate({ personas })
  })
  // vi.fn drops the generic signature of the injected generator; restore it for the deps type.
  return spy as typeof spy & NonNullable<PersonaDraftDeps['generate']>
}

const REQUEST: PersonaDraftRequest = { count: 6, countries: ['JP', 'BR'], ageMin: 22, ageMax: 30, genderMix: 'any', avoidNames: [], avoidHandles: [] }

describe('parsePersonaDraftRequest', () => {
  it('normalizes a valid request', () => {
    expect(parsePersonaDraftRequest({ count: 3, countries: ['jp', 'JP', 'br'], ageMin: 20, ageMax: 80, notes: '  bright  ' })).toEqual({
      ok: true,
      value: { count: 3, countries: ['JP', 'BR'], ageMin: 20, ageMax: 80, genderMix: 'any', notes: 'bright', avoidNames: [], avoidHandles: [] },
    })
  })

  it.each([
    [{ count: 0 }, 'invalid_count'],
    [{ count: 21 }, 'invalid_count'],
    [{ count: 1.5 }, 'invalid_count'],
    [{ countries: [] }, 'invalid_countries'],
    [{ countries: ['ZZ'] }, 'invalid_countries'],
    [{ ageMin: 19 }, 'invalid_age_range'],
    [{ ageMin: 40, ageMax: 30 }, 'invalid_age_range'],
    [{ genderMix: 'robots' }, 'invalid_gender_mix'],
    [{ notes: 'n'.repeat(301) }, 'invalid_notes'],
    [{ avoidHandles: Array.from({ length: 41 }, (_, index) => `h${index}`) }, 'invalid_avoid_list'],
  ])('rejects %o', (patch, error) => {
    expect(parsePersonaDraftRequest({ count: 3, countries: ['JP'], ageMin: 22, ageMax: 30, ...patch })).toEqual({ ok: false, error })
  })
})

describe('planPersonaSlots', () => {
  it('spreads countries evenly and keeps ages inside the range with cities of that country', () => {
    const slots = planPersonaSlots({ ...REQUEST, count: 10 }, { random: seeded(), now: NOW })
    expect(slots).toHaveLength(10)
    expect(slots.filter(slot => slot.country.code === 'JP')).toHaveLength(5)
    for (const slot of slots) {
      const age = 2026 - slot.birthYear
      expect(age).toBeGreaterThanOrEqual(22)
      expect(age).toBeLessThanOrEqual(30)
      expect(findPersonaCountry(slot.country.code)!.cities).toContain(slot.city)
    }
    expect(new Set(slots.map(slot => slot.nameStyle)).size).toBe(4)
  })

  it('follows the gender mix exactly', () => {
    const gendersFor = (genderMix: PersonaDraftRequest['genderMix'], count = 10) => planPersonaSlots({ ...REQUEST, count, genderMix }, { random: seeded(3), now: NOW }).map(slot => slot.gender)
    expect(gendersFor('balanced').filter(gender => gender === 'female')).toHaveLength(5)
    expect(gendersFor('mostly_female').filter(gender => gender === 'female')).toHaveLength(7)
    expect(gendersFor('male').every(gender => gender === 'male')).toBe(true)
    expect(gendersFor('any').every(gender => gender === null)).toBe(true)
  })
})

describe('generatePersonaDrafts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('builds validated drafts where the server decides country, city and birth year', async () => {
    const generate = fakeModel(persona => (persona.slot === 0 ? { slot: 0, name: 'Aoi', handle: 'aoi.zero', bio: bioIn(persona.languages[0]), primaryLanguage: 'ko', gender: 'male' } : null))
    const result = await generatePersonaDrafts(REQUEST, { generate, random: seeded(), now: NOW, findTakenHandles: async () => new Set() })
    const slots = planPersonaSlots(REQUEST, { random: seeded(), now: NOW })

    expect(result.missing).toBe(0)
    expect(result.drafts).toHaveLength(6)
    result.drafts.forEach((draft, index) => {
      expect(draft.personaCountry).toBe(slots[index].country.code)
      expect(draft.city).toBe(slots[index].city.name)
      expect(draft.latitude).toBe(slots[index].city.latitude)
      expect(draft.birthYear).toBe(slots[index].birthYear)
    })
    // A language outside the country's list falls back to the country default.
    expect(result.drafts[0].primaryLanguage).toBe(slots[0].country.languages[0])
    // Gender "any" lets the model choose.
    expect(result.drafts[0].gender).toBe('male')
  })

  it('asks once more for slots whose items failed validation, then reports what is still missing', async () => {
    const generate = fakeModel((persona, call) => {
      if (persona.slot === 1) return { slot: 1, name: 'HashChat Fan', handle: 'fan.one', bio: 'hi', primaryLanguage: 'ja', gender: 'female' }
      if (persona.slot === 2 && call === 1) return { slot: 2, name: 'Rin', handle: 'rin', bio: 'see https://x.com', primaryLanguage: 'ja', gender: 'female' }
      return null
    })
    const result = await generatePersonaDrafts(REQUEST, { generate, random: seeded(), now: NOW, findTakenHandles: async () => new Set() })

    // Round 1: two chunks (5 + 1). Round 2: one chunk with the two failed slots.
    expect(generate).toHaveBeenCalledTimes(3)
    const retryInput = generate.mock.calls[2][0].input as ModelInput
    expect(retryInput.personas.map(persona => persona.slot)).toEqual([1, 2])
    expect(result.drafts).toHaveLength(5)
    expect(result.missing).toBe(1)
  })

  it('asks again for a bio in the language of another item', async () => {
    const generate = fakeModel((persona, call) => (persona.slot === 0 && call <= 2
      ? { slot: 0, name: 'Aoi', handle: 'aoi.zero', bio: persona.languages[0] === 'ja' ? 'Gosto de música' : 'こんにちは', primaryLanguage: persona.languages[0], gender: 'female' }
      : null))
    const result = await generatePersonaDrafts(REQUEST, { generate, random: seeded(), now: NOW, findTakenHandles: async () => new Set() })
    expect((generate.mock.calls[2][0].input as ModelInput).personas.map(persona => persona.slot)).toEqual([0])
    expect(result.missing).toBe(0)
    expect(result.drafts[0].bio).toBe(bioIn(result.drafts[0].primaryLanguage))
  })

  it('makes handles unique within the batch and against taken or avoided handles', async () => {
    const generate = fakeModel(persona => ({ slot: persona.slot, name: `Lu ${persona.slot}`, handle: 'lucas.silva', bio: 'oi', primaryLanguage: persona.languages[0], gender: 'male' }))
    const result = await generatePersonaDrafts(
      { ...REQUEST, count: 3, avoidHandles: ['lucas.silva55'] },
      { generate, random: () => 0.5, now: NOW, findTakenHandles: async handles => new Set(handles.filter(handle => handle === 'lucas.silva')) },
    )
    const handles = result.drafts.map(draft => draft.handle)
    expect(new Set(handles).size).toBe(3)
    expect(handles).not.toContain('lucas.silva')
    expect(handles).not.toContain('lucas.silva55')
    expect(handles.every(handle => /^lucas\.silva\d+$/.test(handle))).toBe(true)
  })

  it('passes the tone note and avoid lists as data and uses the persona model override', async () => {
    const previous = process.env.MINGLE_PERSONA_LLM_MODEL
    process.env.MINGLE_PERSONA_LLM_MODEL = 'gemini-persona-test'
    try {
      const generate = fakeModel()
      await generatePersonaDrafts({ ...REQUEST, count: 1, notes: 'cheerful', avoidNames: ['Aoi'], avoidHandles: ['aoi'] }, { generate, random: seeded(), now: NOW, findTakenHandles: async () => new Set() })
      const call = generate.mock.calls[0][0]
      expect(call.model).toBe('gemini-persona-test')
      expect(call.temperature).toBe(1)
      expect(call.instructions).toContain('never the name of a real public figure')
      expect(call.input).toMatchObject({ toneNote: 'cheerful', avoidNames: ['Aoi'], avoidHandles: ['aoi'] })
      expect((call.input as ModelInput).personas[0]).toMatchObject({ slot: 0, gender: 'any' })
    } finally {
      if (previous === undefined) delete process.env.MINGLE_PERSONA_LLM_MODEL
      else process.env.MINGLE_PERSONA_LLM_MODEL = previous
    }
  })

  it('rethrows when the model is unavailable, without a second round', async () => {
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const generate = vi.fn(async () => {
      throw new LlmError('llm_unavailable')
    })
    await expect(generatePersonaDrafts(REQUEST, { generate, random: seeded(), now: NOW, findTakenHandles: async () => new Set() }))
      .rejects.toMatchObject({ code: 'llm_unavailable' })
    expect(generate).toHaveBeenCalledTimes(2) // one per chunk, round 1 only
    expect(consoleWarn).toHaveBeenCalledWith('[operator-persona] draft_chunk_failed', { code: 'llm_unavailable' })
    consoleWarn.mockRestore()
  })
})

describe('bio styles', () => {
  it('are picked by the server, mostly plain for men, and seldom about learning a language', () => {
    const slots = planPersonaSlots({ ...REQUEST, count: 50, genderMix: 'male' }, { random: seeded(9), now: NOW })
    // Plain (no emoji) or a self-introduction (at most one emoji).
    const plain = slots.filter((slot) => /no emoji|self-introduction/.test(slot.bioStyle)).length
    expect(plain / slots.length).toBeGreaterThan(0.55)
    expect(new Set(slots.map((slot) => slot.bioStyle)).size).toBeGreaterThan(3)
    expect(slots.filter((slot) => slot.bioMentionsLearning).length).toBeLessThan(25)
  })
})

describe('self-introductions in bios', () => {
  it('make few bios a self-introduction, and about a third say what the person does, with a server-picked job', () => {
    const slots = planPersonaSlots({ ...REQUEST, count: 300, countries: ['JP', 'KR', 'US'] }, { random: seeded(5), now: NOW })
    const intros = slots.filter((slot) => /self-introduction/.test(slot.bioStyle)).length / slots.length
    expect(intros).toBeGreaterThan(0.03)
    expect(intros).toBeLessThan(0.2)
    const jobs = slots.filter((slot) => slot.bioMentionsJob).length / slots.length
    expect(jobs).toBeGreaterThan(0.2)
    expect(jobs).toBeLessThan(0.5)
    expect(slots.every((slot) => (slot.job !== null) === slot.bioMentionsJob)).toBe(true)
    // Varied: no single job takes more than a tenth of the bios that name one.
    const counts = new Map<string, number>()
    for (const slot of slots) if (slot.job) counts.set(slot.job, (counts.get(slot.job) ?? 0) + 1)
    expect(Math.max(...counts.values())).toBeLessThan(slots.filter((slot) => slot.job).length / 10)
  })
})

describe('Korea plans in bios', () => {
  it('go to about half of the accounts outside Korea and never to Korean ones', () => {
    const foreign = planPersonaSlots({ ...REQUEST, count: 200, countries: ['JP', 'US', 'BR'] }, { random: seeded(3), now: NOW })
    const share = foreign.filter((slot) => slot.koreaPlan).length / foreign.length
    expect(share).toBeGreaterThan(0.35)
    expect(share).toBeLessThan(0.65)
    const korean = planPersonaSlots({ ...REQUEST, count: 50, countries: ['KR'] }, { random: seeded(3), now: NOW })
    expect(korean.every((slot) => slot.koreaPlan === null)).toBe(true)
  })
})

// Owner, 2026-12-08: Korean, Chinese and Japanese people mostly sign up with Latin-letter names.
describe('latin names for East Asian personas', () => {
  it('picks a Latin-letter style (romanized or nickname) most of the time', () => {
    let seed = 1
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    const styles = Array.from({ length: 2000 }, () => pickLatinCountryNameStyle(random))
    const latin = styles.filter((style) => style === 'romanized' || style === 'nickname').length / styles.length
    expect(latin).toBeGreaterThan(0.72)
    expect(latin).toBeLessThan(0.88)
  })
})
