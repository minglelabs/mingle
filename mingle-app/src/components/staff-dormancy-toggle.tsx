"use client";

import { useEffect, useState } from "react";
import { Loader2, Moon, Sun } from "lucide-react";

type State = "awake" | "dormant";

/**
 * Staff-only 휴면으로 / 휴면 풀기 on a member's profile (owner, 2026-12-02).
 * In Korean like the other staff tools. `/admin/api/user-dormancy` answers
 * only an admin session or a staff app account; nothing shows for anyone else,
 * nor on operator accounts.
 */
export default function StaffDormancyToggle({ userId, onChange }: { userId: string; onChange?: (state: State) => void }) {
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/admin/api/user-dormancy?userId=${encodeURIComponent(userId)}`, { cache: "no-store", signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { state?: State | null } | null) => setState(body?.state ?? null))
      .catch(() => {});
    return () => controller.abort();
  }, [userId]);

  if (!state) return null;

  async function send(action: "sleep" | "wake") {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/admin/api/user-dormancy", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ userId, action }),
      });
      const body = (await response.json().catch(() => null)) as { state?: State | null } | null;
      if (!response.ok || !body?.state) throw new Error();
      setState(body.state);
      setConfirming(false);
      onChange?.(body.state);
    } catch {
      setError(action === "sleep" ? "휴면으로 바꾸지 못했어요." : "휴면을 풀지 못했어요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div data-testid="staff-dormancy-toggle" className="mt-3 rounded-lg border border-dashed border-gray-300 bg-gray-50 px-3 py-2.5">
      {state === "awake" && !confirming ? (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white text-[13px] font-semibold text-slate-700 active:bg-gray-100"
        >
          <Moon size={16} strokeWidth={2} aria-hidden="true" />
          휴면 계정으로 (운영진)
        </button>
      ) : null}
      {state === "awake" && confirming ? (
        <div>
          <p className="text-[12px] leading-relaxed text-gray-600">
            탐색에서 빠지고, 본인은 휴면 화면만 보게 돼요. 운영진이 풀거나, 본인이 얼굴 사진(남자는 셀카 인증까지)을 올리면 풀려요.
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
              data-testid="staff-dormancy-confirm"
              disabled={busy}
              onClick={() => void send("sleep")}
              className="flex h-10 items-center justify-center rounded-lg bg-slate-800 text-[13px] font-semibold text-white disabled:opacity-60"
            >
              {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : "휴면으로"}
            </button>
          </div>
        </div>
      ) : null}
      {state === "dormant" ? (
        <div>
          <p className="text-center text-[12px] text-gray-500">휴면 계정이에요 · 탐색에서 빠져 있어요</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void send("wake")}
            className="mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-sky-200 bg-white text-[13px] font-semibold text-sky-700 disabled:opacity-60"
          >
            {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Sun size={16} strokeWidth={2} aria-hidden="true" />}
            휴면 풀기 (운영진)
          </button>
        </div>
      ) : null}
      {error ? <p className="mt-1.5 text-center text-[12px] text-red-600">{error}</p> : null}
    </div>
  );
}
