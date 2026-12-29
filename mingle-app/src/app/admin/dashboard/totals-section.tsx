import { Suspense } from "react";
import {
  ADMIN_DASHBOARD_CHART_HEIGHT,
  ADMIN_DASHBOARD_CHART_WIDTH,
  type AdminDashboardDateRange,
  type DailyPoint,
  buildSharedScaleChartGeometries,
} from "@/lib/admin-dashboard-metrics";
import { loadTalk, type TalkDashboard } from "@/lib/admin-dashboard-talk";
import { loadTotals, type Totals, type TotalsKey } from "@/lib/admin-dashboard-totals";
import { LineChartCard, LineChartCardPlaceholder } from "./line-chart-card";
import { StatTile, StatTilePlaceholder } from "./stat-tile";

export type TotalsQueries = Record<TotalsKey, Promise<Totals>> & { talk: Promise<TalkDashboard> };

type TotalsDefinition = { key: TotalsKey | "talk"; label: string; partLabel: string; color: string };

const TALK: TotalsDefinition = { key: "talk", label: "메시지", partLabel: "답장 있음", color: "#059669" };
const TOTALS: ReadonlyArray<TotalsDefinition & { key: TotalsKey }> = [
  { key: "posts", label: "포스팅", partLabel: "실사용자", color: "#7c3aed" },
  { key: "rooms", label: "대화방", partLabel: "2명 이상", color: "#0284c7" },
];

const PART_COLOR = "#64748b";

/** Starts the live queries without awaiting them; see startSnsDashboardLoad. */
export function startTotalsLoad(range: AdminDashboardDateRange, options: { forceRefresh: boolean }): TotalsQueries {
  const watch = <T,>(key: string, load: Promise<T>) => {
    load.catch((error: unknown) => console.error("[admin-dashboard] totals_failed", key, error));
    return load;
  };
  return {
    talk: watch("talk", loadTalk(range, options)),
    posts: watch("posts", loadTotals("posts", range)),
    rooms: watch("rooms", loadTotals("rooms", range)),
  };
}

function formatCount(value: number): string {
  return value.toLocaleString("ko-KR");
}

function TotalsChart({ definition, title, all, part }: {
  definition: TotalsDefinition;
  title: string;
  all: DailyPoint[];
  part: DailyPoint[];
}) {
  const { geometries: [allGeometry, partGeometry] } = buildSharedScaleChartGeometries(
    [all, part], ADMIN_DASHBOARD_CHART_WIDTH, ADMIN_DASHBOARD_CHART_HEIGHT,
  );
  return (
    <LineChartCard
      label={title}
      kind="count"
      ariaLabel={`${title} 추이`}
      points={allGeometry.points}
      linePath={allGeometry.linePath}
      areaPath={allGeometry.areaPath}
      yMax={allGeometry.yMax}
      color={definition.color}
      primaryLabel="전체"
      secondary={{ label: definition.partLabel, color: PART_COLOR, ...partGeometry }}
    />
  );
}

/** The tiles and both charts of one of them; a failure stays here, since the route has no error boundary. */
export async function TotalsBlock({ definition, load, days }: { definition: TotalsDefinition; load: Promise<Totals>; days: number }) {
  let totals: Totals | null = null;
  try {
    totals = await load;
  } catch {
    // Logged by startTotalsLoad.
  }
  if (!totals) return <TotalsBlockPlaceholder definition={definition} status="error" />;
  return <TotalsView definition={definition} totals={totals} days={days} />;
}

function TotalsView({ definition, totals, days }: { definition: TotalsDefinition; totals: Totals; days: number }) {
  const { all, part } = totals;
  const { label, partLabel } = definition;
  return (
    <div className="space-y-3" data-qa={`admin-totals-${definition.key}`}>
      <dl className="grid grid-cols-3 gap-3">
        <StatTile label={`누적 ${label}`} value={formatCount(all.total)} note={`${partLabel} ${formatCount(part.total)}`} />
        <StatTile label={`최근 ${days}일`} value={formatCount(all.range)} note={`${partLabel} ${formatCount(part.range)}`} />
        <StatTile label="오늘" value={formatCount(all.today)} note={`${partLabel} ${formatCount(part.today)}`} />
      </dl>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <TotalsChart definition={definition} title={`일일 ${label}`} all={all.daily} part={part.daily} />
        <TotalsChart definition={definition} title={`누적 ${label}`} all={all.cumulative} part={part.cumulative} />
      </div>
    </div>
  );
}

function TotalsBlockPlaceholder({ definition, status }: { definition: TotalsDefinition; status: "loading" | "error" }) {
  const message = status === "loading" ? "불러오는 중..." : "불러오지 못했습니다.";
  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-3 gap-3">
        {[`누적 ${definition.label}`, "기간", "오늘"].map((label) => <StatTilePlaceholder key={label} label={label} note="" status={status} />)}
      </dl>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {["일일", "누적"].map((kind) => (
          <LineChartCardPlaceholder key={kind} label={`${kind} ${definition.label}`} status={status} message={message} />
        ))}
      </div>
    </div>
  );
}

/** Messages like the others, and beside them in how many rooms and by how many people each day. */
export async function TalkBlock({ load, days }: { load: Promise<TalkDashboard>; days: number }) {
  const talk = await load.catch(() => null);
  if (!talk) return <TotalsBlockPlaceholder definition={TALK} status="error" />;
  return (
    <div className="space-y-3">
      <TotalsView definition={TALK} totals={talk.messages} days={days} />
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <TotalsChart definition={TALK} title="일일 대화한 방" all={talk.rooms.all.daily} part={talk.rooms.part.daily} />
        <TotalsChart definition={TALK} title="일일 대화한 사람" all={talk.people.all.daily} part={talk.people.part.daily} />
      </div>
    </div>
  );
}

export function TalkSection({ load, days }: { load: Promise<TalkDashboard>; days: number }) {
  return (
    <Suspense fallback={<TotalsBlockPlaceholder definition={TALK} status="loading" />}>
      <TalkBlock load={load} days={days} />
    </Suspense>
  );
}

/** Posts and rooms, each shown as soon as its own query is done. */
export function TotalsSection({ queries, days }: { queries: TotalsQueries; days: number }) {
  return (
    <div className="space-y-6">
      {TOTALS.map((definition) => (
        <Suspense key={definition.key} fallback={<TotalsBlockPlaceholder definition={definition} status="loading" />}>
          <TotalsBlock definition={definition} load={queries[definition.key]} days={days} />
        </Suspense>
      ))}
    </div>
  );
}
