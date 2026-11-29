"use client";

import type { FeedPostDto } from "@/lib/feed-post-dto";
import ProfileNationalityBadge from "@/components/profile-nationality-badge";
import { resolveNationalityCountry } from "@/lib/nationality";
import type { FeedCopy } from "@/i18n/feed-copy";
import AccountBadge from "@/components/posts/account-badge";
import { CompactLanguageLevels } from "@/components/profile-language-levels";
import { sanitizeInterestLanguages } from "@/lib/interest-languages";
import { resolveAccountBadge, withAccountBadgeLabel } from "@/lib/account-badge";
import { feedEvents, trackFeedEvent, type FeedPostContext } from "@/lib/feed-analytics";
import { moderationCopy } from "@/i18n/moderation-copy";
import {
  classifyHitZone,
  isDoubleTap,
  isTapGesture,
  shouldBlockBodyTouchMove,
  type TapRecord,
} from "@/lib/feed-gesture";
import { postForegroundTone } from "@/lib/post-backgrounds";
import {
  foregroundTokens,
  formatPostTime,
  imageAspectRatio,
  resolveCardTexts,
  shouldShowExpand,
} from "@/components/feed/feed-card-format";
import FeedPostView from "@/components/feed/feed-post-view";
import HeartBurst from "@/components/feed/heart-burst";
import PostLanguageChips, { ORIGINAL_CHIP } from "@/components/feed/post-language-chips";
import PostCategoryStrip from "@/components/feed/post-category-strip";
import PostCallInvite from "@/components/feed/post-call-invite";
import { buildLanguageChips } from "@/lib/language-chips";
import { useViewerLanguages } from "@/lib/use-viewer-languages";
import { resolveLanguageSearchCopy, resolveMoreLanguagesCopy } from "@/i18n/more-languages-copy";
import PostReadAloudButton from "@/components/feed/post-read-aloud-button";
import { stopReadAloud, usePostReadAloud } from "@/components/feed/post-read-aloud";
import { buildClientApiPath } from "@/lib/api-contract";
import { isScrolledToEnd, READ_DWELL_MS, readClockRunning, readVerdict } from "@/components/feed/feed-read";
import { readOnlyPostKind } from "@/components/feed/read-only-post";
import { useFeedFollow, type FollowError } from "@/components/feed/use-feed-follow";
import { useFeedLike, type LikeError, type LikeMethod, type LikeState } from "@/components/feed/use-feed-like";
import OperatorPostStatsRow from "@/components/feed/operator-post-stats-row";
import { useOperatorPostStats } from "@/components/feed/use-operator-post-stats";
import { shouldToastTranslateFailure, useFeedTranslate } from "@/components/feed/use-feed-translate";
import type { FeedPostMemory, FeedReadProgress, FeedTranslateChoice } from "@/components/feed/feed-card-memory";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Heart,
  MessageCircle,
  MoreHorizontal,
  Plus,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export type FeedPostCardProps = {
  post: FeedPostDto;
  cardHeight: string;
  locale: string;
  copy: FeedCopy;
  viewerId: string | null;
  viewerLanguage: string;
  reducedMotion: boolean;
  /** Read at mount only (initial expanded state for a restored card). */
  restoreExpanded?: boolean;
  restoreScrollTop?: number;
  /**
   * Load the image eagerly (the active card and the one after it). Every
   * other card loads lazily. Defaults to lazy.
   */
  eagerImage?: boolean;
  /**
   * This card is the active, fully-visible card with no overlay open. Drives
   * the "read" dwell clock only (the seen-view rule lives in the shell).
   */
  isActive?: boolean;
  /** Decode the photo now: this card is one swipe away from the screen. */
  decodeImage?: boolean;
  /** Content-free analytics context of this appearance; null = no events. */
  analytics?: FeedPostContext | null;
  /**
   * This post's earlier choices (translate, flag chip, photo on screen), kept
   * by the shell because cards far from the screen are unmounted. Read at
   * mount only.
   */
  restoreMemory?: FeedPostMemory | null;
  /** Keeps a changed choice for a remount (may be called after an unmount). */
  onMemoryChange?: (patch: FeedPostMemory) => void;
  /** This appearance's "read" analytics progress before an unmount. Read at mount only. */
  restoreReadProgress?: FeedReadProgress | null;
  /** Keeps the "read" progress when the card unmounts. */
  onReadProgressChange?: (progress: FeedReadProgress) => void;
  onExpandStateChange?: (expanded: boolean, scrollTop: number) => void;
  onRequireLogin: (postId: string) => void;
  onOpenComments: (postId: string) => void;
  onOpenActions: (postId: string) => void;
  onOpenAuthor: (authorId: string) => void;
  onOpenImage: (src: string) => void;
  onLikeChange: (postId: string, state: LikeState) => void;
  onFollowed: (authorId: string) => void;
  onToast: (message: string) => void;
  onGoNext?: () => void;
  onGoPrevious?: () => void;
};

