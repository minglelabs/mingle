import { describe, expect, it } from 'vitest'
import { nextRoomTopHeight, stillScrollTop } from './use-still-room-top'

describe('the messages under a voice room stage that folds and unfolds', () => {
  it('keeps the space of the open stage while it is folded, and gives it back when the stage is gone', () => {
    expect([240, 180, 96, 96, 240, 262, 0, 96].reduce<number[]>((held, height) => [...held, nextRoomTopHeight(held.at(-1) ?? 0, height)], []))
      .toEqual([240, 240, 240, 240, 240, 262, 0, 96])
  })

  it('scrolls by what the stage grew, within the list', () => {
    expect(stillScrollTop({ before: 96, after: 240, scrollTop: 500, maxScrollTop: 900 })).toBe(644)
    expect(stillScrollTop({ before: 240, after: 0, scrollTop: 500, maxScrollTop: 500 })).toBe(260)
    // At the very top, and in a list too short to scroll, the stage pushes the messages down.
    expect(stillScrollTop({ before: 240, after: 0, scrollTop: 100, maxScrollTop: 900 })).toBe(0)
    expect(stillScrollTop({ before: 0, after: 240, scrollTop: 0, maxScrollTop: 0 })).toBe(0)
  })
})
