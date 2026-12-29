"use client";

import { resolveBackgroundPreset } from "@/lib/post-backgrounds";
import type { ReactNode } from "react";
import type { CSSProperties } from "react";
import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";

export type FeedPostViewColors = {
  background: string;
  textColor: string;
  textShadow?: string;
  /** Text/icon color when an image backdrop forces white-on-dark. */
  onImageColor: string;
  onImageShadow: string;
};

/** Resolve background preset → concrete colors, accounting for an image backdrop. */
export function resolveViewColors(backgroundKey: string, hasImage: boolean): FeedPostViewColors {
  const preset = resolveBackgroundPreset(backgroundKey);
  return {
    background: preset.background,
    textColor: hasImage ? "#ffffff" : preset.textColor,
    textShadow: hasImage
      ? "0 1px 4px rgba(0,0,0,0.5)"
      : preset.textShadow !== "none"
        ? preset.textShadow
        : undefined,
    onImageColor: hasImage ? "#ffffff" : preset.textColor,
    onImageShadow: hasImage
      ? "drop-shadow(0 1px 3px rgba(0,0,0,0.5))"
      : preset.textShadow !== "none"
        ? `drop-shadow(${preset.textShadow})`
        : "",
  };
}

export type FeedPostViewProps = {
  cardHeight: string;
  backgroundKey: string;
  /** Rendered image src, or null for a text-only card. */
  imageUrl: string | null;
  /** The visible body text (already resolved for translation state). */
  displayText: string;
  /** Collapsed centre-preview text (text-only cards). */
  previewText: string;
  expanded: boolean;
  /** Author row content — author identity + follow button (interactive layer). */
  authorSlot: ReactNode;
  /** Right-hand action column (like / comment / more). The preview draws it as a picture. */
  actionSlot?: ReactNode;
  /** Expand / collapse / translate controls under the body. Null in preview. */
  controlSlot?: ReactNode;
  /**
   * Text-only cards: the "See more" control shown right under the centre
   * preview, so the body opens where the reader is looking.
   */
  centerExpandSlot?: ReactNode;
  /** Image posts: expand / collapse control pinned to the end of the snippet's last line. */
  snippetToggleSlot?: ReactNode;
  /** The snippet toggle's text ("See more" / "Collapse"), measured to place it inline. */
  snippetToggleLabel?: string;
  /** Text-only cards: the "Collapse" control shown right under the expanded body. */
  centerCollapseSlot?: ReactNode;
  /** aria-label describing the card for screen readers. */
  ariaLabel: string;
  /** Overlays (heart burst). */
  overlaySlot?: ReactNode;
  onImageError?: () => void;
  imageFailed?: boolean;
  imageFailedLabel?: string;
  /** Retry after a failed image load (button shown with the failure notice). */
  onImageRetry?: () => void;
  imageRetryLabel?: string;
  /** Changes on retry so a fresh `<img>` is mounted. */
  imageAttempt?: number;
  /** CSS aspect-ratio ("w / h") from the DTO or measured after load. */
  imageAspect?: string | null;
  /**
   * Every photo of a post with more than one, in order; swiped through
   * sideways (the feed itself pages vertically). `imageUrl` is the first.
   */
  images?: ReadonlyArray<{ url: string; aspect: string | null }>;
  onImageLoad?: React.ReactEventHandler<HTMLImageElement>;
  /** Off-screen cards load lazily; the active and next card pass "eager". */
  imageLoading?: "eager" | "lazy";
  /**
   * Decode this card's shown photo now (it is one swipe away), so the swipe
   * that brings it on screen does not paint it blank first.
   */
  decodeImage?: boolean;
  /** Several photos: the one to open on (kept across an unmount). Read at mount only. */
  initialPhotoIndex?: number;
  /** Several photos: the one on screen changed. */
  onPhotoIndexChange?: (index: number) => void;
  /** The collapsed 3-line snippet of an image post, measured for overflow. */
  previewClampRef?: React.Ref<HTMLParagraphElement>;
  /** Whether the body scroll region is interactive (real card) or static (preview). */
  bodyScrollRef?: React.Ref<HTMLDivElement>;
  onBodyScroll?: React.UIEventHandler<HTMLDivElement>;
  bodyTouchAction?: "pan-y" | "none";
};

