import { describe, expect, it } from 'vitest'
import { SUPPORTED_LOCALES } from './config'
import { localizeFixedMessagePreview, PHOTO_MESSAGE_TEXT } from './fixed-message-preview-copy'
import { VOICE_CALL_MESSAGE_TEXT } from '@/lib/voice-call-message'

describe('localizeFixedMessagePreview', () => {
  it('shows a photo and a voice talk in the viewer language', () => {
    expect(localizeFixedMessagePreview(PHOTO_MESSAGE_TEXT, 'ko')).toBe('📷 사진')
    expect(localizeFixedMessagePreview(VOICE_CALL_MESSAGE_TEXT, 'ko')).toBe('📞 보이스톡')
    expect(localizeFixedMessagePreview(VOICE_CALL_MESSAGE_TEXT, 'ja')).toBe('📞 ボイストーク')
    expect(localizeFixedMessagePreview(` ${PHOTO_MESSAGE_TEXT} `, 'de')).toBe('📷 Foto')
  })

  it('keeps English as it was and falls back to it for an unknown locale', () => {
    expect(localizeFixedMessagePreview(PHOTO_MESSAGE_TEXT, 'en')).toBe(PHOTO_MESSAGE_TEXT)
    expect(localizeFixedMessagePreview(VOICE_CALL_MESSAGE_TEXT, 'en')).toBe(VOICE_CALL_MESSAGE_TEXT)
    expect(localizeFixedMessagePreview(VOICE_CALL_MESSAGE_TEXT, 'xx')).toBe(VOICE_CALL_MESSAGE_TEXT)
  })

  it('leaves what a person wrote alone, even when it contains the fixed text', () => {
    expect(localizeFixedMessagePreview('📷 Photo of my cat', 'ko')).toBe('📷 Photo of my cat')
    expect(localizeFixedMessagePreview('hello', 'ko')).toBe('hello')
    expect(localizeFixedMessagePreview('', 'ko')).toBe('')
  })

  it('has both words in every UI language', () => {
    for (const locale of SUPPORTED_LOCALES) {
      expect(localizeFixedMessagePreview(PHOTO_MESSAGE_TEXT, locale)).toMatch(/^📷 \S/)
      expect(localizeFixedMessagePreview(VOICE_CALL_MESSAGE_TEXT, locale)).toMatch(/^📞 \S/)
    }
  })
})
