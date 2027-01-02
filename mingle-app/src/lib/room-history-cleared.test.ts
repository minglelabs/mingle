import { describe, expect, it } from 'vitest'
import { keepSinceCleared, readHistoryClearedAtMs } from '@/lib/room-history-cleared'

describe('a room that was emptied', () => {
  const at = (item: { at: number }) => item.at

  it('keeps what came since, and what has no time yet', () => {
    expect(keepSinceCleared([{ at: 99 }, { at: 100 }, { at: 101 }, { at: 0 }], 100, at)).toEqual([{ at: 100 }, { at: 101 }, { at: 0 }])
  })

  it('leaves the list alone when nothing goes, and in rooms that keep their history', () => {
    const items = [{ at: 100 }]
    expect(keepSinceCleared(items, 100, at)).toBe(items)
    expect(keepSinceCleared(items, null, at)).toBe(items)
  })

  it('reads only a real time', () => {
    expect([undefined, null, 'x', 0, Number.NaN, 5].map(readHistoryClearedAtMs)).toEqual([null, null, null, null, null, 5])
  })
})
