"use client";

import { useEffect } from "react";
import { useSession } from "next-auth/react";
import { buildClientApiPath } from "@/lib/api-contract";
import { NATIVE_SHELL_CAPABILITIES_STATE_KEY } from "@/lib/native-device-audio";

type ShellWindow = Window & {
  ReactNativeWebView?: { postMessage?: (message: string) => void };
  [NATIVE_SHELL_CAPABILITIES_STATE_KEY]?: unknown;
};

/** Wait after launch so the sheet never lands on a loading screen. */
const PROMPT_DELAY_MS = 20_000;

export function shellSupportsStoreReview(capabilities: unknown): boolean {
  return Boolean(capabilities && typeof capabilities === "object" && (capabilities as { storeReview?: unknown }).storeReview === true);
}

/**
 * Asks the store for its rating sheet once someone has really used the app
 * (the server decides: src/server/store-review.ts). App builds that announce
 * `storeReview` only; nothing shows on the web.
 */
export default function StoreReviewPrompt() {
  const { status } = useSession();

  useEffect(() => {
    if (status !== "authenticated") return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const shell = window as ShellWindow;
      const bridge = shell.ReactNativeWebView;
      if (typeof bridge?.postMessage !== "function" || !shellSupportsStoreReview(shell[NATIVE_SHELL_CAPABILITIES_STATE_KEY])) return;
      try {
        const res = await fetch(buildClientApiPath("/account/store-review"), { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const { due } = (await res.json()) as { due?: boolean };
        if (!due || cancelled) return;
        bridge.postMessage(JSON.stringify({ type: "native_store_review_request" }));
        const platform = /android/i.test(window.navigator.userAgent) ? "android" : "ios";
        await fetch(buildClientApiPath("/account/store-review"), {
          method: "POST",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ platform }),
        });
      } catch {
        // try again at a later launch
      }
    }, PROMPT_DELAY_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [status]);

  return null;
}
