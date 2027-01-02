/** When the room's history starts over, from the server's answer; null for every room that keeps it. */
export function readHistoryClearedAtMs(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
}

/**
 * What is left of a list after the room was cleared. A phone keeps the newest
 * messages of a room, so they have to go there too. An item without a time is
 * still being written. The same array when nothing goes.
 */
export function keepSinceCleared<T>(items: T[], clearedAtMs: number | null, timeOf: (item: T) => number): T[] {
  if (clearedAtMs === null) return items
  const kept = items.filter((item) => {
    const at = timeOf(item)
    return !(at > 0) || at >= clearedAtMs
  })
  return kept.length === items.length ? items : kept
}
