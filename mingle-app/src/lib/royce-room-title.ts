import { voiceRoomsCopy } from '@/i18n/voice-rooms-copy'

/**
 * The stored title of @royce's always-open voice room (src/server/voice/royce-room.ts).
 * It lives in the database once for everyone, so screens swap it for the
 * viewer's own words when they show it.
 */
export const ROYCE_ROOM_TITLE = 'Royce’s room'

/** The room's name in this viewer's language; any other room title as is. */
export function displayRoomTitle(title: string, locale: string): string {
  return title === ROYCE_ROOM_TITLE ? voiceRoomsCopy(locale).royceRoomName : title
}
