import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { pushSlideSurfaceHistory } from "./slide-surface-history";
import { readHistorySurface, useHistorySurface } from "./use-history-surface";

describe("readHistorySurface", () => {
  beforeEach(() => {
    const history = {
      state: { __NA: true } as unknown,
      pushState(state: unknown) {
        history.state = state;
      },
    };
    vi.stubGlobal("window", { history });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("is null until the entry on top of the page says the screen is open", () => {
    expect(readHistorySurface("feed", "notifications")).toBeNull();
    pushSlideSurfaceHistory({ scope: "feed", id: "notifications" });
    expect(readHistorySurface("feed", "notifications")).toBe("");
    expect(readHistorySurface("mypage-settings", "notifications")).toBeNull();
  });

  it("gives the value it was opened with, also under another screen", () => {
    pushSlideSurfaceHistory({ scope: "mypage", id: "profile-settings" });
    pushSlideSurfaceHistory({ scope: "mypage-settings", id: "my-posts", value: "liked" });
    pushSlideSurfaceHistory({ scope: "other", id: "sheet" });
    expect(readHistorySurface("mypage-settings", "my-posts")).toBe("liked");
  });
});

describe("useHistorySurface on the server", () => {
  it("is closed, without a window to ask", () => {
    const Probe = () => createElement("p", null, String(useHistorySurface("feed", "notifications").value));
    expect(renderToString(createElement(Probe))).toBe("<p>null</p>");
  });
});
