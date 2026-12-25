import { prisma } from "@/lib/prisma";

/**
 * The two December goals (owner, 2026-12-16), queried live per page load:
 *
 * - Weekly retention: of the members active in a week (Monday, UTC), the share
 *   active again the next week. Active = opened the app (`app_open`, logged
 *   from 2026-12-16), or sent a message, opened a post, liked, commented,
 *   wrote a post or followed someone (not the team accounts every sign-up
 *   follows by itself). Goal 40 %.
 * - The same by interaction (owner, 2026-12-25: "그냥 접속한 것만으로 잡지도 말고
 *   그것도 잡고 … 상호작용한 것도"): opening the app or looking at posts does not
 *   count. Interacted = sent a message in a room with another member or an
 *   operator account (not Hamzzi, not the interpreter alone), was in a voice
 *   talk with someone, liked or commented on another's post, wrote a post or
 *   followed someone. Both weeks are read this way.
 * - New members' conversations: of the members who joined that week and wrote
 *   in a one-to-one room (to a person or an operator account, never Hamzzi),
 *   the share who got an answer within 24 hours of their first message in at
 *   least one room. Goal 80 %, per person (owner, 2026-12-16: one member
 *   writing to dozens of rooms would decide a per-room rate). The per-room
 *   rate is shown beside it. A room counts once its 24 hours have passed.
 *
 * Real accounts only (password or linked sign-in), never operator, official
 * or team accounts.
 */
export const GOAL_WEEKLY_RETENTION = 0.4;
export const GOAL_NEW_CONVERSATION_SUCCESS = 0.8;
export const GOAL_WEEKS = 5;
/** Team accounts left out of every goal (as in the prod metrics notes). */
export const TEAM_HANDLES = ["royce", "hknam", "awoob9", "jiyeon", "roycehyeongkeolnam"] as const;

export type WeeklyRetentionRow = {
  weekStart: string;
  active: number;
  kept: number;
  /** The same two counts by interaction only. */
  interacted: number;
  interactedKept: number;
  complete: boolean;
};
export type NewConversationRow = { weekStart: string; rooms: number; answered: number; members: number; membersAnswered: number; memberRooms: number; memberRoomsAnswered: number };
/** Signups of a week, and how many of them a push can reach now. */
export type NewMemberPushRow = { weekStart: string; signups: number; reachable: number };
export type GoalDashboard = { retention: WeeklyRetentionRow[]; conversations: NewConversationRow[]; push: NewMemberPushRow[] };

const TEAM_LIST = TEAM_HANDLES.map((handle) => `'${handle}'`).join(", ");

const REAL_MEMBERS = `select u."id", u."created_at" from "app"."app_users" as u
  where u."is_operator" = false and u."is_official" = false and u."handle" not in (${TEAM_LIST})
    and (u."password_hash" is not null or exists (select 1 from "app"."auth_accounts" as a where a."user_id" = u."id"))`;

const ACTIVE_IN = (from: string, to: string) => `(
  exists (select 1 from "app"."app_messages" as x where x."user_id" = m."id" and x."created_at" >= ${from} and x."created_at" < ${to})
  or exists (select 1 from "app"."app_post_views" as x where x."user_id" = m."id" and x."viewed_at" >= ${from} and x."viewed_at" < ${to})
  or exists (select 1 from "app"."app_post_likes" as x where x."user_id" = m."id" and x."created_at" >= ${from} and x."created_at" < ${to})
  or exists (select 1 from "app"."app_post_comments" as x where x."author_id" = m."id" and x."created_at" >= ${from} and x."created_at" < ${to})
  or exists (select 1 from "app"."app_posts" as x where x."author_id" = m."id" and x."published_at" >= ${from} and x."published_at" < ${to})
  or exists (select 1 from "app"."app_user_follows" as x join "app"."app_users" as f on f."id" = x."following_id"
             where x."follower_id" = m."id" and x."created_at" >= ${from} and x."created_at" < ${to}
               and f."is_official" = false and f."handle" not in (${TEAM_LIST}))
  or exists (select 1 from opens as o where o."user_id" = m."id" and o."at" >= ${from} and o."at" < ${to})
)`;

