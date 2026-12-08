import { describe, expect, it } from 'vitest'
import { PHOTO_ALONE_SHARE, reservePhotoGoesOutAlone } from './photo-alone'

// Owner, 2026-12-08: real posts are short and often a photo alone.
describe('photo posts without text', () => {
  it('drops the text of about the planned share of photo posts, the same way on every retry', () => {
    const ids = Array.from({ length: 2000 }, (_, i) => `row${i}`)
    const alone = ids.filter((id) => reservePhotoGoesOutAlone(id, 'photo_caption')).length / ids.length
    expect(Math.abs(alone - PHOTO_ALONE_SHARE)).toBeLessThan(0.05)
    expect(reservePhotoGoesOutAlone('row7', 'photo_caption')).toBe(reservePhotoGoesOutAlone('row7', 'photo_caption'))
  })

  it('keeps the text of intros and posts that ask something', () => {
    const ids = Array.from({ length: 200 }, (_, i) => `row${i}`)
    expect(ids.some((id) => reservePhotoGoesOutAlone(id, 'photo_intro'))).toBe(false)
    expect(ids.some((id) => reservePhotoGoesOutAlone(id, 'looking_for_friends'))).toBe(false)
  })
})
