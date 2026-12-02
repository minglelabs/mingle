"use client";

import { Check, Gift, Loader2, X } from "lucide-react";
import { useSession } from "next-auth/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import HashSeedIcon from "@/components/coins/hash-seed-icon";
import { fillAttendance, resolveAttendanceCopy } from "@/i18n/attendance-copy";
import { buildClientApiPath } from "@/lib/api-contract";
import { refreshCoinWallet } from "@/lib/coin-wallet-client";
import { captureMingleClientEvent } from "@/lib/posthog-client";
import { useNativeBannerSuppression } from "@/lib/use-native-banner-suppression";

export const ATTENDANCE_WEEK_DAYS = 7;

export type StampCard = { day: number; stamped: boolean; coins: number; weekBonus: number };

/** The card from GET /coins/attendance, or null when attendance is not offered / the answer is unusable. */
export function readStampCard(body: unknown): StampCard | null {
  const attendance = (body as { attendance?: Record<string, unknown> } | null)?.attendance;
  if (!attendance || attendance.status !== "on") return null;
  const { day, stamped, coins, weekBonus } = attendance;
  if (typeof day !== "number" || day < 1 || day > ATTENDANCE_WEEK_DAYS) return null;
  if (typeof coins !== "number" || typeof weekBonus !== "number") return null;
  return { day, stamped: stamped === true, coins, weekBonus };
}

/** How each of the seven places looks: already stamped, today's (still open), or ahead. */
export function stampSlots(card: Pick<StampCard, "day" | "stamped">): Array<"stamped" | "today" | "ahead"> {
  return Array.from({ length: ATTENDANCE_WEEK_DAYS }, (_, index) => {
    const place = index + 1;
    if (place < card.day || (place === card.day && card.stamped)) return "stamped";
    return place === card.day ? "today" : "ahead";
  });
}

/**
 * The week's attendance stamps, shown when my page opens on a day not stamped
 * yet (owner, 2026-12-02: the Hash used to arrive by itself with a toast, so
 * nobody saw there was a streak or a day-7 bonus). One tap stamps the day;
 * the X, the backdrop or OK closes it. Closed without stamping, it shows again
 * the next time my page opens.
 */
