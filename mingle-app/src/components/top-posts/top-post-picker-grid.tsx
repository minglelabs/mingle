"use client";

import { Loader2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import PostGrid, { type PostGridProps } from "@/components/search/post-grid";
import { holdNativeAndroidBackCapability, registerNativeBackHandler } from "@/lib/native-back-handler";
import { allTopPosts, changeTopPosts, checkedChanges, reloadTopPosts, topPostChangeMessage, topPostLabel, useTopPosts, type TopPostSegment } from "./top-posts-store";
import { useGridSweep } from "./use-grid-sweep";

const BOTH: readonly TopPostSegment[] = ["ko", "foreign"];
const NOTHING: ReadonlySet<string> = new Set();

export type TopPostPickerGridProps = PostGridProps & {
  /** Where "선택" stays while the grid scrolls: under what already sticks to the top of the list. */
  stickyTopPx?: number;
};

/**
 * `PostGrid`, with a "선택" button for staff: tap tiles or stroke across them
 * as in the phone's photo library. The posts seen first are checked from the
 * start; a new check puts a post among them, a check taken off takes it out
 * (owner, 2026-12-29). For everyone else it is `PostGrid`.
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

  async function start() {
    setMessage(null);
    setBusy(true);
    const pools = await reloadTopPosts();
    setBusy(false);
    if (pools) setSelected(allTopPosts(pools));
  }

  const { added, removed } = topPosts && selected ? checkedChanges(topPosts, selected) : { added: [], removed: [] };

  /** `segments`: who the newly checked posts are for; the others keep their readers. */
  async function apply(segments: readonly TopPostSegment[]) {
    setBusy(true);
    try {
      const messages: string[] = [];
      if (removed.length > 0) messages.push(topPostChangeMessage("remove", await changeTopPosts({ postIds: removed, segments: BOTH, action: "remove" })));
      if (added.length > 0) messages.push(topPostChangeMessage("add", await changeTopPosts({ postIds: added, segments, action: "add" })));
      setMessage(messages.join(" "));
      setSelected(null);
    } catch {
      setMessage("저장하지 못했어요. 다시 눌러 주세요.");
    } finally {
      setBusy(false);
    }
  }

  const summary = [added.length > 0 ? `${added.length}개 추가` : "", removed.length > 0 ? `${removed.length}개 빼기` : ""].filter(Boolean).join(" · ");

  return (
    <div ref={gridRef} data-qa="top-post-picker" className={picking ? "select-none [-webkit-touch-callout:none]" : undefined}>
      {/* The grid keeps its place in the tree when the staff answer comes in, so it is not loaded twice. */}
      {topPosts ? <div className="sticky z-[5] flex h-0 justify-end pe-2" style={{ top: stickyTopPx }}>
        <button
          type="button"
          disabled={busy}
          onClick={() => { if (picking) setSelected(null); else void start(); }}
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
              if (label && !selected.has(post.id)) return <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[11px] font-bold text-white">빼기</span>;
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
                {summary || "체크하면 추가, 체크를 풀면 빠져요"}
              </p>
              {busy ? <Loader2 size={18} className="animate-spin text-gray-400" aria-hidden="true" /> : null}
            </div>
            <p className="mt-2 text-[12px] text-gray-500">
              {removed.length > 0 && added.length === 0 ? "체크를 푼 글은 한국인·외국인 모두에게서 빠져요" : "추가한 글을 보여줄 사람"}
            </p>
            {removed.length > 0 && added.length === 0 ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void apply(BOTH)}
                data-qa="top-post-remove"
                className="mt-1 h-11 w-full rounded-xl bg-rose-600 text-[14px] font-semibold text-white transition active:scale-[0.98] disabled:opacity-35"
              >
                {removed.length}개 상위 노출에서 빼기
              </button>
            ) : <div className="mt-1 grid grid-cols-3 gap-2">
              {([["한국인", ["ko"]], ["외국인", ["foreign"]], ["모두", BOTH]] as const).map(([label, segments]) => (
                <button
                  key={label}
                  type="button"
                  disabled={busy || added.length === 0}
                  onClick={() => void apply(segments)}
                  className="h-11 rounded-xl bg-slate-900 text-[14px] font-semibold text-white transition active:scale-[0.98] disabled:opacity-35"
                >
                  {label}
                </button>
              ))}
            </div>}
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
