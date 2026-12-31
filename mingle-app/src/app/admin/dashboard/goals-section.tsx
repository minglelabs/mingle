import { formatShortDay, formatSharePercent } from "@/lib/admin-dashboard-metrics";
import {
  GOAL_NEW_CONVERSATION_SUCCESS,
  GOAL_WEEKLY_RETENTION,
  type GoalDashboard,
  loadGoalDashboard,
  share,
} from "@/lib/admin-dashboard-goals";
import { StatTile, StatTilePlaceholder } from "./stat-tile";

/** Starts the live query without awaiting it; see startSignupRetentionLoad. */
export function startGoalDashboardLoad(): Promise<GoalDashboard> {
  const dashboard = loadGoalDashboard();
  dashboard.catch(() => undefined);
  return dashboard;
}

function percent(value: number | null): string {
  return value === null ? "-" : formatSharePercent(value);
}

const RETENTION_LABEL = "신규 위클리 리텐션, 접속 포함 (목표 40%)";
/** Owner, 2026-12-25: messages, comments, likes and the like, not just opening the app. */
const INTERACTION_LABEL = "신규 위클리 리텐션, 상호작용";
const CONVERSATION_LABEL = "신규가 보낸 대화 중 답장 (방 기준)";
/** The 80 % goal is read per person (owner, 2026-12-16). */
const CONVERSATION_MEMBER_LABEL = "신규 대화 성공률 (목표 80%)";
const PUSH_LABEL = "신규 푸시 등록률";

