import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { applyTopPosts, changeTopPosts, isSecondTierAuthor, starterSegmentFor, TOP_POSTS_ROTATION_START } from './starter-feed'

const authors = (pairs: Record<string, string> = {}) => new Map(Object.entries(pairs))

describe('posts staff chose to be seen first', () => {
  const ranked = ['a', 'b', 'c', 'd', 'e']

  it('open the feed, and the rest keeps its order', () => {
    const order = applyTopPosts(ranked, ['d', 'b', 'gone'], new Set(), { seed: 's', authorById: authors() })
    expect([...order.slice(0, 2)].sort()).toEqual(['b', 'd'])
    expect(order.slice(2)).toEqual(['a', 'c', 'e'])
  })

  it('go back to their ordinary place once seen', () => {
    expect(applyTopPosts(['a', 'b', 'c', 'd'], ['d', 'b'], new Set(['d']), { seed: 's', authorById: authors() })).toEqual(['b', 'a', 'c', 'd'])
  })

  it('give the same order for one snapshot', () => {
    const run = () => applyTopPosts(ranked, ranked, new Set(), { seed: 'viewer|t1', authorById: authors() })
    expect(run()).toEqual(run())
  })

  it('give every chosen post about the same share of first places', () => {
    const chosen = Array.from({ length: 10 }, (_, i) => `rs-post-000${i}`)
    const first = new Map<string, number>()
    for (let i = 0; i < 5_000; i += 1) {
      const id = applyTopPosts(chosen, chosen, new Set(), { seed: `|${new Date(1_800_000_000_000 + i * 977).toISOString()}`, authorById: authors() })[0]
      first.set(id, (first.get(id) ?? 0) + 1)
    }
    for (const id of chosen) {
      expect(first.get(id) ?? 0).toBeGreaterThan(400)
      expect(first.get(id) ?? 0).toBeLessThan(600)
    }
  })

  it('with a greater weight come first in proportion to it', () => {
    const chosen = ['rs-good', 'rs-plain', 'rs-poor']
    const weights = new Map([['rs-good', 4], ['rs-poor', 0.25]])
    const first = { 'rs-good': 0, 'rs-plain': 0, 'rs-poor': 0 } as Record<string, number>
    for (let i = 0; i < 5_000; i += 1) {
      first[applyTopPosts(chosen, chosen, new Set(), { seed: `|${new Date(1_800_000_000_000 + i * 977).toISOString()}`, authorById: authors(), weights })[0]] += 1
    }
    expect(first['rs-good'] / 5_000).toBeCloseTo(4 / 5.25, 1)
    expect(first['rs-plain'] / 5_000).toBeCloseTo(1 / 5.25, 1)
    expect(first['rs-poor']).toBeGreaterThan(0)
  })

  it('do not show one author twice in a row when another can go between', () => {
    const authorById = authors({ a: 'x', b: 'x', c: 'y' })
    for (let i = 0; i < 50; i += 1) {
      expect(applyTopPosts(['a', 'b', 'c'], ['a', 'b', 'c'], new Set(), { seed: `${i}`, authorById, avoidFirstAuthorId: 'y' })[1]).toBe('c')
    }
  })

  it('of authors who are away come after every other chosen post, before the rest', () => {
    const authorById = authors({ a: 'here', b: 'away', c: 'here2', d: 'away2', e: 'else' })
    for (let i = 0; i < 30; i += 1) {
      const order = applyTopPosts(ranked, ['d', 'b', 'c', 'a'], new Set(), { seed: `${i}`, authorById, secondTierAuthors: new Set(['away', 'away2', 'else']) })
      expect([...order.slice(0, 2)].sort()).toEqual(['a', 'c'])
      expect([...order.slice(2, 4)].sort()).toEqual(['b', 'd'])
      expect(order[4]).toBe('e')
    }
  })

  it('lead the feed even when every author is away', () => {
    expect(applyTopPosts(ranked, ['d'], new Set(), { seed: 's', authorById: authors({ d: 'away' }), secondTierAuthors: new Set(['away']) })).toEqual(['d', 'a', 'b', 'c', 'e'])
  })
})

describe('second step of the chosen posts', () => {
  const at = new Date('2026-12-29T12:00:00.000Z')
  const author = (over: object) => ({ isOperator: false, isOfficial: false, isActive: true, lastSeenAt: new Date('2026-12-29T00:00:00.000Z'), ...over })

  it('is for members away more than three days or leaving, never for operator accounts', () => {
    const longAgo = new Date('2026-12-26T11:59:00.000Z')
    expect(isSecondTierAuthor(author({}), at)).toBe(false)
    expect(isSecondTierAuthor(author({ lastSeenAt: new Date('2026-12-26T12:00:00.000Z') }), at)).toBe(false)
    expect(isSecondTierAuthor(author({ lastSeenAt: longAgo }), at)).toBe(true)
    expect(isSecondTierAuthor(author({ isActive: false }), at)).toBe(true)
    expect(isSecondTierAuthor(author({ isOperator: true, lastSeenAt: longAgo }), at)).toBe(false)
  })
})

describe('changing the pools', () => {
  const now = new Date('2026-12-30T00:00:00.000Z')

  it('adds to the pools asked for, once, with the time', () => {
    const next = changeTopPosts({ ko: ['a'], foreign: [] }, { postIds: ['a', 'b'], segments: ['ko', 'foreign'], action: 'add' }, now)
    expect(next.ko).toEqual(['a', 'b'])
    expect(next.foreign).toEqual(['a', 'b'])
    expect(next.addedAt).toEqual({ a: TOP_POSTS_ROTATION_START, b: now.toISOString() })
  })

  it('removes from one pool and keeps the time while the other has it', () => {
    const feed = { ko: ['a'], foreign: ['a'], addedAt: { a: '2026-12-29T20:00:00.000Z' } }
    const one = changeTopPosts(feed, { postIds: ['a'], segments: ['ko'], action: 'remove' }, now)
    expect(one).toEqual({ ko: [], foreign: ['a'], addedAt: feed.addedAt })
    expect(changeTopPosts(one, { postIds: ['a'], segments: ['foreign'], action: 'remove' }, now)).toEqual({ ko: [], foreign: [], addedAt: {} })
  })

  it('starts from nothing', () => {
    expect(changeTopPosts(null, { postIds: ['a'], segments: ['ko'], action: 'add' }, now).ko).toEqual(['a'])
  })
})

describe('reader segment', () => {
  it('splits readers into Korean and everyone else', () => {
    expect(starterSegmentFor('ko')).toBe('ko')
    expect(starterSegmentFor('ko-KR,ko;q=0.9')).toBe('ko')
    expect(starterSegmentFor('ja')).toBe('foreign')
    expect(starterSegmentFor(null)).toBe('foreign')
  })
})
