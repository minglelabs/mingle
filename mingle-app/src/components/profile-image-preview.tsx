"use client";

import ProfileBio from "./profile-bio";
import { buildProfileImageTransform, normalizeProfileImageCrop, type ProfileImageCropInput } from "@/lib/profile-image-crop";
import {
  appendVelocitySample,
  backdropOpacityForProgress,
  dragProgress,
  effectiveVelocity,
  resolveDragAxis,
  shouldDismissOnRelease,
  windowVelocity,
  type VelocitySample,
} from "@/components/LivePhoneDemo/swipe-to-dismiss.logic";
import {
  postNativeAndroidBackCapability,
  registerNativeBackHandler,
} from "@/lib/native-back-handler";
import LanguageFlag from "@/components/language-flag";
import AccountBadge from "@/components/posts/account-badge";
import type { AccountBadgeKind } from "@/lib/account-badge";
import { X, UserRound } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type TouchEvent as ReactTouchEvent } from "react";
import FlagEmoji from "@/components/flag-emoji";
import { countryFlagEmoji, getCountryDisplayName, normalizeNationalityCountry } from "@/lib/nationality";
import { resolveOnboardingExtraCopy } from "@/i18n/onboarding-extra-copy";

type ProfileImagePreviewProps = {
  open: boolean;
  image: string | null;
  alt: string;
  crop?: ProfileImageCropInput;
  /** 국적: shown first under the name (owner, 2026-11-25), before the language. */
  country?: string | null;
  language?: string | null;
  flag?: string | null;
  languageName?: string | null;
  languageLabel?: string | null;
  name?: string | null;
  /** Badge next to the name (`resolveAccountBadge(profile)`) when it is another user's. */
  nameBadge?: AccountBadgeKind | null;
  handle?: string | null;
  bio?: string | null;
  bioUserId?: string;
  locale?: string;
  closeLabel: string;
  onClose: () => void;
};

/** How long the photo takes to leave the screen, or to spring back, after a swipe. */
const SWIPE_SETTLE_MS = 200;
const MAX_ZOOM = 4;

type Zoom = { scale: number; x: number; y: number };
const NO_ZOOM: Zoom = { scale: 1, x: 0, y: 0 };

type Box = { width: number; height: number };

/** Keeps the zoomed photo covering its area: no pan past the edges. */
function clampZoom(zoom: Zoom, box: Box): Zoom {
  const scale = Math.min(MAX_ZOOM, Math.max(1, zoom.scale));
  const limitX = (box.width * (scale - 1)) / 2;
  const limitY = (box.height * (scale - 1)) / 2;
  return { scale, x: Math.max(-limitX, Math.min(limitX, zoom.x)), y: Math.max(-limitY, Math.min(limitY, zoom.y)) };
}

type Swipe = { startX: number; startY: number; vertical: boolean; offsetY: number; samples: VelocitySample[]; lastTime: number };

/**
 * A profile photo in full: the photo fills the upper 60% of the screen edge to
 * edge, the name, id, nationality, language and bio the lower 40% (owner,
 * 2026-12-24). A swipe down or up closes it.
 */

