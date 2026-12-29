"use client";

import { Loader2, Star } from "lucide-react";
import { useState } from "react";
import { changeTopPosts, useTopPosts, type TopPostSegment } from "./top-posts-store";

const ROWS: ReadonlyArray<{ segment: TopPostSegment; label: string }> = [
  { segment: "ko", label: "한국인에게 상위 노출" },
  { segment: "foreign", label: "외국인에게 상위 노출" },
];

/** Staff-only switches in the post "⋯" menu: whether the post is among those seen first. Nothing for anyone else. */
export default function TopPostMenuRows({ postId }: { postId: string }) {
  const posts = useTopPosts(true);
  const [busy, setBusy] = useState<TopPostSegment | null>(null);
  const [failed, setFailed] = useState(false);
  if (!posts) return null;

  async function toggle(segment: TopPostSegment, on: boolean) {
    setBusy(segment);
    setFailed(false);
    try {
      const result = await changeTopPosts({ postIds: [postId], segments: [segment], action: on ? "remove" : "add" });
      if (result.changed === 0) setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-1 border-t border-slate-100 pt-2">
      <p className="px-3 pb-1 text-[12px] font-semibold text-sky-600">운영진</p>
      {ROWS.map(({ segment, label }) => {
        const on = posts[segment].has(postId);
        return (
          <button
            key={segment}
            type="button"
            role="switch"
            aria-checked={on}
            disabled={busy !== null}
            onClick={() => void toggle(segment, on)}
            className="flex h-14 w-full items-center gap-3.5 rounded-xl px-3 text-left text-[15px] font-medium text-slate-900 transition active:bg-gray-100 disabled:opacity-50"
          >
            {busy === segment
              ? <Loader2 size={19} className="animate-spin text-slate-500" aria-hidden="true" />
              : <Star size={19} className={on ? "fill-amber-400 text-amber-400" : "text-slate-500"} aria-hidden="true" />}
            <span className="min-w-0 flex-1">{label}</span>
            <span className={`relative h-7 w-12 shrink-0 rounded-full transition ${on ? "bg-amber-400" : "bg-gray-200"}`} aria-hidden="true">
              <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-6" : "left-1"}`} />
            </span>
          </button>
        );
      })}
      {failed ? <p className="px-3 pb-1 text-[13px] text-red-500" role="alert">저장하지 못했어요. 공개된 글만 넣을 수 있어요.</p> : null}
    </div>
  );
}
