import { describe, expect, it } from "vitest";
import type { FeedPostDto } from "@/lib/feed-post-dto";
import { canSwapExplorePage, EXPLORE_REFRESH_AFTER_MS, isExplorePageStale } from "@/components/explore/explore-refresh";
import { appendCyclePage, createCycleList, replaceCycleListTail } from "./feed-list";
import {
  FEED_LIST_CACHE_TTL_MS,
  FEED_LIST_STALE_MAX_MS,
  resumeFeedList,
  resumeStaleFeedList,
  type FeedListCacheEntry,
} from "./use-feed-source";

const post = (id: string) => ({ id, author: { id: `author-${id}` } }) as unknown as FeedPostDto;
const ids = (entries: { post: FeedPostDto }[]) => entries.map((entry) => entry.post.id);

// Owner, 2026-12-02: switching tabs meant waiting for a loading screen.
describe("the feed tab opens on the kept list, even past the snapshot's 10 minutes", () => {
  const now = 1_000_000_000;
  const kept = (ageMs: number): FeedListCacheEntry => ({
    list: createCycleList([post("a"), post("b"), post("c")]),
    cursor: "old-cursor",
    hasMore: true,
    savedAt: now - ageMs,
  });

  it("resumes an older list from the remembered post, up to the stale limit", () => {
    const old = kept(FEED_LIST_CACHE_TTL_MS + 1);
    expect(resumeFeedList(old, "b", now)).toBeNull();
    expect(ids(resumeStaleFeedList(old, "b", now)!.list.entries)).toEqual(["b", "c"]);
    // A list still inside its TTL is the normal resume's job; a very old one loads normally.
    expect(resumeStaleFeedList(kept(1000), "b", now)).toBeNull();
    expect(resumeStaleFeedList(kept(FEED_LIST_STALE_MAX_MS + 1), "b", now)).toBeNull();
    expect(resumeStaleFeedList(old, "gone", now)).toBeNull();
    expect(resumeStaleFeedList(undefined, "b", now)).toBeNull();
  });

  it("keeps what was read and swaps what comes after for the fresh page", () => {
    const list = createCycleList([post("a"), post("b"), post("c"), post("d")]);
    // The reader is on the second post when the fresh page arrives.
    const next = replaceCycleListTail(list, 2, [post("x"), post("b"), post("y")]);
    expect(ids(next.entries)).toEqual(["a", "b", "x", "y"]);
    // The posts on screen keep their keys, so nothing remounts.
    expect(next.entries.slice(0, 2)).toEqual(list.entries.slice(0, 2));
    expect(new Set(next.entries.map((entry) => entry.key)).size).toBe(4);

    // The next page continues the fresh list; a kept post coming again gets its own key.
    const more = appendCyclePage(next, [post("z"), post("a")]);
    expect(ids(more.entries)).toEqual(["a", "b", "x", "y", "z", "a"]);
    expect(new Set(more.entries.map((entry) => entry.key)).size).toBe(6);
  });

  it("never drops the post on screen", () => {
    const list = createCycleList([post("a"), post("b")]);
    expect(ids(replaceCycleListTail(list, 0, [post("x")]).entries)).toEqual(["a", "x"]);
  });
});

describe("the explore tab reads its kept list again behind the screen", () => {
  it("only once the kept list is a couple of minutes old", () => {
    expect(isExplorePageStale(undefined, 5000)).toBe(true);
    expect(isExplorePageStale(1000, 1000 + EXPLORE_REFRESH_AFTER_MS - 1)).toBe(false);
    expect(isExplorePageStale(1000, 1000 + EXPLORE_REFRESH_AFTER_MS)).toBe(true);
  });

  it("does not swap the list under someone who scrolled down", () => {
    expect(canSwapExplorePage(0)).toBe(true);
    expect(canSwapExplorePage(600)).toBe(false);
  });
});
