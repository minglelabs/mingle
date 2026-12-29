import { prisma } from "@/lib/prisma";
import type { AdminDashboardDateRange } from "@/lib/admin-dashboard-metrics";
import { TEAM_HANDLES } from "@/lib/admin-dashboard-goals";
import { buildTotals, type Totals } from "@/lib/admin-dashboard-totals";

/**
 * How much members talk to each other (owner, 2026-12-29: "실 사용자간 대화량"):
 * messages in rooms with two or more members, sent by those members. Operator,
 * official and team accounts are no members here. `part` is what was sent in
 * rooms where at least two members have written: the rest is a message nobody
 * has answered yet. Spoken lines count as messages; the room's own "voice talk
 * started" lines do not.
 */
export type TalkDashboard = { messages: Totals; rooms: Totals; people: Totals };

type Pair<Name extends string> = Record<Name | `${Name}Answered`, number>;
export type TalkRow = { day: string } & Pair<"messages"> & Pair<"rooms"> & Pair<"people">;

const TEAM_LIST = TEAM_HANDLES.map((handle) => `'${handle}'`).join(", ");

/**
 * Read per room by its index, never the whole table (a full read has taken
 * production down). The grouping inside the lateral is what holds it to that:
 * without it the planner joins the rooms to all 1.6 million messages.
 */
const TALK_SQL = `with members as materialized (
    select u."id" from "app"."app_users" as u
    where not u."is_operator" and not u."is_official" and coalesce(u."handle", '') not in (${TEAM_LIST})
  ),
  rooms as materialized (
    select c."session_key" from "app"."app_conversation_channel_members" as cm
    join members as m on m."id" = cm."user_id"
    join "app"."app_conversation_channels" as c on c."id" = cm."channel_id"
    group by c."id" having count(distinct cm."user_id") >= 2
  ),
  sent as materialized (
    select r."session_key", x.* from rooms as r cross join lateral (
      select a."user_id" as uid, to_char(a."created_at", 'YYYY-MM-DD') as day, count(*) as n
      from "app"."app_messages" as a
      where a."session_key" = r."session_key" and a."is_deleted" is distinct from true
        and (a."metadata" -> 'voiceCall') is null
      group by 1, 2
    ) as x
    where x.uid in (select "id" from members)
  ),
  answered as materialized (select "session_key" from sent group by 1 having count(distinct uid) >= 2),
  marked as (select s.*, a."session_key" is not null as ok from sent as s left join answered as a using ("session_key"))
  select day,
    sum(n)::int as messages, coalesce(sum(n) filter (where ok), 0)::int as "messagesAnswered",
    count(distinct "session_key")::int as rooms, count(distinct "session_key") filter (where ok)::int as "roomsAnswered",
    count(distinct uid)::int as people, count(distinct uid) filter (where ok)::int as "peopleAnswered"
  from marked group by day order by day`;

export function buildTalk(rows: readonly TalkRow[], dayKeys: readonly string[]): TalkDashboard {
  const totals = (key: "messages" | "rooms" | "people") =>
    buildTotals(rows.map((row) => ({ day: row.day, all: row[key], part: row[`${key}Answered`] })), dayKeys);
  return { messages: totals("messages"), rooms: totals("rooms"), people: totals("people") };
}

/** It reads tens of thousands of messages, so views within this time share one reading. */
const KEEP_MS = 10 * 60_000;
let kept: { at: number; rows: Promise<TalkRow[]> } | null = null;

export async function loadTalk(range: AdminDashboardDateRange, { forceRefresh = false } = {}): Promise<TalkDashboard> {
  if (!kept || forceRefresh || Date.now() - kept.at > KEEP_MS) {
    const rows = prisma.$queryRawUnsafe<TalkRow[]>(TALK_SQL);
    const mine = { at: Date.now(), rows };
    kept = mine;
    rows.catch(() => { if (kept === mine) kept = null; });
  }
  return buildTalk(await kept.rows, range.dayKeys);
}
