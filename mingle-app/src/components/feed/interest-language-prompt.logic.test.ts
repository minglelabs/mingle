import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  INTEREST_PROMPT_GAP_MS,
  parseInterestPromptRecord,
  recordInterestPromptShown,
  shouldShowInterestPrompt,
} from './interest-language-prompt.logic'

describe('interest language prompt gate', () => {
  it('asks the first time, again only a week later, then never', () => {
    const now = 1_000_000_000
    let record = parseInterestPromptRecord(null)
    expect(shouldShowInterestPrompt(record, now)).toBe(true)
    record = recordInterestPromptShown(record, now)
    expect(shouldShowInterestPrompt(record, now + INTEREST_PROMPT_GAP_MS - 1)).toBe(false)
    expect(shouldShowInterestPrompt(record, now + INTEREST_PROMPT_GAP_MS)).toBe(true)
    record = recordInterestPromptShown(record, now + INTEREST_PROMPT_GAP_MS)
    expect(shouldShowInterestPrompt(record, now + 10 * INTEREST_PROMPT_GAP_MS)).toBe(false)
  })

  it('never asks while the first "say something" is pending', () => {
    expect(shouldShowInterestPrompt(parseInterestPromptRecord(null), 1, { firstSpeakPending: true })).toBe(false)
  })

  it('reads a broken record as never asked', () => {
    expect(parseInterestPromptRecord('{oops')).toEqual({ count: 0, lastShownAt: 0 })
    expect(parseInterestPromptRecord('{"count":-1,"lastShownAt":"x"}')).toEqual({ count: 0, lastShownAt: 0 })
  })
})

// QA 12-12 (iPhone): the question fired as the pen was tapped and sat over the write screen.
describe('interest language prompt and what is open over the feed', () => {
  const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8')

  it('waits while the write screen or a sheet is open, and drops a read already on its way', () => {
    const prompt = read('src/components/feed/interest-language-prompt.tsx')
    expect(prompt).toContain('if (!viewerId || paused) return;')
    // Opening something aborts the profile read in flight (the effect's cleanup) and restarts the wait.
    expect(prompt).toContain('}, [viewerId, paused]);')
    expect(read('src/components/feed/feed-shell.tsx')).toContain(
      '<InterestLanguagePrompt viewerId={viewerId} locale={locale} paused={anyOverlayOpen} />',
    )
  })
})
