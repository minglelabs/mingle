import { afterEach, describe, expect, it } from "vitest";
import type { FeedPostDto } from "@/lib/feed-post-dto";
import {
  forgetGridSnapshot,
  readGridSnapshot,
  readPeopleSnapshot,
  rememberGridSnapshot,
  rememberPeopleSnapshot,
  updateGridSnapshots,
  resetSearchSnapshotsForTest,
  SNAPSHOT_MAX_AGE_MS,
} from "./search-session-cache";

describe("search-session-cache", () => {
  afterEach(() => resetSearchSnapshotsForTest());

  it("restores the people results and post tiles of a query", () => {
    rememberPeopleSnapshot({ query: "mina", people: [{ id: "u1" } as never], hasMore: true });
    rememberGridSnapshot("search-posts:mina", { posts: [{ id: "p1" } as unknown as FeedPostDto], cursor: "c2" });
    expect(readPeopleSnapshot("mina")).toEqual({ query: "mina", people: [{ id: "u1" }], hasMore: true });
    expect(readGridSnapshot("search-posts:mina")).toEqual({ posts: [{ id: "p1" }], cursor: "c2" });
    expect(readPeopleSnapshot("other")).toBeNull();
  });

  it("forgets one grid when it is opened anew", () => {
    rememberGridSnapshot("my-posts:liked", { posts: [{ id: "p1" } as unknown as FeedPostDto], cursor: null });
    rememberGridSnapshot("my-posts:trash", { posts: [{ id: "p2" } as unknown as FeedPostDto], cursor: null });
    forgetGridSnapshot("my-posts:liked");
    expect(readGridSnapshot("my-posts:liked")).toBeNull();
    expect(readGridSnapshot("my-posts:trash")?.posts).toEqual([{ id: "p2" }]);
  });

  it("carries a post's change into every grid that shows it, and takes a deleted one out", () => {
    const grid = (...posts: Partial<FeedPostDto>[]) => ({ posts: posts as FeedPostDto[], cursor: "c" });
    rememberGridSnapshot("my-posts:liked", grid({ id: "p1", likedByMe: true }, { id: "p2", likedByMe: true }));
    rememberGridSnapshot("explore-posts", grid({ id: "p3" }));
    rememberPeopleSnapshot({ query: "p1", people: [], hasMore: false });

    updateGridSnapshots((post) => (post.id === "p2" ? { ...post, likedByMe: false } : post));
    updateGridSnapshots((post) => (post.id === "p1" ? null : post));

    expect(readGridSnapshot("my-posts:liked")).toEqual(grid({ id: "p2", likedByMe: false }));
    expect(readGridSnapshot("explore-posts")).toEqual(grid({ id: "p3" }));
    expect(readPeopleSnapshot("p1")).not.toBeNull();
  });

  it("expires old snapshots", () => {
    rememberPeopleSnapshot({ query: "mina", people: [], hasMore: false });
    expect(readPeopleSnapshot("mina", Date.now() + SNAPSHOT_MAX_AGE_MS + 1)).toBeNull();
  });
});
