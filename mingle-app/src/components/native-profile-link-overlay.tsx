"use client";

import { DEFAULT_LOCALE, getDictionary, resolveSupportedLocaleTag, type AppLocale } from "@/i18n";
import type { ConversationChannelSummary } from "@/lib/app-conversations";
import PublicUserProfileScreen from "@/components/public-user-profile-screen";
import { replaceWithConversationListThenPush } from "@/lib/direct-conversation-navigation";
import { buildNativeAwareTabPath } from "@/lib/tab-navigation";
import { useNativeBannerSuppression } from "@/lib/use-native-banner-suppression";
import {
  hasNativeProfileHistoryEntry,
  NATIVE_LINK_OVERLAY_Z_INDEX,
  NATIVE_PROFILE_HISTORY_STATE_KEY,
  NATIVE_PROFILE_LINK_EVENT,
  NATIVE_PROFILE_LINK_WINDOW_KEY,
  parseNativeProfileLinkOverlayRequest,
  readNativeProfileHistoryEntry,
  type NativeProfileHistoryEntry,
} from "@/lib/native-profile-link-overlay";
import { hasNativeConversationShareHistoryEntry } from "@/lib/native-conversation-share-overlay";
import { consumeCurrentHistoryEntry } from "@/lib/slide-surface-history";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type NativeProfileOverlayWindow = Window & {
  [NATIVE_PROFILE_LINK_WINDOW_KEY]?: unknown;
};

