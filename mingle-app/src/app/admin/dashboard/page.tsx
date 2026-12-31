import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import {
  normalizeDashboardPlatform,
  ADMIN_DASHBOARD_PRESET_OPTIONS,
  type AdminDashboardDateRange,
  type AdminDashboardPlatform,
  type AdminDashboardTab,
  buildAdminDashboardHref,
  normalizeDashboardDays,
  normalizeDashboardTab,
  resolveAdminDashboardRange,
} from "@/lib/admin-dashboard-metrics";
import { requireAdmin } from "@/server/admin/guard";
import { AdminPage, AdminPageHeader } from "../_components/ui";
import { DashboardTabNav } from "./dashboard-tab-nav";
import { RangeNav } from "./range-nav";
import { OperatorPostStatsSection, startOperatorPostStatsLoad } from "./operator-post-stats-section";
import { NewUserListSection, NewUserListSectionFallback, startNewUserListLoad } from "./new-user-list-section";
import { RoomListSection, RoomListSectionFallback, startRoomListLoad } from "./room-list-section";
import { GoalsSection, GoalsSectionFallback, startGoalDashboardLoad } from "./goals-section";
import { OnboardingFunnelSection, OnboardingFunnelSectionFallback, startOnboardingFunnelLoad } from "./onboarding-funnel-section";
import { RetentionSection, RetentionSectionFallback, startSignupRetentionLoad } from "./retention-section";
import { SnsSection, startSnsDashboardLoad } from "./sns-section";
import { TalkSection, TotalsSection, startTotalsLoad } from "./totals-section";
import {
  TranslationModelSection,
  TranslationModelSectionFallback,
  startTranslationModelSeriesLoad,
} from "./translation-model-section";
import { UsageMetricsSection, UsageMetricsSectionFallback, startUsageMetricsLoad } from "./usage-metrics-section";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "대시보드",
};

type DashboardPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function takeFirst(value: string | string[] | undefined): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value[0] ?? "";
  return "";
}

type DashboardTabInput = {
  range: AdminDashboardDateRange;
  days: number;
  platform: AdminDashboardPlatform;
  forceRefresh: boolean;
};

// No renderer awaits its data. The queries start without an await and each card awaits
// only its own inside its own Suspense boundary: the header, tab bar and range nav stream
// first, every card shows as soon as its data is in, and a failure stays in its card.
// Sections are keyed by the query inputs, so a range or OS change mounts fresh
// boundaries that show their fallbacks instead of holding the navigation.

function renderGrowthTab({ range, days }: DashboardTabInput): ReactNode {
  const signupRetention = startSignupRetentionLoad(range);
  const goals = startGoalDashboardLoad();
  const onboardingFunnel = startOnboardingFunnelLoad();
  return (
    <>
    <section className="mt-6">
      <h2 className="mb-1 text-sm font-semibold text-slate-600">12월 목표</h2>
      <p className="mb-2 break-words text-xs text-slate-500">
        신규 위클리 리텐션은 그 주(월요일 시작, 한국 시간)에 가입한 전원 중 가입 7~14일째에 다시 온 비율입니다. 카드는 그 기간이 다 지난 가장 최근 7일의 가입자이고, 아래 표는 주(월요일 시작)별입니다. 접속은 앱 열기(12/16부터 기록)와 글 조회까지, 상호작용은 메시지·보이스톡·좋아요·댓글·글쓰기·팔로우만 셉니다(운영 계정 상대 포함, 햄찌와 혼자 쓴 통역은 제외). 그 기간이 다 지난 가입자만 셉니다. 신규 대화 성공률은 그 주 가입자 중 1:1 대화를 시도한 사람이 한 명에게라도 24시간 안에 답장을 받은 비율이고, 첫 메시지 후 24시간이 지난 방만 셉니다. 운영 계정의 답장도 포함합니다. 운영·공식·팀 계정은 빼고 셉니다.
      </p>
      <Suspense key="goals" fallback={<GoalsSectionFallback />}>
        <GoalsSection dashboardPromise={goals} />
      </Suspense>
    </section>
    <section className="mt-6">
      <h2 className="mb-1 text-sm font-semibold text-slate-600">온보딩 단계별 이탈 (최근 14일)</h2>
      <p className="mb-2 break-words text-xs text-slate-500">
        로그인 전 온보딩을 시작한 기기 중 각 화면까지 간 수와, 그 화면을 마지막으로 나간 수입니다. 시작한 지 1시간이 지난 기기만 세고, 다시 들어와 끝내면 이탈에서 빠집니다. 묻지 않는 화면(여성의 키 등)은 지나간 것으로 셉니다. “이미 계정이 있어요”를 누른 기기는 뺍니다. 2026-12-19부터 기록합니다.
      </p>
      <Suspense key="onboarding-funnel" fallback={<OnboardingFunnelSectionFallback />}>
        <OnboardingFunnelSection funnelPromise={onboardingFunnel} />
      </Suspense>
    </section>
    <section className="mt-6">
      <h2 className="mb-1 text-sm font-semibold text-slate-600">가입자 · 리텐션</h2>
      <p className="mb-2 break-words text-xs text-slate-500">
        Dn 리텐션은 가입한 날로부터 n일째 되는 날 메시지·글 조회·좋아요·댓글·글쓰기·팔로우 중 하나라도 한 사람의 비율입니다. 그날이 다 지난 가입자만 셉니다. 플랫폼 필터는 적용되지 않습니다.
      </p>
      <Suspense key={`retention:${days}`} fallback={<RetentionSectionFallback />}>
        <RetentionSection dashboardPromise={signupRetention} />
      </Suspense>
    </section>
    </>
  );
}

