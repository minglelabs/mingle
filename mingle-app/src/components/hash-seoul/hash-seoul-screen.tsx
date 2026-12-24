"use client";

import { Loader2, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import HashSeoulPicture from "@/components/hash-seoul/hash-seoul-picture";
import type { AppLocale } from "@/i18n";
import { voiceRoomsCopy } from "@/i18n/voice-rooms-copy";
import { buildClientApiPath } from "@/lib/api-contract";
import {
  buildHashSeoulEmbedUrl,
  hashSeoulDeviceId,
  readHashSeoulMessage,
  wasHashSeoulOpenedFromVoiceTab,
} from "@/lib/hash-seoul";
import { buildNativeAwareTabPath } from "@/lib/tab-navigation";

/** The night sky of the card picture: the bands above and below the page, and the loading screen. */
const NIGHT = "#0b1638";
const LOADING_PICTURE_CLASS = "h-auto w-full max-w-[340px] rounded-[1.4rem] shadow-[0_18px_44px_rgba(0,0,0,0.45)]";

/** What is on screen before the screen itself runs: the same picture in the same place, so nothing jumps. */
export function HashSeoulFallback() {
  return (
    <main className="fixed inset-0 z-[60] flex flex-col" style={{ backgroundColor: NIGHT }}>
      <div className="shrink-0" style={{ height: "env(safe-area-inset-top, 0px)" }} />
      <div className="relative min-h-0 flex-1">
        <div className="absolute inset-0 flex flex-col items-center justify-center px-8">
          <HashSeoulPicture alt="" className={LOADING_PICTURE_CLASS} />
          <Loader2 size={26} className="mt-8 animate-spin text-[#FBBF24]" aria-hidden="true" />
        </div>
      </div>
      <div className="shrink-0" style={{ height: "env(safe-area-inset-bottom, 0px)" }} />
    </main>
  );
}

/**
 * Hash Seoul, full screen (owner, 2026-12-15: the voice tab's card opens it).
 * The page runs in a frame, walking in as this account (a member's ticket from
 * /api/seoul/ticket). A frame gets no safe-area insets of its own, so the
 * status bar and the home indicator get night-blue bands of their own here.
 * Its ✕ on the entry screen and "leave" in its menu send "close": back to the
 * voice tab.
 */
export default function HashSeoulScreen({ locale }: { locale: AppLocale }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const copy = useMemo(() => voiceRoomsCopy(locale), [locale]);
  const [src, setSrc] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const aliveRef = useRef(true);
  const leftRef = useRef(false);

  const leave = useCallback(() => {
    if (leftRef.current) return;
    leftRef.current = true;
    if (wasHashSeoulOpenedFromVoiceTab()) {
      router.back();
      return;
    }
    router.replace(buildNativeAwareTabPath(`/${locale}/voice`, searchParams, { tabRoot: true }));
  }, [locale, router, searchParams]);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const response = await fetch(buildClientApiPath("/seoul/ticket"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ deviceId: hashSeoulDeviceId() }),
        cache: "no-store",
      });
      if (!response.ok) throw new Error("seoul_ticket_failed");
      const body = (await response.json()) as { ticket?: unknown };
      if (typeof body.ticket !== "string" || !body.ticket) throw new Error("seoul_ticket_missing");
      if (aliveRef.current) setSrc(buildHashSeoulEmbedUrl(body.ticket));
    } catch {
      if (aliveRef.current) setFailed(true);
    }
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    const first = window.setTimeout(() => void load(), 0);
    return () => {
      aliveRef.current = false;
      window.clearTimeout(first);
    };
  }, [load]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const message = readHashSeoulMessage(event.origin, event.data);
      if (message === "ready") setLoaded(true);
      else if (message === "close") leave();
      else if (message === "need_login") router.replace(`/${locale}/conversations`);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [leave, locale, router]);

  return (
    <main className="fixed inset-0 z-[60] flex flex-col" style={{ backgroundColor: NIGHT }} data-qa="hash-seoul-screen">
      <div className="shrink-0" style={{ height: "env(safe-area-inset-top, 0px)" }} aria-hidden="true" />
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {src ? (
          <iframe
            key={src}
            src={src}
            title={copy.seoulName}
            data-qa="hash-seoul-frame"
            allow="microphone; autoplay; fullscreen; clipboard-write; web-share; screen-wake-lock"
            allowFullScreen
            onLoad={() => setLoaded(true)}
            className="absolute inset-0 h-full w-full border-0"
            style={{ backgroundColor: NIGHT }}
          />
        ) : null}
        {!loaded ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center px-8" style={{ backgroundColor: NIGHT }} data-qa="hash-seoul-loading">
            <HashSeoulPicture alt="" className={LOADING_PICTURE_CLASS} />
            {failed ? (
              <div className="mt-7 flex flex-col items-center gap-3 text-center">
                <p className="text-[14.5px] font-semibold text-white/80" role="alert">{copy.loadError}</p>
                <button
                  type="button"
                  onClick={() => void load()}
                  className="flex h-11 items-center justify-center rounded-full bg-[#FBBF24] px-7 text-[15px] font-extrabold text-[#0f1d4a] transition active:scale-[0.98]"
                >
                  {copy.retry}
                </button>
              </div>
            ) : (
              <Loader2 size={26} className="mt-8 animate-spin text-[#FBBF24]" aria-hidden="true" />
            )}
            {/* Until the page is up its own ✕ is not there: a way back meanwhile. */}
            <button
              type="button"
              onClick={leave}
              aria-label={copy.close}
              data-qa="hash-seoul-close"
              className="absolute end-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white transition active:bg-white/25"
            >
              <X size={20} strokeWidth={2.4} aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>
      <div className="shrink-0" style={{ height: "env(safe-area-inset-bottom, 0px)" }} aria-hidden="true" />
    </main>
  );
}
