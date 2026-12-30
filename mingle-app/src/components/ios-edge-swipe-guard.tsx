"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState, useSyncExternalStore, type MouseEvent } from "react";
import { isNativeEdgeSwipeSuppressed, subscribeNativeEdgeSwipeSuppression } from "@/components/slide-surface";
import { getLeftEdgeHandle, subscribeLeftEdgeHandle } from "@/lib/left-edge-handle";
import { NATIVE_TAB_ROOT_QUERY_KEY } from "@/lib/tab-navigation";

/**
 * iOS edge swipe-back always wins (owner, 2026-12-02). In the iOS app the
 * back swipe is WKWebView's own gesture, and a scroller that reaches the left
 * edge (the post viewer's vertical feed, a post's sideways photos) took the
 * touch first, so swiping back from the post viewer did nothing.
 *
 * A transparent strip along the left edge sits above every page: a touch that
 * starts there lands on the strip, not on a scroller, so nothing in the page
 * scrolls and only the native back swipe can answer it. A tap on the strip is
 * passed to whatever is under it. The strip is there only where the native
 * swipe is on: the iOS app, a page with somewhere to go back to, not a tab
 * root, not My Page, and no slide surface open (those run their own edge swipe).
 * It leaves out the place where the live room bubble rests on that edge.
 */
export const IOS_EDGE_GUARD_WIDTH_PX = 20;

function isIosAppWebView(): boolean {
  if (typeof window === "undefined") return false;
  const bridge = (window as unknown as { ReactNativeWebView?: unknown }).ReactNativeWebView;
  if (!bridge) return false;
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

export function shouldShowIosEdgeGuard(params: { iosApp: boolean; pathname: string; search: string; historyLength: number; surfaceOpen: boolean }): boolean {
  if (!params.iosApp || params.surfaceOpen || params.historyLength <= 1) return false;
  if (new URLSearchParams(params.search).get(NATIVE_TAB_ROOT_QUERY_KEY) === "1") return false;
  const segments = params.pathname.split("/").filter(Boolean);
  if (segments.length <= 1) return false;
  if (segments[1] === "mypage") return false;
  return true;
}

export default function IosEdgeSwipeGuard() {
  const pathname = usePathname() ?? "";
  const surfaceOpen = useSyncExternalStore(subscribeNativeEdgeSwipeSuppression, isNativeEdgeSwipeSuppressed, () => false);
  const handle = useSyncExternalStore(subscribeLeftEdgeHandle, getLeftEdgeHandle, () => null);
  const [show, setShow] = useState(false);

  useEffect(() => {
    const update = () => setShow(shouldShowIosEdgeGuard({
      iosApp: isIosAppWebView(),
      pathname: window.location.pathname,
      search: window.location.search,
      historyLength: window.history.length,
      surfaceOpen,
    }));
    update();
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  }, [pathname, surfaceOpen]);

  const passTapThrough = useCallback((event: MouseEvent<HTMLDivElement>) => {
    const strip = event.currentTarget;
    const below = document.elementsFromPoint(event.clientX, event.clientY).find((element) => element !== strip);
    if (below instanceof HTMLElement) {
      below.click();
      if (below.matches("input, textarea, [contenteditable='true']")) below.focus();
    }
  }, []);

  if (!show) return null;
  const strips = handle ? [{ top: 0, height: Math.max(0, handle.top) }, { top: handle.bottom, bottom: 0 }] : [{ top: 0, bottom: 0 }];
  return strips.map((place, index) => (
    <div
      key={index}
      aria-hidden="true"
      data-testid="ios-edge-swipe-guard"
      onClick={passTapThrough}
      style={{
        position: "fixed",
        ...place,
        left: 0,
        width: IOS_EDGE_GUARD_WIDTH_PX,
        zIndex: 2147483646,
        touchAction: "none",
        background: "transparent",
        WebkitTapHighlightColor: "transparent",
      }}
    />
  ));
}