function renderUsageTab({ range, days, platform, forceRefresh }: DashboardTabInput): ReactNode {
  // Only the cache table read is awaited before the cards render; the days it does not
  // have stream into the cards afterwards.
  const usageMetrics = startUsageMetricsLoad(range, { forceRefresh, platform });
  const totals = startTotalsLoad(range, { forceRefresh });
  return (
    <>
    <section className="mt-6">
      <h2 className="mb-1 text-sm font-semibold text-slate-600">실사용자 간 대화</h2>
      <p className="mb-2 break-words text-xs text-slate-500">
        실사용자가 2명 이상 있는 방에서 실사용자가 보낸 메시지입니다(음성으로 말한 것 포함). 운영·공식·팀 계정과 나눈 대화, 햄찌, 혼자 쓴 통역은 빠집니다. “답장 있음”은 두 사람 이상이 메시지를 보낸 방의 것이고, 나머지는 아직 답이 없는 메시지입니다. 최대 10분 전 숫자이고, 플랫폼 필터는 적용되지 않습니다.
      </p>
      <TalkSection key={`talk:${days}`} load={totals.talk} days={days} />
    </section>
    <section className="mt-6">
      <h2 className="mb-1 text-sm font-semibold text-slate-600">포스팅 · 대화방</h2>
      <p className="mb-2 break-words text-xs text-slate-500">
        운영 계정 것까지 모두 셉니다. 삭제된 포스팅은 빼고, 대화방은 나중에 삭제된 것도 넣습니다. 혼자 통역에 쓴 방이 많아 2명 이상 있었던 방(운영 계정과의 방 포함)을 따로 표시합니다. 하루는 한국 시간 오전 9시에 바뀝니다. 플랫폼 필터는 적용되지 않습니다.
      </p>
      <TotalsSection key={`totals:${days}`} queries={totals} days={days} />
    </section>
    <Suspense key={`usage:${days}:${platform}`} fallback={<UsageMetricsSectionFallback dayKeys={range.dayKeys} />}>
      <UsageMetricsSection loadPromise={usageMetrics} dayKeys={range.dayKeys} />
    </Suspense>
    </>
  );
}

function renderModelsTab({ range, days, platform }: DashboardTabInput): ReactNode {
  const translationModelSeries = startTranslationModelSeriesLoad(range, platform);
  return (
    <section className="mt-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-600">번역 모델별 추이</h2>
      <Suspense key={`${days}:${platform}`} fallback={<TranslationModelSectionFallback />}>
        <TranslationModelSection seriesPromise={translationModelSeries} dayKeys={range.dayKeys} />
      </Suspense>
    </section>
  );
}

function renderSnsTab({ range, days }: DashboardTabInput): ReactNode {
  const snsQueries = startSnsDashboardLoad(range);
  return (
    <section className="mt-6">
      <h2 className="mb-1 text-sm font-semibold text-slate-600">SNS 지표</h2>
      <p className="mb-2 break-words text-xs text-slate-500">
        실사용자가 한 행동만 셉니다(운영 계정 글에 한 반응 포함). 플랫폼 필터는 적용되지 않고, 캐시 없이 매번 새로 집계합니다.
      </p>
      <SnsSection key={`sns:${days}`} queries={snsQueries} dayKeys={range.dayKeys} />
    </section>
  );
}

