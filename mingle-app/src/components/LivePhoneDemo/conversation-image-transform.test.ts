import { describe, expect, it } from 'vitest'
import { flipHorizontal, IDENTITY_IMAGE_TRANSFORM, isIdentityTransform, rotateLeft } from './conversation-image-transform'

describe('conversation image transform', () => {
  it('rotates left in quarter turns and wraps after four', () => {
    let t = IDENTITY_IMAGE_TRANSFORM
    t = rotateLeft(t)
    expect(t.quarterTurns).toBe(3)
    expect(isIdentityTransform(t)).toBe(false)
    t = rotateLeft(rotateLeft(rotateLeft(t)))
    expect(isIdentityTransform(t)).toBe(true)
  })
  it('flip toggles and two flips restore the original', () => {
    const once = flipHorizontal(IDENTITY_IMAGE_TRANSFORM)
    expect(once.flipped).toBe(true)
    expect(isIdentityTransform(flipHorizontal(once))).toBe(true)
  })
})
