import { AlertCircle, Ban } from "lucide-react";

/** Sent by `/api/users/[userId]` to staff readers only. */
export type StaffAccountStatus = {
  code: "deactivated" | "withdrawal_pending" | "deleted" | "dormant" | "active";
  deactivatedAt: string | null;
  withdrawnAt: string | null;
  deletedAt: string | null;
  dormantAt: string | null;
  /** The leaving questions (@/lib/account-exit-survey), when the account answered them. */
  exitSurvey?: { action: "withdraw" | "deactivate"; satisfied: boolean; reasons: string[]; feedback?: string; answeredAt: string } | null;
};

const EXIT_REASON_LABEL: Record<string, string> = {
  no_match: "만나고 싶은 국적의 사람이 별로 없어서",
  hard_to_use: "앱 사용법을 잘 몰라서",
  fake_accounts: "사기·사칭 계정이 많은 것 같아서",
  expensive: "비싸서",
  translation: "통번역이 잘 안 돼서",
  ui: "원하는 화면·사용 방식이 아니어서",
  other: "그 밖의 이유",
};

const LABEL: Record<StaffAccountStatus["code"], string> = {
  deactivated: "비활성화한 계정",
  withdrawal_pending: "탈퇴 요청한 계정",
  deleted: "삭제된 계정",
  dormant: "휴면 계정",
  active: "이용 중인 계정",
};

function formatKst(iso: string | null): string | null {
  if (!iso) return null;
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul", year: "2-digit", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(new Date(iso));
}

/**
 * Staff-only note on a profile other users cannot open (deactivated, leaving,
 * deleted) or that is dormant. In Korean, like the other staff tools.
 */
export default function StaffAccountStatusNote({ status }: { status?: StaffAccountStatus }) {
  if (!status || status.code === "active") return null;
  const lines = [
    ["비활성화", formatKst(status.deactivatedAt)],
    ["탈퇴 요청", formatKst(status.withdrawnAt)],
    ["삭제", formatKst(status.deletedAt)],
    ["휴면", formatKst(status.dormantAt)],
  ].filter((line): line is [string, string] => line[1] !== null);
  return (
    <div data-testid="staff-account-status" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-[13px] text-amber-900">
      <p className="flex items-center gap-1.5 font-semibold">
        <AlertCircle size={15} strokeWidth={2} aria-hidden="true" />
        {LABEL[status.code]}
      </p>
      {lines.map(([label, time]) => (
        <p key={label} className="mt-1 text-[12px] text-amber-800">{label}: {time}</p>
      ))}
      {status.exitSurvey ? (
        <div data-testid="staff-exit-survey" className="mt-2 border-t border-amber-200 pt-2 text-[12px] text-amber-900">
          <p className="font-semibold">
            {status.exitSurvey.action === "withdraw" ? "탈퇴" : "비활성화"} 때 답변 ({formatKst(status.exitSurvey.answeredAt)}):{" "}
            {status.exitSurvey.satisfied ? "만족했어요" : "만족하지 못했어요"}
          </p>
          {status.exitSurvey.reasons.map((reason) => (
            <p key={reason} className="mt-0.5">· {EXIT_REASON_LABEL[reason] ?? reason}</p>
          ))}
          {status.exitSurvey.feedback ? (
            <p data-testid="staff-exit-feedback" className="mt-1 whitespace-pre-wrap rounded-lg bg-white/70 px-2 py-1.5 text-amber-950">
              “{status.exitSurvey.feedback}”
            </p>
          ) : null}
        </div>
      ) : null}
      <p className="mt-1 text-[12px] text-amber-700">운영진만 볼 수 있어요 · 한국 시간</p>
    </div>
  );
}

/** Sent by `/api/users/[userId]` to staff only, when the member blocked the signed-in account. */
export type StaffBlockedByUser = { blockedAt: string | null; viewerHandle: string | null };

/**
 * Staff-only banner on a profile whose member blocked the signed-in account
 * (owner, 2026-12-12): staff still see the profile, and must not miss that
 * they are blocked. Following, messages and posts stay closed.
 */
export function StaffBlockedByNote({ blockedBy }: { blockedBy?: StaffBlockedByUser }) {
  if (!blockedBy) return null;
  const who = blockedBy.viewerHandle ? `지금 로그인한 계정(@${blockedBy.viewerHandle})` : "지금 로그인한 계정";
  const at = formatKst(blockedBy.blockedAt);
  return (
    <div data-testid="staff-blocked-by" role="alert" className="mx-4 mt-3 rounded-xl border-2 border-red-300 bg-red-50 px-3.5 py-3 text-red-900">
      <p className="flex items-center gap-1.5 text-[15px] font-bold">
        <Ban size={17} strokeWidth={2.2} aria-hidden="true" />
        이 사용자가 나를 차단했어요
      </p>
      <p className="mt-1 text-[13px]">{who}을 차단했어요{at ? ` (${at})` : ""}.</p>
      <p className="mt-0.5 text-[12px] text-red-700">운영진이라 프로필만 볼 수 있어요. 팔로우·메시지·게시글은 막혀 있어요.</p>
    </div>
  );
}
