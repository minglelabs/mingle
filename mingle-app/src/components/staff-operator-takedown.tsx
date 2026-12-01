"use client";

import { useEffect, useState } from "react";
import { ArchiveRestore, EyeOff, Loader2 } from "lucide-react";

type State = "live" | "review";

/**
 * Staff-only 내리고 검토로 / 다시 올리기 on an operator account's profile
 * (owner, 2026-12-01), the operator tool's card button in the app. In Korean
 * like the other staff tools. `/admin/api/operator-takedown` answers only an
 * admin session or a staff app account, and nothing shows for anyone else.
 */
export default function StaffOperatorTakedown({ userId }: { userId: string }) {
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/admin/api/operator-takedown?userId=${encodeURIComponent(userId)}`, { cache: "no-store", signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { state?: State | null } | null) => setState(body?.state ?? null))
      .catch(() => {});
    return () => controller.abort();
  }, [userId]);

  if (!state) return null;

  async function send(action: "takedown" | "restore") {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/admin/api/operator-takedown", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ userId, action }),
      });
      const body = (await response.json().catch(() => null)) as { state?: State | null } | null;
      if (!response.ok || !body?.state) throw new Error();
      setState(body.state);
      setConfirming(false);
    } catch {
      setError(action === "takedown" ? "내리지 못했어요." : "다시 올리지 못했어요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div data-testid="staff-operator-takedown" className="mt-3 rounded-lg border border-dashed border-gray-300 bg-gray-50 px-3 py-2.5">
      {state === "live" && !confirming ? (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-rose-200 bg-white text-[13px] font-semibold text-rose-600 active:bg-rose-50"
        >
          <EyeOff size={16} strokeWidth={2} aria-hidden="true" />
          운영 계정 내리고 검토로 (운영진)
        </button>
      ) : null}
      {state === "live" && confirming ? (
        <div>
          <p className="text-[12px] leading-relaxed text-gray-600">
            검토 탭 맨 앞으로 돌려보내요. 다시 게시할 때까지 앱에서 프로필·글·댓글이 숨겨지고 자동 포스팅·댓글·좋아요도 멈춰요.
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirming(false)}
              className="h-10 rounded-lg border border-gray-200 bg-white text-[13px] font-medium text-gray-500"
            >
              취소
            </button>
            <button
              type="button"
              data-testid="staff-operator-takedown-confirm"
              disabled={busy}
              onClick={() => void send("takedown")}
              className="flex h-10 items-center justify-center rounded-lg bg-rose-600 text-[13px] font-semibold text-white disabled:opacity-60"
            >
              {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : "내리기"}
            </button>
          </div>
        </div>
      ) : null}
      {state === "review" ? (
        <div>
          <p className="text-center text-[12px] text-gray-500">검토 탭에 있어요 · 앱에서는 숨겨져 있어요</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void send("restore")}
            className="mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-sky-200 bg-white text-[13px] font-semibold text-sky-700 disabled:opacity-60"
          >
            {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <ArchiveRestore size={16} strokeWidth={2} aria-hidden="true" />}
            다시 올리기 (운영진)
          </button>
        </div>
      ) : null}
      {error ? <p className="mt-1.5 text-center text-[12px] text-red-600">{error}</p> : null}
    </div>
  );
}
