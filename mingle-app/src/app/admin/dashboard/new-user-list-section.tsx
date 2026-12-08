import Link from "next/link";
import type { AdminDashboardDateRange } from "@/lib/admin-dashboard-metrics";
import {
  ADMIN_NEW_USER_LIST_LIMIT,
  discoveryLabel,
  loadAdminNewUserList,
  newUserFunnel,
  type NewUserFunnelStep,
  type AdminNewUserList,
  type AdminNewUserRow,
} from "@/server/admin/new-user-list";
import { formatSttDuration } from "@/server/admin/room-list";
import { DashboardSpinner } from "./dashboard-spinner";

/** Starts the query without awaiting it; the section awaits it inside its own Suspense boundary. */
export function startNewUserListLoad(range: AdminDashboardDateRange): Promise<AdminNewUserList> {
  const load = loadAdminNewUserList(range);
  load.catch((error: unknown) => console.error("[admin-dashboard] new_user_list_failed", error));
  return load;
}

const DATE_FORMAT = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const GENDER_LABELS: Record<string, string> = { female: "여", male: "남" };

/** Under this age (from the birth date) the card is marked. */
const MINOR_AGE = 18;

function Tag({ children, tone = "slate" }: { children: string; tone?: "slate" | "amber" | "rose" | "sky" | "emerald" }) {
  const tones = {
    slate: "bg-slate-100 text-slate-600",
    amber: "bg-amber-100 text-amber-800",
    rose: "bg-rose-100 text-rose-700",
    sky: "bg-sky-100 text-sky-700",
    emerald: "bg-emerald-100 text-emerald-700",
  } as const;
  return <span className={`inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-[11px] font-semibold ${tones[tone]}`}>{children}</span>;
}

/** "여 18 · ZA · 안드 2.6.2" */
export function newUserProfileLine(row: AdminNewUserRow): string {
  const genderAge = [row.gender ? GENDER_LABELS[row.gender] ?? row.gender : null, row.age === null ? null : String(row.age)].filter(Boolean).join(" ");
  const platform = row.platform === "android" ? "안드" : row.platform === "ios" ? "iOS" : row.platform;
  const app = [platform, row.appVersion].filter(Boolean).join(" ");
  return [genderAge || null, row.nationality, row.language, app || null].filter(Boolean).join(" · ") || "-";
}

/** "헬로톡 · 초대 링크 · Play" */
export function newUserSourceLine(row: AdminNewUserRow): string {
  const referral = row.referralSource ? `초대 ${row.referralSource === "link" ? "링크" : row.referralSource === "code" ? "코드" : "설치 링크"}` : null;
  const store = row.installStore === "play" ? "Play" : row.installStore;
  const install = [store, row.installUtm].filter(Boolean).join(" ");
  return [discoveryLabel(row.discoverySource), referral, install || null].filter(Boolean).join(" · ");
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-slate-500">{label}</dt>
      <dd className="font-semibold tabular-nums text-slate-900">{value}</dd>
    </div>
  );
}

function NewUserCard({ row }: { row: AdminNewUserRow }) {
  return (
    <li className="min-w-0 px-4 py-3" data-qa="admin-new-user-row">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <Link href={`/admin/accounts/${encodeURIComponent(row.id)}`} className="min-w-0 truncate text-sm font-semibold text-sky-700">
          {row.name ?? `@${row.handle}`}
        </Link>
        {row.name ? <span className="truncate text-xs text-slate-500">@{row.handle}</span> : null}
        {row.age !== null && row.age < MINOR_AGE ? <Tag tone="rose">미성년</Tag> : null}
        {row.phoneVerified ? <Tag tone="emerald">번호 인증</Tag> : null}
        {row.state === "withdrawn" ? <Tag>탈퇴</Tag> : null}
        {row.state === "deleted" ? <Tag tone="rose">삭제됨</Tag> : null}
      </div>
      <p className="mt-1 break-words text-xs text-slate-600">{newUserProfileLine(row)}</p>
      <p className="mt-0.5 break-words text-xs text-slate-600">
        <span className="text-slate-500">유입 </span>{newUserSourceLine(row)}
      </p>
      <dl className="mt-2 grid grid-cols-4 gap-2 text-xs">
        <Stat label="메시지" value={`${row.messageCount.toLocaleString("ko-KR")}개`} />
        <Stat label="보이스" value={formatSttDuration(row.voiceSeconds)} />
        <Stat label="게시물" value={`${row.postCount}개`} />
        <Stat label="방" value={`${row.roomCount}개`} />
      </dl>
      <p className="mt-1 text-[11px] text-slate-500">
        가입 {DATE_FORMAT.format(new Date(row.createdAt))} · 마지막 접속 {DATE_FORMAT.format(new Date(row.lastSeenAt))}
      </p>
    </li>
  );
}