/** Top and bottom inset of the expanded text body: clears the header and the author row. */
/** Three lines of `text-sm leading-relaxed`: the collapsed snippet's height. */
const IMAGE_BODY_COLLAPSED_HEIGHT = "calc(3 * 1.625 * 0.875rem)";
/** Tallest the expanded image-post body gets before it scrolls. */
const IMAGE_BODY_EXPANDED_MAX_VH = 40;

/**
 * The longest start of `text` that, followed by "… " and the "See more" label,
 * still fits in `maxHeight` inside `measurer` (a hidden copy of the snippet).
 * Binary search over whole characters (code points), so emoji are never split.
 */
function fitSnippetCut(measurer: HTMLElement, textNode: Text, text: string, maxHeight: number): string {
  const chars = Array.from(text);
  const fits = (count: number) => {
    textNode.data = `${chars.slice(0, count).join("").trimEnd()}\u2026 `;
    return measurer.offsetHeight <= maxHeight + 1;
  };
  let low = 0;
  let high = chars.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (fits(mid)) low = mid;
    else high = mid - 1;
  }
  return chars.slice(0, low).join("").trimEnd();
}

const SNIPPET_LINES = 3;

function ImageBodyText({
  text,
  expanded,
  colors,
  previewClampRef,
  bodyScrollRef,
  onBodyScroll,
  bodyTouchAction,
  toggleSlot,
  toggleLabel,
}: {
  text: string;
  expanded: boolean;
  colors: FeedPostViewColors;
  previewClampRef?: React.Ref<HTMLParagraphElement>;
  bodyScrollRef?: React.Ref<HTMLDivElement>;
  onBodyScroll?: React.UIEventHandler<HTMLDivElement>;
  bodyTouchAction?: "pan-y" | "none";
  toggleSlot?: ReactNode;
  /** The toggle's text, to measure where the snippet is cut so it fits after it. */
  toggleLabel?: string;
}) {
  const textBoxRef = useRef<HTMLDivElement | null>(null);
  // Full height of the unclamped text, so the box animates to exactly where
  // the text ends (capped at 40vh) instead of racing toward the cap.
  const [fullHeight, setFullHeight] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!expanded) return;
    const el = textBoxRef.current;
    if (!el) return;
    const measure = () => setFullHeight(el.offsetHeight);
    measure();
    if (typeof ResizeObserver !== "function") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [expanded, text]);

  // Collapsed with "See more": the snippet is cut so "… See more" ends its
  // last line, where the text breaks off (owner, 2026-12-01), like Instagram.
  const measurerRef = useRef<HTMLParagraphElement | null>(null);
  const measureTextRef = useRef<Text | null>(null);
  const [snippetCut, setSnippetCut] = useState<string | null>(null);
  const inlineSeeMore = !expanded && Boolean(toggleSlot) && Boolean(toggleLabel);
  useLayoutEffect(() => {
    // A stale cut is never shown: the render uses it only while inlineSeeMore holds.
    if (!inlineSeeMore) return;
    const measurer = measurerRef.current;
    const textNode = measureTextRef.current;
    if (!measurer || !textNode) return;
    const measure = () => {
      const lineHeight = parseFloat(getComputedStyle(measurer).lineHeight) || 22.75;
      setSnippetCut(fitSnippetCut(measurer, textNode, text, lineHeight * SNIPPET_LINES));
    };
    measure();
    if (typeof ResizeObserver !== "function") return;
    let width = measurer.offsetWidth;
    const ro = new ResizeObserver(() => {
      if (measurer.offsetWidth === width) return;
      width = measurer.offsetWidth;
      measure();
    });
    ro.observe(measurer);
    return () => ro.disconnect();
  }, [inlineSeeMore, text, toggleLabel]);

  const maxHeight = expanded
    ? fullHeight
      ? `min(${IMAGE_BODY_EXPANDED_MAX_VH}vh, ${fullHeight}px)`
      : `${IMAGE_BODY_EXPANDED_MAX_VH}vh`
    : IMAGE_BODY_COLLAPSED_HEIGHT;
  const textStyle: CSSProperties = {
    color: colors.onImageColor,
    textShadow: colors.textShadow,
    wordBreak: "break-word",
    overflowWrap: "anywhere",
  };

  return (
    <div className="relative">
      {!expanded ? (
        <>
          {/* Hidden copies: the 3-line clamp tells the card whether the text
              overflows at all; the measurer finds where to cut it. */}
          <p
            ref={previewClampRef}
            aria-hidden
            className="pointer-events-none invisible absolute inset-x-0 top-0 line-clamp-3 whitespace-pre-wrap text-sm leading-relaxed"
            style={textStyle}
          >
            {text}
          </p>
          {inlineSeeMore ? (
            <p
              ref={measurerRef}
              aria-hidden
              className="pointer-events-none invisible absolute inset-x-0 top-0 whitespace-pre-wrap text-sm leading-relaxed"
              style={textStyle}
            >
              <span ref={(node) => { measureTextRef.current = (node?.firstChild as Text | null) ?? null; }}>{text}</span>
              <span className="font-semibold">{toggleLabel}</span>
            </p>
          ) : null}
        </>
      ) : null}
      <div
        ref={expanded ? bodyScrollRef : undefined}
        // Only a body taller than its box scrolls by itself; one that fits lets the swipe page
        // the feed (QA 2026-11-29: an expanded photo post swallowed every swipe on its text).
        className={`transition-[max-height] duration-300 ease-out motion-reduce:transition-none ${expanded && bodyTouchAction !== "none" ? "overflow-y-auto" : "overflow-hidden"}`}
        style={{
          maxHeight,
          overscrollBehavior: expanded && bodyTouchAction !== "none" ? "contain" : undefined,
          WebkitOverflowScrolling: expanded ? "touch" : undefined,
          touchAction: expanded ? "pan-y" : undefined,
        }}
        onScroll={expanded ? onBodyScroll : undefined}
      >
        <div ref={textBoxRef}>
        <p
          // "See more" ends the cut snippet; "Collapse" ends the full text.
          className={`whitespace-pre-wrap text-sm leading-relaxed${!expanded && !(inlineSeeMore && snippetCut !== null) ? " line-clamp-3" : ""}`}
          style={textStyle}
        >
          {inlineSeeMore && snippetCut !== null ? `${snippetCut}\u2026 ` : text}
          {expanded && toggleSlot ? " " : null}
          {(inlineSeeMore && snippetCut !== null) || expanded ? toggleSlot : null}
        </p>
        </div>
      </div>
    </div>
  );
}

