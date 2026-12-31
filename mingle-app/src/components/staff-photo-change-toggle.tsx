"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ImageUp, Loader2, X } from "lucide-react";
import { resolvePhotoChangeReasonText } from "@/i18n/photo-change-copy";
import { PHOTO_CHANGE_REASONS, type PhotoChangeReason } from "@/lib/photo-change-reason";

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
  const [reason, setReason] = useState<PhotoChangeReason | null>(null);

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
        body: JSON.stringify({ userId, action, ...(action === "request" ? { reason } : {}) }),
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
      ) : (
        <button
          type="button"
          data-testid="staff-photo-change-open"
          onClick={() => { setReason(null); setError(false); setConfirming(true); }}
          className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white text-[13px] font-semibold text-slate-700 active:bg-gray-100"
        >
          <ImageUp size={16} strokeWidth={2} aria-hidden="true" />
          프로필 사진 교체 요청 (운영진)
        </button>
      )}
      {confirming && state === "none" ? createPortal(
        <div className="fixed inset-0 z-[260] flex items-end justify-center bg-black/45 sm:items-center" onClick={() => { if (!busy) setConfirming(false); }}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="사진 교체 요청 사유"
            data-testid="staff-photo-change-modal"
            className="max-h-[88dvh] w-full max-w-[420px] overflow-y-auto rounded-t-2xl bg-white px-4 pt-4 text-slate-900 sm:rounded-2xl"
            style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 16px)" }}
            onClick={(event) => event.stopPropagation()}
          >
            <p className="text-[16px] font-bold">왜 바꿔 달라고 할까요?</p>
            <p className="mt-1 text-[12px] leading-relaxed text-gray-500">고른 사유가 회원의 언어로 보여요. 새 사진을 올려야 그 화면이 사라져요.</p>
            <div role="radiogroup" className="mt-3 flex flex-col gap-1.5">
              {PHOTO_CHANGE_REASONS.map((item) => (
                <button
                  key={item}
                  type="button"
                  role="radio"
                  aria-checked={reason === item}
                  data-testid={`staff-photo-change-reason-${item}`}
                  onClick={() => setReason(item)}
                  className={`min-h-11 rounded-xl border px-3 py-2 text-start text-[14px] leading-snug ${reason === item ? "border-slate-800 bg-slate-100 font-semibold" : "border-gray-200 bg-white"}`}
                >
                  {resolvePhotoChangeReasonText("ko", item)}
                </button>
              ))}
            </div>
            {error ? <p className="mt-2 text-center text-[12px] text-red-600">요청하지 못했어요. 다시 눌러 주세요.</p> : null}
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button type="button" disabled={busy} onClick={() => setConfirming(false)} className="h-11 rounded-xl border border-gray-200 text-[14px] font-medium text-gray-500">
                취소
              </button>
              <button
                type="button"
                data-testid="staff-photo-change-confirm"
                disabled={busy || !reason}
                onClick={() => void send("request")}
                className="flex h-11 items-center justify-center rounded-xl bg-slate-800 text-[14px] font-semibold text-white disabled:opacity-40"
              >
                {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : "요청하기"}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      ) : null}
      {error && !confirming ? <p className="mt-1.5 text-center text-[12px] text-red-600">바꾸지 못했어요. 다시 눌러 주세요.</p> : null}
    </div>
  );
}