const INTERACTED_IN = (from: string, to: string) => `(
  exists (select 1 from chats as x where x."user_id" = m."id" and x."at" >= ${from} and x."at" < ${to})
  or exists (select 1 from talks as x where x."user_id" = m."id" and x."at" >= ${from} and x."at" < ${to})
  or exists (select 1 from "app"."app_post_likes" as x join "app"."app_posts" as p on p."id" = x."post_id"
             where x."user_id" = m."id" and p."author_id" <> m."id" and x."created_at" >= ${from} and x."created_at" < ${to})
  or exists (select 1 from "app"."app_post_comments" as x join "app"."app_posts" as p on p."id" = x."post_id"
             where x."author_id" = m."id" and p."author_id" <> m."id" and x."created_at" >= ${from} and x."created_at" < ${to})
  or exists (select 1 from "app"."app_posts" as x where x."author_id" = m."id" and x."published_at" >= ${from} and x."published_at" < ${to})
  or exists (select 1 from "app"."app_user_follows" as x join "app"."app_users" as f on f."id" = x."following_id"
             where x."follower_id" = m."id" and x."created_at" >= ${from} and x."created_at" < ${to}
               and f."is_official" = false and f."handle" not in (${TEAM_LIST}))
)`;

const RETENTION_FROM = `date_trunc('week', now() at time zone 'utc') - interval '${GOAL_WEEKS} week'`;

const WEEKLY_RETENTION_SQL = `with weeks as (
    select gs as s, gs + interval '7 day' as e
    from generate_series(date_trunc('week', now() at time zone 'utc') - interval '${GOAL_WEEKS} week',
                         date_trunc('week', now() at time zone 'utc') - interval '1 week', interval '1 week') as gs
  ),
  opens as materialized (
    select l."user_id", l."created_at" as at from "app"."app_event_logs" as l
    where l."event_type" = 'app_open' and l."user_id" is not null
      and l."created_at" >= date_trunc('week', now() at time zone 'utc') - interval '${GOAL_WEEKS} week'
  ),
  members as materialized (${REAL_MEMBERS}),
  -- Rooms with someone else in them who is not an official account. Read per room, never all messages at once.
  peer_rooms as materialized (
    select cm."user_id", c."session_key"
    from members as m
    join "app"."app_conversation_channel_members" as cm on cm."user_id" = m."id"
    join "app"."app_conversation_channels" as c on c."id" = cm."channel_id"
    where exists (
      select 1 from "app"."app_conversation_channel_members" as o join "app"."app_users" as ou on ou."id" = o."user_id"
      where o."channel_id" = c."id" and o."user_id" <> cm."user_id" and ou."is_official" = false
    )
  ),
  chats as materialized (
    select r."user_id", x."at" from peer_rooms as r cross join lateral (
      select distinct date_trunc('hour', a."created_at") as at from "app"."app_messages" as a
      where a."session_key" = r."session_key" and a."user_id" = r."user_id" and a."created_at" >= ${RETENTION_FROM}
    ) as x
  ),
  talks as materialized (
    select p."user_id", p."joined_at" as at from "app"."app_voice_call_participants" as p
    where p."joined_at" >= ${RETENTION_FROM}
      and exists (select 1 from "app"."app_voice_call_participants" as o where o."call_id" = p."call_id" and o."user_id" <> p."user_id")
  ),
  flags as (
    select w.s, w.e, ${ACTIVE_IN("w.s", "w.e")} as active, ${ACTIVE_IN("w.e", "w.e + interval '7 day'")} as active_next,
      ${INTERACTED_IN("w.s", "w.e")} as interacted, ${INTERACTED_IN("w.e", "w.e + interval '7 day'")} as interacted_next
    from weeks as w join members as m on m."created_at" < w.e
  )
  select to_char(s, 'YYYY-MM-DD') as "weekStart",
    count(*) filter (where active)::int as active,
    count(*) filter (where active and active_next)::int as kept,
    count(*) filter (where interacted)::int as interacted,
    count(*) filter (where interacted and interacted_next)::int as "interactedKept",
    (max(e) + interval '7 day' <= now() at time zone 'utc') as complete
  from flags group by s order by s desc`;

