import { describe, expect, it } from 'vitest'
import { buildConversationContextLines, isOtherSpeakerUtterance } from './use-realtime-stt'

describe('conversation context for translation', () => {
  it('keeps the last bubbles of everyone in the room, marks who spoke, and leaves out the current, old and image bubbles', () => {
    const now = 1_800_000_000_000
    const utterance = (id: string, ageMs: number, originalText: string, speakerUserId?: string, extra: Record<string, unknown> = {}) => ({
      id, originalText, originalLang: 'ko', createdAtMs: now - ageMs, ...(speakerUserId ? { speakerUserId } : {}), ...extra,
    })
    const lines = buildConversationContextLines({
      utterances: [
        utterance('old', 11 * 60_000, '오래된 말', 'them'),
        utterance('a', 50_000, 'first', 'them'),
        utterance('b', 40_000, 'second', 'me'),
        utterance('img', 35_000, 'photo', 'them', { image: { url: 'x' } }),
        utterance('c', 30_000, 'third', 'them'),
        utterance('d', 20_000, 'x'.repeat(260), 'them'),
        utterance('e', 10_000, 'fifth'),
        utterance('current', 1_000, 'being translated', 'me'),
      ] as never,
      viewerUserId: 'me',
      excludeUtteranceId: 'current',
      nowMs: now,
    })
    expect(lines.map((line) => [line.speaker, line.text.slice(0, 6)])).toEqual([
      ['self', 'second'], ['other', 'third'], ['other', '…xxxxx'], ['self', 'fifth'],
    ])
    // The server keeps 200 characters.
    expect(lines[2].text).toHaveLength(200)
  })

  it('keeps the end of a long bubble whole, and no half of an emoji where it is cut', () => {
    const now = 1_800_000_000_000
    const lineOf = (originalText: string) => buildConversationContextLines({
      utterances: [{ id: 'a', originalText, originalLang: 'ko', createdAtMs: now - 1_000, speakerUserId: 'them' }] as never,
      viewerUserId: 'me',
      nowMs: now,
    })[0].text
    expect(lineOf(`${'가'.repeat(230)}😀`)).toBe(`…${'가'.repeat(197)}😀`)
    // The cut lands inside the first emoji.
    expect(lineOf(`${'가'.repeat(50)}😀${'나'.repeat(198)}`)).toBe(`…${'나'.repeat(198)}`)
  })

  it('treats a bubble as someone else\'s only when both sides are known and differ', () => {
    expect(isOtherSpeakerUtterance({ speakerUserId: 'them' }, 'me')).toBe(true)
    expect(isOtherSpeakerUtterance({ speakerUserId: 'me' }, 'me')).toBe(false)
    expect(isOtherSpeakerUtterance({}, 'me')).toBe(false)
    expect(isOtherSpeakerUtterance({ speakerUserId: 'them' }, null)).toBe(false)
  })
})
