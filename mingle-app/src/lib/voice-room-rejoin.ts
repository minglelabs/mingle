/**
 * A voice room is its voice talk (owner, 2026-12-25): whoever has it open is in
 * the talk and hears it, without pressing anything. A join that failed, or a
 * talk that broke off, is tried again for as long as the room is on screen.
 */
const REJOIN_DELAYS_MS = [700, 1_500, 3_000, 6_000, 12_000] as const
const REJOIN_LATER_MS = 20_000

/** Trying again would not help: the stage and the audience are full, or this person may not come in. */
const FINAL_ERRORS = new Set(['voice_room_full', 'forbidden'])

export function voiceRoomRejoins(errorKind: string | undefined): boolean {
  return !FINAL_ERRORS.has(errorKind ?? '')
}

/** How long to wait before the next try, `tried` tries after the talk was lost. */
export function voiceRoomRejoinDelayMs(tried: number): number {
  return REJOIN_DELAYS_MS[tried] ?? REJOIN_LATER_MS
}
