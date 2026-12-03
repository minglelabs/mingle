import { describe, expect, it } from 'vitest'
import type { ReviewItem } from '@/server/operator-review/review'
import { newReviewItems } from './review-board'

const post = (id: string, key = id) => ({ kind: 'post', key, post: { id } }) as unknown as ReviewItem
const profile = (userId: string) => ({ kind: 'profile', key: userId, profile: { userId } }) as unknown as ReviewItem

// Staff, 2026-12-03: an item made while the review board is open shows on top without a reload.
describe('review board: new items while open', () => {
  it('adds only items it does not show yet, newest first', () => {
    const shown = [post('p1'), profile('u1')]
    const fresh = [post('p3'), post('p1', 'p1-updated'), post('p2'), profile('u1')]
    expect(newReviewItems(fresh, shown, new Set()).map((item) => item.key)).toEqual(['p3', 'p2'])
  })

  it('never brings back an item staff already answered here', () => {
    expect(newReviewItems([post('p9')], [], new Set(['post:p9']))).toEqual([])
  })
})
