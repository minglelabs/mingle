"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import LazyOverlayBoundary from "@/components/lazy-overlay-boundary";
import { runAfterStartup } from "@/lib/after-startup";
import {
  NATIVE_CONVERSATION_SHARE_EVENT,
  NATIVE_CONVERSATION_SHARE_WINDOW_KEY,
} from "@/lib/native-conversation-share-overlay";
import {
  hasNativeProfileHistoryEntry,
  NATIVE_PROFILE_LINK_EVENT,
  NATIVE_PROFILE_LINK_WINDOW_KEY,
} from "@/lib/native-profile-link-overlay";

// Both overlays open only on a link into the app or a tapped notification, and
// their screens (a public profile with the app dictionary; a shared
// conversation with chat bubbles) are among the largest modules in the root
// layout. They load after the first screen instead of before it.
const NativeProfileLinkOverlay = dynamic(() => import("@/components/native-profile-link-overlay"), { ssr: false });
const NativeConversationShareOverlay = dynamic(
  () => import("@/components/native-conversation-share-overlay"),
  { ssr: false },
);

/**
 * Mounts an overlay after startup, or at once when its request is already
 * waiting or arrives, or when the page was loaded again with the overlay open.
 * Every request is stored on the window before its event is dispatched, and the
 * overlay reads that slot when it mounts, so a request that arrives before the
 * overlay is loaded still opens.
 */
function useDeferredOverlayMount(eventName: string, windowKey: string, isOpenAlready?: () => boolean): boolean {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (mounted) return;
    const mount = () => setMounted(true);
    if ((window as unknown as Record<string, unknown>)[windowKey] || isOpenAlready?.()) {
      // Deferred out of the effect body (react-hooks/set-state-in-effect).
      queueMicrotask(mount);
      return;
    }
    window.addEventListener(eventName, mount);
    const cancelStartup = runAfterStartup(mount);
    return () => {
      window.removeEventListener(eventName, mount);
      cancelStartup();
    };
  }, [eventName, isOpenAlready, mounted, windowKey]);

  return mounted;
}

export function DeferredNativeProfileLinkOverlay() {
  const mounted = useDeferredOverlayMount(NATIVE_PROFILE_LINK_EVENT, NATIVE_PROFILE_LINK_WINDOW_KEY, hasNativeProfileHistoryEntry);
  return mounted ? <LazyOverlayBoundary><NativeProfileLinkOverlay /></LazyOverlayBoundary> : null;
}

export function DeferredNativeConversationShareOverlay() {
  const mounted = useDeferredOverlayMount(NATIVE_CONVERSATION_SHARE_EVENT, NATIVE_CONVERSATION_SHARE_WINDOW_KEY);
  return mounted ? <LazyOverlayBoundary><NativeConversationShareOverlay /></LazyOverlayBoundary> : null;
}
