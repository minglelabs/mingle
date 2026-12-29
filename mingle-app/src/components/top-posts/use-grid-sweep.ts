"use client";

import { useEffect, useRef, type RefObject } from "react";
import { isLeftEdgeSwipeStart } from "@/lib/edge-swipe";
import { edgeScrollStep, readStroke, startGridSweep, sweepSelection, type GridSweep } from "./grid-sweep";

/** The attribute a selectable tile carries its post id in (see PostGridTile). */
const TILE_ATTRIBUTE = "data-grid-post-id";

function tileIdAt(x: number, y: number): string | null {
  return document.elementFromPoint(x, y)?.closest(`[${TILE_ATTRIBUTE}]`)?.getAttribute(TILE_ATTRIBUTE) ?? null;
}

/**
 * While `active`, a sideways stroke over the tiles inside `gridRef` picks them
 * and near the top or bottom edge the list scrolls along. An up and down
 * movement still scrolls, a tap is still a tap, and a touch that starts at the
 * left edge is left to the swipe back.
 */
export function useGridSweep(input: {
  active: boolean;
  gridRef: RefObject<HTMLElement | null>;
  scrollContainerRef?: RefObject<HTMLElement | null>;
  /** The bar over the bottom of the list: the tiles end, and the list scrolls along, above it. */
  bottomBarRef?: RefObject<HTMLElement | null>;
  selected: ReadonlySet<string>;
  onChange: (selected: Set<string>) => void;
}): void {
  const { active, gridRef, scrollContainerRef, bottomBarRef } = input;
  const latest = useRef(input);
  useEffect(() => { latest.current = input; });

  useEffect(() => {
    const grid = gridRef.current;
    if (!active || !grid) return;
    let start: { x: number; y: number; id: string } | null = null;
    let sweep: GridSweep | null = null;
    let finger = { x: 0, y: 0 };
    let lastId: string | null = null;
    let frame = 0;

    /** The part of the list that is seen, top and bottom. */
    const listBounds = () => {
      const box = scrollContainerRef?.current?.getBoundingClientRect();
      return { top: box?.top ?? 0, bottom: Math.min(box?.bottom ?? window.innerHeight, bottomBarRef?.current?.getBoundingClientRect().top ?? Infinity) };
    };
    const pickUnderFinger = () => {
      // A finger past the end of the list picks the tile at its end.
      const { top, bottom } = listBounds();
      const id = tileIdAt(finger.x, Math.max(top + 4, Math.min(bottom - 4, finger.y)));
      if (!sweep || !id || id === lastId || !grid.querySelector(`[${TILE_ATTRIBUTE}="${CSS.escape(id)}"]`)) return;
      lastId = id;
      const order = [...grid.querySelectorAll(`[${TILE_ATTRIBUTE}]`)].map((tile) => tile.getAttribute(TILE_ATTRIBUTE)!);
      latest.current.onChange(sweepSelection(sweep, order, id));
    };
    const scrollAtEdge = () => {
      const container = scrollContainerRef?.current;
      if (!sweep || !container) return;
      const { top, bottom } = listBounds();
      const step = edgeScrollStep(finger.y, top, bottom);
      if (step !== 0) {
        container.scrollTop += step;
        pickUnderFinger();
      }
      frame = requestAnimationFrame(scrollAtEdge);
    };
    const end = () => {
      start = null;
      sweep = null;
      lastId = null;
      cancelAnimationFrame(frame);
    };
    const onStart = (event: TouchEvent) => {
      end();
      const touch = event.touches[0];
      if (event.touches.length !== 1 || !touch || isLeftEdgeSwipeStart(touch.clientX)) return;
      const id = tileIdAt(touch.clientX, touch.clientY);
      if (id) start = { x: touch.clientX, y: touch.clientY, id };
    };
    const onMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!start || !touch) return;
      if (event.touches.length !== 1) return end();
      if (!sweep) {
        const stroke = readStroke(touch.clientX - start.x, touch.clientY - start.y);
        if (stroke === null) return;
        // The browser already scrolls with this finger: not ours any more.
        if (stroke === "scroll" || !event.cancelable) return end();
        sweep = startGridSweep(latest.current.selected, start.id);
        finger = { x: start.x, y: start.y };
        pickUnderFinger();
        frame = requestAnimationFrame(scrollAtEdge);
      }
      if (event.cancelable) event.preventDefault();
      finger = { x: touch.clientX, y: touch.clientY };
      pickUnderFinger();
    };

    grid.addEventListener("touchstart", onStart, { passive: true });
    grid.addEventListener("touchmove", onMove, { passive: false });
    grid.addEventListener("touchend", end);
    grid.addEventListener("touchcancel", end);
    return () => {
      end();
      grid.removeEventListener("touchstart", onStart);
      grid.removeEventListener("touchmove", onMove);
      grid.removeEventListener("touchend", end);
      grid.removeEventListener("touchcancel", end);
    };
  }, [active, bottomBarRef, gridRef, scrollContainerRef]);
}
