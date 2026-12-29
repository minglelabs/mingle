/**
 * Picking a run of tiles with one stroke, as in the phone's photo library:
 * the first tile decides whether the stroke picks or unpicks, every tile
 * between it and the finger follows, and drawing back gives the tiles passed
 * their earlier state again.
 */
export type GridSweep = {
  /** What was picked before the stroke. */
  before: ReadonlySet<string>;
  anchorId: string;
  picks: boolean;
};

export function startGridSweep(selected: ReadonlySet<string>, anchorId: string): GridSweep {
  return { before: selected, anchorId, picks: !selected.has(anchorId) };
}

/** The selection with the finger over `currentId`; `order` is the grid's order. */
export function sweepSelection(sweep: GridSweep, order: readonly string[], currentId: string): Set<string> {
  const next = new Set(sweep.before);
  const anchor = order.indexOf(sweep.anchorId);
  const current = order.indexOf(currentId);
  if (anchor === -1 || current === -1) return next;
  for (const id of order.slice(Math.min(anchor, current), Math.max(anchor, current) + 1)) {
    if (sweep.picks) next.add(id);
    else next.delete(id);
  }
  return next;
}

const DECIDE_PX = 5;

/** Whether a finger that moved this far is picking (sideways) or scrolling; null while it is too early to tell. */
export function readStroke(deltaX: number, deltaY: number): "sweep" | "scroll" | null {
  if (Math.max(Math.abs(deltaX), Math.abs(deltaY)) < DECIDE_PX) return null;
  return Math.abs(deltaX) > Math.abs(deltaY) ? "sweep" : "scroll";
}

const EDGE_PX = 96;
const MAX_STEP_PX = 14;

/** How far to scroll per frame with the finger at `y`, near the top or the bottom of the list. */
export function edgeScrollStep(y: number, top: number, bottom: number): number {
  if (y < top + EDGE_PX) return -Math.ceil(MAX_STEP_PX * Math.min(1, (top + EDGE_PX - y) / EDGE_PX));
  if (y > bottom - EDGE_PX) return Math.ceil(MAX_STEP_PX * Math.min(1, (y - (bottom - EDGE_PX)) / EDGE_PX));
  return 0;
}
