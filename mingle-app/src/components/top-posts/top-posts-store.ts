"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useStaffViewer } from "@/components/use-staff-viewer";

/**
 * The posts staff chose to be seen first ("상위 노출"), for the staff controls
 * in the app: the post "⋯" menu and picking many on a grid. Read once per page
 * load, and only for staff; `/admin/api/top-posts` refuses everyone else.
 */
const ENDPOINT = "/admin/api/top-posts";
/** The endpoint's cap per change. */
const MAX_POSTS_PER_CHANGE = 200;

export type TopPostSegment = "ko" | "foreign";
export type TopPosts = Record<TopPostSegment, ReadonlySet<string>>;
export type TopPostChange = { postIds: readonly string[]; segments: readonly TopPostSegment[]; action: "add" | "remove" };
export type TopPostChangeResult = { changed: number; skipped: number; minors: number };

let current: TopPosts | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function publish(body: { ko?: unknown; foreign?: unknown }): void {
  const ids = (value: unknown) => new Set(Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : []);
  current = { ko: ids(body.ko), foreign: ids(body.foreign) };
  for (const listener of listeners) listener();
}

function load(): void {
  if (current || loading) return;
  loading = fetch(ENDPOINT, { cache: "no-store" })
    .then(async (response) => { if (response.ok) publish(await response.json()); })
    .catch(() => {})
    // Not read: asked again by the next control that mounts.
    .finally(() => { loading = null; });
}

/** Reads the pools again (another staff member may have changed them); what was known when that fails. */
export async function reloadTopPosts(): Promise<TopPosts | null> {
  await loading;
  try {
    const response = await fetch(ENDPOINT, { cache: "no-store" });
    if (response.ok) publish(await response.json());
  } catch {
    // Offline: the pools as last read.
  }
  return current;
}

/** Every post in a pool: the tiles that are checked when picking starts. */
export function allTopPosts(posts: TopPosts): Set<string> {
  return new Set([...posts.ko, ...posts.foreign]);
}

/** What the checks on the tiles ask for: newly checked posts go in, posts that lost their check come out, the rest stays. */
export function checkedChanges(posts: TopPosts, checked: ReadonlySet<string>): { added: string[]; removed: string[] } {
  const before = allTopPosts(posts);
  return {
    added: [...checked].filter((id) => !before.has(id)),
    removed: [...before].filter((id) => !checked.has(id)),
  };
}

/** Throws when the change was not saved (part of a very long one may have been). */
export async function changeTopPosts({ postIds, segments, action }: TopPostChange): Promise<TopPostChangeResult> {
  const result = { changed: 0, skipped: 0, minors: 0 };
  for (let start = 0; start < postIds.length; start += MAX_POSTS_PER_CHANGE) {
    const batch = postIds.slice(start, start + MAX_POSTS_PER_CHANGE);
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ postIds: batch, segments, action }),
    });
    if (!response.ok) throw new Error("top_posts_change_failed");
    const body = (await response.json()) as { ko?: unknown; foreign?: unknown; skipped?: number; minors?: number };
    publish(body);
    result.skipped += body.skipped ?? 0;
    result.minors += body.minors ?? 0;
    result.changed += batch.length - (body.skipped ?? 0);
  }
  return result;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** The pools for a staff reader; null for everyone else and until they are read. */
export function useTopPosts(enabled: boolean): TopPosts | null {
  const staff = useStaffViewer(enabled);
  const posts = useSyncExternalStore(subscribe, () => current, () => null);
  useEffect(() => { if (staff) load(); }, [staff]);
  return staff ? posts : null;
}

/** "상위", "상위 한국인", "상위 외국인", or null for a post in no pool. */
export function topPostLabel(posts: TopPosts, postId: string): string | null {
  const ko = posts.ko.has(postId);
  const foreign = posts.foreign.has(postId);
  if (ko && foreign) return "상위";
  return ko ? "상위 한국인" : foreign ? "상위 외국인" : null;
}

/** What a finished change says to staff. */
export function topPostChangeMessage(action: "add" | "remove", result: TopPostChangeResult): string {
  if (action === "remove") return `${result.changed}개를 상위 노출에서 뺐어요.`;
  return [
    `${result.changed}개를 상위 노출에 넣었어요.`,
    result.skipped > 0 ? `공개 글이 아닌 ${result.skipped}개는 뺐어요.` : "",
    result.minors > 0 ? `미성년자 글이 ${result.minors}개 있어요.` : "",
  ].filter(Boolean).join(" ");
}