type ProfileOverlayState = NativeProfileHistoryEntry & {
  /** The page the profile lies over. */
  pathname: string;
  zIndex: number;
  /** Shown again by its history entry: there at once, without sliding in. */
  isReturn: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function resolveLocale(pathname: string): AppLocale {
  const firstSegment = pathname.split("/").filter(Boolean)[0] ?? "";
  return resolveSupportedLocaleTag(firstSegment) ?? DEFAULT_LOCALE;
}

/**
 * A member's profile over whatever is on screen: opened by a profile link or
 * by the notification of a new follower. It has a history entry of its own on
 * the page under it, and that entry is what says whether it shows: going back
 * takes the profile away, going on to a post from it hides it, and coming back
 * from the post (or loading the page again) brings it back.
 */
export default function NativeProfileLinkOverlay() {
  const pathname = usePathname() || "";
  const router = useRouter();
  const searchParams = useSearchParams();
  const locale = resolveLocale(pathname);
  const dictionary = useMemo(() => getDictionary(locale), [locale]);
  const [profileOverlay, setProfileOverlay] = useState<ProfileOverlayState | null>(null);
  const isOnAnotherPage = profileOverlay !== null && profileOverlay.pathname !== pathname;
  useNativeBannerSuppression(profileOverlay !== null && !isOnAnotherPage);
  const profileOverlayRef = useRef<ProfileOverlayState | null>(null);
  const requestIdRef = useRef(0);
  const pendingDirectConversationNavigationRef = useRef(false);
  const directConversationNavigationReleaseTimerRef = useRef<number | null>(null);

  const showProfile = useCallback((next: ProfileOverlayState | null) => {
    profileOverlayRef.current = next;
    setProfileOverlay(next);
  }, []);

  /** Shows what the current history entry says: its profile, or none. */
  const followHistoryEntry = useCallback(() => {
    const entry = readNativeProfileHistoryEntry();
    const shown = profileOverlayRef.current;
    if (!entry || pendingDirectConversationNavigationRef.current) {
      if (shown) showProfile(null);
      return;
    }
    const entryPathname = window.location.pathname;
    if (shown?.userId === entry.userId && shown.requestId === entry.requestId && shown.pathname === entryPathname) return;
    requestIdRef.current = Math.max(requestIdRef.current, entry.requestId);
    showProfile({ ...entry, pathname: entryPathname, zIndex: NATIVE_LINK_OVERLAY_Z_INDEX, isReturn: true });
  }, [showProfile]);

  const openProfile = useCallback((rawRequest: unknown) => {
    if (pendingDirectConversationNavigationRef.current) return;
    const request = parseNativeProfileLinkOverlayRequest(rawRequest);
    if (!request || typeof window === "undefined") return;

    // The screen under it stays: a keyboard open there would cover the profile.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();

    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    const nextState = {
      ...(isRecord(window.history.state) ? window.history.state : {}),
      [NATIVE_PROFILE_HISTORY_STATE_KEY]: {
        userId: request.userId,
        requestId,
      },
    };

    if (hasNativeProfileHistoryEntry()) {
      window.history.replaceState(nextState, "", window.location.href);
    } else {
      window.history.pushState(nextState, "", window.location.href);
    }

    showProfile({
      userId: request.userId,
      requestId,
      pathname: window.location.pathname,
      zIndex: NATIVE_LINK_OVERLAY_Z_INDEX + (hasNativeConversationShareHistoryEntry() ? 1 : 0),
      isReturn: false,
    });

    const nativeWindow = window as NativeProfileOverlayWindow;
    delete nativeWindow[NATIVE_PROFILE_LINK_WINDOW_KEY];
  }, [showProfile]);

  const closeProfile = useCallback(() => {
    if (typeof window !== "undefined" && hasNativeProfileHistoryEntry()) {
      window.history.back();
      return;
    }

    showProfile(null);
  }, [showProfile]);

  const startDirectConversationFromNativeProfile = useCallback(async (
    conversation: ConversationChannelSummary,
  ) => {
    if (!conversation.id || pendingDirectConversationNavigationRef.current) return;

    pendingDirectConversationNavigationRef.current = true;
    if (directConversationNavigationReleaseTimerRef.current !== null) {
      window.clearTimeout(directConversationNavigationReleaseTimerRef.current);
      directConversationNavigationReleaseTimerRef.current = null;
    }

    try {
      if (hasNativeProfileHistoryEntry()) {
        const consumed = await consumeCurrentHistoryEntry(hasNativeProfileHistoryEntry);
        if (!consumed && hasNativeProfileHistoryEntry()) {
          throw new Error("profile_surface_close_failed");
        }
      }
      const conversationListHref = buildNativeAwareTabPath(
        `/${locale}/conversations`,
        searchParams,
        { skipConversationRestore: true, tabRoot: true },
      );
      await replaceWithConversationListThenPush(router, conversationListHref, conversation.id, conversation);
    } finally {
      directConversationNavigationReleaseTimerRef.current = window.setTimeout(() => {
        pendingDirectConversationNavigationRef.current = false;
        directConversationNavigationReleaseTimerRef.current = null;
      }, 600);
    }
  }, [locale, router, searchParams]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleProfileLinkEvent = (event: Event) => {
      openProfile((event as CustomEvent<unknown>).detail);
    };

    window.addEventListener(NATIVE_PROFILE_LINK_EVENT, handleProfileLinkEvent);

    const nativeWindow = window as NativeProfileOverlayWindow;
    const pendingRequest = nativeWindow[NATIVE_PROFILE_LINK_WINDOW_KEY];
    if (pendingRequest) {
      openProfile(pendingRequest);
    }

    return () => {
      window.removeEventListener(NATIVE_PROFILE_LINK_EVENT, handleProfileLinkEvent);
    };
  }, [openProfile]);

  useEffect(() => {
    window.addEventListener("popstate", followHistoryEntry);
    return () => window.removeEventListener("popstate", followHistoryEntry);
  }, [followHistoryEntry]);

  // The router went to another address (a post from the profile, a tapped
  // notification), or the page was loaded again with a profile open.
  useEffect(() => {
    const timer = window.setTimeout(followHistoryEntry, 0);
    return () => window.clearTimeout(timer);
  }, [followHistoryEntry, pathname, searchParams]);

  // At once, not with the slide of a closing screen: the other page is there.
  if (isOnAnotherPage) return null;

  return (
    <PublicUserProfileScreen
      dictionary={dictionary}
      locale={locale}
      userId={profileOverlay?.userId ?? ""}
      open={Boolean(profileOverlay)}
      zIndex={profileOverlay?.zIndex ?? NATIVE_LINK_OVERLAY_Z_INDEX}
      transitionMode={profileOverlay?.isReturn ? "instant" : "animate"}
      onStartDirectConversation={startDirectConversationFromNativeProfile}
      onClose={closeProfile}
    />
  );
}
