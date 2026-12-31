import { prisma } from "@/lib/prisma";

/**
 * The two December goals (owner, 2026-12-16), queried live per page load:
 *
 * - New members' weekly retention (owner, 2026-12-25: "활동하는 주로 잡지 말고
 *   신규 회원으로 잡아야"): of the members who joined in a week (Monday, KST),
 *   the share who came back in their second week, 7-14 days after joining.
 *   Beside it, whether they came back in the first week, 1-7 days after.
 *   Every sign-up counts, also one who did nothing on the first day; a member
 *   counts once the 7 or 14 days have passed. Goal 40 %. Read two ways:
 *   with app opens (`app_open`, logged from 2026-12-16) and post views, and by
 *   interaction only: a message in a room with a member or an operator account
 *   (not Hamzzi, not the interpreter alone), a voice talk with someone, a like
 *   or comment on another's post, a post, a follow (not the team accounts).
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

/** Came back with app opens and views, and by interaction, out of `eligible` (those whose days have passed). */
export type ReturnCounts = { eligible: number; back: number; interacted: number };
export type NewMemberRetentionRow = { weekStart: string; signups: number; week1: ReturnCounts; week2: ReturnCounts };
/** The newest seven sign-up days (KST) whose return days have all passed. `from` and `to` are the first and last of them. */
export type LatestReturn = ReturnCounts & { from: string; to: string };
export type NewConversationRow = { weekStart: string; rooms: number; answered: number; members: number; membersAnswered: number; memberRooms: number; memberRoomsAnswered: number };
/** Signups of a week, and how many of them a push can reach now. */
export type NewMemberPushRow = { weekStart: string; signups: number; reachable: number };
export type GoalDashboard = { retention: NewMemberRetentionRow[]; latest: { week1: LatestReturn; week2: LatestReturn }; conversations: NewConversationRow[]; push: NewMemberPushRow[] };

const TEAM_LIST = TEAM_HANDLES.map((handle) => `'${handle}'`).join(", ");

const REAL_MEMBERS = `select u."id", u."created_at" from "app"."app_users" as u
  where u."is_operator" = false and u."is_official" = false and u."handle" not in (${TEAM_LIST})
    and (u."password_hash" is not null or exists (select 1 from "app"."auth_accounts" as a where a."user_id" = u."id"))`;

/** The start of the oldest sign-up week shown: Monday 00:00 KST, in UTC. */
const RETENTION_FROM = `(date_trunc('week', now() at time zone 'utc' + interval '9 hour') - interval '${GOAL_WEEKS - 1} week' - interval '9 hour')`;
/** The seven sign-up days that ended `days` days before today began (KST): the last of them has had its `days` days in full. */
const LATEST_DAYS = (days: number) => `day >= today - ${days + 7} and day < today - ${days}`;
const LATEST_RETURN = (days: number, back: string, interacted: string) => `json_build_object('from', to_char(max(today) - ${days + 7}, 'YYYY-MM-DD'), 'to', to_char(max(today) - ${days + 1}, 'YYYY-MM-DD'),
      'eligible', count(*) filter (where ${LATEST_DAYS(days)}), 'back', count(*) filter (where ${LATEST_DAYS(days)} and ${back}), 'interacted', count(*) filter (where ${LATEST_DAYS(days)} and ${interacted}))`;
const PEER_POST = (author: string) => `join "app"."app_posts" as p on p."id" = x."post_id" and p."author_id" <> ${author}`;
const RETURNED = (source: string, fromDay: number, toDay: number) => `exists (
      select 1 from ${source} as x where x.uid = s."id" and x.at >= s."created_at" + interval '${fromDay} day' and x.at < s."created_at" + interval '${toDay} day')`;

