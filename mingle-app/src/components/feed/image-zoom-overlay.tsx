"use client";

import { X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ZoomableConversationImage, type ConversationImagePagerHandlers } from "@/components/LivePhoneDemo/ZoomableConversationImage";
import {
  PAGER_ANIMATION_MS,
  pagerTrackTransform,
  pagerWindowIndices,
  resolvePagerOffset,
  resolvePagerRelease,
  stepPagerIndex,
} from "@/components/LivePhoneDemo/photo-viewer-pager.logic";
import { backdropOpacityForProgress } from "@/components/LivePhoneDemo/swipe-to-dismiss.logic";

type ImageZoomOverlayProps = {
  open: boolean;
  src: string;
  alt: string;
  closeLabel: string;
  reducedMotion: boolean;
  onClose: () => void;
  /** ← / → on a keyboard, or a sideways swipe on a phone: the previous / next photo (the operator tool). */
  onStep?: (direction: 1 | -1) => void;
  /** All photos of the post, when it has several: a sideways swipe turns between them, starting at `src`. */
  images?: readonly string[];
  /** The photo turned to, so the post behind can move to it too. */
  onImageShown?: (src: string) => void;
};

type NaturalSize = { src: string; width: number; height: number };

/**
 * Full-screen image viewer. Preserves the original aspect ratio (contain-fit)
 * on a dark backdrop, never cropped. Pinch (or trackpad pinch / double tap)
 * zooms up to 4x and a zoomed photo pans; at base zoom a swipe down or up drags the
 * photo away and closes the viewer, with the backdrop fading as it goes. The
 * gestures are the chat photo viewer's (ZoomableConversationImage). While open
 * the feed behind must not scroll (the shell blocks it), and closing returns to
 * the same post.
 */
export default function ImageZoomOverlay({
  open,
  src,
  alt,
  closeLabel,
  reducedMotion,
  onClose,
  onStep,
  images,
  onImageShown,
}: ImageZoomOverlayProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (onStep && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
        e.preventDefault();
        onStep(e.key === "ArrowRight" ? 1 : -1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, onStep]);

  if (!open || !src) return null;
  if (images && images.length > 1 && images.includes(src)) {
    return (
      <ImageGalleryContent
        images={images}
        startIndex={images.indexOf(src)}
        alt={alt}
        closeLabel={closeLabel}
        reducedMotion={reducedMotion}
        onClose={onClose}
        onImageShown={onImageShown}
      />
    );
  }
  // Keyed by src so each photo starts at base zoom with no leftover drag.
  return (
    <ImageZoomOverlayContent
      key={src}
      src={src}
      alt={alt}
      closeLabel={closeLabel}
      reducedMotion={reducedMotion}
      onClose={onClose}
      onStep={onStep}
    />
  );
}

/** A sideways swipe this far (or this fast, px/ms) turns to the next photo. */
const STEP_SWIPE_PX = 60;
const STEP_SWIPE_VELOCITY = 0.35;

/** Which way a released sideways swipe steps: left swipe → next (1), right → previous (-1), short → none. */
export function stepForSwipe(offsetX: number, velocityX: number): 1 | -1 | 0 {
  const fast = Math.abs(velocityX) >= STEP_SWIPE_VELOCITY && Math.abs(offsetX) >= 20;
  if (Math.abs(offsetX) < STEP_SWIPE_PX && !fast) return 0;
  return offsetX < 0 ? 1 : -1;
}

/** The dark layer, the close button and the closing drag, shared by one photo and several. */
function ZoomOverlayFrame({
  alt,
  closeLabel,
  reducedMotion,
  onClose,
  label,
  children,
}: Pick<ImageZoomOverlayProps, "alt" | "closeLabel" | "reducedMotion" | "onClose"> & {
  /** Small text at the top, e.g. "2/3". */
  label?: string;
  children: (drag: { onDragProgress: (progress: number) => void; onSettleChange: (settling: boolean) => void }) => ReactNode;
}) {
  const [dragProgress, setDragProgress] = useState(0);
  const [settling, setSettling] = useState(false);
  const onDragProgress = useCallback((progress: number) => setDragProgress(progress), []);
  const onSettleChange = useCallback((next: boolean) => setSettling(next), []);
  const fadeTransition = settling ? "opacity 200ms ease-out" : undefined;
  const chrome = { opacity: Math.max(0, 1 - dragProgress * 2), transition: fadeTransition };

  return (
    <div
      className="fixed inset-0 z-50"
      style={{ animation: reducedMotion ? undefined : "feed-zoom-fade 160ms ease-out" }}
      role="dialog"
      aria-modal="true"
      aria-label={alt || closeLabel}
      onClick={(e) => {
        // A tap on the dark area closes; a tap on the photo itself does not
        // (a double tap there zooms).
        if ((e.target as Element).closest?.("[data-conversation-image-stage]")) return;
        onClose();
      }}
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-black"
        style={{ opacity: backdropOpacityForProgress(dragProgress), transition: fadeTransition }}
      />
      {children({ onDragProgress, onSettleChange })}
      {label ? (
        <span
          className="pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-full bg-white/15 px-3 py-1 text-[13px] font-semibold tabular-nums text-white"
          style={{ top: "calc(env(safe-area-inset-top, 16px) + 16px)", ...chrome }}
        >
          {label}
        </span>
      ) : null}
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        className="absolute right-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 backdrop-blur-sm transition active:scale-90"
        style={{ top: "calc(env(safe-area-inset-top, 16px) + 8px)", ...chrome }}
        aria-label={closeLabel}
      >
        <X size={22} strokeWidth={2.5} className="text-white" />
      </button>
      <style>{`@keyframes feed-zoom-fade { from { opacity: 0 } to { opacity: 1 } }`}</style>
    </div>
  );
}

