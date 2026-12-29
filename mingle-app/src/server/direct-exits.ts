import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { ACCOUNT_EXIT_SURVEY_EVENT } from './account-exit-survey'
import { realPerson } from './feed/real-engagement'

/**
 * "탈퇴 직행" (owner, 2026-12-29): the last thing a person did before they asked
 * to delete or deactivate their account, when it was at most half an hour
 * earlier. That is one of: seeing a post for the first time, opening somebody's
 * profile, or writing in or reading a room. One person counts for one of them
 * only, the latest. Seeing the same post again is not recorded, so it is missed.
 *
 * It says what came last, not why the person left.
 */
export const DIRECT_EXIT_WINDOW_MINUTES = 30

export type DirectExit = {
  userId: string
  /** When the person asked to leave. */
  exitAt: Date
  kind: 'post' | 'profile' | 'room'
  /** Post id, the profile's user id, or the room id. */
  targetId: string
  /** When they did it. */
  actAt: Date
  /** The first of the person's languages is Korean. */
  ko: boolean
  /** Whom it concerns: the post's author, the profile's owner, or the room's other members. */
  aboutUserIds: string[]
}

/**
 * Every direct exit. The accounts that asked to leave are few (59 on the day
 * this was written), and each costs a handful of index lookups. A person who
 * came back is found through the answer they gave when leaving.
 */
function queryDirectExits(): Promise<DirectExit[]> {
  return prisma.$queryRaw<DirectExit[]>(Prisma.sql`
    WITH requests AS (
      SELECT u."id" AS user_id, COALESCE(u."withdrawn_at", u."deactivated_at") AS at
      FROM "app"."app_users" AS u
      WHERE u."withdrawn_at" IS NOT NULL OR u."deactivated_at" IS NOT NULL
      UNION ALL
      SELECT log."user_id", log."created_at"
      FROM "app"."app_event_logs" AS log
      WHERE log."event_type" = ${ACCOUNT_EXIT_SURVEY_EVENT} AND log."user_id" IS NOT NULL
    ),
    exits AS (
      SELECT DISTINCT ON (r.user_id) r.user_id, r.at
      FROM requests AS r
      WHERE ${realPerson('r.user_id')}
      ORDER BY r.user_id, r.at DESC
    )
    SELECT e.user_id AS "userId", e.at AS "exitAt", act.kind AS "kind", act.target_id AS "targetId", act.at AS "actAt",
      COALESCE(LOWER(person."primary_languages"[1]) LIKE 'ko%', false) AS "ko",
      CASE act.kind
        WHEN 'post' THEN ARRAY(SELECT p."author_id" FROM "app"."app_posts" AS p WHERE p."id" = act.target_id)
        WHEN 'profile' THEN ARRAY[act.target_id]
        ELSE ARRAY(
          SELECT member."user_id" FROM "app"."app_conversation_channel_members" AS member
          WHERE member."channel_id" = act.target_id AND member."user_id" <> e.user_id
            AND member."joined_at" <= e.at AND (member."left_at" IS NULL OR member."left_at" > act.at)
        )
      END AS "aboutUserIds"
    FROM exits AS e
    JOIN "app"."app_users" AS person ON person."id" = e.user_id
    JOIN LATERAL (
      SELECT * FROM (
        (SELECT 'post'::text AS kind, v."post_id" AS target_id, v."viewed_at" AS at
          FROM "app"."app_post_views" AS v
          JOIN "app"."app_posts" AS p ON p."id" = v."post_id" AND p."author_id" <> e.user_id
          WHERE v."user_id" = e.user_id AND v."viewed_at" <= e.at
          ORDER BY v."viewed_at" DESC LIMIT 1)
        UNION ALL
        (SELECT 'profile', pv."profile_user_id", pv."created_at"
          FROM "app"."app_profile_views" AS pv
          WHERE pv."viewer_id" = e.user_id AND pv."profile_user_id" <> e.user_id AND pv."created_at" <= e.at
          ORDER BY pv."created_at" DESC LIMIT 1)
        UNION ALL
        (SELECT 'room', channel."id", m."created_at"
          FROM (
            SELECT msg."session_key", msg."created_at" FROM "app"."app_messages" AS msg
            WHERE msg."user_id" = e.user_id AND msg."created_at" <= e.at
            ORDER BY msg."created_at" DESC LIMIT 1
          ) AS m
          JOIN "app"."app_conversation_channels" AS channel ON channel."session_key" = m."session_key")
        UNION ALL
        (SELECT 'room', member."channel_id", member."last_read_at"
          FROM "app"."app_conversation_channel_members" AS member
          WHERE member."user_id" = e.user_id AND member."last_read_at" <= e.at
          ORDER BY member."last_read_at" DESC LIMIT 1)
      ) AS acts
      ORDER BY acts.at DESC
      LIMIT 1
    ) AS act ON act.at >= e.at - (${DIRECT_EXIT_WINDOW_MINUTES}::int * INTERVAL '1 minute')
  `)
}

/** Feed cards ask for stats in many small batches: the list is kept for a minute. */
const KEEP_MS = 60_000
let kept: { until: number; exits: Promise<DirectExit[]> } | null = null

export function loadDirectExits(): Promise<DirectExit[]> {
  if (kept && kept.until > Date.now()) return kept.exits
  const entry = { until: Date.now() + KEEP_MS, exits: queryDirectExits() }
  kept = entry
  entry.exits.catch(() => { if (kept === entry) kept = null })
  return entry.exits
}

/** For tests. */
export function forgetDirectExits(): void {
  kept = null
}

/** People per target of one kind. */
export function countDirectExits(exits: readonly DirectExit[], kind: DirectExit['kind']): Map<string, number> {
  const counts = new Map<string, number>()
  for (const exit of exits) {
    if (exit.kind === kind) counts.set(exit.targetId, (counts.get(exit.targetId) ?? 0) + 1)
  }
  return counts
}