// Members who signed in with a phone number only count here too.
const NEW_MEMBER_RETENTION_SQL = `with s as materialized (
    select u."id", u."created_at", date_trunc('week', u."created_at" + interval '9 hour') as week,
      now() at time zone 'utc' - u."created_at" as age
    from "app"."app_users" as u
    where u."is_operator" = false and u."is_official" = false and coalesce(u."handle", '') not in (${TEAM_LIST})
      and u."merged_into_user_id" is null and u."created_at" >= ${RETENTION_FROM}
      and (u."password_hash" is not null or u."phone_verified_at" is not null
        or exists (select 1 from "app"."auth_accounts" as a where a."user_id" = u."id"))
  ),
  -- Rooms with someone else in them who is not an official account. Read per room, never all messages at once.
  peer_rooms as materialized (
    select s."id" as uid, c."session_key" from s
    join "app"."app_conversation_channel_members" as cm on cm."user_id" = s."id"
    join "app"."app_conversation_channels" as c on c."id" = cm."channel_id"
    where exists (
      select 1 from "app"."app_conversation_channel_members" as o join "app"."app_users" as ou on ou."id" = o."user_id"
      where o."channel_id" = c."id" and o."user_id" <> s."id" and ou."is_official" = false
    )
  ),
  interactions as materialized (
    select r.uid, x.at from peer_rooms as r cross join lateral (
      select distinct date_trunc('hour', a."created_at") as at from "app"."app_messages" as a
      where a."session_key" = r."session_key" and a."user_id" = r.uid
    ) as x
    union all select x."user_id", x."joined_at" from "app"."app_voice_call_participants" as x join s on s."id" = x."user_id"
      where exists (select 1 from "app"."app_voice_call_participants" as o where o."call_id" = x."call_id" and o."user_id" <> x."user_id")
    union all select x."user_id", x."created_at" from "app"."app_post_likes" as x join s on s."id" = x."user_id" ${PEER_POST('x."user_id"')}
    union all select x."author_id", x."created_at" from "app"."app_post_comments" as x join s on s."id" = x."author_id" ${PEER_POST('x."author_id"')}
    union all select x."author_id", x."published_at" from "app"."app_posts" as x join s on s."id" = x."author_id"
    union all select x."follower_id", x."created_at" from "app"."app_user_follows" as x join s on s."id" = x."follower_id"
      join "app"."app_users" as f on f."id" = x."following_id" and f."is_official" = false and coalesce(f."handle", '') not in (${TEAM_LIST})
  ),
  visits as materialized (
    select uid, at from interactions
    union all select x."user_id", x."viewed_at" from "app"."app_post_views" as x join s on s."id" = x."user_id"
    union all select l."user_id", l."created_at" from "app"."app_event_logs" as l join s on s."id" = l."user_id" where l."event_type" = 'app_open'
    union all select s."id", x.at from s cross join lateral (
      select distinct date_trunc('hour', a."created_at") as at from "app"."app_messages" as a
      where a."user_id" = s."id" and a."created_at" >= s."created_at"
    ) as x
  ),
  flags as (
    select s.week, (s."created_at" + interval '9 hour')::date as day, (now() at time zone 'utc' + interval '9 hour')::date as today,
      s.age >= interval '7 day' as past1, s.age >= interval '14 day' as past2,
      ${RETURNED("visits", 1, 7)} as v1, ${RETURNED("interactions", 1, 7)} as i1,
      ${RETURNED("visits", 7, 14)} as v2, ${RETURNED("interactions", 7, 14)} as i2
    from s
  )
  select to_char(week, 'YYYY-MM-DD') as "weekStart", count(*)::int as signups,
    json_build_object('eligible', count(*) filter (where past1), 'back', count(*) filter (where past1 and v1), 'interacted', count(*) filter (where past1 and i1)) as week1,
    json_build_object('eligible', count(*) filter (where past2), 'back', count(*) filter (where past2 and v2), 'interacted', count(*) filter (where past2 and i2)) as week2
  from flags group by week
  union all
  select 'latest', count(*)::int, ${LATEST_RETURN(7, "v1", "i1")}, ${LATEST_RETURN(14, "v2", "i2")} from flags having count(*) > 0
  order by 1 desc`;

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
  const [rows, conversations, push] = await Promise.all([
    prisma.$queryRawUnsafe<NewMemberRetentionRow[]>(NEW_MEMBER_RETENTION_SQL),
    prisma.$queryRawUnsafe<NewConversationRow[]>(NEW_CONVERSATIONS_SQL),
    prisma.$queryRawUnsafe<NewMemberPushRow[]>(NEW_MEMBER_PUSH_SQL),
  ]);
  return { ...splitLatestReturn(rows), conversations, push };
}

const NO_RETURN: LatestReturn = { eligible: 0, back: 0, interacted: 0, from: "", to: "" };

/**
 * The weeks for the table, and the newest seven sign-up days for the cards
 * (owner, 2026-12-31: "왜 12/07주를 써놔? 최근 거를 써둬야지"): a whole week is
 * complete only two weeks after its Sunday, so the card stood up to three weeks back.
 */
export function splitLatestReturn(rows: readonly NewMemberRetentionRow[]): Pick<GoalDashboard, "retention" | "latest"> {
  const latest = rows.find((row) => row.weekStart === "latest");
  return {
    retention: rows.filter((row) => row !== latest),
    latest: { week1: { ...NO_RETURN, ...latest?.week1 }, week2: { ...NO_RETURN, ...latest?.week2 } },
  };
}

export function share(part: number, whole: number): number | null {
  return whole > 0 ? part / whole : null;
}

/** Exposed for a read-only check against production. */
export const __GOAL_SQL_FOR_CHECKS = { NEW_MEMBER_RETENTION_SQL, NEW_CONVERSATIONS_SQL, NEW_MEMBER_PUSH_SQL };
