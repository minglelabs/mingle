"use client";

import { useReaderNames } from "@/lib/reader-names";
import AppTopHeader from "@/components/app-top-header";
import NotificationPanel from "@/components/notification-panel";
import ComposeOverlay from "@/components/compose/compose-overlay";
import { BOTTOM_TAB_BAR_HEIGHT_PX, FEED_TAB_RESELECT_EVENT, GLASS_TAB_BAR_INSET } from "@/components/bottom-tab-bar";
import CommentSheet from "@/components/comments/comment-sheet";
import PublishStatusBanner from "@/components/compose/publish-status-banner";
import FeedPostCard from "@/components/feed/feed-post-card";
import { FeedPostPlaceholder } from "@/components/feed/feed-post-view";
import { createFeedCardMemory } from "@/components/feed/feed-card-memory";
import { feedWindow, feedWindowSlot } from "@/components/feed/feed-window";
import FeedToast from "@/components/feed/feed-toast";
import ImageZoomOverlay from "@/components/feed/image-zoom-overlay";
import SwipeHintOverlay, { markSwipeHintDone } from "@/components/feed/swipe-hint-overlay";
import { usePostViewTracker } from "@/components/feed/use-post-view-tracker";
import { useFeedExposureTracker } from "@/components/feed/use-feed-exposure-tracker";
import { cycleOfEntryKey } from "@/components/feed/feed-list";
import { feedEvents, feedPostContext, feedSurfaceForSource, trackFeedEvent } from "@/lib/feed-analytics";
import { markStartupContentReady } from "@/lib/after-startup";
import { useViewerExit } from "@/components/feed/viewer-exit";
import { useReducedMotion } from "@/components/feed/use-reduced-motion";
import { useFeedSource } from "@/components/feed/use-feed-source";
import type { LikeState } from "@/components/feed/use-feed-like";
import FeedLoginSheet from "@/components/feed/feed-login-sheet";
import InterestLanguagePrompt from "@/components/feed/interest-language-prompt";
import { composeLoginReturnHref, loginReturnHref } from "@/components/feed/login-redirect";
import {
  createDeepLinkCommentLatch,
  createFeedRestoreSession,
  feedSourceCacheKey,
  linkedPostIndex,
  planFeedStart,
  type FeedPostViewState,
} from "@/components/feed/feed-restore-state";
import PostActionSheet from "@/components/posts/post-action-sheet";
import { FeedGlyphToneContext } from "@/components/feed/feed-glyph-tone";
import { myPostsCopy } from "@/components/compose/my-posts-copy";
import { feedCopy } from "@/i18n/feed-copy";
import type { FeedSource } from "@/lib/feed-routes";
import { feedHref, notifiedPostHref, PROFILE_POST_OPEN_EVENT, userProfileHref } from "@/lib/feed-routes";
import { openProfileOverCurrentScreen } from "@/lib/native-profile-link-overlay";
import { useHistorySurface } from "@/lib/use-history-surface";
import { buildNativeAwareTabHref, buildNativeAwareTabPath } from "@/lib/tab-navigation";
import type { AppDictionary, AppLocale } from "@/i18n";
import { NATIVE_PUSH_TAP_EVENT, parseNativePushTapRequest } from "@/lib/native-push-tap";
import { postForegroundTone } from "@/lib/post-backgrounds";
import { useUnreadNotifications } from "@/components/notifications/use-unread-notifications";
import { ChevronLeft, Loader2, Menu, SquarePen } from "lucide-react";
import { useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";

type FeedShellProps = {
  locale: string;
  /** The list this shell renders. Defaults to the home feed. */
  source?: FeedSource;
  /** Viewer route: start on this post; back navigates with router.back(). */
  startPostId?: string | null;
  /** Viewer route uses history back instead of the compose/notification chrome. */
  isViewer?: boolean;
  /**
   * App copy: the notification panel (home feed) and the sign-in gate (both
   * modes) need it.
   */
  dictionary?: AppDictionary;
  /** Sign-in providers the server has configured (the gate shows only these). */
  appleOAuthEnabled?: boolean;
  googleOAuthEnabled?: boolean;
  /**
   * The glass tab bar, laid over the bottom of the cards. The shell renders it
   * so it can follow the ink tone of the post on screen.
   */
  tabBar?: ReactNode;
  /** Viewer of the viewer's own posts: accessible name of the My page menu button. */
  menuLabel?: string;
};

/** Stable default so the home feed does not get a fresh `source` every render. */
const HOME_SOURCE: FeedSource = { kind: "home" };

/** First-paint estimate only; replaced by the measured container height. */
const FALLBACK_CARD_HEIGHT = `calc(100dvh - ${BOTTOM_TAB_BAR_HEIGHT_PX}px - env(safe-area-inset-bottom, 0px))`;
const FALLBACK_VIEWER_CARD_HEIGHT = `100dvh`;

/**
 * Pull-to-refresh (home feed, first card). The feed slides down with the
 * finger to just under the header, which stays put, and the spinner turns in
 * the middle of the header row; once the feed is fully down it stops and the
 * refresh starts, without waiting for release.
 */
const PULL_REFRESH_TRIGGER_PX = 150;
/** The header row (below the status bar) the pull uncovers; the spinner sits in it. */
const PULL_REFRESH_ROW_PX = 56;

/** Bottom edge of the transparent `AppTopHeader` (its own height + top safe area). */
const HEADER_BOTTOM = "calc(56px + env(safe-area-inset-top, 44px))";

const FREE_VIEW_LIMIT = 10;
const FREE_VIEW_WINDOW_MS = 24 * 60 * 60 * 1000;
const FREE_VIEW_STORAGE_KEY = "mingle.feed.freeViews";

/** The free views counted so far today (the count starts over a day after the first). */
function readFreeViews(now = Date.now()): { since: number; seen: string[] } {
  let since = now;
  let seen: string[] = [];
  try {
    const raw = window.localStorage.getItem(FREE_VIEW_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    // The old format (a bare id list) has no start time; it starts over.
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const stored = parsed as { since?: unknown; ids?: unknown };
      if (typeof stored.since === "number" && now - stored.since < FREE_VIEW_WINDOW_MS && Array.isArray(stored.ids)) {
        since = stored.since;
        seen = stored.ids.filter((id): id is string => typeof id === "string");
      }
    }
  } catch {
    // Storage unavailable: fall back to an empty history.
  }
  return { since, seen };
}

/**
 * True when a signed-out viewer may see `postId` (already seen, or still under
 * the limit).
 */
function claimFreeView(postId: string): boolean {
  const { since, seen } = readFreeViews();
  if (seen.includes(postId)) return true;
  if (seen.length >= FREE_VIEW_LIMIT) return false;
  try {
    window.localStorage.setItem(FREE_VIEW_STORAGE_KEY, JSON.stringify({ since, ids: [...seen, postId] }));
  } catch {
    // Not persisted; the limit then only holds for this page.
  }
  return true;
}

/** The post behind the full-screen photos moves to the photo being looked at, so closing returns to it. */
function showPhotoInCarousel(src: string) {
  for (const image of document.querySelectorAll<HTMLImageElement>("[data-feed-carousel] [data-feed-image]")) {
    if (image.getAttribute("src") !== src) continue;
    const slide = image.parentElement;
    const scroller = image.closest<HTMLElement>("[data-feed-carousel]");
    if (slide && scroller) scroller.scrollTo({ left: slide.offsetLeft, behavior: "instant" });
  }
}

export default function FeedShell({ locale, source: sourceProp, startPostId = null, isViewer = false, dictionary, appleOAuthEnabled = false, googleOAuthEnabled = false, tabBar, menuLabel }: FeedShellProps) {
  const underTabBar = Boolean(tabBar);
  const copy = useMemo(() => feedCopy(locale), [locale]);
  const reducedMotion = useReducedMotion();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: session } = useSession();
  const viewerId = session?.user?.id ?? null;
  const viewerLanguage = locale;
  const photoReader = useMemo(() => (viewerId ? { userId: viewerId, locale } : null), [viewerId, locale]);

  // Identity follows the source's value, not its object reference.
  const sourceCacheKey = feedSourceCacheKey(sourceProp ?? HOME_SOURCE);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const source = useMemo(() => sourceProp ?? HOME_SOURCE, [sourceCacheKey]);

  // A link to one post, maybe to a comment on it (?postId=&commentId=): on the
  // home feed, and on the viewer of the post a notification is about.
  const opensLinkedPost = !isViewer || source.kind === "post";
  const deepLinkPostId = opensLinkedPost ? searchParams.get("postId") : null;
  const deepLinkCommentId = opensLinkedPost ? searchParams.get("commentId") : null;
  // The home feed is a tab root: every in-place URL change keeps the native
  // shell keys AND the tab-root marker, or iOS starts offering an edge-swipe
  // "back" into an older copy of the same feed.
  const homeFeedUrl = useCallback(
    (target?: { postId?: string | null; commentId?: string | null }) =>
      buildNativeAwareTabHref(feedHref(locale, target), searchParams, { tabRoot: true }),
    [locale, searchParams],
  );

  // ── Restore state: read synchronously before any card mounts ──
  // Cards read `restoreExpanded` only at mount, so the saved state must exist
  // on the first render that shows them. Writes stay disabled until the list
  // is on screen, so the empty first render cannot wipe the saved position.
  const restoreSession = useMemo(() => createFeedRestoreSession(source), [source]);
  const restoredPosts = useMemo(() => restoreSession.initial?.posts ?? {}, [restoreSession]);
  const expandState = useMemo(
    () => new Map<string, FeedPostViewState>(Object.entries(restoredPosts)),
    [restoredPosts],
  );
  // Only the cards near the screen are mounted (`feed-window.ts`); what the
  // others remember until they mount again (translate choice, photo on
  // screen, "read" analytics progress) is kept here.
  const [cardMemory] = useState(createFeedCardMemory);
  const startPlan = planFeedStart({
    deepLinkPostId,
    startPostId,
    saved: isViewer ? null : restoreSession.initial,
  });

  const {
    posts,
    entries,
    phase,
    loadingMore,
    loadMoreError,
    hasMore,
    deepLinkUnavailable,
    onVisibleIndexChange,
    loadMore,
    refresh,
    refreshFromTop,
    applyPatch,
    applyAuthorPatch,
    dropPost,
    dropAuthor,
    startIndex,
  } = useFeedSource({
    source,
    displayLanguage: viewerLanguage,
    deepLinkPostId,
    restorePostId: startPlan.restorePostId,
    startPostId,
  });

  // The first page (or its error) is on screen: background work held back for
  // the cold start (tab prefetches, unread badge, analytics) may start now.
  useEffect(() => {
    if (phase !== "loading") markStartupContentReady();
  }, [phase]);

  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null);
  const [swipeHintVisible, setSwipeHintVisible] = useState(true);
  const hasScrolledRef = useRef(false);
  // Only a real gesture (touch / wheel / pointer / key) may complete the swipe
  // hint; programmatic restore scrolls must not.
  const userGestureRef = useRef(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const activeIndexRef = useRef(0);
  const [restoreReady, setRestoreReady] = useState(false);
  const [measuredHeight, setMeasuredHeight] = useState<number | null>(null);

  // Sheets + zoom — while any is open the feed must not swipe.
  const [commentPostId, setCommentPostId] = useState<string | null>(null);
  const [actionPostId, setActionPostId] = useState<string | null>(null);
  const [zoomSrc, setZoomSrc] = useState<string | null>(null);
  const [zoomImages, setZoomImages] = useState<readonly string[] | undefined>(undefined);
  const [initialCommentId, setInitialCommentId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // The notifications keep a history entry, so that going back from the post or
  // the profile opened there comes back to them (owner, 2026-12-29).
  const notificationsSurface = useHistorySurface("feed", "notifications");
  const notificationsOpen = notificationsSurface.value !== null;
  const { open: openNotificationsSurface, close: closeNotifications } = notificationsSurface;
  const [composeOpen, setComposeOpen] = useState(false);

  // Signed out: the sign-in gate's return path while it is open.
  const [loginReturnTo, setLoginReturnTo] = useState<string | null>(null);
  // The gate opened because the free views ran out (it then says so).
  const [loginForLimit, setLoginForLimit] = useState(false);
  // Signed out with no free views left: the first post the viewer may not
  // see. The feed ends just before it.
  const [freeLockIndex, setFreeLockIndex] = useState<number | null>(null);

  // The next post viewer is this same component with another list: what was open goes.
  useEffect(() => {
    const leave = () => {
      setCommentPostId(null);
      setInitialCommentId(null);
      setActionPostId(null);
      setZoomSrc(null);
    };
    window.addEventListener(PROFILE_POST_OPEN_EVENT, leave);
    return () => window.removeEventListener(PROFILE_POST_OPEN_EVENT, leave);
  }, []);

  const anyOverlayOpen = Boolean(
    commentPostId || actionPostId || zoomSrc || notificationsOpen || composeOpen || loginReturnTo,
  );

  const notifications = useUnreadNotifications(viewerId);

  const setActive = useCallback((idx: number) => {
    activeIndexRef.current = idx;
    setActiveIndex(idx);
  }, []);

  const cardPixelHeight = useCallback((): number => {
    if (measuredHeight && measuredHeight > 0) return measuredHeight;
    return scrollEl?.firstElementChild?.getBoundingClientRect().height || 1;
  }, [measuredHeight, scrollEl]);

  // ── Card height = the real scroll container height ──
  useEffect(() => {
    if (!scrollEl) return;
    const measure = () => {
      if (scrollEl.clientHeight > 0) setMeasuredHeight(scrollEl.clientHeight);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(scrollEl);
    return () => observer.disconnect();
  }, [scrollEl]);

  // Keep the active card snapped when the container resizes (keyboard, rotation).
  // Only once the cards have the new height: moved before that, a card far down
  // the list snapped to the one after it.
  useLayoutEffect(() => {
    if (!scrollEl || !measuredHeight) return;
    const target = activeIndexRef.current * measuredHeight;
    if (Math.abs(scrollEl.scrollTop - target) > 1) scrollEl.scrollTop = target;
  }, [measuredHeight, scrollEl]);

  // A list being loaded starts over: its linked or remembered post is placed
  // first. Kept, the old position opened the new list as many cards down as the
  // reader had been, on a post nobody asked for (owner, 2026-12-28).
  useLayoutEffect(() => {
    if (phase !== "loading") return;
    setActive(0);
    setRestoreReady(false);
  }, [phase, setActive]);

  // ── Apply the start position once the list is on screen, then allow writes ──
  useEffect(() => {
    if (restoreReady || phase !== "ready" || posts.length === 0 || !scrollEl) return;
    // Deep link and restored post are placed first by the list (index 0); a
    // viewer opens at its selected post in grid order.
    const targetIndex = startPlan.kind === "viewer" ? startIndex : 0;
    const finish = () => {
      restoreSession.markReady();
      setRestoreReady(true);
    };
    if (targetIndex > 0) {
      if (!measuredHeight) return;
      const frame = requestAnimationFrame(() => {
        scrollEl.scrollTop = targetIndex * cardPixelHeight();
        setActive(targetIndex);
        finish();
      });
      return () => cancelAnimationFrame(frame);
    }
    finish();
    return undefined;
  }, [restoreReady, phase, posts.length, scrollEl, startPlan.kind, startIndex, restoreSession, measuredHeight, cardPixelHeight, setActive]);

  // ── Persist the active post + per-post expand state ──
  const persistRestore = useCallback(() => {
    if (posts.length === 0) return;
    const idx = Math.min(activeIndexRef.current, posts.length - 1);
    restoreSession.persist({
      activePostId: posts[idx]?.id ?? null,
      posts: Object.fromEntries(expandState),
    });
  }, [posts, restoreSession, expandState]);

  useEffect(() => {
    if (!restoreReady) return;
    persistRestore();
  }, [restoreReady, activeIndex, persistRestore]);

  // ── Deep-linked comment: open its sheet exactly once ──
  const commentLatch = useMemo(
    () => createDeepLinkCommentLatch(deepLinkPostId, deepLinkCommentId),
    [deepLinkPostId, deepLinkCommentId],
  );
  // Puts a linked post on screen, wherever the reader had scrolled to. False when the list does not have it.
  const showLinkedPost = useCallback(
    (postId: string): boolean => {
      const index = linkedPostIndex(posts, postId, activeIndexRef.current);
      if (index === -1) return false;
      setActive(index);
      onVisibleIndexChange(index);
      if (scrollEl) scrollEl.scrollTop = index * cardPixelHeight();
      return true;
    },
    [posts, setActive, onVisibleIndexChange, scrollEl, cardPixelHeight],
  );
  // The link the list was last asked for, and the comment link that already had its one reload.
  const listLinkRef = useRef(deepLinkPostId);
  const reloadedForRef = useRef<object | null>(null);
  useEffect(() => {
    if (listLinkRef.current !== deepLinkPostId) {
      // Another post was opened (a notification): the list is about to load with
      // it first. Whatever was open belongs to the post being left.
      listLinkRef.current = deepLinkPostId;
      setCommentPostId(null);
      setActionPostId(null);
      setZoomSrc(null);
      return;
    }
    // The sheet waits for its own post: over the old list it would open on whichever post was on screen.
    if (phase !== "ready" || !scrollEl) return;
    if (deepLinkUnavailable) reloadedForRef.current = commentLatch;
    const hit = commentLatch.take((id) => posts.some((p) => p.id === id));
    if (!hit) {
      // Linked again after a refresh dropped the post from the list: load it back, once.
      if (!commentLatch.consumed && reloadedForRef.current !== commentLatch) {
        reloadedForRef.current = commentLatch;
        refresh();
      }
      return;
    }
    showLinkedPost(hit.postId);
    setCommentPostId(hit.postId);
    setInitialCommentId(hit.commentId);
    // Drop `commentId` from the URL so a later re-render / return cannot reopen it.
    if (isViewer) {
      const url = new URL(window.location.href);
      url.searchParams.delete("commentId");
      window.history.replaceState(null, "", url);
      return;
    }
    router.replace(homeFeedUrl({ postId: hit.postId }), { scroll: false });
  }, [commentLatch, posts, phase, scrollEl, deepLinkPostId, deepLinkUnavailable, refresh, showLinkedPost, router, homeFeedUrl, isViewer]);

  // The same post linked again without a comment (a like): the address does not
  // change, so nothing above runs, and the reader may be on another post by now.
  const reopenLinkedPost = useCallback(() => {
    if (!deepLinkPostId || phase !== "ready") return;
    setCommentPostId(null);
    setActionPostId(null);
    setZoomSrc(null);
    if (!showLinkedPost(deepLinkPostId)) refresh();
  }, [deepLinkPostId, phase, showLinkedPost, refresh]);
  useEffect(() => {
    if (!deepLinkPostId || isViewer) return;
    const onPushTap = (event: Event) => {
      const request = parseNativePushTapRequest((event as CustomEvent<unknown>).detail);
      if (!request) return;
      const target = new URL(request.path, window.location.origin);
      if (target.pathname !== `/${locale}/feed` || target.searchParams.get("commentId")) return;
      if (target.searchParams.get("postId") === deepLinkPostId) {
        if (notificationsOpen) closeNotifications();
        reopenLinkedPost();
      }
    };
    window.addEventListener(NATIVE_PUSH_TAP_EVENT, onPushTap);
    return () => window.removeEventListener(NATIVE_PUSH_TAP_EVENT, onPushTap);
  }, [closeNotifications, deepLinkPostId, isViewer, locale, notificationsOpen, reopenLinkedPost]);

  // Notify the linked-post-gone / remembered-post-gone case.
  useEffect(() => {
    if (deepLinkUnavailable) setToast(copy.postUnavailable);
  }, [deepLinkUnavailable, copy]);

  const markUserGesture = useCallback(() => {
    userGestureRef.current = true;
  }, []);

  // Track the active card by scroll position (index === posts.length is the
  // load-more status card).
  const handleScroll = useCallback(() => {
    if (!hasScrolledRef.current && userGestureRef.current) {
      hasScrolledRef.current = true;
      markSwipeHintDone();
      setSwipeHintVisible(false);
    }
    if (!scrollEl) return;
    const idx = Math.max(0, Math.min(posts.length, Math.round(scrollEl.scrollTop / cardPixelHeight())));
    if (idx !== activeIndexRef.current) {
      setActive(idx);
      onVisibleIndexChange(idx);
    }
  }, [scrollEl, posts.length, cardPixelHeight, setActive, onVisibleIndexChange]);

  const activePost = posts[activeIndex] ?? null;

  // The active post drives the "seen" view tracker (paused while an overlay is open).
  const trackedPostId = anyOverlayOpen ? null : activePost?.id ?? null;
  const { markSeen } = usePostViewTracker({ activePostId: trackedPostId, isSignedIn: Boolean(viewerId) });

  // ── Analytics: impression / quick skip per appearance (same visit clock,
  // paused while an overlay is open or the app is in the background) ──
  const surface = feedSurfaceForSource(source);
  const activeEntry = entries[activeIndex] ?? null;
  const exposureKey = anyOverlayOpen ? null : activeEntry?.key ?? null;
  const entryIndexByKey = useMemo(() => new Map(entries.map((entry, idx) => [entry.key, idx])), [entries]);
  const analyticsFor = useCallback(
    (key: string) => {
      const idx = entryIndexByKey.get(key);
      const entry = idx === undefined ? null : entries[idx];
      if (!entry || idx === undefined) return null;
      return feedPostContext(entry.post, {
        surface,
        position: idx,
        cycle: cycleOfEntryKey(key),
        displayLanguage: viewerLanguage,
      });
    },
    [entries, entryIndexByKey, surface, viewerLanguage],
  );
  useFeedExposureTracker({ activeKey: exposureKey, surface, contextFor: analyticsFor });

  // Refresh unread dot on focus / visibility.
  useEffect(() => {
    const onFocus = () => notifications.refresh();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [notifications]);

  // ── Handlers ──
  // Signed-out like / comment / compose opens the app's own sign-in gate over
  // the feed (the conversation tab's screen, native Apple / Google in the app),
  // never the web-only Google route. A completed sign-in returns here.
  const goToLogin = useCallback(
    (postId?: string | null) => {
      // The viewer returns to itself (its own list and position); the home
      // feed returns pinned on the post the viewer was acting on.
      setLoginReturnTo(
        isViewer
          ? `${window.location.pathname}${window.location.search}`
          : loginReturnHref(locale, postId ?? activePost?.id ?? null),
      );
    },
    [isViewer, locale, activePost],
  );
  const goToLoginRef = useRef(goToLogin);
  goToLoginRef.current = goToLogin;
  const closeLogin = useCallback(() => {
    setLoginReturnTo(null);
    setLoginForLimit(false);
    // Land exactly on the active post, whatever the scroll did under the sheet.
    if (scrollEl) scrollEl.scrollTop = activeIndexRef.current * cardPixelHeight();
  }, [scrollEl, cardPixelHeight]);

  // Compose slides in over the feed (like the notification panel); signed-out
  // viewers sign in first and land on compose.
  const openCompose = useCallback(() => {
    if (viewerId) setComposeOpen(true);
    else setLoginReturnTo(composeLoginReturnHref(locale));
  }, [viewerId, locale]);
  const closeCompose = useCallback(() => setComposeOpen(false), []);

  // The bell slides the notification panel in over the feed (same panel and
  // motion as the conversation list), instead of navigating to a new route.
  const openNotifications = useCallback(() => openNotificationsSurface(), [openNotificationsSurface]);
  const { refresh: refreshUnread } = notifications;
  const notificationsWereOpenRef = useRef(notificationsOpen);
  useEffect(() => {
    if (notificationsWereOpenRef.current && !notificationsOpen) refreshUnread();
    notificationsWereOpenRef.current = notificationsOpen;
  }, [notificationsOpen, refreshUnread]);
  const openNotificationProfile = useCallback(
    (userId: string) => {
      openProfileOverCurrentScreen(userId, () => {
        router.push(buildNativeAwareTabPath(`/${locale}/users/${encodeURIComponent(userId)}`, searchParams));
      });
    },
    [router, locale, searchParams],
  );
  const openNotificationPost = useCallback(
    (postId: string, commentId: string | null) => router.push(notifiedPostHref(locale, postId, commentId)),
    [router, locale],
  );

  // ── Pull to refresh: drag down on the first card of the home feed ──
  const [pullProgress, setPullProgress] = useState(0); // 0..1 of the gap
  const [pullDragging, setPullDragging] = useState(false);
  const [pullRefreshing, setPullRefreshing] = useState(false);
  const pullBlockedRef = useRef(false);
  useEffect(() => {
    pullBlockedRef.current = isViewer || pullRefreshing || anyOverlayOpen;
  }, [isViewer, pullRefreshing, anyOverlayOpen]);

  const startPullRefresh = useCallback(() => {
    setPullRefreshing(true);
    // Keep the spinner up briefly even when the request is instant, so the
    // gap does not just flash open and shut.
    const minimumShown = new Promise<void>((resolve) => window.setTimeout(resolve, 500));
    // The post being left counts as seen before the new page is ranked; a slow
    // record must not hold the refresh up for long.
    const seenPostId = activePost?.id ?? null;
    const seenRecorded = seenPostId
      ? Promise.race([markSeen(seenPostId), new Promise<void>((resolve) => window.setTimeout(resolve, 1500))])
      : Promise.resolve();
    void Promise.all([seenRecorded.then(() => refreshFromTop(seenPostId)), minimumShown]).then(([ok]) => {
      setPullRefreshing(false);
      setPullProgress(0);
      if (!ok) {
        setToast(copy.feedLoadFailed);
        return;
      }
      if (scrollEl) scrollEl.scrollTop = 0;
      setActive(0);
    });
  }, [refreshFromTop, markSeen, activePost, scrollEl, setActive, copy]);

  // The feed tab tapped again: the same refresh as a pull, from wherever the
  // feed is. The spinner shows over the current post, then the new first post
  // replaces it in place (scrollTop jumps, it does not scroll up through the feed).
  useEffect(() => {
    const onReselect = () => {
      if (pullBlockedRef.current) return;
      startPullRefresh();
    };
    window.addEventListener(FEED_TAB_RESELECT_EVENT, onReselect);
    return () => window.removeEventListener(FEED_TAB_RESELECT_EVENT, onReselect);
  }, [startPullRefresh]);

  // Native listeners: touchmove must be non-passive so the pull can replace
  // the browser's own rubber-band (which would show the page behind the feed).
  useEffect(() => {
    if (!scrollEl) return;
    let startY: number | null = null;
    let startX = 0;

    const onStart = (event: TouchEvent) => {
      startY = null;
      if (pullBlockedRef.current || scrollEl.scrollTop > 0 || event.touches.length !== 1) return;
      // A drag that starts inside scrolled content (an expanded post) scrolls
      // that content back up; it is not a pull on the feed.
      for (let node = event.target as HTMLElement | null; node && node !== scrollEl; node = node.parentElement) {
        if (node.scrollTop > 0) return;
      }
      startY = event.touches[0].clientY;
      startX = event.touches[0].clientX;
    };
    const onMove = (event: TouchEvent) => {
      if (startY === null) return;
      const dy = event.touches[0].clientY - startY;
      // A sideways swipe moves between a post's photos; it is not a pull.
      if (Math.abs(event.touches[0].clientX - startX) > Math.abs(dy)) {
        startY = null;
        setPullDragging(false);
        setPullProgress(0);
        return;
      }
      if (dy <= 0 || scrollEl.scrollTop > 0) {
        // Upward: this is a normal swipe to the next post.
        if (dy < 0) startY = null;
        setPullDragging(false);
        setPullProgress(0);
        return;
      }
      if (event.cancelable) event.preventDefault();
      const progress = Math.min(1, dy / PULL_REFRESH_TRIGGER_PX);
      setPullDragging(true);
      setPullProgress(progress);
      if (progress >= 1) {
        // Fully open: stop following the finger and refresh now.
        startY = null;
        setPullDragging(false);
        startPullRefresh();
      }
    };
    const onEnd = () => {
      if (startY === null) return;
      startY = null;
      setPullDragging(false);
      setPullProgress(0);
    };

    scrollEl.addEventListener("touchstart", onStart, { passive: true });
    scrollEl.addEventListener("touchmove", onMove, { passive: false });
    scrollEl.addEventListener("touchend", onEnd);
    scrollEl.addEventListener("touchcancel", onEnd);
    return () => {
      scrollEl.removeEventListener("touchstart", onStart);
      scrollEl.removeEventListener("touchmove", onMove);
      scrollEl.removeEventListener("touchend", onEnd);
      scrollEl.removeEventListener("touchcancel", onEnd);
    };
  }, [scrollEl, startPullRefresh]);

  const pullShown = pullRefreshing ? 1 : pullProgress;
  // The feed slides down past the status bar plus the header row, so the
  // header (logo and buttons) stays where it is, now over the white gap.
  const pullTransition = pullDragging ? "none" : "transform 220ms ease, border-radius 220ms ease";
  const pullFeedStyle: CSSProperties | undefined = isViewer
    ? undefined
    : {
        transform:
          pullShown > 0
            ? `translateY(calc(${pullShown} * (env(safe-area-inset-top, 0px) + ${PULL_REFRESH_ROW_PX}px)))`
            : undefined,
        borderTopLeftRadius: pullShown * 22,
        borderTopRightRadius: pullShown * 22,
        transition: pullTransition,
      };

  const scrollToIndex = useCallback(
    (idx: number) => {
      if (!scrollEl) return;
      scrollEl.scrollTo({ top: idx * cardPixelHeight(), behavior: reducedMotion ? "auto" : "smooth" });
    },
    [scrollEl, cardPixelHeight, reducedMotion],
  );

  // The viewer is left by swiping past its first or last post, or from the left edge.
  // An app that was closed on a post opens there again, with nothing to go back to: then the feed.
  const leaveViewer = useCallback(() => {
    if (window.history.length > 1) router.back();
    else router.replace(homeFeedUrl(), { scroll: false });
  }, [router, homeFeedUrl]);

  useViewerExit({
    feed: scrollEl,
    enabled: isViewer && !anyOverlayOpen && phase === "ready",
    moreBelow: freeLockIndex !== null || hasMore || loadingMore || Boolean(loadMoreError),
    reducedMotion,
    onExit: leaveViewer,
  });

  // Signed-out viewers get FREE_VIEW_LIMIT distinct posts a day (remembered
  // across visits). Once they run out the feed ends before the next unseen
  // post, and pulling past the end opens the sign-in sheet (below).
  // Landing on a locked post anyway (a restored position) snaps back and opens
  // the sheet; that check waits until the swipe has settled, since the sheet
  // locks the feed's scrolling, which mid-swipe would freeze it between posts.
  const activePostId = activePost?.id ?? null;
  useEffect(() => {
    if (viewerId || !activePostId || !scrollEl) {
      setFreeLockIndex(null);
      return;
    }
    if (claimFreeView(activePostId)) {
      const { seen } = readFreeViews();
      const lock = seen.length < FREE_VIEW_LIMIT
        ? -1
        : posts.findIndex((post, idx) => idx > activeIndexRef.current && !seen.includes(post.id));
      setFreeLockIndex(lock === -1 ? null : lock);
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const settle = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const idx = activeIndexRef.current;
        if (posts[idx]?.id !== activePostId) return;
        scrollEl.scrollTop = Math.max(0, idx - 1) * cardPixelHeight();
        setLoginForLimit(true);
        goToLogin(activePostId);
      }, 150);
    };
    settle();
    scrollEl.addEventListener("scroll", settle, { passive: true });
    return () => {
      clearTimeout(timer);
      scrollEl.removeEventListener("scroll", settle);
    };
    // goToLogin / cardPixelHeight / posts identities change with the active
    // post; only a new post (or more loaded posts) should re-run the check.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewerId, activePostId, scrollEl, posts.length]);

  // At the locked end, an upward drag stretches the feed up to a fifth of a
  // card, springs back on release and then opens the sign-in sheet (a wheel
  // nudge on the desktop does the same).
  const lockedPostId = freeLockIndex === null ? null : posts[freeLockIndex]?.id ?? null;
  useEffect(() => {
    if (!scrollEl || !lockedPostId || anyOverlayOpen) return;
    const maxStretch = () => cardPixelHeight() * 0.2;
    const atEnd = () => scrollEl.scrollTop + scrollEl.clientHeight >= scrollEl.scrollHeight - 2;
    let startY: number | null = null;
    let stretch = 0;
    let openTimer: ReturnType<typeof setTimeout> | undefined;
    let wheelBusy = false;
    const setStretch = (px: number, animate: boolean) => {
      stretch = px;
      scrollEl.style.transition = animate ? "transform 340ms cubic-bezier(0.25, 1.3, 0.5, 1)" : "none";
      scrollEl.style.transform = px > 0 ? `translateY(${-px}px)` : "";
    };
    const springBack = () => {
      const open = stretch > maxStretch() * 0.3;
      setStretch(0, true);
      if (!open) return;
      openTimer = setTimeout(() => {
        setLoginForLimit(true);
        goToLoginRef.current(lockedPostId);
      }, 260);
    };
    const onStart = (event: TouchEvent) => {
      startY = event.touches.length === 1 && atEnd() ? event.touches[0].clientY : null;
    };
    const onMove = (event: TouchEvent) => {
      if (startY === null) return;
      const dy = startY - event.touches[0].clientY;
      if (dy <= 0) {
        if (stretch > 0) setStretch(0, false);
        return;
      }
      if (event.cancelable) event.preventDefault();
      // Resists more the further it goes, and stops at a fifth of a card.
      const max = maxStretch();
      setStretch(max * (1 - Math.exp(-dy / (max * 1.6))), false);
    };
    const onEnd = () => {
      if (startY === null) return;
      startY = null;
      if (stretch > 0) springBack();
    };
    const onWheel = (event: WheelEvent) => {
      if (event.deltaY <= 0 || !atEnd() || wheelBusy) return;
      wheelBusy = true;
      setStretch(maxStretch() * 0.6, true);
      openTimer = setTimeout(() => {
        springBack();
        wheelBusy = false;
      }, 200);
    };
    scrollEl.addEventListener("touchstart", onStart, { passive: true });
    scrollEl.addEventListener("touchmove", onMove, { passive: false });
    scrollEl.addEventListener("touchend", onEnd);
    scrollEl.addEventListener("touchcancel", onEnd);
    scrollEl.addEventListener("wheel", onWheel, { passive: true });
    return () => {
      clearTimeout(openTimer);
      setStretch(0, false);
      scrollEl.style.transition = "";
      scrollEl.removeEventListener("touchstart", onStart);
      scrollEl.removeEventListener("touchmove", onMove);
      scrollEl.removeEventListener("touchend", onEnd);
      scrollEl.removeEventListener("touchcancel", onEnd);
      scrollEl.removeEventListener("wheel", onWheel);
    };
  }, [scrollEl, lockedPostId, anyOverlayOpen, cardPixelHeight]);

  const handleExpandChange = useCallback(
    (postId: string, expanded: boolean, scrollTop: number) => {
      expandState.set(postId, { expanded, scrollTop });
      if (restoreReady) persistRestore();
    },
    [expandState, restoreReady, persistRestore],
  );

  const handleLikeChange = useCallback(
    (postId: string, state: LikeState) => {
      applyPatch(postId, { likedByMe: state.likedByMe, likeCount: state.likeCount });
    },
    [applyPatch],
  );

  // Every card by this author (all appearances) hides its follow button.
  const handleFollowed = useCallback(
    (authorId: string) => applyAuthorPatch(authorId, { followingAuthor: true }),
    [applyAuthorPatch],
  );

  const handleCommentCountChange = useCallback(
    (postId: string, commentCount: number) => applyPatch(postId, { commentCount }),
    [applyPatch],
  );

  const cardHeight = measuredHeight
    ? `${measuredHeight}px`
    : isViewer || underTabBar
      ? FALLBACK_VIEWER_CARD_HEIGHT
      : FALLBACK_CARD_HEIGHT;
  // Cards read this to keep their bottom row clear of the floating tab bar.
  // The viewer is full-screen: its cards only clear the home indicator.
  const bottomInsetStyle = {
    "--feed-bottom-inset": underTabBar ? GLASS_TAB_BAR_INSET : isViewer ? "env(safe-area-inset-bottom, 0px)" : "0px",
  } as CSSProperties;
  const commentPost = posts.find((p) => p.id === commentPostId) ?? null;
  const actionPost = posts.find((p) => p.id === actionPostId) ?? null;
  const glyphTone = activePost ? postForegroundTone(activePost.backgroundKey, Boolean(activePost.image)) : "light";

  // Background publish progress floats over the feed, below the transparent
  // header, in every state (loading / error / empty / list).
  const publishBanner = !isViewer ? (
    <div className="pointer-events-none absolute inset-x-0 z-[25]" style={{ top: HEADER_BOTTOM }}>
      <div className="pointer-events-auto">
        <PublishStatusBanner locale={locale} />
      </div>
    </div>
  ) : null;

  const header = !isViewer ? (
    <AppTopHeader
      variant="transparent"
      composeLabel={copy.compose}
      notificationsLabel={copy.notifications}
      unreadNotificationsLabel={copy.notificationsUnread}
      hasUnread={notifications.hasUnread}
      onCompose={openCompose}
      onNotifications={openNotifications}
      // Over the white gap a pull opens, the glyphs turn dark like the page.
      glyphTone={pullShown > 0 ? "dark" : glyphTone}
    />
  ) : null;

  // Compose is reachable from every mode: the empty state's button opens it in
  // the viewer too, which has no header and no notification panel.
  const composePanel = (
    <>
    {dictionary ? (
      <FeedLoginSheet
        returnTo={loginReturnTo}
        locale={locale}
        dictionary={dictionary}
        appleOAuthEnabled={appleOAuthEnabled}
        googleOAuthEnabled={googleOAuthEnabled}
        closeLabel={copy.closeImage}
        notice={loginForLimit ? copy.loginToContinue : null}
        onClose={closeLogin}
      />
    ) : null}
    <ComposeOverlay
      open={composeOpen}
      locale={locale}
      onClose={closeCompose}
      // Home: the feed is already behind and its PublishStatusBanner shows
      // progress. Viewer: no banner here, so keep the default (go to the feed).
      onPublished={isViewer ? undefined : closeCompose}
    />
    </>
  );

  // Keyed: the loading, the empty and the loaded feed hold it at different
  // places, and it must stay the same panel from one to the next.
  const notificationPanel = !isViewer && dictionary ? (
    <Fragment key="panels">
    {composePanel}
    <NotificationPanel
      open={notificationsOpen}
      enabled={Boolean(viewerId)}
      locale={locale as AppLocale}
      dictionary={dictionary}
      onClose={closeNotifications}
      onOpenProfile={openNotificationProfile}
      onOpenPost={openNotificationPost}
    />
    </Fragment>
  ) : composePanel;

  // ── Render states ──
  // Light chrome for the non-card states (loading / error / empty): dark glyphs.
  const lightHeader = !isViewer ? (
    <AppTopHeader
      variant="transparent"
      composeLabel={copy.compose}
      notificationsLabel={copy.notifications}
      unreadNotificationsLabel={copy.notificationsUnread}
      hasUnread={notifications.hasUnread}
      onCompose={openCompose}
      onNotifications={openNotifications}
      glyphTone="dark"
    />
  ) : null;

  const renderTabBar = (tone: "light" | "dark") =>
    tabBar ? <FeedGlyphToneContext.Provider value={tone}>{tabBar}</FeedGlyphToneContext.Provider> : null;

  // Opened for one post (from a notification, or from one of the viewer's own
  // lists): without it there is nothing to stay for.
  const opensOnePost = source.kind === "post" || source.kind === "mine";
  const leaveWhenNothingLeft = (isGone: (post: { id: string; author: { id: string } }) => boolean) => {
    if (opensOnePost && posts.every(isGone)) leaveViewer();
  };

  // The viewer keeps the bar of the screen it was opened from, laid over the
  // card: My page's own bar (compose, name, menu) for the viewer's own posts,
  // otherwise a back chevron and the author's name.
  const readerNameOf = useReaderNames(locale);
  const viewerAuthorId = source.kind === "author" ? source.authorId : null;
  const viewerIsOwnPosts = Boolean(viewerId) && viewerAuthorId === viewerId;
  const viewerTitle =
    source.kind === "author" || source.kind === "post"
      ? (posts[0] && !viewerIsOwnPosts ? readerNameOf(posts[0].author.id, posts[0].author.name) : posts[0]?.author.name) ?? (viewerIsOwnPosts ? session?.user?.name ?? "" : "")
      : source.kind === "search"
        ? source.query
        : source.kind === "mine"
          ? myPostsCopy(source.section, locale).title
          : "";
  const openMyPageMenu = useCallback(() => {
    const path = buildNativeAwareTabPath(`/${locale}/mypage`, searchParams, { tabRoot: true });
    router.push(`${path}${path.includes("?") ? "&" : "?"}menu=1`);
  }, [router, locale, searchParams]);
  const renderViewerHeader = (tone: "light" | "dark") => {
    if (!isViewer) return null;
    const ink = tone === "dark" ? "text-slate-950" : "text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.5)]";
    const button = `flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition ${
      tone === "dark" ? "active:bg-black/5" : "active:bg-white/10"
    }`;
    return (
      <header
        className={`absolute inset-x-0 top-0 z-20 flex items-center px-4 ${ink}`}
        style={{
          height: "calc(54px + env(safe-area-inset-top, 44px))",
          paddingTop: "env(safe-area-inset-top, 44px)",
        }}
      >
        {viewerIsOwnPosts ? (
          <button type="button" onClick={openCompose} className={button} aria-label={copy.compose}>
            <SquarePen size={22} strokeWidth={2} aria-hidden="true" />
          </button>
        ) : (
          <button type="button" onClick={leaveViewer} className={button} aria-label={copy.closeImage}>
            <ChevronLeft className="rtl:-scale-x-100" size={25} strokeWidth={2.1} aria-hidden="true" />
          </button>
        )}
        <h1 className="min-w-0 flex-1 truncate text-center text-[17px] font-bold">{viewerTitle}</h1>
        {viewerIsOwnPosts ? (
          <button type="button" onClick={openMyPageMenu} className={button} aria-label={menuLabel}>
            <Menu size={23} strokeWidth={2.2} aria-hidden="true" />
          </button>
        ) : (
          <div aria-hidden="true" className="h-10 w-10 shrink-0" />
        )}
      </header>
    );
  };
  const viewerBack = renderViewerHeader("dark");

  if (phase === "loading") {
    // A soft card-shaped skeleton instead of a black screen.
    return (
      <div
        className="relative flex h-full w-full flex-col bg-gradient-to-b from-slate-100 to-slate-200"
        role="status"
        aria-live="polite"
        aria-label={copy.loading}
      >
        {lightHeader}
        {viewerBack}
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-10 motion-safe:animate-pulse" aria-hidden="true">
          <div className="h-5 w-4/5 rounded-full bg-slate-300/70" />
          <div className="h-5 w-3/5 rounded-full bg-slate-300/70" />
          <div className="h-5 w-2/5 rounded-full bg-slate-300/70" />
        </div>
        <div
          className="flex items-end gap-3 px-4 motion-safe:animate-pulse"
          style={{ paddingBottom: underTabBar ? `calc(20px + ${GLASS_TAB_BAR_INSET})` : 20 }}
          aria-hidden="true"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="size-12 shrink-0 rounded-full bg-slate-300/70" />
            <div className="h-4 w-32 rounded-full bg-slate-300/70" />
          </div>
          <div className="flex flex-col items-center gap-6 pb-1">
            <div className="size-9 rounded-full bg-slate-300/70" />
            <div className="size-9 rounded-full bg-slate-300/70" />
            <div className="size-9 rounded-full bg-slate-300/70" />
          </div>
        </div>
        {publishBanner}
        {notificationPanel}
        {renderTabBar("dark")}
      </div>
    );
  }

  if (phase === "error") {
    return (
      <div className="relative flex h-full w-full flex-col items-center justify-center gap-4 bg-gradient-to-b from-slate-100 to-slate-200 px-8 text-center">
        {lightHeader}
        {viewerBack}
        <p className="text-sm text-slate-600">{copy.feedLoadFailed}</p>
        <button
          type="button"
          onClick={refresh}
          className="rounded-full bg-slate-900 px-5 py-2 text-sm font-semibold text-white transition active:scale-95"
        >
          {copy.retry}
        </button>
        {publishBanner}
        {notificationPanel}
        {renderTabBar("dark")}
      </div>
    );
  }

  if (posts.length === 0) {
    return (
      <div className="relative flex h-full w-full flex-col bg-gradient-to-b from-slate-100 to-slate-200">
        {lightHeader}
        {viewerBack}
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
          <p className="text-base font-semibold text-slate-800">{opensOnePost ? copy.postUnavailable : copy.emptyTitle}</p>
          {opensOnePost ? null : (
            <button
              type="button"
              onClick={openCompose}
              className="inline-flex min-h-12 items-center gap-2 rounded-full bg-primary px-6 text-[15px] font-bold text-primary-foreground shadow-[0_6px_16px_rgba(15,23,42,0.16)] transition active:scale-95"
            >
              <SquarePen size={18} strokeWidth={2.2} aria-hidden="true" />
              {copy.emptyAction}
            </button>
          )}
        </div>
        {publishBanner}
        {notificationPanel}
        {renderTabBar("dark")}
      </div>
    );
  }

  // Signed out with no free views left, the feed ends before the locked post.
  const shownEntries = freeLockIndex === null ? entries : entries.slice(0, freeLockIndex);
  const showStatusCard = freeLockIndex === null && (hasMore || loadingMore || loadMoreError);
  // Mount only the cards around the one on screen; the rest are same-height
  // placeholders. Until the start position is applied, the window sits on the
  // viewer's start post, so the jump there lands on a mounted card.
  const mountWindow = feedWindow(
    restoreReady || startPlan.kind !== "viewer" ? activeIndex : startIndex,
    shownEntries.length,
  );

  return (
    <div
      className={`relative flex h-full min-h-0 w-full flex-col overflow-hidden ${isViewer ? "bg-black" : "bg-white"}`}
      style={bottomInsetStyle}
    >
      {renderViewerHeader(glyphTone)}

      {!isViewer ? (
        <>
          {/* The row the pull opens above the feed, with its spinner. */}
          <div
            className="pointer-events-none absolute inset-x-0 flex items-center justify-center"
            style={{
              top: "env(safe-area-inset-top, 0px)",
              height: PULL_REFRESH_ROW_PX,
              opacity: pullShown > 0 ? 1 : 0,
            }}
            role={pullRefreshing ? "status" : undefined}
            aria-label={pullRefreshing ? copy.loading : undefined}
            aria-hidden={pullRefreshing ? undefined : true}
          >
            <Loader2
              size={22}
              strokeWidth={2.4}
              className={pullRefreshing ? "animate-spin text-slate-400" : "text-slate-300"}
              style={
                pullRefreshing
                  ? undefined
                  : {
                      opacity: pullProgress,
                      transform: `scale(${0.6 + pullProgress * 0.4}) rotate(${pullProgress * 300}deg)`,
                    }
              }
            />
          </div>
          <div className="absolute inset-x-0 top-0 z-20">
            {header}
          </div>
        </>
      ) : null}

      <div
        ref={setScrollEl}
        className="no-scrollbar min-h-0 flex-1 overflow-y-auto bg-black"
        onScroll={handleScroll}
        onTouchStart={markUserGesture}
        onWheel={markUserGesture}
        onPointerDown={markUserGesture}
        onKeyDown={markUserGesture}
        style={{
          scrollSnapType: "y mandatory",
          WebkitOverflowScrolling: "touch",
          overscrollBehavior: "contain",
          // Block vertical paging while a sheet / zoom is open.
          overflowY: anyOverlayOpen ? "hidden" : "auto",
          touchAction: anyOverlayOpen ? "none" : undefined,
          ...pullFeedStyle,
        }}
      >
        {shownEntries.map(({ key, post }, idx) => {
          const slot = feedWindowSlot(mountWindow, idx);
          if (!slot.mounted) {
            return <FeedPostPlaceholder key={key} cardHeight={cardHeight} backgroundKey={post.backgroundKey} />;
          }
          const saved = expandState.get(post.id) ?? restoredPosts[post.id];
          return (
            <FeedPostCard
              key={key}
              post={post}
              cardHeight={cardHeight}
              locale={locale}
              copy={copy}
              viewerId={viewerId}
              viewerLanguage={viewerLanguage}
              reducedMotion={reducedMotion}
              restoreExpanded={saved?.expanded ?? false}
              restoreScrollTop={saved?.scrollTop ?? 0}
              eagerImage={slot.eagerImage}
              decodeImage={slot.decodeImage}
              isActive={idx === activeIndex && !anyOverlayOpen}
              analytics={analyticsFor(key)}
              restoreMemory={cardMemory.post(post.id)}
              onMemoryChange={(patch) => cardMemory.rememberPost(post.id, patch)}
              restoreReadProgress={cardMemory.read(key)}
              onReadProgressChange={(progress) => cardMemory.rememberRead(key, progress)}
              onExpandStateChange={(exp, st) => handleExpandChange(post.id, exp, st)}
              onRequireLogin={goToLogin}
              onOpenComments={(id) => {
                setInitialCommentId(null);
                setCommentPostId(id);
              }}
              onOpenActions={(id) => setActionPostId(id)}
              onOpenAuthor={(authorId) => {
                // Profiles are for signed-in readers only (the profile API answers 401).
                if (!viewerId) {
                  goToLogin(post.id);
                  return;
                }
                const ctx = analyticsFor(key);
                if (ctx) trackFeedEvent(feedEvents.profileOpened(ctx));
                // The visit is recorded with this post as its source (staff-only post stats).
                router.push(userProfileHref(locale, authorId, { fromPostId: post.id }));
              }}
              onOpenImage={(src, images) => {
                setZoomImages(images);
                setZoomSrc(src);
              }}
              onLikeChange={handleLikeChange}
              onFollowed={handleFollowed}
              onToast={setToast}
              onGoPrevious={idx > 0 ? () => scrollToIndex(idx - 1) : undefined}
              onGoNext={idx < shownEntries.length - 1 ? () => scrollToIndex(idx + 1) : undefined}
            />
          );
        })}

        {/* Load-more status: a snap target of card height so it is visible and tappable. */}
        {showStatusCard ? (
          <div
            className="flex w-full shrink-0 snap-start snap-always flex-col items-center justify-center gap-4 px-8 text-center"
            style={{ height: cardHeight }}
            role="status"
            aria-live="polite"
          >
            {loadMoreError ? (
              <>
                <p className="text-sm text-white/80">{copy.loadMoreFailed}</p>
                <button
                  type="button"
                  onClick={loadMore}
                  className="min-h-11 rounded-full bg-white/15 px-5 py-2 text-sm font-semibold text-white backdrop-blur-sm transition active:scale-95"
                >
                  {copy.retry}
                </button>
              </>
            ) : (
              <p className="text-sm text-white/60">{copy.loadingMore}</p>
            )}
          </div>
        ) : null}
      </div>

      {publishBanner}

      {swipeHintVisible && !anyOverlayOpen ? (
        <SwipeHintOverlay
          hasNextPost={posts.length > 1}
          onDismiss={() => setSwipeHintVisible(false)}
          label={copy.swipeHint}
          closeLabel={copy.swipeHintClose}
        />
      ) : null}

      <FeedToast message={toast} onDismiss={() => setToast(null)} reducedMotion={reducedMotion} />
      {!isViewer ? <InterestLanguagePrompt viewerId={viewerId} locale={locale} paused={anyOverlayOpen} /> : null}

      {/* Stubs — bodies belong to other teams; we wire props + swipe blocking. */}
      <CommentSheet
        open={Boolean(commentPostId)}
        postId={commentPostId ?? ""}
        postAuthorId={commentPost?.author.id ?? ""}
        locale={locale}
        viewerId={viewerId}
        initialCommentId={initialCommentId}
        onClose={() => {
          setCommentPostId(null);
          setInitialCommentId(null);
        }}
        onCommentCountChange={(count) => {
          if (commentPostId) handleCommentCountChange(commentPostId, count);
        }}
        onRequireLogin={() => goToLogin(commentPostId)}
        onOpenAuthor={(authorId) => {
          // Profiles are for signed-in readers only (the profile API answers 401).
          if (!viewerId) {
            goToLogin(commentPostId);
            return;
          }
          // Over the comments, which are still open on the way back.
          openProfileOverCurrentScreen(authorId, () => router.push(userProfileHref(locale, authorId)));
        }}
      />

      {actionPost ? (
        <PostActionSheet
          open={Boolean(actionPostId)}
          post={{
            id: actionPost.id,
            author: actionPost.author,
            isMine: actionPost.isMine,
            visibility: actionPost.visibility,
            sourceText: actionPost.sourceText,
          }}
          locale={locale}
          viewerId={viewerId}
          onClose={() => setActionPostId(null)}
          onPostRemoved={(postId) => {
            dropPost(postId);
            setActionPostId(null);
            leaveWhenNothingLeft((post) => post.id === postId);
            // A link to the removed post must not bring it back on return.
            if (!isViewer && postId === deepLinkPostId) router.replace(homeFeedUrl(), { scroll: false });
          }}
          onAuthorBlocked={(authorId) => {
            dropAuthor(authorId);
            setActionPostId(null);
            leaveWhenNothingLeft((post) => post.author.id === authorId);
          }}
          onRequireLogin={() => goToLogin(actionPostId)}
          onPostEdited={(postId) => window.location.assign(feedHref(locale, { postId }))}
        />
      ) : null}

      {notificationPanel}
      {renderTabBar(glyphTone)}

      <ImageZoomOverlay
        open={Boolean(zoomSrc)}
        src={zoomSrc ?? ""}
        images={zoomImages}
        onImageShown={showPhotoInCarousel}
        translateFor={photoReader}
        alt=""
        closeLabel={copy.closeImage}
        reducedMotion={reducedMotion}
        onClose={() => setZoomSrc(null)}
      />
    </div>
  );
}
