import { formatSharePercent } from "@/lib/admin-dashboard-metrics";
import { loadOnboardingFunnel, type OnboardingFunnelCell, type OnboardingFunnelRow } from "@/lib/admin-onboarding-funnel";
import { DashboardSpinner } from "./dashboard-spinner";

const STEP_LABELS: Record<OnboardingFunnelRow["step"], string> = {
  language: "내 언어",
  "interest-language": "관심 언어",
  nationality: "국적",
  gender: "성별",
  height: "키 (남성만)",
  "birth-date": "생년월일",
  "discovery-source": "알게 된 경로",
  "profile-photo": "프로필 사진",
  bio: "자기소개",
  "voice-intro": "마이크 안내",
  "speak-trial": "말하기 체험",
  "sign-in": "로그인 화면",
  "signed-in": "가입 완료",
};

/** Starts the live query without awaiting it; see startSignupRetentionLoad. */
export function startOnboardingFunnelLoad(): Promise<OnboardingFunnelRow[]> {
  const funnel = loadOnboardingFunnel();
  funnel.catch(() => undefined);
  return funnel;
}

function Cells({ cell, started }: { cell: OnboardingFunnelCell; started: number }) {
  return (
    <>
      <td className="px-3 py-2 text-right text-slate-900">
        {cell.reached}
        <span className="ml-1 text-xs text-slate-400">{started > 0 ? formatSharePercent(cell.reached / started) : "-"}</span>
      </td>
      <td className={`px-3 py-2 text-right ${cell.left > 0 ? "text-rose-600" : "text-slate-400"}`}>
        {cell.left}
        <span className="ml-1 text-xs text-slate-400">{cell.reached > 0 ? formatSharePercent(cell.left / cell.reached) : "-"}</span>
      </td>
    </>
  );
}

export async function OnboardingFunnelSection({ funnelPromise }: { funnelPromise: Promise<OnboardingFunnelRow[]> }) {
  let funnel: OnboardingFunnelRow[] | null = null;
  try {
    funnel = await funnelPromise;
  } catch (error) {
    console.error("[admin-dashboard] onboarding_funnel_failed", error);
  }
  if (!funnel) {
    return (
      <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm font-medium text-rose-700">
        온보딩 단계를 불러오지 못했습니다.
      </p>
    );
  }
  const first = funnel[0];
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm" data-qa="admin-onboarding-funnel">
      <table className="w-full min-w-[420px] text-sm">
        <thead className="bg-slate-50 text-xs text-slate-500">
          <tr>
            <th className="px-3 py-2 text-left font-medium">화면</th>
            <th className="px-3 py-2 text-right font-medium">앱 도달</th>
            <th className="px-3 py-2 text-right font-medium">앱 나감</th>
            <th className="px-3 py-2 text-right font-medium">웹 도달</th>
            <th className="px-3 py-2 text-right font-medium">웹 나감</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 tabular-nums">
          {funnel.map((row) => (
            <tr key={row.step}>
              <td className="px-3 py-2 text-slate-700">{STEP_LABELS[row.step]}</td>
              <Cells cell={row.app} started={first.app.reached} />
              <Cells cell={row.web} started={first.web.reached} />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function OnboardingFunnelSectionFallback() {
  return (
    <div className="flex h-24 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-300 shadow-sm">
      <DashboardSpinner />
      <span className="sr-only">불러오는 중</span>
    </div>
  );
}
