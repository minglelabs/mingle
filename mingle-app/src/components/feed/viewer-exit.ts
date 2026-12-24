import { useEffect, useRef } from "react";

/**
 * Leaving the full-screen post viewer by hand (owner, 2026-12-24).
 *
 * - Pulling past the last or first post: with one post (or at either end of
 *   several) an up or down swipe had nowhere to go and the screen felt stuck.
 *   The post now follows the finger and the viewer goes back where it came from.
 * - From the left edge: a post's sideways photos took a swipe that began just
 *   beside the narrow strip kept for iOS's own back swipe
 *   (ios-edge-swipe-guard). A wider edge belongs to "back" here, whichever
 *   photo is on screen.
 */
export const VIEWER_EDGE_BACK_PX = 48;
/** The first few pixels say nothing about the direction; the browser starts scrolling after about ten. */
export const VIEWER_EXIT_DECIDE_PX = 4;
const EXIT_DISTANCE_PX = 90;
const EXIT_FLICK_DISTANCE_PX = 36;
const EXIT_FLICK_PX_PER_MS = 0.5;

export type ViewerExit = "up" | "down" | "right";

/** Which way out a drag is, or null when it belongs to the page (paging, photos, scrolling). */
export function viewerExitOf(drag: {
  startX: number;
  dx: number;
  dy: number;
  /** Nothing above: the first post, its text not scrolled. */
  atTop: boolean;
  /** Nothing below: the last post, its text read to the end. */
  atBottom: boolean;
}): ViewerExit | null {
  if (Math.abs(drag.dx) > Math.abs(drag.dy)) {
    return drag.dx > 0 && drag.startX <= VIEWER_EDGE_BACK_PX ? "right" : null;
  }
  if (drag.dy > 0) return drag.atTop ? "down" : null;
  return drag.dy < 0 && drag.atBottom ? "up" : null;
}

/** Whether letting go leaves: dragged far enough, or flicked. `distance` is along the way out. */
export function leavesViewer(distance: number, elapsedMs: number): boolean {
  if (distance >= EXIT_DISTANCE_PX) return true;
  return distance >= EXIT_FLICK_DISTANCE_PX && distance / Math.max(1, elapsedMs) >= EXIT_FLICK_PX_PER_MS;
}

/** Whether something between the touched element and the feed can still scroll up / down itself. */
function innerScroll(target: EventTarget | null, feed: HTMLElement): { up: boolean; down: boolean } {
  const room = { up: false, down: false };
  for (let node = target instanceof Element ? target : null; node && node !== feed; node = node.parentElement) {
    if (node.scrollHeight <= node.clientHeight + 1) continue;
    const overflow = getComputedStyle(node).overflowY;
    if (overflow !== "auto" && overflow !== "scroll") continue;
    if (node.scrollTop > 1) room.up = true;
    if (node.scrollTop + node.clientHeight < node.scrollHeight - 1) room.down = true;
  }
  return room;
}

export function useViewerExit({ feed, enabled, moreBelow, reducedMotion, onExit }: {
  feed: HTMLElement | null;
  enabled: boolean;
  /** More posts (or the sign-in gate) come after the last one loaded: the end is not the end yet. */
  moreBelow: boolean;
  reducedMotion: boolean;
  onExit: () => void;
}): void {
  const latest = useRef({ moreBelow, reducedMotion, onExit });
  useEffect(() => {
    latest.current = { moreBelow, reducedMotion, onExit };
  });

  useEffect(() => {
    if (!feed || !enabled) return;
    const root = feed.parentElement;
    let start: { x: number; y: number; at: number; atTop: boolean; atBottom: boolean } | null = null;
    let way: ViewerExit | null = null;
    let distance = 0;
    let leaving = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const show = (px: number, animate: boolean) => {
      const motion = animate && !latest.current.reducedMotion;
      const shift = way === "up" ? -px : px;
      feed.style.transition = motion ? "transform 200ms ease-out, border-radius 200ms ease-out" : "none";
      feed.style.transform = px > 0 ? (way === "right" ? `translateX(${shift}px)` : `translateY(${shift}px)`) : "";
      feed.style.borderRadius = px > 0 ? "22px" : "";
      // The screens it goes back to are light: no black gap beside the post.
      if (root) root.style.backgroundColor = px > 0 ? "white" : "";
      const header = root?.querySelector<HTMLElement>(":scope > header");
      if (header) header.style.opacity = px > 0 ? "0" : "";
    };
    const settle = () => {
      show(0, true);
      start = null;
      way = null;
      distance = 0;
    };

    const onStart = (event: TouchEvent) => {
      if (leaving) return;
      if (event.touches.length !== 1) {
        if (way) settle();
        start = null;
        return;
      }
      // Nowhere to go back to: opened straight from a link.
      if (window.history.length <= 1) return;
      const touch = event.touches[0];
      const inner = innerScroll(event.target, feed);
      start = {
        x: touch.clientX,
        y: touch.clientY,
        at: event.timeStamp,
        atTop: feed.scrollTop <= 1 && !inner.up,
        atBottom: !latest.current.moreBelow && feed.scrollTop + feed.clientHeight >= feed.scrollHeight - 2 && !inner.down,
      };
      way = null;
      distance = 0;
    };
    const onMove = (event: TouchEvent) => {
      if (!start || leaving) return;
      const dx = event.touches[0].clientX - start.x;
      const dy = event.touches[0].clientY - start.y;
      if (!way) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < VIEWER_EXIT_DECIDE_PX) return;
        way = viewerExitOf({ startX: start.x, dx, dy, atTop: start.atTop, atBottom: start.atBottom });
        // The browser already scrolls with this touch: leave it alone.
        if (!way || !event.cancelable) {
          way = null;
          start = null;
          return;
        }
      }
      if (event.cancelable) event.preventDefault();
      distance = Math.max(0, way === "right" ? dx : way === "down" ? dy : -dy);
      show(distance, false);
    };
    const onEnd = (event: TouchEvent) => {
      if (!start || !way) {
        start = null;
        return;
      }
      if (!leavesViewer(distance, event.timeStamp - start.at)) {
        settle();
        return;
      }
      leaving = true;
      start = null;
      show(way === "right" ? window.innerWidth : window.innerHeight, true);
      timer = setTimeout(() => {
        latest.current.onExit();
        // Going back did nothing: the post returns instead of an empty screen.
        timer = setTimeout(() => {
          leaving = false;
          settle();
        }, 1500);
      }, latest.current.reducedMotion ? 0 : 160);
    };
    // iOS's own back swipe takes the touch over by cancelling it: only one of the two goes back.
    const onCancel = () => {
      if (way && !leaving) settle();
      start = null;
    };

    feed.addEventListener("touchstart", onStart, { passive: true });
    feed.addEventListener("touchmove", onMove, { passive: false });
    feed.addEventListener("touchend", onEnd);
    feed.addEventListener("touchcancel", onCancel);
    return () => {
      clearTimeout(timer);
      if (way && !leaving) settle();
      feed.removeEventListener("touchstart", onStart);
      feed.removeEventListener("touchmove", onMove);
      feed.removeEventListener("touchend", onEnd);
      feed.removeEventListener("touchcancel", onCancel);
    };
  }, [feed, enabled]);
}
