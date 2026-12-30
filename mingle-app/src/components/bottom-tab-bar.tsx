"use client";

import type { AppDictionary } from "@/i18n/types";
import { Compass, GalleryVerticalEnd, MessageCircle, UserCircle } from "lucide-react";
import { useSession } from "next-auth/react";
import { PrefetchKind } from "next/dist/client/components/router-reducer/router-reducer-types";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import LiveRoomBubble from "@/components/live-room-bubble";
import { useContext, useEffect, useRef, useState } from "react";
import { FeedGlyphToneContext } from "@/components/feed/feed-glyph-tone";
import { rememberConversationListFromBadge } from "@/components/conversation-list-cache";
import { buildConversationRequestIdentityHeaders, countChatListUnreadMessages } from "@/components/conversation-list.logic";
import { readMyPageProfileCache } from "@/components/my-page-profile-cache";
import { getOrCreateTrackingUserId } from "@/components/LivePhoneDemo/realtime-storage";
import { runAfterStartup } from "@/lib/after-startup";
import { preloadHashSeoulCard } from "@/lib/hash-seoul";
import { buildClientApiPath, clientApiNamespace } from "@/lib/api-contract";
import { useIsPostingFeedSupported } from "@/components/feed/use-posting-feed-guard";
import { feedHref as buildFeedHref } from "@/lib/feed-routes";
import { exploreHref as buildExploreHref } from "@/lib/home-routes";
import { voiceRoomsCopy } from "@/i18n/voice-rooms-copy";
import { PHOTO_CHANGE_FREE_ATTRIBUTE } from "@/lib/photo-change-gate";
import {
  buildNativeAwareTabPath as buildNativeAwareTabPathInternal,
  isNativeTabRootHref,
  markTopLevelTabSwitch,
  NATIVE_TAB_ROOT_QUERY_KEY,
} from "@/lib/tab-navigation";

export const BOTTOM_TAB_BAR_HEIGHT_PX = 52;
/** Space the glass bar covers at the bottom of the screen it sits over. */
export const GLASS_TAB_BAR_INSET = `calc(${BOTTOM_TAB_BAR_HEIGHT_PX}px + env(safe-area-inset-bottom, 0px))`;

// Fallback poll for the unread badge. Push, focus and visibilitychange cover
// the fast path; this only bounds how stale a visible badge can get.
export const UNREAD_BADGE_POLL_INTERVAL_MS = 60_000;

type BottomTabBarProps = {
  /** Home is the post feed (2026-11-23); "feed" is kept for the post screens, which light Home up. */
  activeRoute: "home" | "feed" | "conversations" | "connect" | "voice" | "mypage";
  dictionary: AppDictionary;
  locale: string;
  unreadConversationMessageCount?: number;
  /**
   * `glass`: the same bar, translucent, laid over full-bleed content (the
   * feed) instead of sitting below it. The host keeps `GLASS_TAB_BAR_INSET`
   * clear at the bottom of what shows through. Default: the solid bar.
   */
  variant?: "solid" | "glass";
};

type NativeBridgeWindow = Window & {
  ReactNativeWebView?: {
    postMessage?: (message: string) => void;
  };
};

/**
 * The feed tab tapped while the feed is already open (owner, 2026-12-01): the
 * feed refreshes and lands on its first post at once, with no long scroll
 * back up, like TikTok's and Instagram's home tab.
 */
export const FEED_TAB_RESELECT_EVENT = "mingle:feed-tab-reselect";

export function buildNativeAwareTabPath(
  pathname: string,
  searchParams: Pick<URLSearchParams, "getAll">,
  options?: {
    preserveConversation?: boolean;
    skipConversationRestore?: boolean;
    tabRoot?: boolean;
  },
): string {
  return buildNativeAwareTabPathInternal(pathname, searchParams, options);
}

function ProfileTabIcon({
  active,
  alt,
  imageUrl,
  activeColor,
  inactiveColor,
}: {
  active: boolean;
  alt: string;
  imageUrl?: string | null;
  activeColor: string;
  inactiveColor: string;
}) {
  if (imageUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={imageUrl}
        alt={alt}
        width={26}
        height={26}
        className="h-[26px] w-[26px] rounded-full object-cover"
        style={{
          outline: active ? `2px solid ${activeColor}` : "2px solid transparent",
          outlineOffset: "1px",
        }}
      />
    );
  }

  return (
    <UserCircle
      size={28}
      strokeWidth={active ? 2.3 : 1.9}
      color={active ? activeColor : inactiveColor}
      aria-hidden="true"
    />
  );
}

