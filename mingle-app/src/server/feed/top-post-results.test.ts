import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { compareTopPostResults, topPostScore, type TopPostResult } from './top-post-results'

const result = (over: Partial<TopPostResult>): TopPostResult => ({ views: 0, follows: 0, profileVisits: 0, likes: 0, commenters: 0, ...over })

describe('results of the posts shown first', () => {
  it('scores what people did per 100 who saw the post', () => {
    expect(topPostScore(result({ views: 50, likes: 5, follows: 1 }))).toBe(18)
    expect(topPostScore(result({}))).toBeNull()
  })

  it('puts the best share first, and posts hardly anyone saw last', () => {
    const lucky = result({ views: 2, likes: 2 })
    const good = result({ views: 40, likes: 12 })
    const popular = result({ views: 400, likes: 40 })
    expect([lucky, popular, good].sort(compareTopPostResults)).toEqual([good, popular, lucky])
  })
})