const NEW_CONVERSATIONS_SQL = `with members as materialized (
    select * from (${REAL_MEMBERS}) as r
    where r."created_at" >= date_trunc('week', now() at time zone 'utc') - interval '${GOAL_WEEKS - 1} week'
  ),
  rooms as materialized (
    select m."id" as uid, m."created_at" as joined, c."session_key",
      (select o."user_id" from "app"."app_conversation_channel_members" as o where o."channel_id" = c."id" and o."user_id" <> m."id" limit 1) as other
    from members as m
    join "app"."app_conversation_channel_members" as cm on cm."user_id" = m."id"
    join "app"."app_conversation_channels" as c on c."id" = cm."channel_id"
    where (select count(*) from "app"."app_conversation_channel_members" as k where k."channel_id" = c."id") = 2
  ),
  tries as (
    select r.*, (select min(x."created_at") from "app"."app_messages" as x where x."session_key" = r."session_key" and x."user_id" = r.uid) as first_sent,
      o."is_operator" as to_operator
    from rooms as r join "app"."app_users" as o on o."id" = r.other and o."is_official" = false
  ),
  results as (
    select t.*, exists (
      select 1 from "app"."app_messages" as x
      where x."session_key" = t."session_key" and x."user_id" = t.other
        and x."created_at" > t.first_sent and x."created_at" <= t.first_sent + interval '24 hour'
    ) as answered
    from tries as t
    where t.first_sent is not null and t.first_sent + interval '24 hour' <= now() at time zone 'utc'
  )
  select to_char(date_trunc('week', joined), 'YYYY-MM-DD') as "weekStart",
    count(*)::int as rooms,
    count(*) filter (where answered)::int as answered,
    count(distinct uid)::int as members,
    count(distinct uid) filter (where answered)::int as "membersAnswered",
    count(*) filter (where not to_operator)::int as "memberRooms",
    count(*) filter (where not to_operator and answered)::int as "memberRoomsAnswered"
  from results group by 1 order by 1 desc`;

const NEW_MEMBER_PUSH_SQL = `select to_char(date_trunc('week', r."created_at"), 'YYYY-MM-DD') as "weekStart",
    count(*)::int as signups,
    count(*) filter (where exists (select 1 from "app"."app_user_push_tokens" as t where t."user_id" = r."id"))::int as reachable
  from (${REAL_MEMBERS}) as r
  where r."created_at" >= date_trunc('week', now() at time zone 'utc') - interval '${GOAL_WEEKS - 1} week'
  group by 1 order by 1 desc`;

export async function loadGoalDashboard(): Promise<GoalDashboard> {
  const [retention, conversations, push] = await Promise.all([
    prisma.$queryRawUnsafe<WeeklyRetentionRow[]>(WEEKLY_RETENTION_SQL),
    prisma.$queryRawUnsafe<NewConversationRow[]>(NEW_CONVERSATIONS_SQL),
    prisma.$queryRawUnsafe<NewMemberPushRow[]>(NEW_MEMBER_PUSH_SQL),
  ]);
  return { retention, conversations, push };
}

/** The latest finished week: the one the goal is read from. */
export function latestCompleteRetention(rows: readonly WeeklyRetentionRow[]): WeeklyRetentionRow | null {
  return rows.find((row) => row.complete && row.active > 0) ?? null;
}

export function share(part: number, whole: number): number | null {
  return whole > 0 ? part / whole : null;
}

/** Exposed for a read-only check against production. */
export const __GOAL_SQL_FOR_CHECKS = { WEEKLY_RETENTION_SQL, NEW_CONVERSATIONS_SQL, NEW_MEMBER_PUSH_SQL };
