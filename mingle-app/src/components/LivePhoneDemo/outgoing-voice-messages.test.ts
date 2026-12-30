import { describe, expect, it } from 'vitest'
import { resolveVoiceMessageCopy } from '@/i18n/voice-message-copy'
import { outgoingVoicesToShow } from './outgoing-voice-messages'
import { formatVoiceClock } from './VoiceMessageBar'

describe('voice messages on their way', () => {
  it('shows this room\'s own, until the stored message with the same id is there', () => {
    const voices = [{ id: 'voice-a', conversationId: 'one' }, { id: 'voice-b', conversationId: 'one' }, { id: 'voice-c', conversationId: 'two' }]
    expect(outgoingVoicesToShow(voices, 'one', new Set(['voice-a', 'db-1'])).map((voice) => voice.id)).toEqual(['voice-b'])
    expect(outgoingVoicesToShow(voices, null, new Set())).toEqual([])
  })

  it('writes the clock as the recording bar does', () => {
    expect([0, 999, 5_400, 59_999, 60_000].map(formatVoiceClock)).toEqual(['0:00', '0:00', '0:05', '0:59', '1:00'])
  })

  it('has the words of the bar in every language', () => {
    for (const locale of ['ko', 'en', 'ja', 'zh-CN', 'zh-TW', 'fr', 'de', 'es', 'pt', 'it', 'ru', 'ar', 'hi', 'th', 'vi']) {
      const copy = resolveVoiceMessageCopy(locale)
      for (const text of [copy.cancel, copy.starting, copy.recording, copy.paused, copy.resume, copy.sending, copy.failed, copy.retry, copy.tooShort]) expect(text).toBeTruthy()
      expect(copy.secondsLeft).toContain('{n}')
    }
  })
})
