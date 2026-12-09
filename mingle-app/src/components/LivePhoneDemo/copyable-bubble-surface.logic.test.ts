import { describe, expect, it } from 'vitest'
import { chooseTooltipSide, didLongPressQualify, isBubbleOffScreen, isSameTooltipPos } from './CopyableBubbleSurface'

describe('CopyableBubbleSurface long-press logic', () => {
  it('qualifies presses held past the long-press threshold', () => {
    expect(didLongPressQualify(1_000, 1_460)).toBe(true)
  })

  it('rejects shorter taps', () => {
    expect(didLongPressQualify(1_000, 1_300)).toBe(false)
    expect(didLongPressQualify(null, 1_460)).toBe(false)
  })

  it('uses the side with more room when neither side fits the full menu', () => {
    expect(chooseTooltipSide(120, 80)).toBe('above')
    expect(chooseTooltipSide(80, 120)).toBe('below')
  })

  it('prefers above when the full menu fits there', () => {
    expect(chooseTooltipSide(320, 12)).toBe('above')
  })
})

describe('CopyableBubbleSurface menu following its bubble', () => {
  it('stays open while any part of the bubble is on screen', () => {
    expect(isBubbleOffScreen({ top: 100, bottom: 160 }, 800)).toBe(false)
    expect(isBubbleOffScreen({ top: -40, bottom: 20 }, 800)).toBe(false)
    expect(isBubbleOffScreen({ top: 780, bottom: 840 }, 800)).toBe(false)
  })

  it('closes once the bubble has left the screen', () => {
    expect(isBubbleOffScreen({ top: -80, bottom: 0 }, 800)).toBe(true)
    expect(isBubbleOffScreen({ top: 800, bottom: 860 }, 800)).toBe(true)
  })

  it('moves only when the place really changed', () => {
    expect(isSameTooltipPos({ side: 'above', bottom: 300, left: 180 }, { side: 'above', bottom: 300.2, left: 180 })).toBe(true)
    expect(isSameTooltipPos({ side: 'above', bottom: 300, left: 180 }, { side: 'above', bottom: 320, left: 180 })).toBe(false)
    expect(isSameTooltipPos({ side: 'above', bottom: 300, left: 180 }, { side: 'below', top: 300, left: 180 })).toBe(false)
    expect(isSameTooltipPos(null, { side: 'below', top: 300, left: 180 })).toBe(false)
  })
})
