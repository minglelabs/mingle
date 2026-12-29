import { prisma } from "@/lib/prisma";
import type { AdminDashboardDateRange, DailyPoint } from "@/lib/admin-dashboard-metrics";

/**
 * How many posts and rooms there are, per UTC day and as a running total since
 * the first one, queried live. Operator accounts are counted here (owner,
 * 2026-12-29: how many there are), and the part that says more is drawn beside
 * the total: posts by members, and rooms with two people or more (most rooms
 * are one person interpreting alone).
 */
export type TotalsKey = "posts" | "rooms";

/** One day with at least one of them. `part` is the subset of `all` named above. */
export type TotalsRow = { day: string; all: number; part: number };

export type TotalsSeries = { daily: DailyPoint[]; cumulative: DailyPoint[]; total: number; range: number; today: number };
export type Totals = { all: TotalsSeries; part: TotalsSeries };

const QUERIES: Record<TotalsKey, string> = {
  // Deleted posts are left out, as on the SNS tab.
  posts: `select to_char(p."published_at", 'YYYY-MM-DD') as day, count(*) as "all",
      count(*) filter (where not u."is_operator") as part
    from "app"."app_posts" as p join "app"."app_users" as u on u."id" = p."author_id"
    where p."is_deleted" is not true
    group by day order by day`,
  // Rooms deleted later were made all the same, as on the rooms tab. People who left count too.
  rooms: `select to_char(c."created_at", 'YYYY-MM-DD') as day, count(*) as "all",
      count(*) filter (where m.people >= 2) as part
    from "app"."app_conversation_channels" as c
    left join (
      select "channel_id", count(*) as people from "app"."app_conversation_channel_members" group by "channel_id"
    ) as m on m."channel_id" = c."id"
    group by day order by day`,
};

function buildSeries(rows: readonly TotalsRow[], key: "all" | "part", dayKeys: readonly string[]): TotalsSeries {
  const byDay = new Map(rows.map((row) => [row.day, row[key]]));
  const firstDay = dayKeys[0] ?? "";
  let running = rows.reduce((sum, row) => (row.day < firstDay ? sum + row[key] : sum), 0);
  const daily = dayKeys.map((day) => ({ day, value: byDay.get(day) ?? 0 }));
  const cumulative = daily.map(({ day, value }) => ({ day, value: (running += value) }));
  return {
    daily,
    cumulative,
    total: running,
    range: daily.reduce((sum, point) => sum + point.value, 0),
    today: daily[daily.length - 1]?.value ?? 0,
  };
}

export function buildTotals(rows: readonly TotalsRow[], dayKeys: readonly string[]): Totals {
  return { all: buildSeries(rows, "all", dayKeys), part: buildSeries(rows, "part", dayKeys) };
}

export async function loadTotals(key: TotalsKey, range: AdminDashboardDateRange): Promise<Totals> {
  const rows = await prisma.$queryRawUnsafe<Array<{ day: string; all: bigint | number; part: bigint | number }>>(QUERIES[key]);
  return buildTotals(rows.map((row) => ({ day: row.day, all: Number(row.all), part: Number(row.part) })), range.dayKeys);
}