export default function AttendanceStampSheet({ locale }: { locale: string }) {
  const copy = useMemo(() => resolveAttendanceCopy(locale), [locale]);
  const { status } = useSession();
  const [card, setCard] = useState<StampCard | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [paidBonus, setPaidBonus] = useState(0);
  useNativeBannerSuppression(open);

  useEffect(() => {
    if (status !== "authenticated") return;
    let cancelled = false;
    void fetch(buildClientApiPath("/coins/attendance"), { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: unknown) => {
        const next = readStampCard(body);
        if (cancelled || !next || next.stamped) return;
        setCard(next);
        setOpen(true);
        captureMingleClientEvent("mingle_attendance_stamp", { step: "shown", day: next.day });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [status]);

  const close = useCallback(() => {
    setOpen(false);
    if (card && !card.stamped) captureMingleClientEvent("mingle_attendance_stamp", { step: "closed", day: card.day });
  }, [card]);

  const stamp = useCallback(async () => {
    if (!card || card.stamped || busy) return;
    setBusy(true);
    try {
      const response = await fetch(buildClientApiPath("/coins/attendance"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stamp: true }),
      });
      const body = response.ok
        ? ((await response.json()) as { attendance?: { status?: string; day?: number; bonus?: number } })
        : null;
      const result = body?.attendance;
      if (!result || (result.status !== "granted" && result.status !== "already") || typeof result.day !== "number") {
        toast(copy.failed);
        return;
      }
      setCard({ ...card, day: result.day, stamped: true });
      setPaidBonus(typeof result.bonus === "number" ? result.bonus : 0);
      captureMingleClientEvent("mingle_attendance_stamp", { step: "stamped", day: result.day });
      void refreshCoinWallet({ force: true });
    } catch {
      toast(copy.failed);
    } finally {
      setBusy(false);
    }
  }, [busy, card, copy.failed]);

  if (!open || !card) return null;
  const slots = stampSlots(card);

  return (
    <div
      data-qa="attendance-stamp-sheet"
      role="dialog"
      aria-modal="true"
      aria-label={copy.title}
      className="fixed inset-0 z-[230] flex items-end justify-center bg-black/45"
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div
        className="relative w-full max-w-[480px] rounded-t-[28px] bg-white px-5 pt-6 shadow-2xl"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 20px)" }}
      >
        <button
          type="button"
          data-qa="attendance-stamp-close"
          aria-label={copy.close}
          onClick={close}
          className="absolute end-3 top-3 flex h-10 w-10 items-center justify-center rounded-full text-gray-500 active:bg-gray-100"
        >
          <X size={20} strokeWidth={2.2} />
        </button>
        <h2 className="pe-10 text-[1.2rem] font-bold text-gray-950">{copy.title}</h2>
        <p className="mt-2 text-[0.95rem] leading-relaxed text-gray-600">
          {fillAttendance(copy.body, { coins: card.coins })}
          {card.weekBonus > 0 ? (
            <>
              {" "}
              <strong className="font-semibold text-[#EA580C]">{fillAttendance(copy.bonusBody, { bonus: card.weekBonus })}</strong>
            </>
          ) : null}
        </p>

        <ol className="mt-5 grid grid-cols-7 gap-1.5" data-qa="attendance-stamp-days">
          {slots.map((slot, index) => {
            const place = index + 1;
            const last = place === ATTENDANCE_WEEK_DAYS && card.weekBonus > 0;
            return (
              <li key={place} data-slot={slot} className="flex flex-col items-center gap-1">
                <span
                  className={`flex aspect-square w-full items-center justify-center rounded-full border-2 ${
                    slot === "stamped"
                      ? "border-[#F97316] bg-[#F97316] text-white"
                      : slot === "today"
                        ? "animate-pulse border-dashed border-[#F97316] bg-orange-50 text-[#F97316]"
                        : last
                          ? "border-amber-200 bg-amber-50 text-amber-500"
                          : "border-gray-200 bg-gray-50 text-gray-300"
                  }`}
                >
                  {slot === "stamped" ? (
                    <Check size={18} strokeWidth={3} aria-hidden="true" />
                  ) : last ? (
                    <Gift size={17} strokeWidth={2.2} aria-hidden="true" />
                  ) : (
                    <HashSeedIcon size={16} className={slot === "today" ? "" : "opacity-30"} />
                  )}
                </span>
                <span className={`text-[0.7rem] font-semibold ${slot === "ahead" ? "text-gray-400" : "text-[#EA580C]"}`}>
                  {last ? `+${(card.coins + card.weekBonus).toLocaleString()}` : place}
                </span>
              </li>
            );
          })}
        </ol>

        {card.stamped ? (
          <p data-qa="attendance-stamp-done" className="mt-5 text-center text-[0.95rem] font-semibold text-gray-900" aria-live="polite">
            {fillAttendance(copy.done, { day: card.day, coins: card.coins })}
            {paidBonus > 0 ? (
              <span className="mt-1 block text-[#EA580C]">{fillAttendance(copy.doneBonus, { bonus: paidBonus })}</span>
            ) : null}
          </p>
        ) : null}

        <button
          type="button"
          data-qa={card.stamped ? "attendance-stamp-ok" : "attendance-stamp-confirm"}
          disabled={busy}
          onClick={card.stamped ? close : () => void stamp()}
          className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#F97316] text-[1rem] font-semibold text-white active:bg-orange-600 disabled:opacity-70"
        >
          {busy ? (
            <Loader2 size={18} className="animate-spin" aria-hidden="true" />
          ) : card.stamped ? (
            copy.ok
          ) : (
            <>
              <HashSeedIcon size={18} />
              {fillAttendance(copy.stamp, { coins: card.coins })}
            </>
          )}
        </button>
      </div>
    </div>
  );
}
