"use client";

import { useEffect, useState } from "react";
import { ImageUp, Loader2, X } from "lucide-react";

type State = "none" | "requested";

/**
 * Staff-only 프로필 사진 교체 요청 / 요청 취소 on a member's profile (owner,
 * 2026-12-30; src/server/photo-change-request.ts). In Korean like the other
 * staff tools; nothing shows for anyone else, nor on operator accounts.
 */
export default function StaffPhotoChangeToggle({ userId }: { userId: string }) {
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/admin/api/user-photo-change?userId=${encodeURIComponent(userId)}`, { cache: "no-store", signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { state?: State | null } | null) => setState(body?.state ?? null))
      .catch(() => {});
    return () => controller.abort();
  }, [userId]);

  if (!state) return null;

  async function send(action: "request" | "cancel") {
    setBusy(true);
    setError(false);
    try {
      const response = await fetch("/admin/api/user-photo-change", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ userId, action }),
      });
      const body = (await response.json().catch(() => null)) as { state?: State | null } | null;
      if (!response.ok || !body?.state) throw new Error();
      setState(body.state);
      setConfirming(false);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div data-testid="staff-photo-change-toggle" className="mt-3 rounded-lg border border-dashed border-gray-300 bg-gray-50 px-3 py-2.5">
      {state === "requested" ? (
        <div>
          <p className="text-center text-[12px] text-gray-500">프로필 사진 교체를 요청해 뒀어요 · 새 사진을 올리면 풀려요</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void send("cancel")}
            className="mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-sky-200 bg-white text-[13px] font-semibold text-sky-700 disabled:opacity-60"
          >
            {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <X size={16} strokeWidth={2} aria-hidden="true" />}
            요청 취소 (운영진)
          </button>
        </div>
      ) : confirming ? (
        <div>
          <p className="text-[12px] leading-relaxed text-gray-600">
            앱을 둘러볼 수는 있지만, 무언가를 누르면 사진을 바꿔 달라는 화면이 떠요. 새 사진을 올려야 그 화면이 사라져요. 탐색에는 그대로 나와요.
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
              data-testid="staff-photo-change-confirm"
              disabled={busy}
              onClick={() => void send("request")}
              className="flex h-10 items-center justify-center rounded-lg bg-slate-800 text-[13px] font-semibold text-white disabled:opacity-60"
            >
              {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : "요청하기"}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white text-[13px] font-semibold text-slate-700 active:bg-gray-100"
        >
          <ImageUp size={16} strokeWidth={2} aria-hidden="true" />
          프로필 사진 교체 요청 (운영진)
        </button>
      )}
      {error ? <p className="mt-1.5 text-center text-[12px] text-red-600">바꾸지 못했어요. 다시 눌러 주세요.</p> : null}
    </div>
  );
}
