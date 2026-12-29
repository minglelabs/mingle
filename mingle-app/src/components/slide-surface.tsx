"use client";

import { isLeftEdgeSwipeStart } from "@/lib/edge-swipe";
import { holdNativeAndroidBackCapability, registerNativeBackHandler } from "@/lib/native-back-handler";
import { useNativeBannerSuppression } from "@/lib/use-native-banner-suppression";
import { motion, useAnimationControls, useDragControls, type PanInfo } from "framer-motion";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type TouchEvent as ReactTouchEvent,
} from "react";

type NativeBridgeWindow = Window & {
  ReactNativeWebView?: {
    postMessage?: (message: string) => void;
  };
};

type SlideSurfaceProps = {
  open: boolean;
  ariaLabel: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  backdropClassName?: string;
  backdropFadeWithSurface?: boolean;
  style?: CSSProperties;
  role?: "dialog" | "main";
  zIndex?: number;
  nativeBackPriority?: number;
  transitionMode?: "animate" | "instant";
  /**
   * False for a surface that stays mounted while it is closed. Mounted open, it
   * was open when its page was left, so it is there at once on the way back
   * instead of coming in once more. Later it slides as ever.
   */
  slideInOnMount?: boolean;
  canClose?: boolean;
  onTouchStart?: (event: ReactTouchEvent<HTMLElement>) => void;
  onTouchEnd?: (event: ReactTouchEvent<HTMLElement>) => void;
  onTouchCancel?: (event: ReactTouchEvent<HTMLElement>) => void;
  onRequestClose?: () => boolean;
  onBackdropClick?: () => void;
  stopPropagation?: boolean;
};

const SURFACE_TRANSITION = {
  duration: 0.32,
  ease: [0.22, 1, 0.36, 1] as const,
};
const SURFACE_SWIPE_THRESHOLD_PX = 72;
const SURFACE_SWIPE_VELOCITY_PX_PER_SECOND = 650;
const EDGE_SWIPE_SCROLL_CLAIM_PX = 4;

const nativeSuppressedSurfaceTokens = new Set<string>();
let nativeSuppressionTokenSequence = 0;

function postNativeNavigationState(suppressEdgeSwipe: boolean): void {
  if (typeof window === "undefined") return;

  try {
    const bridgeWindow = window as NativeBridgeWindow;
    bridgeWindow.ReactNativeWebView?.postMessage(JSON.stringify({
      type: "native_navigation_state",
      payload: {
        canGoBack: window.history.length > 1,
        url: window.location.href,
        suppressEdgeSwipe,
      },
    }));
  } catch {
    // Browser navigation remains available if the native bridge is unavailable.
  }
}

/** A slide surface has asked the native shell to turn its own edge-swipe back off. */
export function isNativeEdgeSwipeSuppressed(): boolean {
  return nativeSuppressedSurfaceTokens.size > 0;
}

const nativeSuppressionListeners = new Set<() => void>();

/** Called whenever a surface turns the native edge-swipe off or back on (the iOS edge guard listens). */
export function subscribeNativeEdgeSwipeSuppression(listener: () => void): () => void {
  nativeSuppressionListeners.add(listener);
  return () => { nativeSuppressionListeners.delete(listener); };
}

function notifyNativeSuppressionListeners(): void {
  for (const listener of nativeSuppressionListeners) listener();
}

export function registerNativeEdgeSwipeSuppression(): () => void {
  const token = `slide-surface-${nativeSuppressionTokenSequence}`;
  nativeSuppressionTokenSequence += 1;
  nativeSuppressedSurfaceTokens.add(token);
  postNativeNavigationState(true);
  notifyNativeSuppressionListeners();

  return () => {
    nativeSuppressedSurfaceTokens.delete(token);
    postNativeNavigationState(nativeSuppressedSurfaceTokens.size > 0);
    notifyNativeSuppressionListeners();
  };
}

