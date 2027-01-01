import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ rows: vi.fn(), exits: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: { $queryRaw: mocks.rows } }))
vi.mock('../direct-exits', () => ({ loadDirectExits: mocks.exits }))

import { compareTopPostResults, loadTopPostResults, topPostScore, type TopPostResult } from './top-post-results'

const result = (over: Partial<TopPostResult>): TopPostResult => ({ views: 0, follows: 0, profileVisits: 0, likes: 0, commenters: 0, exits: 0, ...over })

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

  it('counts who left right after a post by reader segment, only from when the post was chosen', async () => {
    const at = (minute: number) => new Date(Date.UTC(2026, 11, 29, 12, minute))
    const exit = (over: object) => ({ userId: 'u', exitAt: at(40), kind: 'post', targetId: 'a', actAt: at(30), ko: true, aboutUserIds: [], ...over })
    mocks.rows.mockResolvedValue([{ postId: 'a', ko: true, views: 3, likes: 1, commenters: 0, profileVisits: 0, follows: 0 }])
    mocks.exits.mockResolvedValue([
      exit({}), exit({ ko: false }), exit({ ko: false }),
      exit({ actAt: at(5) }), // before it was chosen
      exit({ targetId: 'other' }), exit({ kind: 'profile' }),
    ])
    const results = await loadTopPostResults(new Map([['a', at(10)]]))
    expect(results.get('a')).toMatchObject({ ko: { views: 3, exits: 1 }, foreign: { views: 0, exits: 2 } })

    mocks.exits.mockClear()
    const withoutExits = await loadTopPostResults(new Map([['a', at(10)]]), { exits: false })
    expect(withoutExits.get('a')).toMatchObject({ ko: { views: 3, exits: 0 } })
    expect(mocks.exits).not.toHaveBeenCalled()
  })
})
