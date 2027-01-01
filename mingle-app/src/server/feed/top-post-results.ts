import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { loadDirectExits } from '../direct-exits'
import { realEngagementScore, realPerson, type RealEngagement } from './real-engagement'
import type { StarterSegment } from './starter-feed'

/**
 * How the posts chosen to be seen first do. Counted per post and per kind of
 * reader: the real people who saw the post for the first time after it was
 * chosen, and how many of those same people went on to like it, comment, open
 * the author's profile from it or follow from it. With the order random, posts
 * of one pool can be compared by these shares.
 */
export type TopPostResult = RealEngagement & {
  views: number
  /** Asked to delete or deactivate their account right after seeing it. No part of the score. */
  exits: number
}

export const EMPTY_TOP_POST_RESULT: TopPostResult = Object.freeze({ views: 0, follows: 0, profileVisits: 0, likes: 0, commenters: 0, exits: 0 })

/** Fewer views than this say little about a post. */
export const TOP_POST_MIN_VIEWS = 30

/** Points per 100 people who saw it, with the feed's own weights; null before anyone did. */
export function topPostScore(result: TopPostResult): number | null {
  return result.views > 0 ? (realEngagementScore(result) / result.views) * 100 : null
}

/** Best first; posts too few people saw come after those with enough views, most seen first. */
export function compareTopPostResults(a: TopPostResult, b: TopPostResult): number {
  const enough = (result: TopPostResult) => result.views >= TOP_POST_MIN_VIEWS
  if (enough(a) !== enough(b)) return enough(a) ? -1 : 1
  if (!enough(a)) return b.views - a.views
  return (topPostScore(b) ?? 0) - (topPostScore(a) ?? 0) || b.views - a.views
}

type Row = { postId: string; ko: boolean; views: number; likes: number; commenters: number; profileVisits: number; follows: number }

/** Results by post id and reader segment. `since`: when each post was chosen. `exits: false` leaves those at 0 and saves their reading. */
export async function loadTopPostResults(since: ReadonlyMap<string, Date>, options: { exits?: boolean } = {}): Promise<Map<string, Record<StarterSegment, TopPostResult>>> {
  const results = new Map<string, Record<StarterSegment, TopPostResult>>()
  for (const id of since.keys()) results.set(id, { ko: EMPTY_TOP_POST_RESULT, foreign: EMPTY_TOP_POST_RESULT })
  if (since.size === 0) return results
  const target = [...since].map(([id, at]) => Prisma.sql`(${id}::text, ${at}::timestamp)`)
  const exitsLoad = options.exits === false ? Promise.resolve([]) : loadDirectExits()
  exitsLoad.catch(() => undefined)
  const rows = await prisma.$queryRaw<Row[]>(Prisma.sql`
    WITH target("id", "since") AS (VALUES ${Prisma.join(target)}),
    seen AS (
      SELECT v."post_id", v."user_id", v."viewed_at", p."author_id",
        COALESCE(LOWER(reader."primary_languages"[1]) LIKE 'ko%', false) AS ko
      FROM target AS t
      JOIN "app"."app_posts" AS p ON p."id" = t."id"
      JOIN "app"."app_post_views" AS v ON v."post_id" = t."id" AND v."viewed_at" >= t."since"
      JOIN "app"."app_users" AS reader ON reader."id" = v."user_id"
      WHERE v."user_id" <> p."author_id" AND ${realPerson('v."user_id"')}
    )
    SELECT s."post_id" AS "postId", s.ko AS "ko", COUNT(*)::int AS "views",
      COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "app"."app_post_likes" AS l WHERE l."post_id" = s."post_id" AND l."user_id" = s."user_id"))::int AS "likes",
      COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "app"."app_post_comments" AS c WHERE c."post_id" = s."post_id" AND c."author_id" = s."user_id" AND (c."is_deleted" IS NULL OR c."is_deleted" = false)))::int AS "commenters",
      COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "app"."app_profile_views" AS pv WHERE pv."source_post_id" = s."post_id" AND pv."viewer_id" = s."user_id"))::int AS "profileVisits",
      COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "app"."app_user_follows" AS f WHERE f."source_post_id" = s."post_id" AND f."follower_id" = s."user_id"))::int AS "follows"
    FROM seen AS s
    GROUP BY s."post_id", s.ko
  `)
  for (const { postId, ko, ...counts } of rows) {
    const entry = results.get(postId)
    if (entry) results.set(postId, { ...entry, [ko ? 'ko' : 'foreign']: { ...counts, exits: 0 } })
  }
  for (const exit of await exitsLoad) {
    const chosenAt = exit.kind === 'post' ? since.get(exit.targetId) : undefined
    const entry = results.get(exit.targetId)
    if (!entry || !chosenAt || exit.actAt < chosenAt) continue
    const segment = exit.ko ? 'ko' : 'foreign'
    results.set(exit.targetId, { ...entry, [segment]: { ...entry[segment], exits: entry[segment].exits + 1 } })
  }
  return results
}
