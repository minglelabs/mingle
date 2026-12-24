import { describe, expect, it } from "vitest";
import { leavesViewer, VIEWER_EDGE_BACK_PX, viewerExitOf } from "./viewer-exit";

const only = { startX: 200, atTop: true, atBottom: true };

describe("leaving the post viewer", () => {
  it("lets an only post be swiped away both ways", () => {
    expect(viewerExitOf({ ...only, dx: 1, dy: 8 })).toBe("down");
    expect(viewerExitOf({ ...only, dx: 1, dy: -8 })).toBe("up");
  });

  it("keeps paging between posts, and leaves only at the ends", () => {
    expect(viewerExitOf({ ...only, atBottom: false, dx: 0, dy: -8 })).toBeNull();
    expect(viewerExitOf({ ...only, atBottom: false, dx: 0, dy: 8 })).toBe("down");
    expect(viewerExitOf({ ...only, atTop: false, dx: 0, dy: 8 })).toBeNull();
    expect(viewerExitOf({ ...only, atTop: false, dx: 0, dy: -8 })).toBe("up");
  });

  it("goes back from the left edge, and leaves other sideways swipes to the photos", () => {
    expect(viewerExitOf({ ...only, startX: VIEWER_EDGE_BACK_PX, dx: 8, dy: 2 })).toBe("right");
    expect(viewerExitOf({ ...only, startX: VIEWER_EDGE_BACK_PX + 1, dx: 8, dy: 2 })).toBeNull();
    expect(viewerExitOf({ ...only, startX: 10, dx: -8, dy: 2 })).toBeNull();
  });

  it("leaves after a long drag or a flick, not after a nudge", () => {
    expect(leavesViewer(95, 900)).toBe(true);
    expect(leavesViewer(45, 60)).toBe(true);
    expect(leavesViewer(45, 600)).toBe(false);
    expect(leavesViewer(20, 10)).toBe(false);
  });
});
