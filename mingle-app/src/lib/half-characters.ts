/**
 * Cutting text by its length can land inside an emoji and leave half of it (an
 * unpaired surrogate). Claude and OpenAI refuse a whole request that holds one.
 * Until 2026-12-24 a long message ending in an emoji did that to every message
 * sent in the ten minutes after it: none was ever translated, and the phone
 * asked again every minute.
 */
export function dropHalfCharacters(text: string): string {
  // With the u flag a whole pair is one character, so only the halves match.
  return text.replace(/\p{Surrogate}/gu, "");
}
