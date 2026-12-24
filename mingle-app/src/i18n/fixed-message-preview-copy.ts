import { resolveLegalDocumentLocale, resolveSupportedLocaleTag, type LegalDocumentLocale } from './config'
import { VOICE_CALL_ENDED_MESSAGE_TEXT, VOICE_CALL_INVITE_MESSAGE_TEXT, VOICE_CALL_MESSAGE_TEXT } from '@/lib/voice-call-message'
import { VOICE_MESSAGE_TEXT } from '@/lib/voice-message'
import { resolveVoiceMessageCopy } from './voice-message-copy'
import { voiceTalkCopy } from './voice-talk-copy'

// A photo and a voice talk are stored as room messages with a fixed English
// text ("📷 Photo", "📞 Voice talk"), which the room list showed as it is in
// every language. Where only that text fits (the list's preview line), it is
// shown in the viewer's language instead.
export const PHOTO_MESSAGE_TEXT = '📷 Photo'

const COPY: Record<LegalDocumentLocale, { photo: string; voiceTalk: string }> = {
  ko: { photo: '사진', voiceTalk: '보이스톡' },
  en: { photo: 'Photo', voiceTalk: 'Voice talk' },
  ja: { photo: '写真', voiceTalk: 'ボイストーク' },
  'zh-CN': { photo: '图片', voiceTalk: '语音通话' },
  'zh-TW': { photo: '圖片', voiceTalk: '語音通話' },
  fr: { photo: 'Photo', voiceTalk: 'Appel vocal' },
  de: { photo: 'Foto', voiceTalk: 'Sprachanruf' },
  es: { photo: 'Foto', voiceTalk: 'Llamada de voz' },
  pt: { photo: 'Foto', voiceTalk: 'Chamada de voz' },
  it: { photo: 'Foto', voiceTalk: 'Chiamata vocale' },
  ru: { photo: 'Фото', voiceTalk: 'Голосовой звонок' },
  ar: { photo: 'صورة', voiceTalk: 'مكالمة صوتية' },
  hi: { photo: 'फ़ोटो', voiceTalk: 'वॉइस कॉल' },
  th: { photo: 'รูปภาพ', voiceTalk: 'โทรด้วยเสียง' },
  vi: { photo: 'Ảnh', voiceTalk: 'Cuộc gọi thoại' },
}

/** The preview line of a room whose latest message is a photo or a voice talk, in `locale`; any other text as it is. */
export function localizeFixedMessagePreview(preview: string, locale: string): string {
  const text = preview.trim()
  if (text === VOICE_MESSAGE_TEXT) return `🎤 ${resolveVoiceMessageCopy(locale).name}`
  if (text === VOICE_CALL_ENDED_MESSAGE_TEXT) return `📞 ${voiceTalkCopy(locale).ended}`
  if (text === VOICE_CALL_INVITE_MESSAGE_TEXT) return `📞 ${voiceTalkCopy(locale).inviteTitle}`
  if (text !== PHOTO_MESSAGE_TEXT && text !== VOICE_CALL_MESSAGE_TEXT) return preview
  const copy = COPY[resolveLegalDocumentLocale(resolveSupportedLocaleTag(locale) || 'en')]
  return text === PHOTO_MESSAGE_TEXT ? `📷 ${copy.photo}` : `📞 ${copy.voiceTalk}`
}
