import { realEngagementScore } from './real-engagement'
import { STARTER_SEGMENTS, TOP_POSTS_ROTATION_START, type StarterFeed, type StarterSegment } from './starter-feed'
import { loadTopPostResults, type TopPostResult } from './top-post-results'

/**
 * How much each chosen post is favoured when the chosen posts are shuffled
 * (owner, 2027-01-01: "그 점수 높은 것들 위주로 이제 보여주지"). The score is the one of
 * "상위 노출 성과": what people did per view. A weight is its square, 1 for an
 * average post, so a post twice as good comes first about four times as often.
 * It stays a draw: a poor post is still seen now and then, and its score can change.
 */
export type TopPostWeights = Record<StarterSegment, ReadonlyMap<string, number>>

/** Every post starts as if this many people had seen it and done the average: few views move it little, and a new one is average. */
const AVERAGE_VIEWS = 10

export function topPostWeights(results: ReadonlyMap<string, Record<StarterSegment, TopPostResult>>, feed: StarterFeed): TopPostWeights {
  const weightsOf = (segment: StarterSegment): ReadonlyMap<string, number> => {
    const posts = feed[segment].flatMap((id) => {
      const result = results.get(id)?.[segment]
      return result ? [{ id, views: result.views, points: realEngagementScore(result) }] : []
    })
    const views = posts.reduce((sum, post) => sum + post.views, 0)
    const points = posts.reduce((sum, post) => sum + post.points, 0)
    if (views === 0 || points === 0) return new Map()
    const average = points / views
    return new Map(posts.map((post) => [post.id, ((post.points + average * AVERAGE_VIEWS) / (post.views + AVERAGE_VIEWS) / average) ** 2]))
  }
  return Object.fromEntries(STARTER_SEGMENTS.map((segment) => [segment, weightsOf(segment)])) as TopPostWeights
}

/** How long one reading of the scores is used: they move slowly, and a steady order keeps paging steady. */
const WEIGHTS_TTL_MS = 60 * 60_000
const RETRY_MS = 60_000

let current: TopPostWeights | null = null
let nextReadAt = 0

/**
 * The weights as last read. Never waits: reading them takes about a second, so
 * a stale set is renewed behind the feed being built. Null until the first
 * reading after a start is done (the chosen posts are then shuffled evenly).
 */
export function currentTopPostWeights(feed: StarterFeed, now = Date.now()): TopPostWeights | null {
  if (now >= nextReadAt) {
    nextReadAt = now + WEIGHTS_TTL_MS
    const ids = new Set(STARTER_SEGMENTS.flatMap((segment) => feed[segment]))
    const since = new Map([...ids].map((id) => [id, new Date(feed.addedAt?.[id] ?? TOP_POSTS_ROTATION_START)]))
    loadTopPostResults(since, { exits: false })
      .then((results) => { current = topPostWeights(results, feed) })
      .catch((error) => {
        nextReadAt = now + RETRY_MS
        console.error('[feed] reading the top post scores failed', error)
      })
  }
  return current
}

/** Test-only. */
export function __resetTopPostWeights(): void {
  current = null
  nextReadAt = 0
}