function renderOperatorsTab({ range, days }: DashboardTabInput): ReactNode {
  const operatorPostStats = startOperatorPostStatsLoad(range);
  return (
    <section className="mt-6">
      <h2 className="mb-1 text-sm font-semibold text-slate-600">운영 계정 글 성과</h2>
      <p className="mb-2 break-words text-xs text-slate-500">
        기간 안에 올라간 운영 계정 글입니다. 실사용자만 세고(운영·공식·직원 계정과 글쓴이 제외), %는 조회 대비입니다. 팔로우·첫 메시지는 그 글에서 했거나, 하기 전 24시간 안에 마지막으로 본 그 계정 글로 셉니다. 플랫폼 필터는 적용되지 않습니다.
      </p>
      <OperatorPostStatsSection key={`operator-posts:${days}`} load={operatorPostStats} />
    </section>
  );
}

function renderRoomsTab({ range, days }: DashboardTabInput): ReactNode {
  const roomList = startRoomListLoad(range);
  return (
    <section className="mt-6">
      <h2 className="mb-1 text-sm font-semibold text-slate-600">대화방</h2>
      <p className="mb-2 break-words text-xs text-slate-500">
        기간 안에 만들어진 대화방을 최신순으로 보여 줍니다. STT는 그 방 메시지의 음성 인식 시간 합이고, 메시지 수에는 삭제된 것도 들어갑니다. 운영 계정이 만든 방도 나옵니다. 플랫폼 필터는 적용되지 않습니다.
      </p>
      <Suspense key={`rooms:${days}`} fallback={<RoomListSectionFallback />}>
        <RoomListSection loadPromise={roomList} />
      </Suspense>
    </section>
  );
}

function renderNewUsersTab({ range, days }: DashboardTabInput): ReactNode {
  const newUsers = startNewUserListLoad(range);
  return (
    <section className="mt-6">
      <h2 className="mb-1 text-sm font-semibold text-slate-600">신규 가입자</h2>
      <p className="mb-2 break-words text-xs text-slate-500">
        기간 안에 가입한 실사용자를 최신순으로 보여 줍니다(운영 계정 제외). 유입은 가입 설문 답, 초대 경로, 설치 스토어 순입니다. 메시지는 보낸 메시지 수, 보이스는 음성방·통화에 있던 시간, 나이는 생일 기준입니다. 플랫폼 필터는 적용되지 않습니다.
      </p>
      <Suspense key={`new-users:${days}`} fallback={<NewUserListSectionFallback />}>
        <NewUserListSection loadPromise={newUsers} />
      </Suspense>
    </section>
  );
}

/** Keyed by tab, so a new tab without its renderer is a type error. Only the active tab's
 * renderer runs, so a request starts only that tab's queries. */
const DASHBOARD_TAB_RENDERERS: Record<AdminDashboardTab, (input: DashboardTabInput) => ReactNode> = {
  growth: renderGrowthTab,
  usage: renderUsageTab,
  models: renderModelsTab,
  sns: renderSnsTab,
  operators: renderOperatorsTab,
  rooms: renderRoomsTab,
  newUsers: renderNewUsersTab,
};

export default async function AdminDashboardPage({ searchParams }: DashboardPageProps) {
  const params = await searchParams;
  const tab = normalizeDashboardTab(takeFirst(params.tab));
  const days = normalizeDashboardDays(takeFirst(params.days));
  const platform = normalizeDashboardPlatform(takeFirst(params.platform));
  await requireAdmin(buildAdminDashboardHref({ tab, days, platform }));

  const forceRefresh = takeFirst(params.refresh) === "true" || takeFirst(params.refresh) === "1";
  const range = resolveAdminDashboardRange(new Date(), days);
  const tabContent = DASHBOARD_TAB_RENDERERS[tab]({ range, days, platform, forceRefresh });

  return (
    <AdminPage wide>
      <AdminPageHeader
        back={{ href: "/admin/more", label: "더보기" }}
        description="날짜는 UTC 기준입니다. 운영 계정의 활동은 지표에 넣지 않습니다."
        title="대시보드"
      />

      <DashboardTabNav activeTab={tab} days={days} platform={platform} />

      <RangeNav
        presetOptions={ADMIN_DASHBOARD_PRESET_OPTIONS}
        activeTab={tab}
        activeDays={days}
        activePlatform={platform}
      />

      {tabContent}
    </AdminPage>
  );
}
