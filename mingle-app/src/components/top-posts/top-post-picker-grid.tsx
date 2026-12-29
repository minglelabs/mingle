"use client";

import { Loader2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import PostGrid, { type PostGridProps } from "@/components/search/post-grid";
import { holdNativeAndroidBackCapability, registerNativeBackHandler } from "@/lib/native-back-handler";
import { changeTopPosts, topPostChangeMessage, topPostLabel, useTopPosts, type TopPostChange, type TopPostSegment } from "./top-posts-store";
import { useGridSweep } from "./use-grid-sweep";

const BOTH: readonly TopPostSegment[] = ["ko", "foreign"];
const NOTHING: ReadonlySet<string> = new Set();

export type TopPostPickerGridProps = PostGridProps & {
  /** Where "선택" stays while the grid scrolls: under what already sticks to the top of the list. */
  stickyTopPx?: number;
};

/**
 * `PostGrid`, with a "선택" button for staff: tap tiles or stroke across them
 * as in the phone's photo library, then put them all among the posts seen
 * first (or take them out) at once. For everyone else it is `PostGrid`.
 */
export default function TopPostPickerGrid({ stickyTopPx = 8, ...grid }: TopPostPickerGridProps) {
  const topPosts = useTopPosts(true);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const picking = topPosts !== null && selected !== null;

  // Another list (a new search): what was picked is not on the screen any more.
  const [scope, setScope] = useState(grid.scrollScope);
  if (scope !== grid.scrollScope) {
    setScope(grid.scrollScope);
    setSelected(null);
  }

  const change = useCallback((next: Set<string>) => setSelected((current) => (current ? next : null)), []);
  useGridSweep({
    active: picking && !busy,
    gridRef,
    scrollContainerRef: grid.scrollContainerRef,
    bottomBarRef: barRef,
    selected: selected ?? NOTHING,
    onChange: change,
  });

  useEffect(() => {
    if (!picking) return;
    const release = holdNativeAndroidBackCapability();
    const unregister = registerNativeBackHandler(() => { setSelected(null); return true; }, 60);
    return () => { unregister(); release(); };
  }, [picking]);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(null), 4000);
    return () => window.clearTimeout(timer);
  }, [message]);

  const toggle = useCallback((postId: string) => setSelected((current) => {
    if (!current) return current;
    const next = new Set(current);
    if (!next.delete(postId)) next.add(postId);
    return next;
  }), []);

  async function apply(action: TopPostChange["action"], segments: readonly TopPostSegment[]) {
    if (!selected || selected.size === 0) return;
    setBusy(true);
    try {
      const result = await changeTopPosts({ postIds: [...selected], segments, action });
      setMessage(topPostChangeMessage(action, result));
      setSelected(null);
    } catch {
      setMessage("저장하지 못했어요. 다시 눌러 주세요.");
    } finally {
      setBusy(false);
    }
  }

  const count = selected?.size ?? 0;
  const canApply = count > 0 && !busy;
  const picksIncluded = topPosts !== null && selected !== null && [...selected].some((id) => topPosts.ko.has(id) || topPosts.foreign.has(id));

  return (
    <div ref={gridRef} data-qa="top-post-picker" className={picking ? "select-none [-webkit-touch-callout:none]" : undefined}>
      {/* The grid keeps its place in the tree when the staff answer comes in, so it is not loaded twice. */}
      {topPosts ? <div className="sticky z-[5] flex h-0 justify-end pe-2" style={{ top: stickyTopPx }}>
        <button
          type="button"
          disabled={busy}
          onClick={() => { setMessage(null); setSelected(picking ? null : new Set()); }}
          data-qa="top-post-select"
          className="mt-2 h-9 rounded-full bg-black/65 px-4 text-[14px] font-semibold text-white shadow-md backdrop-blur-sm transition active:scale-95"
        >
          {picking ? "취소" : "선택"}
        </button>
      </div> : null}

      <PostGrid
        {...grid}
        onSelectPost={picking ? toggle : grid.onSelectPost}
        selectedIds={picking ? selected : undefined}
        renderBadge={topPosts && picking
          ? (post) => {
              const label = topPostLabel(topPosts, post.id);
              return label ? <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[11px] font-bold text-slate-900">{label}</span> : null;
            }
          : grid.renderBadge}
      />

      {picking ? (
        <>
          {/* The last row can be scrolled out from under the bar. */}
          <div className="h-44" aria-hidden="true" />
          <div
            ref={barRef}
            role="toolbar"
            aria-label="상위 노출"
            className="fixed inset-x-0 bottom-0 z-[60] border-t border-gray-200 bg-white px-4 pt-3 shadow-[0_-4px_16px_rgba(0,0,0,0.08)]"
            style={{ paddingBottom: "max(env(safe-area-inset-bottom, 0px), 12px)" }}
          >
            <div className="flex h-8 items-center justify-between">
              <p className="text-[15px] font-semibold text-slate-900" aria-live="polite">
                {count > 0 ? `${count}개 선택` : "글을 누르거나 옆으로 쓸어서 고르세요"}
              </p>
              {busy ? <Loader2 size={18} className="animate-spin text-gray-400" aria-hidden="true" /> : null}
              {!busy && picksIncluded ? (
                <button type="button" onClick={() => void apply("remove", BOTH)} className="h-8 rounded-full px-3 text-[14px] font-semibold text-rose-600 transition active:bg-rose-50">
                  상위 노출에서 빼기
                </button>
              ) : null}
            </div>
            <p className="mt-2 text-[12px] text-gray-500">상위 노출로 보여줄 사람</p>
            <div className="mt-1 grid grid-cols-3 gap-2">
              {([["한국인", ["ko"]], ["외국인", ["foreign"]], ["모두", BOTH]] as const).map(([label, segments]) => (
                <button
                  key={label}
                  type="button"
                  disabled={!canApply}
                  onClick={() => void apply("add", segments)}
                  className="h-11 rounded-xl bg-slate-900 text-[14px] font-semibold text-white transition active:scale-[0.98] disabled:opacity-35"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </>
      ) : null}

      {message ? (
        <div className="pointer-events-none fixed inset-x-0 z-[70] flex justify-center px-4" style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 170px)" }}>
          <p role="status" className="rounded-2xl bg-black/80 px-4 py-2 text-center text-[14px] font-medium text-white">{message}</p>
        </div>
      ) : null}
    </div>
  );
}
