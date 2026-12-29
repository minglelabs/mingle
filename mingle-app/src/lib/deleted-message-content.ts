import { normalizeConversationMessageImage, type ConversationMessageImage } from '@/lib/conversation-image'
import { normalizeVoiceMessage, type VoiceMessage } from '@/lib/voice-message'

/**
 * What a message said before its sender unsent it. Sent to HashChat staff only
 * (@/server/staff-deleted-messages), next to the `recalled` placeholder that
 * everyone gets (owner, 2026-12-29).
 */
export type DeletedMessageContent = {
  text: string
  language: string
  translations: Record<string, string>
  image?: ConversationMessageImage
  voiceMessage?: VoiceMessage
}

export function normalizeDeletedMessageContent(value: unknown): DeletedMessageContent | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const record = value as Record<string, unknown>
  const text = typeof record.text === 'string' ? record.text.trim() : ''
  const image = normalizeConversationMessageImage(record.image)
  const voiceMessage = normalizeVoiceMessage(record.voiceMessage)
  if (!text && !image && !voiceMessage) return undefined
  const translations = record.translations && typeof record.translations === 'object'
    ? Object.fromEntries(Object.entries(record.translations).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].trim().length > 0))
    : {}
  return {
    text, language: typeof record.language === 'string' ? record.language : 'unknown', translations,
    ...(image ? { image } : {}), ...(voiceMessage ? { voiceMessage } : {}),
  }
}

export function isSameDeletedMessageContent(left?: DeletedMessageContent, right?: DeletedMessageContent): boolean {
  return left === right || JSON.stringify(left) === JSON.stringify(right)
}

const base = (language: string) => language.toLowerCase().split('-')[0]

/** The translation in the reader's language; null when there is none or the message is already in it. */
export function deletedMessageTranslation(content: DeletedMessageContent, uiLocale: string): string | null {
  if (base(content.language) === base(uiLocale)) return null
  const { translations } = content
  const key = Object.keys(translations).find((language) => language.toLowerCase() === uiLocale.toLowerCase())
    ?? Object.keys(translations).find((language) => base(language) === base(uiLocale))
  const text = key ? translations[key] : null
  return text && text !== content.text ? text : null
}

/** The line over the content. Only staff read it, so it is Korean or English. */
export function deletedMessageStaffNote(uiLocale: string): string {
  return base(uiLocale) === 'ko' ? '운영진에게만 보여요' : 'Only staff can see it'
}