/**
 * Enlarges a small control's hit area to >= 44px without changing its layout
 * (an invisible ::before box around the visible label/icon).
 */
const HIT_44 = "relative before:absolute before:left-1/2 before:top-1/2 before:h-11 before:min-w-11 before:w-[calc(100%+12px)] before:-translate-x-1/2 before:-translate-y-1/2 before:content-['']";

export default function FeedPostCard({
  post,
  cardHeight,
  locale,
  copy,
  viewerId,
  viewerLanguage,
  reducedMotion,
  restoreExpanded = false,
  restoreScrollTop = 0,
  eagerImage = false,
  decodeImage = false,
  isActive = false,
  analytics = null,
  restoreMemory = null,
  onMemoryChange,
  restoreReadProgress = null,
  onReadProgressChange,
  onExpandStateChange,
  onRequireLogin,
  onOpenComments,
  onOpenActions,
  onOpenAuthor,
  onOpenImage,
  onLikeChange,
  onFollowed,
  onToast,
  onGoNext,
  onGoPrevious,
}: FeedPostCardProps) {
  const isSignedIn = Boolean(viewerId);
  const hasImage = Boolean(post.image?.url);
  const displayName = post.author.name?.trim() || `@${post.author.handle}`;
  const authorBadge = resolveAccountBadge(post.author);
  // What screen readers hear for the author: the name plus the badge label.
  const authorLabel = withAccountBadgeLabel(displayName, authorBadge, locale);

  const tone = postForegroundTone(post.backgroundKey, hasImage);
  const fg = foregroundTokens(tone);

  // Author's own archived / trashed post: read-only (no like, no comments).
  const readOnlyKind = readOnlyPostKind(post);
  const readOnly = readOnlyKind !== null;

  const analyticsRef = useRef(analytics);
  useEffect(() => {
    analyticsRef.current = analytics;
  });
  const track = useCallback((build: (ctx: FeedPostContext) => Parameters<typeof trackFeedEvent>[0]) => {
    const ctx = analyticsRef.current;
    if (ctx) trackFeedEvent(build(ctx));
  }, []);

  const requireLogin = useCallback(() => onRequireLogin(post.id), [onRequireLogin, post.id]);

  // ── Kept across an unmount (the shell unmounts cards far from the screen) ──
  const [mountMemory] = useState(() => restoreMemory);
  const memoryChangeRef = useRef(onMemoryChange);
  useEffect(() => {
    memoryChangeRef.current = onMemoryChange;
  });
  const remember = useCallback((patch: FeedPostMemory) => memoryChangeRef.current?.(patch), []);
  const rememberTranslateChoice = useCallback(
    (choice: FeedTranslateChoice) => remember({ translation: choice }),
    [remember],
  );
  const rememberPhotoIndex = useCallback((photoIndex: number) => remember({ photoIndex }), [remember]);

  // ── Like ──
  const handleLikeError = useCallback(
    (error: LikeError) => {
      if (error.kind === "rate_limited") {
        onToast(copy.rateLimited.replace("{seconds}", String(Math.max(1, Math.ceil(error.retryAfterSeconds)))));
      } else if (error.kind === "account_restricted") {
        onToast(moderationCopy(locale).accountRestricted);
      } else {
        onToast(copy.likeFailed);
      }
    },
    [copy, locale, onToast],
  );
  const handleLikeChange = useCallback(
    (state: LikeState) => onLikeChange(post.id, state),
    [onLikeChange, post.id],
  );
  const handleLikeCommitted = useCallback(
    (liked: boolean, method: LikeMethod) =>
      track((ctx) => (liked ? feedEvents.postLiked(ctx, method) : feedEvents.postUnliked(ctx))),
    [track],
  );
  const { state: likeState, toggleLike, addLike, showBurst, clearBurst } = useFeedLike({
    postId: post.id,
    initial: { likedByMe: post.likedByMe, likeCount: post.likeCount },
    isSignedIn,
    onRequireLogin: requireLogin,
    onChange: handleLikeChange,
    onError: handleLikeError,
    onCommitted: handleLikeCommitted,
  });

  // ── Translation ──
  const translate = useFeedTranslate({
    post,
    viewerLanguage,
    isSignedIn,
    onRequireLogin: requireLogin,
    restoredChoice: mountMemory?.translation,
    onChoiceChange: rememberTranslateChoice,
  });
  // Toast only when a request the viewer made fails — never because the DTO
  // arrived with `failed`.
  const toastedFailuresRef = useRef(translate.requestFailureCount);
  useEffect(() => {
    if (shouldToastTranslateFailure(toastedFailuresRef.current, translate.requestFailureCount)) {
      onToast(copy.translateFailed);
    }
    toastedFailuresRef.current = translate.requestFailureCount;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [translate.requestFailureCount]);

  // One shown text drives the centre preview, the image snippet and the
  // expanded body, so all three switch language together.
  // Any other language the post is already translated into can be picked from
  // its flag; those texts are fetched once, on the first pick.
  const [pickedLanguage, setPickedLanguage] = useState<string | null>(mountMemory?.pickedLanguage ?? null);
  const [otherTranslations, setOtherTranslations] = useState<Record<string, string> | null>(
    mountMemory?.otherTranslations ?? null,
  );
  const [loadingLanguage, setLoadingLanguage] = useState<string | null>(null);
  const pickedText = pickedLanguage ? otherTranslations?.[pickedLanguage] ?? null : null;
  const pickLanguage = useCallback(
    (language: string | null) => {
      setPickedLanguage(language);
      remember({ pickedLanguage: language });
    },
    [remember],
  );

  const { displayText, previewText, previewTruncated } = useMemo(
    () =>
      pickedText
        ? resolveCardTexts(post.sourceText, pickedText, true)
        : resolveCardTexts(post.sourceText, translate.translatedText, translate.showingTranslation),
    [post.sourceText, pickedText, translate.translatedText, translate.showingTranslation],
  );

  // ── Follow ──
  const handleFollowError = useCallback(
    (error: FollowError) =>
      onToast(error === "account_restricted" ? moderationCopy(locale).accountRestricted : copy.followFailed),
    [copy, locale, onToast],
  );
  const { buttonState: followState, follow } = useFeedFollow({
    authorId: post.author.id,
    postId: post.id,
    followingAuthor: post.followingAuthor,
    isMine: post.isMine,
    isSignedIn,
    onRequireLogin: requireLogin,
    onFollowed,
    onError: handleFollowError,
  });

  // ── Image ──
  const [imageFailed, setImageFailed] = useState(false);
  const [imageAttempt, setImageAttempt] = useState(0);
  const [measuredImage, setMeasuredImage] = useState<{ width: number; height: number } | null>(null);
  const imageAspect = imageAspectRatio(post.image, measuredImage);
  const carouselImages = useMemo(
    () => (post.images && post.images.length > 1 ? post.images.map((image) => ({ url: image.url, aspect: imageAspectRatio(image) })) : undefined),
    [post.images],
  );
  const handleImageLoad = useCallback((e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      setMeasuredImage((prev) =>
        prev && prev.width === img.naturalWidth && prev.height === img.naturalHeight
          ? prev
          : { width: img.naturalWidth, height: img.naturalHeight },
      );
    }
  }, []);
  const handleImageError = useCallback(() => setImageFailed(true), []);
  const handleImageRetry = useCallback(() => {
    setImageFailed(false);
    setImageAttempt((n) => n + 1);
  }, []);

  // ── Expand / collapse ──
  // `restoreExpanded` is read once, at mount.
  const [expanded, setExpanded] = useState(restoreExpanded);
  const bodyScrollRef = useRef<HTMLDivElement>(null);
  const previewClampRef = useRef<HTMLParagraphElement>(null);
  const [bodyNeedsScroll, setBodyNeedsScroll] = useState(false);
  const [clampOverflows, setClampOverflows] = useState(false);

  // Re-measure whenever the shown text changes (translate ↔ original) or the
  // box resizes, so a longer translation never leaves the body unscrollable.
  useEffect(() => {
    if (!expanded) return;
    const el = bodyScrollRef.current;
    if (!el) return;
    // A text post's body carries generous padding above and below; an overflow no bigger
    // than part of that padding hides no text, so it does not make the post a scroller
    // (QA 2026-11-29: a fully visible post moved 30 px and then trapped every swipe).
    const slack = hasImage ? 2 : 48;
    const measure = () => setBodyNeedsScroll(el.scrollHeight > el.clientHeight + slack);
    const raf = requestAnimationFrame(measure);
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
    };
  }, [expanded, displayText, hasImage]);

  // Image posts: "See more" only when the 3-line snippet really overflows.
  useEffect(() => {
    if (!hasImage || expanded) return;
    const el = previewClampRef.current;
    if (!el) {
      setClampOverflows(false);
      return;
    }
    const measure = () => setClampOverflows(el.scrollHeight > el.clientHeight + 1);
    const raf = requestAnimationFrame(measure);
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
    };
  }, [hasImage, expanded, displayText]);

  useEffect(() => {
    if (restoreExpanded && restoreScrollTop > 0 && bodyScrollRef.current) {
      bodyScrollRef.current.scrollTop = restoreScrollTop;
    }
  }, [restoreExpanded, restoreScrollTop]);

  const showExpand = shouldShowExpand({
    hasImage,
    expanded,
    previewTruncated,
    clampOverflows,
  });

  const handleExpand = useCallback(() => {
    setExpanded(true);
    onExpandStateChange?.(true, 0);
    track((ctx) => feedEvents.postExpanded(ctx));
  }, [onExpandStateChange, track]);

  // ── "Read the body" (analytics): scrolled to the end, or a short body
  // expanded on the active foreground card for >= 3 s. Once per appearance,
  // also across a remount (the progress so far is kept by the shell).
  const readReportedRef = useRef(restoreReadProgress?.readReported ?? false);
  const reportRead = useCallback(
    (trigger: "scrolled_to_end" | "dwell") => {
      if (readReportedRef.current) return;
      readReportedRef.current = true;
      track((ctx) => feedEvents.postRead(ctx, trigger));
    },
    [track],
  );
  const [pageHidden, setPageHidden] = useState(false);
  useEffect(() => {
    if (typeof document === "undefined") return;
    const onVisibility = () => setPageHidden(document.hidden);
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);
  const readDwellRef = useRef(restoreReadProgress?.readDwellMs ?? 0);
  const readClock = readClockRunning({ expanded, bodyNeedsScroll, active: isActive, hidden: pageHidden });
  useEffect(() => {
    if (!expanded) readDwellRef.current = 0;
    if (!readClock || readReportedRef.current) return;
    const startedAt = Date.now();
    const remaining = Math.max(0, READ_DWELL_MS - readDwellRef.current);
    const timer = setTimeout(() => {
      readDwellRef.current = READ_DWELL_MS;
      reportRead("dwell");
    }, remaining);
    return () => {
      clearTimeout(timer);
      readDwellRef.current = Math.min(READ_DWELL_MS, readDwellRef.current + (Date.now() - startedAt));
    };
  }, [readClock, expanded, reportRead]);
  // Hand the progress to the shell on unmount. Declared after the clock above,
  // whose cleanup folds the running interval in first.
  const readProgressChangeRef = useRef(onReadProgressChange);
  useEffect(() => {
    readProgressChangeRef.current = onReadProgressChange;
  });
  useEffect(
    () => () => {
      readProgressChangeRef.current?.({ readReported: readReportedRef.current, readDwellMs: readDwellRef.current });
    },
    [],
  );

  const handleCollapse = useCallback(() => {
    setExpanded(false);
    setBodyNeedsScroll(false);
    onExpandStateChange?.(false, 0);
  }, [onExpandStateChange]);

  // ── Gesture routing ──
  // A drag that starts in the expanded body scrolls the body only. At the
  // body's top/bottom edge, the browser would chain the scroll into the feed
  // and page to the next post; React's touch listeners are passive, so the
  // guard is a native non-passive listener on the body scroller itself
  // (`overscroll-behavior: contain` stays as the first line of defence).
  // A body that fits has nothing to scroll: the guard would trap the person on the
  // post, so a swipe on it pages the feed as on any card (QA 2026-11-29).
  useEffect(() => {
    if (!expanded || !bodyNeedsScroll) return;
    const el = bodyScrollRef.current;
    if (!el) return;
    let lastY: number | null = null;
    const onStart = (e: TouchEvent) => {
      lastY = e.touches[0]?.clientY ?? null;
    };
    const onMove = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (!touch) return;
      const prevY = lastY ?? touch.clientY;
      lastY = touch.clientY;
      if (shouldBlockBodyTouchMove(prevY, touch.clientY, el) && e.cancelable) {
        e.preventDefault();
      }
    };
    const onEnd = () => {
      lastY = null;
    };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd, { passive: true });
    el.addEventListener("touchcancel", onEnd, { passive: true });
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  }, [expanded, bodyNeedsScroll, displayText]);

  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
  }, []);

  const handlePointerUpCleanup = useCallback(() => {
    pointerStartRef.current = null;
  }, []);

  // ── Tap routing: single tap = image zoom, double tap = like ──
  const lastTapRef = useRef<TapRecord | null>(null);
  const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleContentTap = useCallback(
    (e: React.PointerEvent) => {
      const start = pointerStartRef.current;
      if (!start) return;
      if (!isTapGesture(start.x, start.y, e.clientX, e.clientY)) return;

      const zone = classifyHitZone(e.target as Element);
      if (zone === "action") return;

      const targetEl = e.target as Element;
      const onImage = Boolean(targetEl.closest("[data-feed-image]"));

      const now = Date.now();
      const current: TapRecord = { time: now, x: e.clientX, y: e.clientY };

      if (isDoubleTap(lastTapRef.current, current)) {
        if (singleTapTimerRef.current) {
          clearTimeout(singleTapTimerRef.current);
          singleTapTimerRef.current = null;
        }
        lastTapRef.current = null;
        if (!readOnly) addLike();
        return;
      }

      lastTapRef.current = current;
      if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
      singleTapTimerRef.current = setTimeout(() => {
        lastTapRef.current = null;
        singleTapTimerRef.current = null;
        // Confirmed single tap: open image zoom if the tap landed on the image.
        // The photo under the finger: in a carousel, the one being shown.
        const tapped = targetEl.closest("[data-feed-image]")?.getAttribute("src") ?? post.image?.url;
        if (onImage && !imageFailed && tapped) {
          onOpenImage(tapped);
        }
      }, 320);
    },
    [addLike, readOnly, imageFailed, onOpenImage, post.image],
  );

  useEffect(() => {
    return () => {
      if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
    };
  }, []);

  const handleTranslateToggle = useCallback(() => {
    if (isSignedIn && translate.mode !== "loading" && translate.mode !== "hidden") {
      const to = translate.mode === "showOriginal" ? "original" : "translated";
      track((ctx) => feedEvents.translationToggled(ctx, to));
    }
    translate.toggle();
  }, [isSignedIn, translate, track]);

  // ── Language chips (owner, 2026-11-25; see @/lib/language-chips): the
  // original, the viewer's own language, their 관심 언어 and English up front;
  // every other language behind "more languages" ──
  const viewerChipLanguage =
    translate.mode !== "hidden" ? (post.displayLanguage && post.displayLanguage.trim()) || viewerLanguage : null;
  const viewerLanguages = useViewerLanguages(viewerId);
  const { main: chipLanguages, more: moreChipLanguages } = useMemo(() => buildLanguageChips({
    sourceLanguage: post.sourceLanguage,
    // A mixed body has a real translation into its own language: keep that chip.
    sourceLanguagesMixed: post.sourceLanguagesMixed,
    comfortableLanguages: [viewerChipLanguage, ...viewerLanguages.comfortable],
    interestLanguages: viewerLanguages.interest,
    translatedLanguages: post.translationLanguages,
  }), [viewerChipLanguage, viewerLanguages, post.translationLanguages, post.sourceLanguage, post.sourceLanguagesMixed]);
  // What can be shown at once; any other flag is faded and translated on its tap.
  const readyChipLanguages = useMemo(() => [
    ...(post.translationLanguages ?? []),
    ...Object.keys(otherTranslations ?? {}),
    ...(viewerChipLanguage && translate.translatedText ? [viewerChipLanguage] : []),
  ], [otherTranslations, post.translationLanguages, translate.translatedText, viewerChipLanguage]);
  const selectedChip = pickedText
    ? (pickedLanguage as string)
    : viewerChipLanguage && translate.showingTranslation
      ? viewerChipLanguage
      : ORIGINAL_CHIP;

  const handleSelectLanguage = useCallback(
    (chip: string) => {
      if (chip === ORIGINAL_CHIP || chip === viewerChipLanguage) {
        pickLanguage(null);
        // The viewer-language chip keeps the existing flow (it may request a
        // translation that does not exist yet); the others only read.
        if ((chip === ORIGINAL_CHIP) === translate.showingTranslation) handleTranslateToggle();
        return;
      }
      if (otherTranslations?.[chip]) {
        pickLanguage(chip);
        return;
      }
      if (loadingLanguage) return;
      setLoadingLanguage(chip);
      void (async () => {
        try {
          const url = buildClientApiPath(`/posts/${encodeURIComponent(post.id)}/translate`);
          // What is already translated is read once (no model call)...
          let texts = otherTranslations;
          if (!texts) {
            const res = await fetch(url, { cache: "no-store" });
            if (!res.ok) throw new Error("translations_unavailable");
            const body = (await res.json()) as { translations?: Array<{ language: string; text: string }> };
            texts = Object.fromEntries((body.translations ?? []).map((row) => [row.language, row.text]));
          }
          // ...and a language nobody asked for yet is translated now, on this tap.
          if (!texts[chip]) {
            if (!isSignedIn) {
              requireLogin();
              return;
            }
            const res = await fetch(url, {
              method: "POST",
              cache: "no-store",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ language: chip }),
            });
            const made = res.ok ? ((await res.json().catch(() => null)) as { text?: string | null; status?: string } | null) : null;
            if (made?.status === "ready" && typeof made.text === "string" && made.text) texts = { ...texts, [chip]: made.text };
          }
          setOtherTranslations(texts);
          remember({ otherTranslations: texts });
          if (texts[chip]) pickLanguage(chip);
          else onToast(copy.translateFailed);
        } catch {
          onToast(copy.translateFailed);
        } finally {
          setLoadingLanguage(null);
        }
      })();
    },
    [viewerChipLanguage, translate.showingTranslation, handleTranslateToggle, otherTranslations, loadingLanguage, post.id, onToast, copy, pickLanguage, remember, isSignedIn, requireLogin],
  );
  const showLanguageChips = post.sourceText.trim().length > 0 && chipLanguages.length > 0;

  // ── Read aloud: the text on screen, in the language its flag shows ──
  const { status: readAloudStatus, playingLanguage, toggle: toggleReadAloud } = usePostReadAloud(post.id, isActive);
  const readAloudLanguage = selectedChip === ORIGINAL_CHIP ? post.sourceLanguage : selectedChip;
  const canReadAloud =
    post.sourceText.trim().length > 0 &&
    Boolean(readAloudLanguage) &&
    !loadingLanguage &&
    translate.mode !== "loading";
  const handleReadAloud = useCallback(() => {
    if (!readAloudLanguage) return;
    void toggleReadAloud(displayText, readAloudLanguage).then((ok) => {
      if (!ok) onToast(copy.readAloudFailed);
    });
  }, [toggleReadAloud, displayText, readAloudLanguage, onToast, copy.readAloudFailed]);
  // Another flag picked while a clip plays: stop it rather than read the old text.
  useEffect(() => {
    if (playingLanguage && playingLanguage !== readAloudLanguage) stopReadAloud();
  }, [playingLanguage, readAloudLanguage]);

  const ariaLabel = `${authorLabel}: ${previewText}`;

  const iconStyle = fg.iconFilter ? { filter: fg.iconFilter } : undefined;

  // Feed-sized account badge: the shared chip is tuned for dense lists.
  const feedBadgeClass = "!px-2 !py-1 !text-[13px] [&>svg]:!h-3.5 [&>svg]:!w-3.5";

  // Staff only: the server answers only staff/admin viewers (or the operator
  // account itself), and only for operator posts. Everyone else gets null.
  const operatorStats = useOperatorPostStats(post.id, viewerId);

  // A voice talk post: its invitation (the call button) above the author row.
  const callInvite = post.category === "call" && post.expiresAt ? (
    <PostCallInvite
      postId={post.id}
      locale={locale}
      title={post.callTitle}
      author={post.author}
      ownPost={Boolean(viewerId) && post.author.id === viewerId}
    />
  ) : null;

  const authorSlot = (
    <>
    {callInvite}
    <div className="relative mb-3 flex items-center gap-3">
      <button
        type="button"
        data-feed-action
        onClick={() => onOpenAuthor(post.author.id)}
        className="flex min-w-0 items-center gap-3 rounded-full transition active:opacity-70"
        aria-label={authorLabel}
      >
        {/* The author's languages as flags at the bottom-left, as on profiles. */}
        <span className="relative shrink-0">
          {post.author.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={post.author.imageUrl}
              alt=""
              className="h-12 w-12 shrink-0 rounded-full object-cover"
              draggable={false}
              loading={eagerImage ? "eager" : "lazy"}
              decoding="async"
            />
          ) : (
            <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-lg font-bold ${fg.chipClass}`}>
              {displayName.charAt(0).toUpperCase()}
            </span>
          )}
          <ProfileNationalityBadge
            country={resolveNationalityCountry(post.author.nationality, post.author.languages?.primary)}
            size={48}
            badgeSize={20}
          />
        </span>
        <span className="flex min-w-0 flex-col items-start gap-1">
          <span className="flex min-w-0 items-center gap-2">
            <span className={`max-w-[10rem] truncate text-[17px] font-bold ${fg.textClass}`}>
              {displayName}
            </span>
            {/* The official chip is plain content of the profile button (a tap on
                it opens the profile, as before). */}
            {authorBadge === "official" ? (
              <AccountBadge kind={authorBadge} locale={locale} tone={tone} className={feedBadgeClass} />
            ) : null}
          </span>
          {post.author.languages ? (
            <CompactLanguageLevels
              primaryLanguages={post.author.languages.primary}
              interestLanguages={sanitizeInterestLanguages(post.author.languages.interest)}
              locale={locale}
              textClass={fg.textClass}
              mutedClass={fg.mutedTextClass}
            />
          ) : null}
        </span>
      </button>

      <time className={`shrink-0 text-sm font-medium ${fg.mutedTextClass}`} dateTime={post.publishedAt}>
        {formatPostTime(post.publishedAt, locale)}
      </time>

      {/* Follow: a "+" badge on the avatar's lower-right corner. It is a
          sibling of the profile button (never nested), positioned over it. */}
      {followState === "idle" || followState === "pending" ? (
        <button
          type="button"
          data-feed-action
          onClick={follow}
          disabled={followState === "pending"}
          className={`${HIT_44} !absolute left-[30px] top-[28px] flex h-6 w-6 items-center justify-center rounded-full bg-white text-slate-900 shadow-md ring-2 ring-black/10 transition active:scale-90 disabled:opacity-60`}
          aria-label={copy.follow}
        >
          <Plus size={16} strokeWidth={3} aria-hidden="true" />
        </button>
      ) : null}
      {followState === "success" ? (
        <span
          className="absolute left-[30px] top-[28px] flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white shadow-md ring-2 ring-white"
          role="status"
          aria-label={copy.followed}
        >
          <Check size={14} strokeWidth={3} aria-hidden="true" />
        </span>
      ) : null}
    </div>
    </>
  );

  // Text post: "See more" sits right under the centre preview (a large,
  // easy target) and the body opens there. Image posts keep it in the row
  // under the snippet.
  const centerExpandSlot =
    showExpand && !hasImage ? (
      <button
        type="button"
        data-feed-action
        onClick={handleExpand}
        className={`min-h-11 rounded-full px-5 text-base font-semibold underline underline-offset-4 transition active:scale-95 ${fg.textClass}`}
      >
        {copy.expand}
      </button>
    ) : null;

  const centerCollapseSlot =
    expanded && !hasImage ? (
      <button
        type="button"
        data-feed-action
        onClick={handleCollapse}
        className={`flex min-h-11 items-center gap-1 rounded-full px-5 text-base font-semibold underline underline-offset-4 transition active:scale-95 ${fg.textClass}`}
      >
        <ChevronDown size={16} strokeWidth={2.5} className="rotate-180" aria-hidden="true" />
        <span>{copy.collapse}</span>
      </button>
    ) : null;

  const showRowExpand = showExpand && hasImage;
  const showRowCollapse = expanded && hasImage;
  // Pinned to the end of the snippet's last line so it never pushes the
  // language chips; the backdrop hides the clamped text underneath.
  const snippetToggleSlot =
    showRowExpand || showRowCollapse ? (
      <button
        type="button"
        data-feed-action
        onClick={showRowExpand ? handleExpand : handleCollapse}
        className={`flex items-center gap-1 rounded-full bg-black/45 px-2 text-sm font-semibold leading-relaxed backdrop-blur-sm transition active:scale-95 ${fg.textClass}`}
      >
        {showRowCollapse ? <ChevronDown size={12} strokeWidth={2.5} className="rotate-180" aria-hidden="true" /> : null}
        <span>{showRowExpand ? copy.expand : copy.collapse}</span>
      </button>
    ) : null;
  const controlSlot =
    showLanguageChips || canReadAloud ? (
      <div className="mt-1 flex items-center gap-1.5">
        {showLanguageChips ? (
          <PostLanguageChips
            sourceLanguage={post.sourceLanguage}
            languages={chipLanguages}
            selected={selectedChip}
            loadingLanguage={
              loadingLanguage ?? (translate.mode === "loading" ? viewerChipLanguage : null)
            }
            locale={locale}
            originalLabel={copy.translateHide}
            onSelect={handleSelectLanguage}
            moreLanguages={moreChipLanguages}
            moreLabel={resolveMoreLanguagesCopy(locale)}
            readyLanguages={readyChipLanguages}
            searchLabel={resolveLanguageSearchCopy(locale)}
          />
        ) : null}
        {canReadAloud ? (
          <PostReadAloudButton
            status={readAloudStatus}
            label={copy.readAloud}
            stopLabel={copy.stopReadAloud}
            onPress={handleReadAloud}
          />
        ) : null}
      </div>
    ) : null;

  const actionSlot = (
    <>
      <div className="flex flex-col items-center">
        <button
          type="button"
          data-feed-action
          onClick={toggleLike}
          disabled={readOnly}
          aria-pressed={likeState.likedByMe}
          className="flex h-11 min-w-11 items-center justify-center transition active:scale-95 disabled:opacity-40"
          // Fixed name; the pressed state alone announces liked/unliked.
          aria-label={`${copy.like}${likeState.likeCount > 0 ? `, ${likeState.likeCount}` : ""}`}
        >
          <Heart
            size={34}
            fill={likeState.likedByMe ? "#ef4444" : "none"}
            stroke={likeState.likedByMe ? "#ef4444" : fg.iconColor}
            strokeWidth={1.8}
            style={iconStyle}
            aria-hidden="true"
          />
        </button>
        {/* Count sits under the button in its own always-reserved line, so it
            never overlaps the icon and a first like never moves anything. */}
        <span className={`h-5 text-sm font-semibold leading-5 tabular-nums ${fg.textClass}`} aria-hidden="true">
          {likeState.likeCount > 0 ? likeState.likeCount : ""}
        </span>
      </div>

      <div className="flex flex-col items-center">
        <button
          type="button"
          data-feed-action
          onClick={() => onOpenComments(post.id)}
          disabled={readOnly}
          className="flex h-11 min-w-11 items-center justify-center transition active:scale-95 disabled:opacity-40"
          aria-label={`${copy.comment}${post.commentCount > 0 ? `, ${post.commentCount}` : ""}`}
        >
          <MessageCircle size={34} stroke={fg.iconColor} strokeWidth={1.8} style={iconStyle} aria-hidden="true" />
        </button>
        <span className={`h-5 text-sm font-semibold leading-5 tabular-nums ${fg.textClass}`} aria-hidden="true">
          {post.commentCount > 0 ? post.commentCount : ""}
        </span>
      </div>

      <button
        type="button"
        data-feed-action
        onClick={() => onOpenActions(post.id)}
        className="flex min-h-11 min-w-11 items-center justify-center transition active:scale-95"
        aria-label={copy.more}
      >
        <MoreHorizontal size={34} stroke={fg.iconColor} strokeWidth={1.8} style={iconStyle} aria-hidden="true" />
      </button>

      {/* Accessibility: explicit next / previous beyond the swipe gesture.
          Hidden until focused (keyboard / switch access). */}
      {onGoPrevious ? (
        <button
          type="button"
          data-feed-action
          onClick={onGoPrevious}
          className="sr-only-focusable transition active:scale-95"
          aria-label={copy.previousPost}
        >
          <ChevronUp size={22} strokeWidth={2} stroke={fg.iconColor} style={iconStyle} aria-hidden="true" />
        </button>
      ) : null}
      {onGoNext ? (
        <button
          type="button"
          data-feed-action
          onClick={onGoNext}
          className="sr-only-focusable transition active:scale-95"
          aria-label={copy.nextPost}
        >
          <ChevronDown size={22} strokeWidth={2} stroke={fg.iconColor} style={iconStyle} aria-hidden="true" />
        </button>
      ) : null}
    </>
  );

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerUp={(e) => {
        handleContentTap(e);
        handlePointerUpCleanup();
      }}
      onPointerCancel={handlePointerUpCleanup}
      data-foreground-tone={tone}
    >
      <FeedPostView
        cardHeight={cardHeight}
        backgroundKey={post.backgroundKey}
        imageUrl={post.image?.url ?? null}
        displayText={displayText}
        previewText={previewText}
        expanded={expanded}
        centerExpandSlot={centerExpandSlot}
        centerCollapseSlot={centerCollapseSlot}
        ariaLabel={ariaLabel}
        authorSlot={
          operatorStats ? (
            <>
              <OperatorPostStatsRow stats={operatorStats} locale={locale} />
              {authorSlot}
            </>
          ) : (
            authorSlot
          )
        }
        actionSlot={actionSlot}
        controlSlot={(
          <>
            <PostCategoryStrip category={post.category} expiresAt={post.expiresAt} intro={post.intro} withButton={false} locale={locale} postId={post.id} ownPost={Boolean(viewerId) && post.author.id === viewerId} />
            {controlSlot}
          </>
        )}
        snippetToggleSlot={snippetToggleSlot}
        overlaySlot={
          <>
            <HeartBurst visible={showBurst && !reducedMotion} onDone={clearBurst} />
            {readOnlyKind ? (
              <div
                className="pointer-events-none absolute inset-x-0 z-10 flex justify-center px-4"
                style={{ top: "calc(56px + env(safe-area-inset-top, 44px) + 8px)" }}
              >
                <span
                  role="status"
                  className="rounded-full bg-black/55 px-3 py-1 text-xs font-semibold text-white backdrop-blur-sm"
                >
                  {readOnlyKind === "trashed" ? copy.trashedPostLabel : copy.archivedPostLabel}
                </span>
              </div>
            ) : null}
          </>
        }
        onImageError={handleImageError}
        imageFailed={imageFailed}
        imageFailedLabel={copy.imageFailed}
        onImageRetry={handleImageRetry}
        imageRetryLabel={copy.retry}
        imageAttempt={imageAttempt}
        imageAspect={imageAspect}
        images={carouselImages}
        onImageLoad={handleImageLoad}
        imageLoading={eagerImage ? "eager" : "lazy"}
        decodeImage={decodeImage && !imageFailed}
        initialPhotoIndex={mountMemory?.photoIndex ?? 0}
        onPhotoIndexChange={rememberPhotoIndex}
        previewClampRef={previewClampRef}
        bodyScrollRef={bodyScrollRef}
        bodyTouchAction={bodyNeedsScroll ? "pan-y" : "none"}
        onBodyScroll={() => {
          const el = bodyScrollRef.current;
          if (el) {
            onExpandStateChange?.(true, el.scrollTop);
            const verdict = readVerdict({
              expanded,
              bodyNeedsScroll,
              scrolledToEnd: isScrolledToEnd(el),
              expandedDwellMs: 0,
            });
            if (verdict === "scrolled_to_end") reportRead(verdict);
          }
        }}
      />
    </div>
  );
}