const EXPANDED_BODY_EDGE_PADDING = "calc(56px + env(safe-area-inset-top, 44px) + 40px)";
/** Bottom inset of the expanded text body: clears the author row, its chips and the tab bar,
 * and a taller bottom section (an About me post's rows) once it is measured. */
const EXPANDED_BODY_BOTTOM_PADDING = "max(calc(150px + var(--feed-bottom-inset, 0px)), var(--feed-bottom-section-h, 0px))";
/** Set on the card from the bottom section's measured height. */
const BOTTOM_SECTION_HEIGHT_VAR = "--feed-bottom-section-h";
/** Where the collapsed text-only preview must end: a little above the bottom section. */
const PREVIEW_BOTTOM_CLEARANCE = `calc(var(${BOTTOM_SECTION_HEIGHT_VAR}, 0px) + 16px)`;

/**
 * Presentational, layout-only rendering of a post card. Both the interactive
 * feed card and the compose preview render THROUGH this so what an author sees
 * while composing cannot drift from what gets published. It owns no gesture,
 * fetch or state — the interactive wrapper injects behaviour via the slots.
 */
export default function FeedPostView({
  cardHeight,
  backgroundKey,
  imageUrl,
  displayText,
  previewText,
  expanded,
  authorSlot,
  actionSlot,
  controlSlot,
  centerExpandSlot,
  snippetToggleSlot,
  snippetToggleLabel,
  centerCollapseSlot,
  ariaLabel,
  overlaySlot,
  onImageError,
  imageFailed = false,
  imageFailedLabel,
  onImageRetry,
  imageRetryLabel,
  imageAttempt = 0,
  imageAspect = null,
  images,
  onImageLoad,
  imageLoading = "lazy",
  decodeImage = false,
  initialPhotoIndex = 0,
  onPhotoIndexChange,
  previewClampRef,
  bodyScrollRef,
  onBodyScroll,
  bodyTouchAction = "pan-y",
}: FeedPostViewProps) {
  const colors = useMemo(
    () => resolveViewColors(backgroundKey, Boolean(imageUrl)),
    [backgroundKey, imageUrl],
  );
  const decodeRef = useDecodeAheadRef(decodeImage);
  const articleRef = useRef<HTMLElement | null>(null);
  const bottomSectionRef = useRef<HTMLDivElement | null>(null);
  // The text-only preview is centred on the card, but the bottom section grows
  // up from the bottom: an About me post's rows made it tall enough that the
  // big text sat on the author row (Galaxy S9, QA 12-12). Its height goes on the
  // card as a CSS variable (no state), so the preview stays above it.
  useLayoutEffect(() => {
    const article = articleRef.current;
    const section = bottomSectionRef.current;
    if (!article || !section) return;
    // Layout pixels: the page canvas is scaled on narrow phones, so the
    // on-screen (getBoundingClientRect) height would come out short.
    const measure = () => {
      article.style.setProperty(BOTTOM_SECTION_HEIGHT_VAR, `${section.offsetHeight}px`);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  return (
    <article
      ref={articleRef}
      className="relative flex w-full shrink-0 snap-start snap-always flex-col overflow-hidden"
      style={{ height: cardHeight, background: colors.background }}
      aria-label={ariaLabel}
      data-feed-content
    >
      {overlaySlot}

      {/* Several photos: a sideways carousel, each photo whole as below. */}
      {imageUrl && images && images.length > 1 ? (
        <PhotoCarousel
          images={images}
          loading={imageLoading}
          decodeImage={decodeImage}
          initialIndex={initialPhotoIndex}
          onIndexChange={onPhotoIndexChange}
        />
      ) : null}

      {/* Image backdrop: whole photo (object-contain, never cropped); the
          letterbox shows the post background. */}
      {imageUrl && !(images && images.length > 1) ? (
        imageFailed ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-800 px-8 text-center">
            <p className="text-sm" style={{ color: "#e2e8f0" }} role="status">
              {imageFailedLabel}
            </p>
            {onImageRetry ? (
              <button
                type="button"
                data-feed-action
                onClick={onImageRetry}
                className="min-h-11 rounded-full bg-white/15 px-4 text-sm font-semibold text-white transition active:scale-95"
              >
                {imageRetryLabel}
              </button>
            ) : null}
          </div>
        ) : (
          <>
            <div className="absolute inset-0 flex items-center justify-center [container-type:size]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                key={imageAttempt}
                ref={decodeRef}
                src={imageUrl}
                alt=""
                data-feed-image
                className="h-full w-full object-contain"
                style={
                  imageAspect
                    ? {
                        aspectRatio: imageAspect,
                        width: `min(100cqw, calc(100cqh * (${imageAspect})))`,
                        height: "auto",
                        maxHeight: "100%",
                      }
                    : undefined
                }
                draggable={false}
                loading={imageLoading}
                decoding="async"
                onError={onImageError}
                onLoad={onImageLoad}
              />
            </div>
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/30" />
          </>
        )
      ) : null}

      {/* Centre preview (text-only, collapsed). It ends where the bottom section
          starts; the spacer, as tall as that section, keeps the text centred on
          the whole card while there is room and gives way (to the text sitting
          right above the section) when there is not. Text taller than the room
          left is clipped there rather than drawn over the author. */}
      {!imageUrl && !expanded ? (
        <div
          className="pointer-events-none absolute inset-x-0 top-0 flex flex-col items-center justify-center overflow-hidden px-8"
          style={{ bottom: PREVIEW_BOTTOM_CLEARANCE }}
        >
          <div aria-hidden className="w-full" style={{ flex: `0 1 ${PREVIEW_BOTTOM_CLEARANCE}` }} />
          <p
            className="max-w-full shrink-0 break-words text-center text-[1.5rem] font-bold leading-[1.45]"
            style={{
              color: colors.textColor,
              textShadow: colors.textShadow,
              wordBreak: "break-word",
              overflowWrap: "anywhere",
            }}
          >
            {previewText}
            {centerExpandSlot ? <> {centerExpandSlot}</> : null}
          </p>
        </div>
      ) : null}

      {/* Expanded body (text-only): opens in place, in the same large centred
          type as the preview. A short body stays centred; a long one scrolls.
          The equal top/bottom padding keeps the centre where the preview was
          and clears the header and the author row at the scroll ends. */}
      {!imageUrl && expanded ? (
        <div
          ref={bodyScrollRef}
          // A body that fits is not a scroller: a swipe on its text pages the feed as on any
          // card. Only a body longer than the card scrolls, and keeps the swipe to itself
          // (QA 2026-11-29: an expanded short post swallowed every swipe).
          className={`absolute inset-0 ${bodyTouchAction === "none" ? "overflow-y-hidden" : "overflow-y-auto"}`}
          style={{
            overscrollBehavior: bodyTouchAction === "none" ? "auto" : "contain",
            WebkitOverflowScrolling: "touch",
            touchAction: "pan-y",
          }}
          onScroll={onBodyScroll}
        >
          <div
            className="flex min-h-full flex-col items-center justify-center px-8"
            style={{
              paddingTop: EXPANDED_BODY_EDGE_PADDING,
              // The author row with its language chips is taller than the header: "Show less"
              // ends above it, where it can be tapped.
              paddingBottom: EXPANDED_BODY_BOTTOM_PADDING,
            }}
          >
            <p
              className="max-w-full whitespace-pre-wrap text-center text-[1.5rem] font-bold leading-[1.45]"
              style={{
                color: colors.textColor,
                textShadow: colors.textShadow,
                wordBreak: "break-word",
                overflowWrap: "anywhere",
              }}
            >
              {displayText}
              {centerCollapseSlot ? <> {centerCollapseSlot}</> : null}
            </p>
          </div>
        </div>
      ) : null}

      {/* Bottom section: author + (image body) + actions */}
      <div
        ref={bottomSectionRef}
        // The row is as tall as the action column, so its empty left part lies over the
        // centre of a text post: it takes no taps itself (QA 2026-11-29: "See more" under it was dead).
        className="pointer-events-none relative z-10 mt-auto flex items-end gap-3 px-4"
        // Clears whatever floats over the card's bottom (the glass tab bar).
        style={{ paddingBottom: "calc(20px + var(--feed-bottom-inset, 0px))" }}
      >
        <div className="pointer-events-auto min-w-0 flex-1" style={{ maxWidth: "calc(100% - 60px)" }}>
          {authorSlot}

          {/* Body text for image posts. "See more" grows it in place, under the
              author row: the box gets taller (animated), which pushes the
              author row and everything above it up, and the rest of the text
              unrolls below the snippet. Past 40vh the box scrolls. */}
          {imageUrl && displayText ? (
            <ImageBodyText
              text={displayText}
              expanded={expanded}
              colors={colors}
              previewClampRef={previewClampRef}
              bodyScrollRef={bodyScrollRef}
              onBodyScroll={onBodyScroll}
              bodyTouchAction={bodyTouchAction}
              toggleSlot={snippetToggleSlot}
              toggleLabel={snippetToggleLabel}
            />
          ) : null}

          {controlSlot}
        </div>

        {actionSlot ? (
          <div className="pointer-events-auto flex shrink-0 flex-col items-center gap-6 pb-1">{actionSlot}</div>
        ) : null}
      </div>
    </article>
  );
}

/**
 * Stand-in for a feed card outside the mounted window (`feed-window.ts`): the
 * card's height and snap point and the post's background, nothing else (no
 * photo, no text, no handlers). Swiping and every index-based scroll position
 * behave as if the card were there; it is not an overlay and takes no touch
 * of its own, so a drag over it scrolls the feed as usual.
 */
export const FeedPostPlaceholder = memo(function FeedPostPlaceholder({
  cardHeight,
  backgroundKey,
}: {
  cardHeight: string;
  backgroundKey: string;
}) {
  return (
    <div
      aria-hidden="true"
      data-feed-placeholder
      className="w-full shrink-0 snap-start snap-always"
      style={{ height: cardHeight, background: resolveBackgroundPreset(backgroundKey).background }}
    />
  );
});

/**
 * A ref that asks the browser to decode a photo now. The cards one swipe away
 * are mounted with their photos loading eagerly; decoding them ahead means
 * the swipe that brings one on screen does not paint a blank frame first.
 */
function useDecodeAheadRef(enabled: boolean) {
  return useCallback(
    (img: HTMLImageElement | null) => {
      if (!enabled || !img || typeof img.decode !== "function") return;
      img.decode().catch(() => {
        // Failed or replaced photo: the normal paint path (and its error state) handles it.
      });
    },
    [enabled],
  );
}

/** CSS that shows a photo whole inside its container, keeping its ratio. */
function photoFit(aspect: string | null): React.CSSProperties | undefined {
  return aspect
    ? { aspectRatio: aspect, width: `min(100cqw, calc(100cqh * (${aspect})))`, height: "auto", maxHeight: "100%" }
    : undefined;
}

/** A photo index kept for a post that may since have fewer photos. */
export function clampPhotoIndex(index: number, count: number): number {
  if (!Number.isFinite(index) || count <= 0) return 0;
  return Math.min(count - 1, Math.max(0, Math.round(index)));
}

/** The scroll position that shows photo `index`: a right-to-left row counts down from 0. */
export function photoRowScrollLeft(index: number, width: number, direction: string): number {
  return (direction === "rtl" ? -1 : 1) * index * width;
}

/** The photo on screen at a scroll position, in either reading direction. */
export function photoRowIndex(scrollLeft: number, width: number, count: number): number {
  return clampPhotoIndex(Math.round(Math.abs(scrollLeft) / Math.max(1, width)), count);
}

/**
 * The photos of a post side by side, one per screen: a native horizontal
 * scroll with snapping, so a sideways swipe moves between photos while a
 * vertical swipe still pages the feed. A counter and dots show the position.
 */
function PhotoCarousel({
  images,
  loading,
  decodeImage,
  initialIndex,
  onIndexChange,
}: {
  images: ReadonlyArray<{ url: string; aspect: string | null }>;
  loading: "eager" | "lazy";
  decodeImage: boolean;
  initialIndex: number;
  onIndexChange?: (index: number) => void;
}) {
  // A remounted card opens on the photo it showed before.
  const [startIndex] = useState(() => clampPhotoIndex(initialIndex, images.length));
  const [index, setIndex] = useState(startIndex);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const decodeRef = useDecodeAheadRef(decodeImage);
  useLayoutEffect(() => {
    const el = scrollerRef.current;
    if (el && startIndex > 0) el.scrollLeft = photoRowScrollLeft(startIndex, el.clientWidth, getComputedStyle(el).direction);
  }, [startIndex]);
  return (
    <>
      <div
        ref={scrollerRef}
        className="no-scrollbar absolute inset-0 flex snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain"
        data-feed-carousel
        onScroll={(e) => {
          const el = e.currentTarget;
          const next = photoRowIndex(el.scrollLeft, el.clientWidth, images.length);
          if (next === index) return;
          setIndex(next);
          onIndexChange?.(next);
        }}
      >
        {images.map((image, i) => (
          <div key={image.url} className="relative flex h-full w-full shrink-0 snap-center items-center justify-center [container-type:size]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={i === index ? decodeRef : undefined}
              src={image.url}
              alt=""
              data-feed-image
              className="h-full w-full object-contain"
              style={photoFit(image.aspect)}
              draggable={false}
              loading={i === startIndex ? loading : "lazy"}
              decoding="async"
            />
          </div>
        ))}
      </div>
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/30" />
      <span
        className="pointer-events-none absolute right-3 rounded-full bg-black/55 px-2 py-0.5 text-[12px] font-semibold tabular-nums text-white"
        style={{ top: "calc(env(safe-area-inset-top, 44px) + 60px)" }}
      >
        {index + 1}/{images.length}
      </span>
      <div className="pointer-events-none absolute inset-x-0 flex justify-center gap-1.5" style={{ top: "calc(env(safe-area-inset-top, 44px) + 68px)" }}>
        {images.map((image, i) => (
          <span key={image.url} className={`h-1.5 w-1.5 rounded-full ${i === index ? "bg-white" : "bg-white/45"}`} />
        ))}
      </div>
    </>
  );
}