export default function ProfileImagePreview({
  open,
  image,
  alt,
  crop,
  country,
  language,
  flag,
  languageName,
  languageLabel,
  name,
  nameBadge = null,
  handle,
  bio,
  bioUserId,
  locale = "en",
  closeLabel,
  onClose,
}: ProfileImagePreviewProps) {
  const [photoBox, setPhotoBox] = useState<Box>({ width: 390, height: 506 });
  const photoRef = useRef<HTMLDivElement | null>(null);
  const infoRef = useRef<HTMLDivElement | null>(null);
  const [infoScrolls, setInfoScrolls] = useState(false);
  // Two fingers zoom the photo (up to MAX_ZOOM), one finger pans it while
  // zoomed, a double tap goes in or back out (owner, 2026-11-25).
  const [zoom, setZoom] = useState<Zoom>(NO_ZOOM);
  const gestureRef = useRef<{
    startDistance: number;
    startZoom: Zoom;
    startMid: { x: number; y: number };
    lastTapAt: number;
  }>({ startDistance: 0, startZoom: NO_ZOOM, startMid: { x: 0, y: 0 }, lastTapAt: 0 });
  const swipeRef = useRef<Swipe | null>(null);
  const [swipeY, setSwipeY] = useState(0);
  const [settling, setSettling] = useState(false);
  const closingRef = useRef(false);
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (settleTimerRef.current !== null) clearTimeout(settleTimerRef.current); }, []);
  // Closing drops the zoom and the swipe, so the next opening starts whole.
  const close = useCallback(() => {
    if (settleTimerRef.current !== null) clearTimeout(settleTimerRef.current);
    settleTimerRef.current = null;
    closingRef.current = false;
    swipeRef.current = null;
    setSwipeY(0);
    setSettling(false);
    setZoom(NO_ZOOM);
    onClose();
  }, [onClose]);
  const springBack = useCallback(() => {
    swipeRef.current = null;
    setSettling(true);
    setSwipeY(0);
    if (settleTimerRef.current !== null) clearTimeout(settleTimerRef.current);
    settleTimerRef.current = setTimeout(() => setSettling(false), SWIPE_SETTLE_MS);
  }, []);
  const handleSwipeStart = useCallback((event: ReactTouchEvent<HTMLDivElement>) => {
    event.stopPropagation();
    if (closingRef.current) return;
    if (event.touches.length !== 1) {
      if (swipeRef.current?.vertical) springBack();
      swipeRef.current = null;
      return;
    }
    // A long bio scrolls under the finger instead; a zoomed photo pans.
    if (infoScrolls && infoRef.current?.contains(event.target as Node)) return;
    const touch = event.touches[0];
    setSettling(false);
    swipeRef.current = { startX: touch.clientX, startY: touch.clientY, vertical: false, offsetY: 0, samples: [{ y: touch.clientY, t: event.timeStamp }], lastTime: event.timeStamp };
  }, [infoScrolls, springBack]);
  const handleSwipeMove = useCallback((event: ReactTouchEvent<HTMLDivElement>) => {
    event.stopPropagation();
    const swipe = swipeRef.current;
    if (!swipe || closingRef.current || event.touches.length !== 1) return;
    if (zoom.scale > 1) {
      swipeRef.current = null;
      return;
    }
    const touch = event.touches[0];
    const delta = { dx: touch.clientX - swipe.startX, dy: touch.clientY - swipe.startY };
    swipe.samples = appendVelocitySample(swipe.samples, { y: touch.clientY, t: event.timeStamp });
    swipe.lastTime = event.timeStamp;
    if (!swipe.vertical) {
      const axis = resolveDragAxis(delta);
      if (axis === "horizontal") swipeRef.current = null;
      if (axis !== "vertical") return;
      swipe.vertical = true;
    }
    swipe.offsetY = delta.dy;
    setSwipeY(delta.dy);
  }, [zoom.scale]);
  const handleSwipeEnd = useCallback((event: ReactTouchEvent<HTMLDivElement>) => {
    event.stopPropagation();
    const swipe = swipeRef.current;
    if (!swipe || event.touches.length > 0) return;
    swipeRef.current = null;
    if (!swipe.vertical) return;
    // No click on what lies under the finger.
    if (event.cancelable) event.preventDefault();
    const dismissing = shouldDismissOnRelease({
      offsetY: swipe.offsetY,
      velocityY: effectiveVelocity(windowVelocity(swipe.samples), event.timeStamp - swipe.lastTime),
      viewportHeight: window.innerHeight,
    });
    if (!dismissing) {
      springBack();
      return;
    }
    closingRef.current = true;
    setSettling(true);
    setSwipeY(Math.sign(swipe.offsetY) * window.innerHeight);
    settleTimerRef.current = setTimeout(close, SWIPE_SETTLE_MS);
  }, [close, springBack]);
  const handleSwipeCancel = useCallback((event: ReactTouchEvent<HTMLDivElement>) => {
    event.stopPropagation();
    if (swipeRef.current?.vertical) springBack();
    swipeRef.current = null;
  }, [springBack]);
  const handleZoomStart = useCallback((event: ReactTouchEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    const touches = event.touches;
    if (touches.length === 2) {
      gesture.startDistance = Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
      gesture.startMid = { x: (touches[0].clientX + touches[1].clientX) / 2, y: (touches[0].clientY + touches[1].clientY) / 2 };
      gesture.startZoom = zoom;
    } else if (touches.length === 1) {
      gesture.startDistance = 0;
      gesture.startMid = { x: touches[0].clientX, y: touches[0].clientY };
      gesture.startZoom = zoom;
      const now = Date.now();
      if (now - gesture.lastTapAt < 280) {
        setZoom(zoom.scale > 1 ? NO_ZOOM : { scale: 2, x: 0, y: 0 });
        gesture.lastTapAt = 0;
      } else {
        gesture.lastTapAt = now;
      }
    }
  }, [zoom]);
  const handleZoomMove = useCallback((event: ReactTouchEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    const touches = event.touches;
    if (touches.length === 2 && gesture.startDistance > 0) {
      const distance = Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
      const mid = { x: (touches[0].clientX + touches[1].clientX) / 2, y: (touches[0].clientY + touches[1].clientY) / 2 };
      const scale = gesture.startZoom.scale * (distance / gesture.startDistance);
      setZoom(clampZoom({
        scale,
        x: gesture.startZoom.x + (mid.x - gesture.startMid.x),
        y: gesture.startZoom.y + (mid.y - gesture.startMid.y),
      }, photoBox));
    } else if (touches.length === 1 && gesture.startZoom.scale > 1) {
      setZoom(clampZoom({
        scale: gesture.startZoom.scale,
        x: gesture.startZoom.x + (touches[0].clientX - gesture.startMid.x),
        y: gesture.startZoom.y + (touches[0].clientY - gesture.startMid.y),
      }, photoBox));
    }
  }, [photoBox]);
  const handleZoomEnd = useCallback((event: ReactTouchEvent<HTMLDivElement>) => {
    // One finger left of a pinch: go on panning from here.
    const gesture = gestureRef.current;
    if (event.touches.length === 1) {
      gesture.startDistance = 0;
      gesture.startMid = { x: event.touches[0].clientX, y: event.touches[0].clientY };
      gesture.startZoom = zoom;
    }
  }, [zoom]);
  const countryCode = normalizeNationalityCountry(country);
  const countryName = countryCode ? getCountryDisplayName(countryCode, locale) : null;

  useEffect(() => {
    const photo = photoRef.current;
    const info = infoRef.current;
    if (!open || !photo) return;
    const measure = () => {
      setPhotoBox({ width: photo.clientWidth, height: photo.clientHeight });
      setInfoScrolls(Boolean(info && info.scrollHeight > info.clientHeight + 1));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    // The bio's translation comes in later and may make the text longer.
    const observer = new ResizeObserver(measure);
    observer.observe(photo);
    if (info) observer.observe(info);
    if (info?.firstElementChild) observer.observe(info.firstElementChild);
    return () => observer.disconnect();
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("keydown", handleKeyDown);

    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [close, open]);

  useEffect(() => {
    if (!open) return;

    postNativeAndroidBackCapability(true);
    return () => postNativeAndroidBackCapability(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;

    return registerNativeBackHandler(() => {
      close();
      return true;
    }, 80);
  }, [close, open]);

  if (!open) return null;

  const hasInfo = Boolean(name?.trim() || handle?.trim() || bio?.trim() || countryCode || language || flag || languageName);
  // A photo placed by hand (the circle) keeps its placing in a square over the
  // area; any other shows as much of itself as the area holds.
  const placed = normalizeProfileImageCrop(crop);
  const isPlaced = placed.scale !== 1 || placed.x !== 0 || placed.y !== 0;
  const square = Math.max(photoBox.width, photoBox.height);
  const progress = dragProgress(swipeY);
  const settle = settling ? `${SWIPE_SETTLE_MS}ms ease-out` : null;

  return (
    <div
      className="fixed inset-0 z-[160] overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      onPointerDown={(event) => event.stopPropagation()}
      onTouchStart={handleSwipeStart}
      onTouchMove={handleSwipeMove}
      onTouchEnd={handleSwipeEnd}
      onTouchCancel={handleSwipeCancel}
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-black"
        style={{ opacity: backdropOpacityForProgress(progress), transition: settle ? `opacity ${settle}` : undefined }}
      />
      <div
        data-qa="profile-image-preview-sheet"
        className="relative mx-auto flex h-full w-full max-w-[560px] flex-col bg-neutral-950"
        style={{ transform: swipeY ? `translate3d(0, ${swipeY}px, 0)` : undefined, transition: settle ? `transform ${settle}` : undefined }}
      >
        <div
          ref={photoRef}
          data-qa="profile-image-preview-photo"
          className={`relative shrink-0 overflow-hidden bg-neutral-800 ${hasInfo ? "h-[60%]" : "h-full"}`}
          style={{ touchAction: "none" }}
          onTouchStart={image ? handleZoomStart : undefined}
          onTouchMove={image ? handleZoomMove : undefined}
          onTouchEnd={image ? handleZoomEnd : undefined}
        >
          {image ? (
            <div
              className="h-full w-full"
              style={{
                transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})`,
                transition: zoom.scale === 1 && zoom.x === 0 && zoom.y === 0 ? "transform 160ms ease-out" : undefined,
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={image}
                alt={alt}
                draggable={false}
                className={`select-none object-cover ${isPlaced ? "absolute max-w-none" : "h-full w-full"}`}
                style={isPlaced ? {
                  width: square,
                  height: square,
                  left: (photoBox.width - square) / 2,
                  top: (photoBox.height - square) / 2,
                  transform: buildProfileImageTransform(square, crop),
                } : undefined}
              />
            </div>
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <UserRound size={Math.round(Math.min(photoBox.width, photoBox.height) * 0.42)} className="text-white/55" aria-hidden="true" />
            </div>
          )}
        </div>

        {hasInfo ? (
          <div
            ref={infoRef}
            data-qa="profile-image-preview-info"
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain text-white"
            style={{ touchAction: infoScrolls ? "pan-y" : "none" }}
          >
            <div className="px-5 pt-5 pb-[max(env(safe-area-inset-bottom),20px)]">
              {name?.trim() ? (
                <p className="flex min-w-0 items-center gap-1.5 text-[22px] font-bold leading-tight tracking-[-0.01em]">
                  <span className="truncate">{name.trim()}</span>
                  <AccountBadge kind={nameBadge} locale={locale} tone="light" />
                </p>
              ) : null}
              {handle?.trim() ? <p className="mt-0.5 truncate text-[14px] text-white/65">@{handle.trim().replace(/^@+/, "")}</p> : null}
              {countryCode || language || flag || languageName ? (
                <div className="mt-4 flex flex-wrap items-center gap-x-8 gap-y-3">
                  {countryCode ? (
                    <div data-qa="profile-image-preview-country" className="flex items-center gap-2">
                      <FlagEmoji emoji={countryFlagEmoji(countryCode)} className="text-[1.35rem] leading-none" />
                      <span className="flex flex-col items-start">
                        <span className="text-[11px] font-medium text-white/55">{resolveOnboardingExtraCopy(locale).nationalityLabel}</span>
                        <span className="text-[14px] font-semibold">{countryName}</span>
                      </span>
                    </div>
                  ) : null}
                  {language || flag || languageName ? (
                    <div className="flex items-center gap-2">
                      {language ? (
                        <LanguageFlag language={language} className="text-[1.35rem] leading-none" />
                      ) : flag ? (
                        <FlagEmoji emoji={flag} className="text-[1.35rem] leading-none" />
                      ) : null}
                      <span className="flex flex-col items-start">
                        {languageLabel ? <span className="text-[11px] font-medium text-white/55">{languageLabel}</span> : null}
                        {languageName ? <span className="text-[14px] font-semibold">{languageName}</span> : null}
                      </span>
                    </div>
                  ) : null}
                </div>
              ) : null}
              {bioUserId ? (
                <div className="mt-4"><ProfileBio userId={bioUserId} initialBio={bio} locale={locale} dark /></div>
              ) : bio?.trim() ? (
                <p className="mt-4 whitespace-pre-wrap break-words text-[14px] leading-relaxed text-white/85">{bio.trim()}</p>
              ) : null}
            </div>
          </div>
        ) : null}

        <button
          type="button"
          onClick={close}
          className="absolute right-4 top-[max(env(safe-area-inset-top),16px)] flex h-11 w-11 items-center justify-center rounded-full bg-black/40 text-white transition hover:bg-black/50 active:bg-black/60"
          aria-label={closeLabel}
        >
          <X size={24} strokeWidth={2.1} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