export async function GoalsSection({ dashboardPromise }: { dashboardPromise: Promise<GoalDashboard> }) {
  let dashboard: GoalDashboard | null = null;
  try {
    dashboard = await dashboardPromise;
  } catch (error) {
    console.error("[admin-dashboard] goals_failed", error);
  }
  if (!dashboard) {
    return (
      <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm font-medium text-rose-700">
        목표 지표를 불러오지 못했습니다.
      </p>
    );
  }
  const { week1, week2 } = dashboard.latest;
  const days = (part: { from: string; to: string }) => `${formatShortDay(part.from)}~${formatShortDay(part.to)}`;
  const firstWeek = (count: number) => week1.eligible ? ` 더 최근인 ${days(week1)} 가입자의 1~7일째는 ${percent(share(count, week1.eligible))} (${count}/${week1.eligible}명)` : "";
  const latestConversation = dashboard.conversations[0] ?? null;
  const push = dashboard.push[0] ?? null;
  const retentionShare = share(week2.back, week2.eligible);
  const roomShare = latestConversation ? share(latestConversation.answered, latestConversation.rooms) : null;
  const memberShare = latestConversation ? share(latestConversation.membersAnswered, latestConversation.members) : null;
  const mark = (value: number | null, goal: number) => (value === null ? "" : value >= goal ? " ✓" : "");
  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatTile
          label={RETENTION_LABEL}
          value={`${percent(retentionShare)}${mark(retentionShare, GOAL_WEEKLY_RETENTION)}`}
          note={week2.eligible ? `${days(week2)} 가입 ${week2.eligible}명 중 ${week2.back}명이 가입 7~14일째에 다시 옴.${firstWeek(week1.back)}` : "14일이 지난 가입자가 없습니다"}
        />
        <StatTile
          label={INTERACTION_LABEL}
          value={percent(share(week2.interacted, week2.eligible))}
          note={week2.eligible ? `${days(week2)} 가입 ${week2.eligible}명 중 ${week2.interacted}명이 가입 7~14일째에 상호작용을 함.${firstWeek(week1.interacted)}` : ""}
        />
        <StatTile
          label={CONVERSATION_MEMBER_LABEL}
          value={`${percent(memberShare)}${mark(memberShare, GOAL_NEW_CONVERSATION_SUCCESS)}`}
          note={latestConversation ? `${formatShortDay(latestConversation.weekStart)} 주 가입자 중 대화를 시도한 ${latestConversation.members}명 중 ${latestConversation.membersAnswered}명이 24시간 안에 답장을 받음` : ""}
        />
        <StatTile
          label={CONVERSATION_LABEL}
          value={`${percent(roomShare)}`}
          note={latestConversation ? `${formatShortDay(latestConversation.weekStart)} 주 가입자의 1:1 대화 ${latestConversation.answered}/${latestConversation.rooms}건이 24시간 안에 답장` : "대화가 없습니다"}
        />
        <StatTile
          label={PUSH_LABEL}
          value={percent(push ? share(push.reachable, push.signups) : null)}
          note={push ? `${formatShortDay(push.weekStart)} 주 가입 ${push.signups}명 중 ${push.reachable}명` : ""}
        />
      </dl>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[420px] text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2 text-left font-medium">가입 주 (월요일 시작)</th>
                <th className="px-3 py-2 text-right font-medium">가입</th>
                <th className="px-3 py-2 text-right font-medium">1~7일 접속</th>
                <th className="px-3 py-2 text-right font-medium">1~7일 상호작용</th>
                <th className="px-3 py-2 text-right font-medium">7~14일 접속</th>
                <th className="px-3 py-2 text-right font-medium">7~14일 상호작용</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {dashboard.retention.map((row) => (
                <tr key={row.weekStart}>
                  <td className="px-3 py-2 text-slate-700">{`${formatShortDay(row.weekStart)} 주`}</td>
                  <td className="px-3 py-2 text-right text-slate-900">{row.signups}</td>
                  {([[row.week1.back, row.week1], [row.week1.interacted, row.week1], [row.week2.back, row.week2], [row.week2.interacted, row.week2]] as const).map(([count, { eligible }], index) => (
                    <td key={index} className="px-3 py-2 text-right text-slate-900">
                      {percent(share(count, eligible))}
                      {eligible > 0 ? <span className="ml-1 text-xs text-slate-400">{`${count}/${eligible}`}</span> : null}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[320px] text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2 text-left font-medium">가입 주</th>
                <th className="px-3 py-2 text-right font-medium">대화 성공</th>
                <th className="px-3 py-2 text-right font-medium">사람 기준</th>
                <th className="px-3 py-2 text-right font-medium">실제 회원에게</th>
                <th className="px-3 py-2 text-right font-medium">운영 계정에게</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {dashboard.conversations.map((row) => (
                <tr key={row.weekStart}>
                  <td className="px-3 py-2 text-slate-700">{`${formatShortDay(row.weekStart)} 주`}</td>
                  <td className="px-3 py-2 text-right text-slate-900">
                    {percent(share(row.answered, row.rooms))}
                    <span className="ml-1 text-xs text-slate-400">{`${row.answered}/${row.rooms}`}</span>
                  </td>
                  <td className="px-3 py-2 text-right text-slate-900">
                    {percent(share(row.membersAnswered, row.members))}
                    <span className="ml-1 text-xs text-slate-400">{`${row.membersAnswered}/${row.members}`}</span>
                  </td>
                  <td className="px-3 py-2 text-right text-slate-900">
                    {percent(share(row.memberRoomsAnswered, row.memberRooms))}
                    <span className="ml-1 text-xs text-slate-400">{`${row.memberRoomsAnswered}/${row.memberRooms}`}</span>
                  </td>
                  <td className="px-3 py-2 text-right text-slate-900">
                    {percent(share(row.answered - row.memberRoomsAnswered, row.rooms - row.memberRooms))}
                    <span className="ml-1 text-xs text-slate-400">{`${row.answered - row.memberRoomsAnswered}/${row.rooms - row.memberRooms}`}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function GoalsSectionFallback() {
  return (
    <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <StatTilePlaceholder label={RETENTION_LABEL} note="" />
      <StatTilePlaceholder label={INTERACTION_LABEL} note="" />
      <StatTilePlaceholder label={CONVERSATION_MEMBER_LABEL} note="" />
      <StatTilePlaceholder label={CONVERSATION_LABEL} note="" />
      <StatTilePlaceholder label={PUSH_LABEL} note="" />
    </dl>
  );
}
