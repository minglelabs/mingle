import { beforeEach, describe, expect, it, vi } from 'vitest'

const load = vi.hoisted(() => vi.fn())
vi.mock('@/lib/prisma', () => ({ prisma: {} }))
vi.mock('./top-post-results', () => ({ loadTopPostResults: load }))

import { __resetTopPostWeights, currentTopPostWeights, topPostWeights } from './top-post-weights'

const NONE = { views: 0, follows: 0, profileVisits: 0, likes: 0, commenters: 0, exits: 0 }
const both = (ko: object, foreign: object = {}) => ({ ko: { ...NONE, ...ko }, foreign: { ...NONE, ...foreign } })
const feed = { ko: ['good', 'plain', 'poor', 'new', 'lucky'], foreign: ['good'] }
const results = new Map([
  ['good', both({ views: 100, likes: 80 })],
  ['plain', both({ views: 100, likes: 40 })],
  ['poor', both({ views: 100 })],
  ['new', both({})],
  ['lucky', both({ views: 1, likes: 1 })],
])

describe('weights of the posts shown first', () => {
  beforeEach(() => { __resetTopPostWeights(); load.mockReset() })

  it('favour the better score; a new post is average and one lucky view changes little', () => {
    const { ko, foreign } = topPostWeights(results, feed)
    expect(ko.get('good')!).toBeGreaterThan(3)
    expect(ko.get('plain')!).toBeCloseTo(1, 1)
    expect(ko.get('poor')!).toBeGreaterThan(0)
    expect(ko.get('poor')!).toBeLessThan(0.05)
    expect(ko.get('new')).toBeCloseTo(1)
    expect(ko.get('lucky')!).toBeLessThan(1.5)
    // Nobody of this kind has seen any: no weights, an even shuffle.
    expect(foreign.size).toBe(0)
  })

  it('never hold up the feed, are read once an hour, and survive a failed reading', async () => {
    load.mockResolvedValue(results)
    expect(currentTopPostWeights(feed, 1_000)).toBeNull()
    await vi.waitFor(() => expect(currentTopPostWeights(feed, 2_000)?.ko.size).toBe(5))
    expect(load).toHaveBeenCalledTimes(1)

    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    load.mockRejectedValue(new Error('down'))
    const later = 1_000 + 60 * 60_000
    expect(currentTopPostWeights(feed, later)?.ko.size).toBe(5)
    await Promise.resolve(); await Promise.resolve()
    expect(currentTopPostWeights(feed, later + 1)?.ko.size).toBe(5)
    expect(load).toHaveBeenCalledTimes(2)
    currentTopPostWeights(feed, later + 60_001)
    expect(load).toHaveBeenCalledTimes(3)
  })
})
