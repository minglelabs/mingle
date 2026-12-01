import { describe, expect, it } from 'vitest'
import { displayRoomTitle, VOICE_LOUNGE_TITLE } from '@/lib/voice-lounge-title'

describe('displayRoomTitle', () => {
  it('shows the lounge in the viewer language', () => {
    expect(displayRoomTitle(VOICE_LOUNGE_TITLE, 'ko')).toBe('라운지')
    expect(displayRoomTitle(VOICE_LOUNGE_TITLE, 'en')).toBe('Lounge')
    expect(displayRoomTitle(VOICE_LOUNGE_TITLE, 'ja')).not.toContain('라운지')
  })

  it('keeps other room titles', () => {
    expect(displayRoomTitle('K-pop fans', 'ja')).toBe('K-pop fans')
  })
})
