import { createHash } from 'node:crypto'

/**
 * About 22 % of real people's posts are a photo with no text (owner
 * 2026-12-08), and operator posts never were. A photo post goes out without
 * its text this often, decided by the row id so a retried publish decides the
 * same way. Intros, hellos and posts whose words are the point keep their text.
 */
export const PHOTO_ALONE_SHARE = 0.4

const KEEPS_TEXT = new Set(['photo_intro', 'photo_intro_named', 'self_intro', 'greeting', 'looking_for_friends', 'question_to_everyone', 'recommendation_request', 'place_request', 'korean_study'])

export function reservePhotoGoesOutAlone(rowId: string, topic: string | null): boolean {
  if (topic && KEEPS_TEXT.has(topic)) return false
  const roll = createHash('sha256').update(`photo-alone:${rowId}`).digest().readUInt32BE(0) / 0x1_0000_0000
  return roll < PHOTO_ALONE_SHARE
}
