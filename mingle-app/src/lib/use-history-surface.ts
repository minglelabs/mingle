"use client";

import { useCallback, useRef, useSyncExternalStore } from "react";
import {
  pushSlideSurfaceHistory,
  readSlideSurfaceHistory,
  type SlideSurfaceHistoryEntry,
} from "@/lib/slide-surface-history";

/** Opening a screen adds a history entry, which the browser does not announce. */
const HISTORY_SURFACE_EVENT = "mingle:history-surface";
/** How long a step back may take to arrive. */
const CLOSE_SETTLE_MS = 700;

function positionOf(entries: SlideSurfaceHistoryEntry[], scope: string, id: string): number {
  return entries.map((entry) => entry.scope === scope && entry.id === id).lastIndexOf(true);
}

/** What the current history entry says about the screen: its value ("" for one without), or null when it is closed there. */
export function readHistorySurface(scope: string, id: string): string | null {
  const entries = readSlideSurfaceHistory(window.history.state);
  const position = positionOf(entries, scope, id);
  return position < 0 ? null : entries[position].value ?? "";
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("popstate", onChange);
  window.addEventListener(HISTORY_SURFACE_EVENT, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(HISTORY_SURFACE_EVENT, onChange);
  };
}

export type HistorySurface = {
  /** Null while it is closed. */
  value: string | null;
  open: (value?: string) => void;
  close: () => void;
};

/**
 * A screen that lies over its page and has a history entry of its own, and
 * that entry alone says whether it is open. So going back closes it, and coming
 * back to the page from something opened on it finds it open again. Kept in the
 * page's state it was gone by then: the page had been built anew, and the swipe
 * back led past the screen it had started from (owner, 2026-12-29).
 */
export function useHistorySurface(scope: string, id: string): HistorySurface {
  const value = useSyncExternalStore(subscribe, () => readHistorySurface(scope, id), () => null);
  const closedAtRef = useRef(Number.NEGATIVE_INFINITY);

  const open = useCallback((nextValue?: string) => {
    closedAtRef.current = Number.NEGATIVE_INFINITY;
    if (readHistorySurface(scope, id) !== null) return;
    pushSlideSurfaceHistory({ scope, id, ...(nextValue === undefined ? {} : { value: nextValue }) });
    window.dispatchEvent(new Event(HISTORY_SURFACE_EVENT));
  }, [id, scope]);

  const close = useCallback(() => {
    const entries = readSlideSurfaceHistory(window.history.state);
    const position = positionOf(entries, scope, id);
    if (position < 0) {
      // Its entry was written over (the page moved to another address): only the screen is left to close.
      window.dispatchEvent(new Event(HISTORY_SURFACE_EVENT));
      return;
    }
    // A second tap before the first one's step back has arrived would leave the page too.
    if (performance.now() - closedAtRef.current < CLOSE_SETTLE_MS) return;
    closedAtRef.current = performance.now();
    window.history.go(position - entries.length);
  }, [id, scope]);

  return { value, open, close };
}
