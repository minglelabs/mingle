"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { useSession } from "next-auth/react";
import { usePathname } from "next/navigation";
import { suppressNativeBanner, syncNativeBannerZone } from "@/lib/native-banner-zone";

/** How long the banner stays hidden after a sign-in finished on this page. */
export const SIGN_IN_BANNER_HOLD_MS = 10_000;

/**
 * Re-syncs the native banner zone on every route change. The zone resolver
 * hides the banner on any route other than the conversation list, so a newly
 * added screen is banner-free without posting anything itself, and returning to
 * the conversation list restores whatever the list/room last requested.
 */
export default function NativeBannerRouteGuard() {
  const pathname = usePathname();
  const { status } = useSession();

  useEffect(() => {
    syncNativeBannerZone();
  }, [pathname]);

  // The native shell re-reads the URL when a page load finishes or a cached
  // page is shown again, and may move its banner zone then; state it again.
  useEffect(() => {
    window.addEventListener("load", syncNativeBannerZone);
    window.addEventListener("pageshow", syncNativeBannerZone);
    return () => {
      window.removeEventListener("load", syncNativeBannerZone);
      window.removeEventListener("pageshow", syncNativeBannerZone);
    };
  }, []);

  // A sign-in that finishes on this page replaces the page next. Until the new
  // page is there, the sign-in sheet is still what is painted, while the list
  // under it is already signed in and asks for its banner: an ad across the
  // login screen (iPhone, QA 12-12). The new page starts hidden and asks again.
  // A layout effect, so the hold is in place before the list's own effect asks.
  const previousStatusRef = useRef(status);
  useLayoutEffect(() => {
    const previousStatus = previousStatusRef.current;
    previousStatusRef.current = status;
    if (previousStatus !== "unauthenticated" || status !== "authenticated") return;
    const release = suppressNativeBanner();
    const timer = window.setTimeout(release, SIGN_IN_BANNER_HOLD_MS);
    return () => {
      window.clearTimeout(timer);
      release();
    };
  }, [status]);

  return null;
}
