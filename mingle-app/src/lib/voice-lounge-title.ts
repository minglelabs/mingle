import { voiceRoomsCopy } from '@/i18n/voice-rooms-copy'

/**
 * The stored title of the always-open voice lounge (src/server/voice-lounge.ts).
 * It lives in the database once for everyone, so screens swap it for the
 * viewer's own name for it when they show it (its host's room since 2026-12-24).
 */
export const VOICE_LOUNGE_TITLE = 'Lounge 라운지'

/** The lounge's localized name for this viewer; any other room title as is. */
export function displayRoomTitle(title: string, locale: string): string {
  return title === VOICE_LOUNGE_TITLE ? voiceRoomsCopy(locale).loungeName : title
}