/** One photo that zooms. The zoom stage needs its natural size for the contain-fit rect, so it is read first. */
function ZoomSlide({ src, alt, active = true, pager, onDismiss, onDragProgress, onSettleChange }: {
  src: string;
  alt: string;
  active?: boolean;
  pager?: ConversationImagePagerHandlers;
  onDismiss: () => void;
  onDragProgress: (progress: number) => void;
  onSettleChange: (settling: boolean) => void;
}) {
  const [size, setSize] = useState<NaturalSize | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const probe = new Image();
    probe.onload = () => {
      if (cancelled) return;
      setSize({ src, width: probe.naturalWidth || 1, height: probe.naturalHeight || 1 });
    };
    probe.onerror = () => {
      if (!cancelled) setFailed(true);
    };
    probe.src = src;
    return () => {
      cancelled = true;
    };
  }, [src]);
  // Among several photos one that is missing still takes the swipe to the next.
  if ((!size || failed) && !pager) return null;
  return (
    <ZoomableConversationImage
      src={src}
      alt={alt}
      width={size?.width ?? 1}
      height={size?.height ?? 1}
      active={active}
      onError={() => setFailed(true)}
      onDismiss={onDismiss}
      onDragProgress={onDragProgress}
      onSettleChange={onSettleChange}
      pager={pager}
      failure={!size || failed ? <span aria-hidden="true" /> : undefined}
    />
  );
}

function ImageZoomOverlayContent({
  src,
  alt,
  closeLabel,
  reducedMotion,
  onClose,
  onStep,
}: Omit<ImageZoomOverlayProps, "open" | "images" | "onImageShown">) {
  // Phones have no ← / →: a sideways swipe at base zoom steps instead (staff, 2026-12-03).
  const [swipeX, setSwipeX] = useState(0);
  const pager = useMemo(() => (onStep ? {
    onDrag: (offsetX: number) => setSwipeX(offsetX),
    onRelease: ({ offsetX, velocityX }: { offsetX: number; velocityX: number }) => {
      setSwipeX(0);
      const step = stepForSwipe(offsetX, velocityX);
      if (step) onStep(step);
    },
    onCancel: () => setSwipeX(0),
  } : undefined), [onStep]);

  return (
    <ZoomOverlayFrame alt={alt} closeLabel={closeLabel} reducedMotion={reducedMotion} onClose={onClose}>
      {(drag) => (
        <div
          className="absolute inset-0"
          style={swipeX ? { transform: `translate3d(${swipeX}px, 0, 0)` } : { transition: "transform 160ms ease-out" }}
        >
          <ZoomSlide src={src} alt={alt} pager={pager} onDismiss={onClose} {...drag} />
        </div>
      )}
    </ZoomOverlayFrame>
  );
}

/** A post's photos side by side: the track follows the finger, then settles on a photo (as in a chat's photo viewer). */
function ImageGalleryContent({
  images,
  startIndex,
  alt,
  closeLabel,
  reducedMotion,
  onClose,
  onImageShown,
}: Pick<ImageZoomOverlayProps, "alt" | "closeLabel" | "reducedMotion" | "onClose" | "onImageShown"> & {
  images: readonly string[];
  startIndex: number;
}) {
  const count = images.length;
  const [index, setIndex] = useState(startIndex);
  const [offset, setOffset] = useState(0);
  const [animating, setAnimating] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);
  useEffect(() => clearTimer, [clearTimer]);

  const settleOn = useCallback((next: number) => {
    clearTimer();
    setOffset(0);
    if (next !== index) {
      setIndex(next);
      onImageShown?.(images[next]);
    }
    if (reducedMotion) return;
    setAnimating(true);
    timerRef.current = setTimeout(() => setAnimating(false), PAGER_ANIMATION_MS + 60);
  }, [clearTimer, images, index, onImageShown, reducedMotion]);

  const pager = useMemo<ConversationImagePagerHandlers>(() => ({
    onDrag: (offsetX) => {
      clearTimer();
      setAnimating(false);
      setOffset(resolvePagerOffset(offsetX, { index, count }));
    },
    onRelease: ({ offsetX, velocityX, width }) => settleOn(resolvePagerRelease({ index, count, offsetX, velocityX, width })),
    onCancel: () => settleOn(index),
  }), [clearTimer, count, index, settleOn]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      e.preventDefault();
      settleOn(stepPagerIndex(index, e.key === "ArrowRight" ? 1 : -1, count));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [count, index, settleOn]);

  return (
    <ZoomOverlayFrame alt={alt} closeLabel={closeLabel} reducedMotion={reducedMotion} onClose={onClose} label={`${index + 1}/${count}`}>
      {(drag) => (
        <div className="absolute inset-0 overflow-x-clip" data-qa="post-photo-gallery" data-photo-index={index}>
          <div
            className="absolute inset-0"
            style={{
              transform: pagerTrackTransform(index, offset),
              transition: animating ? `transform ${PAGER_ANIMATION_MS}ms cubic-bezier(0.22, 1, 0.36, 1)` : undefined,
            }}
          >
            {pagerWindowIndices(index, count).map((slide) => (
              <div key={images[slide]} className="absolute inset-y-0 w-full" style={{ left: `${slide * 100}%` }}>
                <ZoomSlide src={images[slide]} alt={alt || `${slide + 1}/${count}`} active={slide === index} pager={pager} onDismiss={onClose} {...drag} />
              </div>
            ))}
          </div>
        </div>
      )}
    </ZoomOverlayFrame>
  );
}