export function NewUserListSectionFallback() {
  return (
    <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white px-3 py-10 shadow-sm">
      <DashboardSpinner />
    </div>
  );
}

/** "57%", "-" when nobody counts yet. */
export function funnelPercent(step: NewUserFunnelStep): string {
  return step.base === 0 ? "-" : `${Math.round((step.count / step.base) * 100)}%`;
}

function countBy(rows: AdminNewUserRow[], key: (row: AdminNewUserRow) => string): [string, number][] {
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(key(row), (counts.get(key(row)) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}

/** Accounts made in the range, newest first: who they are, where they came from and how much they used the app. */
export async function NewUserListSection({ loadPromise }: { loadPromise: Promise<AdminNewUserList> }) {
  let list: AdminNewUserList;
  try {
    list = await loadPromise;
  } catch {
    return (
      <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-6 text-center text-sm text-rose-700">
        신규 가입자 목록을 불러오지 못했습니다.
      </p>
    );
  }
  if (list.rows.length === 0) {
    return (
      <p className="rounded-xl border border-slate-200 bg-white px-3 py-6 text-center text-sm text-slate-500 shadow-sm">
        이 기간에 가입한 사람이 없습니다.
      </p>
    );
  }
  const sources = countBy(list.rows, (row) => discoveryLabel(row.discoverySource));
  const minors = list.rows.filter((row) => row.age !== null && row.age < MINOR_AGE).length;
  const funnel = newUserFunnel(list.rows);
  return (
    <div className="min-w-0 rounded-xl border border-slate-200 bg-white shadow-sm">
      <dl className="grid grid-cols-4 gap-2 border-b border-slate-200 px-4 py-3 text-xs" data-qa="admin-new-user-funnel">
        {funnel.map((step) => (
          <div key={step.key} className="min-w-0">
            <dt className="break-words text-slate-500">{step.label}</dt>
            <dd className="text-lg font-bold tabular-nums text-slate-900">{funnelPercent(step)}</dd>
            <dd className="tabular-nums text-slate-500">{step.count}/{step.base}명</dd>
          </div>
        ))}
      </dl>
      <div className="border-b border-slate-200 px-4 py-2 text-xs text-slate-600" data-qa="admin-new-user-summary">
        <p>
          {list.truncated ? `최근 ${ADMIN_NEW_USER_LIST_LIMIT}명만 보여 주고 전환율도 그 안에서 셉니다.` : `${list.rows.length}명`}
          {minors ? ` · 미성년 ${minors}명` : ""}
        </p>
        <p className="mt-0.5 text-slate-500">써 봄 = 메시지·보이스·글 중 하나, 제대로 씀 = 메시지 5개+ 또는 보이스 1분+, 다시 옴 = 가입 하루 뒤 이후 활동(가입한 지 하루 지난 사람만)</p>
        <p className="mt-0.5 break-words text-slate-500">{sources.map(([label, count]) => `${label} ${count}`).join(" · ")}</p>
      </div>
      <ul className="divide-y divide-slate-100">
        {list.rows.map((row) => <NewUserCard key={row.id} row={row} />)}
      </ul>
    </div>
  );
}
