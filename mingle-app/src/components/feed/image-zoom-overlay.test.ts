import { describe, expect, it } from 'vitest'
import { stepForSwipe } from './image-zoom-overlay'

// Staff, 2026-12-03: on a phone a sideways swipe in the full-screen photo steps like ← / →.
describe('full-screen photo: sideways swipe steps', () => {
  it('left swipe is the next photo, right swipe the previous', () => {
    expect(stepForSwipe(-80, 0)).toBe(1)
    expect(stepForSwipe(80, 0)).toBe(-1)
  })

  it('a quick flick counts, a small nudge does not', () => {
    expect(stepForSwipe(-30, -0.6)).toBe(1)
    expect(stepForSwipe(30, 0.1)).toBe(0)
    expect(stepForSwipe(-10, -1)).toBe(0)
  })
})
