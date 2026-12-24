import { describe, expect, it } from 'vitest'
import { encodeVoiceWav, isWordlessVoiceMessage, isWordlessVoiceMessageMetadata, normalizeVoiceMessage, readVoiceWavDurationMs, resampleToVoiceRate, VOICE_MESSAGE_MAX_BYTES, voiceMessageBubbleWidthPx, voiceMessageSeconds } from './voice-message'
import { nextUnheardVoice, type PlayableVoice } from './voice-message-player'

describe('voice message recordings', () => {
  it('writes a WAV whose length reads back', () => {
    const wav = encodeVoiceWav(new Int16Array(16_000 * 2.5))
    expect(readVoiceWavDurationMs(wav)).toBe(2500)
    expect(readVoiceWavDurationMs(encodeVoiceWav(new Int16Array(16_000 * 60)))).toBe(60_000)
    expect(encodeVoiceWav(new Int16Array(16_000 * 60)).byteLength).toBeLessThan(VOICE_MESSAGE_MAX_BYTES)
  })

  it('refuses anything else', () => {
    const wav = encodeVoiceWav(new Int16Array(16_000))
    expect(readVoiceWavDurationMs(wav.slice(0, 1000))).toBeNull()
    expect(readVoiceWavDurationMs(new Uint8Array(10))).toBeNull()
    const other = wav.slice(); other[0] = 0
    expect(readVoiceWavDurationMs(other)).toBeNull()
    const stereo = wav.slice(); stereo[22] = 2
    expect(readVoiceWavDurationMs(stereo)).toBeNull()
  })

  it.each([48_000, 44_100, 16_000])('brings %i Hz to 16 kHz with the length and loudness kept', (rate) => {
    const chunks = Array.from({ length: 10 }, () => new Float32Array(rate / 10).fill(0.5))
    const samples = resampleToVoiceRate(chunks, rate)
    expect(Math.abs(samples.length - 16_000)).toBeLessThanOrEqual(1)
    expect(samples[8_000]).toBe(16_384)
  })

  it('reads metadata and sizes the bubble', () => {
    expect(isWordlessVoiceMessageMetadata({ voiceMessage: { durationMs: 1 } })).toBe(true)
    expect(isWordlessVoiceMessageMetadata({ voiceMessage: { durationMs: 1, transcript: 'none' } })).toBe(true)
    expect(isWordlessVoiceMessageMetadata({ voiceMessage: { durationMs: 1, transcript: 'ready' } })).toBe(false)
    expect(isWordlessVoiceMessageMetadata({ image: {} })).toBe(false)
    expect(isWordlessVoiceMessage({ voiceMessage: {}, originalText: '🎤 Voice message' })).toBe(true)
    expect(isWordlessVoiceMessage({ voiceMessage: {}, originalText: '밥 먹을래요?' })).toBe(false)
    expect(isWordlessVoiceMessage({ originalText: '🎤 Voice message' })).toBe(false)
    expect(normalizeVoiceMessage({ conversationId: 'c', messageId: 'm', durationMs: 1200, objectKey: 'secret' })).toEqual({ conversationId: 'c', messageId: 'm', durationMs: 1200 })
    expect(normalizeVoiceMessage({ conversationId: 'c', messageId: '../m', durationMs: 1200 })).toBeUndefined()
    expect(voiceMessageSeconds(1000)).toBe(1)
    expect(voiceMessageBubbleWidthPx(1000)).toBeLessThan(voiceMessageBubbleWidthPx(10_000))
    expect(voiceMessageBubbleWidthPx(60_000)).toBe(210)
  })
})

describe('playing on', () => {
  const voice = (messageId: string, createdAtMs: number, extra: Partial<PlayableVoice> = {}): PlayableVoice => ({ conversationId: 'c', messageId, src: '', createdAtMs, own: false, ...extra })
  it('goes to the next one of the room nobody has heard, never an own or an older one', () => {
    const all = [voice('late', 9), voice('old', 1), voice('own', 3, { own: true }), voice('heard', 4), voice('next', 5), voice('elsewhere', 3, { conversationId: 'x' })]
    expect(nextUnheardVoice(voice('now', 2), all, (id) => id === 'heard')?.messageId).toBe('next')
    expect(nextUnheardVoice(voice('now', 9), all, () => false)).toBeNull()
  })
})
