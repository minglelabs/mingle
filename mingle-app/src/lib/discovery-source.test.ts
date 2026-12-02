import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PRIMARY_UI_LOCALES } from '@/i18n/mingle-locales'
import { DISCOVERY_SOURCE_CODES, isDiscoverySource, resolveDiscoverySourceCopy, shuffleDiscoverySourceCodes } from './discovery-source'

// Owner, 2026-12-02: most sign-ups never saw the question (it popped up after
// the first room). It is asked in onboarding again and must be answered, so
// "I don't remember" is one of the answers.
describe('where they heard of the app', () => {
  it('offers "I don\'t remember", then "Other", last in every shuffle', () => {
    expect(isDiscoverySource('dont_remember')).toBe(true)
    for (let run = 0; run < 20; run += 1) {
      const codes = shuffleDiscoverySourceCodes()
      expect(codes.slice(-2)).toEqual(['dont_remember', 'other'])
      expect([...codes].sort()).toEqual([...DISCOVERY_SOURCE_CODES].sort())
    }
  })

  it('has the new answer in every app language', () => {
    const en = resolveDiscoverySourceCopy('en').options.find((option) => option.code === 'dont_remember')?.label
    expect(en).toBe("I don't remember")
    for (const locale of PRIMARY_UI_LOCALES) {
      const label = resolveDiscoverySourceCopy(locale).options.find((option) => option.code === 'dont_remember')?.label
      expect(label, locale).toBeTruthy()
      if (locale !== 'en') expect(label, locale).not.toBe(en)
    }
    expect(resolveDiscoverySourceCopy('ko').options.find((option) => option.code === 'dont_remember')?.label).toBe('기억 안 나요')
  })

  it('is no longer a sheet on the conversation list', () => {
    const list = readFileSync(join(process.cwd(), 'src/components/conversation-list.tsx'), 'utf8')
    expect(list).not.toContain('setDiscoveryPromptOpen')
    expect(list).not.toContain('steps={DISCOVERY_PROMPT_STEPS}')
  })
})