/** The badge count across tab switches (the bar mounts again with each tab). */
const lastUnreadBadge = { count: 0, loadedAt: 0 };
const UNREAD_BADGE_REUSE_MS = 30_000;

export default function BottomTabBar({
  activeRoute,
  dictionary,
  locale,
  unreadConversationMessageCount,
  variant = "solid",
}: BottomTabBarProps) {
  const glass = variant === "glass";
  // Over a post, amber and gray both vanish against some backgrounds. The
  // glass bar instead uses the one ink that reads on the post on screen (the
  // same tone as the feed header): the current tab is filled / heavier, the
  // others are outlines, and the tint behind them leans the opposite way.
  const glyphTone = useContext(FeedGlyphToneContext) ?? "dark";
  const glassInk = glyphTone === "dark" ? "#0f172a" : "#ffffff";
  const activeColor = glass ? glassInk : "#f59e0b";
  const inactiveColor = glass ? glassInk : "#9ca3af";
  const activeStroke = glass ? 2.6 : 2.3;
  const { data: session } = useSession();
  const sessionUserId = session?.user?.id ?? "";
  const postingFeedSupported = useIsPostingFeedSupported();
  // Hide the home tab for a client whose namespace serves neither the people
  // cards nor the posting feature (a pre-2.2.0 app). `null` means "not
  // resolved yet" — the first paint matches the server render, and the tab
  // collapses to the other three once a client is known to be unsupported.
  const showFeedTab = postingFeedSupported !== false;
  // Every tab is its own route, so the bar mounts again on each switch: it starts
  // from the last count instead of 0 (the badge blinked, owner 2026-12-07).
  const [loadedUnreadConversationMessageCount, setLoadedUnreadConversationMessageCount] = useState(() => lastUnreadBadge.count);
  const pathname = usePathname() || "";
  const router = useRouter();
  const searchParams = useSearchParams();
  const searchParamsKey = searchParams.toString();
  const isNativeTabRoot = searchParams.get(NATIVE_TAB_ROOT_QUERY_KEY) === "1";

  const conversationsPath = `/${locale}/conversations`;
  const mypagePath = `/${locale}/mypage`;
  const voicePath = `/${locale}/voice`;
  // Tabs (owner, 2026-11-24): voice rooms are home and come first, then the
  // feed, explore (people cards; also lit for the search behind them), chats, my.
  const feedPath = buildFeedHref(locale);
  const explorePath = buildExploreHref(locale);
  const conversationsHref = buildNativeAwareTabPath(conversationsPath, searchParams, {
    // Returning from another top-level tab is an intentional request for the
    // list. A live STT room must not be restored as a side effect of mounting
    // the list.
    skipConversationRestore: activeRoute !== "conversations",
    tabRoot: true,
  });
  const connectHref = buildNativeAwareTabPath(explorePath, searchParams, { tabRoot: true });
  const mypageHref = buildNativeAwareTabPath(mypagePath, searchParams, { tabRoot: true });
  const voiceHref = buildNativeAwareTabPath(voicePath, searchParams, { tabRoot: true });
  const feedTabHref = buildNativeAwareTabPath(feedPath, searchParams, { tabRoot: true });
  // A screen can highlight a tab without living under its route (the post
  // viewer opened from My page): tapping that tab must still go to it.
  const isOnTabRoute = (path: string) => pathname === path || pathname.startsWith(`${path}/`);
  // The tab lit is the one of the screen that drew this bar, never the URL too
  // (owner report, 2026-12-04): during a slow tab switch the URL was already the
  // chats tab while the voice rooms were still on screen, so two tabs were lit
  // and a tap on chats did nothing. Every screen passes its own activeRoute.
  const isFeedActive = activeRoute === "feed";
  const isConversationsActive = activeRoute === "conversations";
  // Home is the explore tab.
  const isConnectActive = activeRoute === "connect" || activeRoute === "home";
  const isVoiceActive = activeRoute === "voice";
  const isMypageActive = activeRoute === "mypage";
  // A tap is ignored only when that tab is both on screen and in the URL; any
  // mismatch navigates again, which also frees a switch that got stuck.
  const isShownTab = (active: boolean, path: string) => active && isOnTabRoute(path);
  const visibleUnreadConversationMessageCount = Math.max(
    0,
    Math.floor(unreadConversationMessageCount ?? loadedUnreadConversationMessageCount),
  );
  const unreadConversationMessageLabel = dictionary.conversations?.notificationsUnreadSectionLabel
    || "Unread messages";

  const badgeUserId = typeof session?.user?.id === "string" ? session.user.id.trim() : "";
  const badgeUserIdRef = useRef(badgeUserId);
  useEffect(() => {
    badgeUserIdRef.current = badgeUserId;
  }, [badgeUserId]);
  // The chats list passes its own count: what it shows is the newest answer, so
  // the other tabs start from it. Without this, reading the messages left the
  // last loaded count (2) for the next tab, until a reload 30 s later (owner,
  // 2026-12-08: "2" on the chats tab after switching, then gone).
  useEffect(() => {
    if (unreadConversationMessageCount === undefined) return;
    lastUnreadBadge.count = Math.max(0, Math.floor(unreadConversationMessageCount));
    lastUnreadBadge.loadedAt = Date.now();
  }, [unreadConversationMessageCount]);
  useEffect(() => {
    if (unreadConversationMessageCount !== undefined) return;

    let cancelled = false;
    const loadUnreadConversationMessageCount = async () => {
      try {
        const response = await fetch(buildClientApiPath("/conversations?view=native-list&recent=1"), {
          cache: "no-store",
          headers: buildConversationRequestIdentityHeaders({
            fallbackExternalUserId: getOrCreateTrackingUserId(),
            clientApiNamespace,
          }),
        });
        if (!response.ok) throw new Error("conversation_unread_count_load_failed");
        const payload = await response.json() as {
          conversations?: Array<{ unreadMessageCount?: unknown }>;
          partial?: unknown;
          unreadMessageCount?: unknown;
        };
        // The conversations tab opens on this same answer, not on an older one.
        if (badgeUserIdRef.current) {
          rememberConversationListFromBadge(
            { apiNamespace: clientApiNamespace, authenticatedUserId: badgeUserIdRef.current, externalUserId: "" },
            payload.conversations,
            payload.partial === true,
          );
        }
        // Counted over every room by the server; the rooms here are the latest ones.
        const nextCount = typeof payload.unreadMessageCount === "number"
          ? Math.max(0, Math.floor(payload.unreadMessageCount))
          : countChatListUnreadMessages(payload.conversations);
        lastUnreadBadge.count = nextCount;
        lastUnreadBadge.loadedAt = Date.now();
        if (!cancelled) setLoadedUnreadConversationMessageCount(nextCount);
      } catch {
        // Keep the last count; the next refresh tries again.
      }
    };

    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") {
        void loadUnreadConversationMessageCount();
      }
    };

    // The badge reloads the whole conversation list; on a cold start that
    // waits until the screen's own content is up (see after-startup).
    // A tab switch right after a load reuses it: the whole list is not asked again
    // on every tab tap (it went to the small database with each screen's own requests).
    const cancelStartupLoad = runAfterStartup(() => {
      if (Date.now() - lastUnreadBadge.loadedAt < UNREAD_BADGE_REUSE_MS) return;
      void loadUnreadConversationMessageCount();
    });
    // Each badge refresh reloads the whole conversation list, so poll slowly and
    // never while hidden; focus/visibilitychange still refresh immediately.
    const pollTimer = window.setInterval(refreshWhenVisible, UNREAD_BADGE_POLL_INTERVAL_MS);
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      cancelled = true;
      cancelStartupLoad();
      window.clearInterval(pollTimer);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [unreadConversationMessageCount]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const bridgeWindow = window as NativeBridgeWindow;
    if (typeof bridgeWindow.ReactNativeWebView?.postMessage !== "function") return;

    try {
      bridgeWindow.ReactNativeWebView.postMessage(JSON.stringify({
        type: "native_navigation_state",
        payload: {
          canGoBack: !isNativeTabRoot && window.history.length > 1,
          url: window.location.href,
        },
      }));
    } catch {
      // Leave native navigation unchanged when bridge serialization fails.
    }
  }, [isNativeTabRoot, pathname, searchParamsKey]);

  useEffect(() => {
    const inactiveTabHrefs = [
      // Only once the client is known to serve it; an unsupported app hides the tab.
      postingFeedSupported !== true || isFeedActive ? null : feedTabHref,
      isConversationsActive ? null : conversationsHref,
      isConnectActive ? null : connectHref,
      isVoiceActive ? null : voiceHref,
      isMypageActive ? null : mypageHref,
    ].filter((href): href is string => href !== null);

    if (!inactiveTabHrefs.every(isNativeTabRootHref)) {
      // Browser tabs render server-loaded data, so they keep fetching it on tap.
      if (isMypageActive) return;
      return runAfterStartup(() => {
        void router.prefetch(mypageHref);
      });
    }

    // Native tab roots carry no server-loaded data, so the whole screen can be
    // held in the router cache and a tap commits from memory. Without this
    // every tap waits on a server round-trip with the old tab still showing,
    // which reads as a dead tab bar when the first request after a long
    // background is slow or fails. The cache lifetime is
    // experimental.staleTimes.static in next.config.mjs.
    const prefetchInactiveTabs = () => {
      for (const href of inactiveTabHrefs) {
        void router.prefetch(href, { kind: PrefetchKind.FULL });
      }
    };
    // A prefetch of an entry that is still fresh sends nothing, so this only
    // reaches the network once the cached screens have expired.
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") prefetchInactiveTabs();
    };

    // On a cold start these server renders would share the server and the
    // network with the screen's own first request, so they wait until it is
    // up (see after-startup). Later mounts run them on the next tick.
    const cancelStartupPrefetch = runAfterStartup(prefetchInactiveTabs);
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      cancelStartupPrefetch();
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [
    connectHref,
    conversationsHref,
    feedTabHref,
    isConnectActive,
    isConversationsActive,
    isFeedActive,
    isMypageActive,
    isVoiceActive,
    mypageHref,
    voiceHref,
    postingFeedSupported,
    router,
  ]);

  // The voice tab's picture is there before the tab is opened for the first time.
  useEffect(() => runAfterStartup(preloadHashSeoulCard), []);

  useEffect(() => {
    if (isMypageActive || !sessionUserId) return;
    // Loads the persisted profile into memory ahead of the tap, so MyPage can
    // render it on its first frame instead of after its mount effect.
    readMyPageProfileCache(sessionUserId);
  }, [isMypageActive, sessionUserId]);

  return (
    <>
    {/* A call (or live speech recognition) running in a room that is not on screen: drawn over every tab. */}
    <LiveRoomBubble
      locale={locale}
      conversationListHref={buildNativeAwareTabPath(`/${locale}/conversations`, searchParams, { skipConversationRestore: true, tabRoot: true })}
    />
    <nav
      aria-label={dictionary.titles.my}
      className={
        glass
          ? `absolute inset-x-0 bottom-0 z-30 flex w-full items-stretch border-t backdrop-blur-xl backdrop-saturate-150 transition-colors duration-200 ${
              glyphTone === "dark"
                ? "border-white/30 bg-white/40"
                : "border-white/10 bg-black/30 [&_svg]:drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]"
            }`
          : "flex w-full shrink-0 items-stretch border-t border-gray-100 bg-white"
      }
      style={{
        height: `calc(${BOTTOM_TAB_BAR_HEIGHT_PX}px + env(safe-area-inset-bottom, 0px))`,
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
      }}
    >
      {/* Order (owner, 2026-11-25): feed, chats, explore (where the app lands), voice rooms, my. */}
      {showFeedTab ? (
        <button
          type="button"
          onClick={() => {
            if (isShownTab(isFeedActive, feedPath)) {
              window.dispatchEvent(new Event(FEED_TAB_RESELECT_EVENT));
              return;
            }
            markTopLevelTabSwitch();
            router.replace(feedTabHref);
          }}
          className="flex flex-1 items-center justify-center transition active:opacity-60"
          data-qa="tab-feed"
          aria-label={dictionary.titles.feed}
          aria-current={isFeedActive ? "page" : undefined}
        >
          <GalleryVerticalEnd
            size={26}
            fill={isFeedActive ? activeColor : "none"}
            stroke={isFeedActive ? activeColor : inactiveColor}
            strokeWidth={isFeedActive ? activeStroke - 0.4 : 1.9}
            aria-hidden="true"
          />
        </button>
      ) : null}
      <button
        type="button"
        onClick={() => {
          if (isShownTab(isConversationsActive, conversationsPath)) return;
          markTopLevelTabSwitch();
          router.replace(conversationsHref);
        }}
        className="flex flex-1 items-center justify-center transition active:opacity-60"
        aria-label={visibleUnreadConversationMessageCount > 0
          ? `${dictionary.titles.chats}, ${visibleUnreadConversationMessageCount} ${unreadConversationMessageLabel}`
          : dictionary.titles.chats}
        aria-current={isConversationsActive ? "page" : undefined}
      >
        <span className="relative inline-flex">
          <MessageCircle
            size={26}
            fill={isConversationsActive ? activeColor : "none"}
            stroke={isConversationsActive ? activeColor : inactiveColor}
            strokeWidth={1.9}
            aria-hidden="true"
          />
          {visibleUnreadConversationMessageCount > 0 ? (
            <span
              className="absolute -end-3 -top-2 inline-flex min-h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[9px] font-bold leading-none text-white ring-2 ring-white"
              aria-hidden="true"
            >
              {visibleUnreadConversationMessageCount > 99 ? "99+" : visibleUnreadConversationMessageCount}
            </span>
          ) : null}
        </span>
      </button>
      <button
        type="button"
        onClick={() => {
          if (isShownTab(isConnectActive, explorePath)) return;
          markTopLevelTabSwitch();
          router.replace(connectHref);
        }}
        className="flex flex-1 items-center justify-center transition active:opacity-60"
        aria-label={dictionary.titles.connect}
        aria-current={isConnectActive ? "page" : undefined}
      >
        {isConnectActive ? (
          // Selected: a filled disc with the needle cut out in the opposite ink, so it
          // stands out on the one-ink glass bar the way the filled Home and Chats icons do.
          <svg width={26} height={26} viewBox="0 0 24 24" aria-hidden="true" data-qa="tab-explore-active">
            <circle cx="12" cy="12" r="10" fill={activeColor} stroke={activeColor} strokeWidth={activeStroke - 0.6} />
            <path
              d="m16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z"
              fill={glass ? (glyphTone === "dark" ? "#ffffff" : "#0f172a") : "#ffffff"}
            />
          </svg>
        ) : (
          <Compass size={26} stroke={inactiveColor} strokeWidth={1.9} aria-hidden="true" />
        )}
      </button>
      <button
        type="button"
        data-qa="tab-voice"
        onClick={() => {
          if (isShownTab(isVoiceActive, voicePath)) return;
          markTopLevelTabSwitch();
          router.replace(voiceHref);
        }}
        className="flex flex-1 items-center justify-center transition active:opacity-60"
        aria-label={voiceRoomsCopy(locale).tabLabel}
        aria-current={isVoiceActive ? "page" : undefined}
      >
        {/* The microphone in two parts (owner, 2026-11-25): active, the head is
            filled and the cup under it only changes its line colour. Filling the
            whole icon also painted the gap between the two. */}
        <svg
          width={26}
          height={26}
          viewBox="0 0 24 24"
          fill="none"
          stroke={isVoiceActive ? activeColor : inactiveColor}
          strokeWidth={isVoiceActive ? activeStroke - 0.4 : 1.9}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          data-qa={isVoiceActive ? "tab-voice-active" : undefined}
        >
          <path d="M12 19v3" />
          <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
          <rect x="9" y="2" width="6" height="13" rx="3" fill={isVoiceActive ? activeColor : "none"} />
        </svg>
      </button>
      <button
        type="button"
        onClick={() => {
          if (isShownTab(isMypageActive, mypagePath)) return;
          markTopLevelTabSwitch();
          router.replace(mypageHref);
        }}
        className="flex flex-1 items-center justify-center transition active:opacity-60"
        {...{ [PHOTO_CHANGE_FREE_ATTRIBUTE]: "" }}
        aria-label={dictionary.titles.my}
        aria-current={isMypageActive ? "page" : undefined}
      >
        <ProfileTabIcon
          active={isMypageActive}
          activeColor={activeColor}
          inactiveColor={inactiveColor}
          alt={dictionary.profile.shareProfile}
          imageUrl={session?.user?.image}
        />
      </button>
    </nav>
    </>
  );
}
