import { describe, expect, it } from "vitest";
import { allTopPosts, checkedChanges } from "./top-posts-store";

const pools = { ko: new Set(["a", "b"]), foreign: new Set(["b", "c"]) };

describe("the checks on the tiles while staff pick the posts seen first", () => {
  it("start on every post of either pool, which asks for nothing", () => {
    const checked = allTopPosts(pools);
    expect([...checked]).toEqual(["a", "b", "c"]);
    expect(checkedChanges(pools, checked)).toEqual({ added: [], removed: [] });
  });

  it("put in what is newly checked and take out what lost its check, and nothing else", () => {
    expect(checkedChanges(pools, new Set(["a", "c", "new"]))).toEqual({ added: ["new"], removed: ["b"] });
  });
});