export default function SlideSurface({
  open,
  ariaLabel,
  onClose,
  children,
  className = "fixed inset-0 z-[100] flex min-h-0 w-full flex-col overflow-hidden bg-white text-slate-950 shadow-2xl",
  backdropClassName,
  backdropFadeWithSurface = true,
  style,
  role = "dialog",
  zIndex,
  nativeBackPriority = 20,
  transitionMode = "animate",
  slideInOnMount = true,
  canClose = true,
  onTouchStart,
  onTouchEnd,
  onTouchCancel,
  onRequestClose,
  onBackdropClick,
  stopPropagation = false,
}: SlideSurfaceProps) {
  // A layered screen (search, profile, notifications, menus, ...) never shows
  // the native ad banner. Only role="main" — the chat room itself — keeps it.
  useNativeBannerSuppression(open && role !== "main");
  const motionControls = useAnimationControls();
  const dragControls = useDragControls();
  const isMountedRef = useRef(false);
  const isLeavingRef = useRef(false);
  const surfaceRef = useRef<HTMLElement | null>(null);
  const edgeSwipeTouchActionRef = useRef<string | null>(null);
  const edgeSwipeStartPointRef = useRef<{ x: number; y: number } | null>(null);
  // Bumped by every edge-swipe start and every handleDragEnd, so the release
  // safety net below can tell whether framer-motion settled the gesture.
  const edgeSwipeGestureSequenceRef = useRef(0);
  const releaseSettleFrameRef = useRef<number | null>(null);
  // Fingers still on the surface after the last touch event (a second finger
  // lifting must not end the first finger's drag).
  const activeTouchCountRef = useRef(0);
  // The live `open`: the safety net runs two frames after the release, and a
  // tap on the back button (inside the edge zone) can close the surface by then.
  const openRef = useRef(open);
  useLayoutEffect(() => {
    openRef.current = open;
  }, [open]);
  const [edgeSwipeActive, setEdgeSwipeActive] = useState(false);
  const [viewportWidth, setViewportWidth] = useState(1);
  // True once a closed surface has finished sliding out. On PC web the app is
  // a centered 400px column, so "off-screen to the right" is still inside the
  // browser window; a parked surface is hidden instead of showing beside it.
  const [parked, setParked] = useState(!open);
  if (open && parked) setParked(false);

  useEffect(() => {
    isMountedRef.current = true;
    const syncViewportWidth = () => setViewportWidth(Math.max(1, window.innerWidth));
    syncViewportWidth();
    window.addEventListener("resize", syncViewportWidth);

    return () => {
      isMountedRef.current = false;
      window.removeEventListener("resize", syncViewportWidth);
    };
  }, []);

  useEffect(() => {
    const transition = transitionMode === "instant"
      ? { duration: 0 }
      : SURFACE_TRANSITION;

    if (!open) {
      isLeavingRef.current = false;
      let cancelled = false;
      void motionControls.start({ x: "100%", transition }).then(() => {
        if (!cancelled && isMountedRef.current) setParked(true);
      });
      return () => {
        cancelled = true;
      };
    }

    isLeavingRef.current = false;
    const frameId = window.requestAnimationFrame(() => {
      if (!isMountedRef.current) return;
      void motionControls.start({ x: 0, transition });
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [motionControls, open, transitionMode]);

  useEffect(() => {
    if (!open) return;
    return registerNativeEdgeSwipeSuppression();
  }, [open]);

  const requestClose = useCallback(async () => {
    if (!open || !canClose || isLeavingRef.current || !isMountedRef.current) return;
    if (onRequestClose && !onRequestClose()) {
      void motionControls.start({ x: 0, transition: SURFACE_TRANSITION });
      return;
    }
    isLeavingRef.current = true;
    if (transitionMode !== "instant") {
      await motionControls.start({ x: "100%", transition: SURFACE_TRANSITION });
    }
    if (isMountedRef.current) onClose();
  }, [canClose, motionControls, onClose, onRequestClose, open, transitionMode]);

  useEffect(() => registerNativeBackHandler(() => {
    if (!open || !canClose) return false;
    void requestClose();
    return true;
  }, nativeBackPriority), [canClose, nativeBackPriority, open, requestClose]);

  // An open surface closes on Android back even when the tab under it has no history.
  useEffect(() => {
    if (!open || !canClose) return;
    return holdNativeAndroidBackCapability();
  }, [canClose, open]);

  const prepareEdgeSwipeTouchAction = useCallback((
    surfaceNode: HTMLElement,
    clientX: number,
    clientY: number,
  ) => {
    if (!open || !canClose || !isLeftEdgeSwipeStart(clientX)) return false;
    surfaceRef.current = surfaceNode;
    edgeSwipeStartPointRef.current = { x: clientX, y: clientY };
    edgeSwipeGestureSequenceRef.current += 1;
    if (edgeSwipeTouchActionRef.current === null) {
      edgeSwipeTouchActionRef.current = surfaceNode.style.touchAction;
    }
    // Reserve the edge gesture for the slide surface before the browser can
    // classify a diagonal touch as a vertical scroll. The rest of the surface
    // keeps its configured pan-y behavior.
    surfaceNode.style.touchAction = "none";
    setEdgeSwipeActive(true);
    return true;
  }, [canClose, open]);

  const handlePointerDown = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    if (!prepareEdgeSwipeTouchAction(event.currentTarget, event.clientX, event.clientY)) return;
    dragControls.start(event);
  }, [dragControls, prepareEdgeSwipeTouchAction]);

  useEffect(() => () => {
    if (releaseSettleFrameRef.current !== null) {
      window.cancelAnimationFrame(releaseSettleFrameRef.current);
    }
  }, []);

  // Safety net for a released edge swipe. Only framer-motion's onDragEnd
  // (handleDragEnd) puts the surface back, and it does not always run: iOS can
  // cancel the touch before framer counts it as a drag, and onDragEnd is skipped
  // then. The surface would stay where the finger left it, half slid out over a
  // live screen. Two frames after the release (onDragEnd runs in framer's
  // postRender of the next frame) a gesture nobody settled snaps back to 0.
  const scheduleReleasedEdgeSwipeSettle = useCallback(() => {
    const gestureSequence = edgeSwipeGestureSequenceRef.current;
    if (releaseSettleFrameRef.current !== null) {
      window.cancelAnimationFrame(releaseSettleFrameRef.current);
    }
    releaseSettleFrameRef.current = window.requestAnimationFrame(() => {
      releaseSettleFrameRef.current = window.requestAnimationFrame(() => {
        releaseSettleFrameRef.current = null;
        if (
          !isMountedRef.current
          || isLeavingRef.current
          || !openRef.current
          || activeTouchCountRef.current > 0
          || edgeSwipeGestureSequenceRef.current !== gestureSequence
        ) {
          return;
        }
        // framer may still think the finger is down (it never saw the release);
        // a live drag would pull the surface back to the finger's last spot.
        dragControls.cancel();
        void motionControls.start({ x: 0, transition: SURFACE_TRANSITION });
      });
    });
  }, [dragControls, motionControls]);

  const restoreEdgeSwipeTouchAction = useCallback(() => {
    const wasEdgeSwipe = edgeSwipeStartPointRef.current !== null;
    const surfaceNode = surfaceRef.current;
    if (surfaceNode && edgeSwipeTouchActionRef.current !== null) {
      surfaceNode.style.touchAction = edgeSwipeTouchActionRef.current;
    }
    edgeSwipeTouchActionRef.current = null;
    surfaceRef.current = null;
    edgeSwipeStartPointRef.current = null;
    setEdgeSwipeActive(false);
    if (wasEdgeSwipe) scheduleReleasedEdgeSwipeSettle();
  }, [scheduleReleasedEdgeSwipeSettle]);

  const shouldPreventEdgeScroll = useCallback((clientX: number, clientY: number) => {
    if (!edgeSwipeActive) return false;
    const startPoint = edgeSwipeStartPointRef.current;
    if (!startPoint) return false;
    return Math.max(
      Math.abs(clientX - startPoint.x),
      Math.abs(clientY - startPoint.y),
    ) >= EDGE_SWIPE_SCROLL_CLAIM_PX;
  }, [edgeSwipeActive]);

  useEffect(() => {
    if (!edgeSwipeActive || !surfaceRef.current) return;
    const surfaceNode = surfaceRef.current;
    const handleNativeTouchMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (touch && shouldPreventEdgeScroll(touch.clientX, touch.clientY)) {
        event.preventDefault();
      }
    };
    surfaceNode.addEventListener("touchmove", handleNativeTouchMove, { passive: false });
    return () => {
      surfaceNode.removeEventListener("touchmove", handleNativeTouchMove);
    };
  }, [edgeSwipeActive, shouldPreventEdgeScroll]);

  const handleDragEnd = useCallback((_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (!open || !canClose || !isMountedRef.current || isLeavingRef.current) return;
    restoreEdgeSwipeTouchAction();
    // framer settled this gesture: the release safety net must not undo a close.
    edgeSwipeGestureSequenceRef.current += 1;
    const threshold = Math.max(SURFACE_SWIPE_THRESHOLD_PX, viewportWidth * 0.2);
    if (info.offset.x >= threshold || info.velocity.x >= SURFACE_SWIPE_VELOCITY_PX_PER_SECOND) {
      void requestClose();
      return;
    }
    void motionControls.start({ x: 0, transition: SURFACE_TRANSITION });
  }, [canClose, motionControls, open, requestClose, restoreEdgeSwipeTouchAction, viewportWidth]);

  const surface = (
    <motion.main
      initial={{ x: open && (transitionMode === "instant" || !slideInOnMount) ? 0 : "100%" }}
      animate={motionControls}
      drag="x"
      dragControls={dragControls}
      dragListener={false}
      dragConstraints={{ left: 0, right: viewportWidth }}
      dragElastic={0.08}
      dragMomentum={false}
      onPointerDown={(event) => {
        if (stopPropagation) event.stopPropagation();
        handlePointerDown(event);
      }}
      onPointerMove={(event) => {
        if (shouldPreventEdgeScroll(event.clientX, event.clientY)) event.preventDefault();
      }}
      onPointerUp={restoreEdgeSwipeTouchAction}
      onPointerCancel={restoreEdgeSwipeTouchAction}
      onDragEnd={handleDragEnd}
      onTouchStart={(event) => {
        if (stopPropagation) event.stopPropagation();
        activeTouchCountRef.current = event.touches.length;
        const touch = event.touches[0];
        if (touch) prepareEdgeSwipeTouchAction(event.currentTarget, touch.clientX, touch.clientY);
        onTouchStart?.(event);
      }}
      onTouchMove={(event) => {
        const touch = event.touches[0];
        if (touch && shouldPreventEdgeScroll(touch.clientX, touch.clientY)) event.preventDefault();
      }}
      onTouchEnd={(event) => {
        if (stopPropagation) event.stopPropagation();
        activeTouchCountRef.current = event.touches?.length ?? 0;
        restoreEdgeSwipeTouchAction();
        onTouchEnd?.(event);
      }}
      onTouchCancel={(event) => {
        if (stopPropagation) event.stopPropagation();
        activeTouchCountRef.current = event.touches?.length ?? 0;
        restoreEdgeSwipeTouchAction();
        onTouchCancel?.(event);
      }}
      onClick={stopPropagation ? (event) => event.stopPropagation() : undefined}
      className={className}
      style={{
        ...style,
        ...(edgeSwipeActive ? { touchAction: "none" } : {}),
        // A closed surface waits just off-screen to the right; its drop
        // shadow would otherwise bleed into the visible edge of the app.
        ...(open ? {} : { boxShadow: "none" }),
        ...(!open && parked ? { visibility: "hidden" as const } : {}),
        ...(zIndex === undefined ? {} : { zIndex }),
      }}
      role={role}
      aria-modal={role === "dialog" ? true : undefined}
      aria-label={ariaLabel}
      aria-hidden={!open}
      inert={!open}
      data-slide-surface="true"
    >
      {children}
    </motion.main>
  );

  if (!backdropClassName) return surface;

  return (
    <div
      className={backdropClassName}
      onClick={onBackdropClick ? () => onBackdropClick() : undefined}
      style={{
        pointerEvents: open ? "auto" : "none",
        opacity: backdropFadeWithSurface && !open ? 0 : 1,
      }}
      aria-hidden={!open}
      data-slide-surface-backdrop="true"
    >
      {surface}
    </div>
  );
}
