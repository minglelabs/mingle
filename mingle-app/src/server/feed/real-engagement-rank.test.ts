import { describe, expect, it } from 'vitest'
import { rankByRealEngagement } from './feed-ranking'
import { realEngagementScore } from './real-engagement'

const at = (hours: number) => new Date(Date.UTC(2026, 10, 24, hours))

describe('feed order after the starter posts', () => {
  it('weighs follows and profile visits above likes', () => {
    expect(realEngagementScore({ follows: 1, profileVisits: 0, likes: 0, commenters: 0 })).toBeGreaterThan(realEngagementScore({ follows: 0, profileVisits: 0, likes: 3, commenters: 0 }))
    expect(realEngagementScore(undefined)).toBe(0)
  })

  it('puts unseen posts first, then the most real engagement, newest on a tie; old posts and follows give no lift', () => {
    const ids = rankByRealEngagement([
      { id: 'new-quiet', authorId: 'a', publishedAt: at(10), viewed: false, score: 0 },
      { id: 'old-loved', authorId: 'b', publishedAt: at(1), viewed: false, score: 9 },
      { id: 'seen-loved', authorId: 'c', publishedAt: at(9), viewed: true, score: 50 },
      { id: 'mid', authorId: 'd', publishedAt: at(5), viewed: false, score: 3 },
      { id: 'newer-quiet', authorId: 'e', publishedAt: at(11), viewed: false, score: 0 },
    ])
    expect(ids).toEqual(['old-loved', 'mid', 'newer-quiet', 'new-quiet', 'seen-loved'])
  })

  // Owner, 2026-12-03: a reader who has seen everything got the same order on every refresh.
  it('shuffles seen posts per snapshot, keeps unseen first and the order fixed within a snapshot', () => {
    const posts = [
      { id: 'new', authorId: 'z', publishedAt: at(12), viewed: false, score: 0 },
      ...Array.from({ length: 12 }, (_, i) => ({ id: `seen-${i}`, authorId: `a${i}`, publishedAt: at(i), viewed: true, score: 12 - i })),
    ]
    const first = rankByRealEngagement(posts, { seenShuffleSeed: 'viewer|2026-12-03T10:00:00.000Z' })
    const again = rankByRealEngagement(posts, { seenShuffleSeed: 'viewer|2026-12-03T10:00:00.000Z' })
    const next = rankByRealEngagement(posts, { seenShuffleSeed: 'viewer|2026-12-03T10:05:00.000Z' })
    expect(first[0]).toBe('new')
    expect(next[0]).toBe('new')
    expect(again).toEqual(first)
    expect(next).not.toEqual(first)
    expect([...next].sort()).toEqual([...first].sort())
    // Without a seed, seen posts keep the score order.
    expect(rankByRealEngagement(posts).slice(1, 4)).toEqual(['seen-0', 'seen-1', 'seen-2'])
  })

  // Owner, 2026-12-03: real members' posts come first.
  it("puts a real member's unseen post before operator posts, even a more liked one", () => {
    const ids = rankByRealEngagement([
      { id: 'op-loved', authorId: 'op1', publishedAt: at(12), viewed: false, score: 50, realAuthor: false },
      { id: 'real-quiet', authorId: 'u1', publishedAt: at(1), viewed: false, score: 0, realAuthor: true },
      { id: 'op-new', authorId: 'op2', publishedAt: at(13), viewed: false, score: 0, realAuthor: false },
      { id: 'real-seen', authorId: 'u2', publishedAt: at(14), viewed: true, score: 99, realAuthor: true },
    ])
    expect(ids).toEqual(['real-quiet', 'op-loved', 'op-new', 'real-seen'])
  })
})
