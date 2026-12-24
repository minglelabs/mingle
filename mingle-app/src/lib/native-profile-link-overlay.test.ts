import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  NATIVE_PROFILE_HISTORY_STATE_KEY,
  NATIVE_PROFILE_LINK_EVENT,
  NATIVE_PROFILE_LINK_WINDOW_KEY,
  NATIVE_PROFILE_OVERLAY_WAIT_MS,
  NATIVE_LINK_OVERLAY_Z_INDEX,
  openProfileOverCurrentScreen,
  parseNativeProfileLinkOverlayRequest,
  readNativeProfileHistoryEntry,
} from "@/lib/native-profile-link-overlay";

describe("native profile link overlay requests", () => {
  it("accepts a native profile target and optional trace values", () => {
    expect(parseNativeProfileLinkOverlayRequest({
      userId: "cmg123abc",
      linkNonce: "launch-2",
      navigationSequence: 2,
    })).toEqual({
      userId: "cmg123abc",
      linkNonce: "launch-2",
      navigationSequence: 2,
    });
  });

  it("rejects malformed or unsafe profile targets", () => {
    expect(parseNativeProfileLinkOverlayRequest(null)).toBeNull();
    expect(parseNativeProfileLinkOverlayRequest({ userId: "not valid" })).toBeNull();
    expect(parseNativeProfileLinkOverlayRequest({ userId: "https://example.com" })).toBeNull();
  });
});

describe("the history entry of a profile over the screen", () => {
  afterEach(() => vi.unstubAllGlobals());
  const entryOf = (state: unknown) => {
    vi.stubGlobal("window", { history: { state } });
    return readNativeProfileHistoryEntry();
  };

  it("says whose profile it is, so coming back to it shows the profile again", () => {
    expect(entryOf({ [NATIVE_PROFILE_HISTORY_STATE_KEY]: { userId: "u_42", requestId: 3 } })).toEqual({ userId: "u_42", requestId: 3 });
  });

  it("is none on every other screen's entry", () => {
    for (const state of [null, "x", {}, { [NATIVE_PROFILE_HISTORY_STATE_KEY]: true }, { [NATIVE_PROFILE_HISTORY_STATE_KEY]: { userId: "not an id" } }]) {
      expect(entryOf(state)).toBeNull();
    }
  });
});

describe("openProfileOverCurrentScreen", () => {
  /** A page where `covered` says whether something lies over the profile's layer. */
  function openedOn({ covered = false } = {}) {
    const target = new EventTarget();
    const probes: Array<{ style: { cssText: string }; remove: () => void }> = [];
    const onPage: unknown[] = [];
    const page = Object.assign(target, { innerWidth: 390, innerHeight: 844, setTimeout, clearTimeout }) as unknown as Record<string, unknown> & EventTarget;
    vi.stubGlobal("window", page);
    vi.stubGlobal("CustomEvent", class extends Event {
      detail: unknown;
      constructor(type: string, init?: { detail?: unknown }) { super(type); this.detail = init?.detail; }
    });
    vi.stubGlobal("document", {
      createElement: () => {
        const probe = { style: { cssText: "" }, remove: () => { onPage.splice(onPage.indexOf(probe), 1); } };
        probes.push(probe);
        return probe;
      },
      body: { appendChild: (node: unknown) => { onPage.push(node); } },
      elementFromPoint: () => (covered ? { tagName: "DIV" } : onPage[onPage.length - 1]),
    });
    return { page, probes, onPage };
  }
  /** The overlay as it is: takes the request out of the slot when it opens it. */
  function mountOverlay(page: Record<string, unknown> & EventTarget) {
    const opened: unknown[] = [];
    page.addEventListener(NATIVE_PROFILE_LINK_EVENT, () => {
      opened.push(page[NATIVE_PROFILE_LINK_WINDOW_KEY]);
      delete page[NATIVE_PROFILE_LINK_WINDOW_KEY];
    });
    return opened;
  }

  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("opens the profile over the screen and never goes to its page", () => {
    const { page, probes, onPage } = openedOn();
    const opened = mountOverlay(page);
    const openAsPage = vi.fn();
    openProfileOverCurrentScreen("u_42", openAsPage);
    expect(opened).toEqual([{ userId: "u_42" }]);
    vi.advanceTimersByTime(NATIVE_PROFILE_OVERLAY_WAIT_MS * 2);
    expect(openAsPage).not.toHaveBeenCalled();
    // The layer that was tried is the profile's own, and it is gone.
    expect(probes[0].style.cssText).toContain(`z-index:${NATIVE_LINK_OVERLAY_Z_INDEX}`);
    expect(onPage).toEqual([]);
  });

  it("goes to the page at once when an open sheet would cover the profile", () => {
    const { page } = openedOn({ covered: true });
    const opened = mountOverlay(page);
    const openAsPage = vi.fn();
    openProfileOverCurrentScreen("u_42", openAsPage);
    expect(openAsPage).toHaveBeenCalledTimes(1);
    expect(opened).toEqual([]);
    expect(page[NATIVE_PROFILE_LINK_WINDOW_KEY]).toBeUndefined();
  });

  it("goes to the page when the overlay does not come up, so a tap is never lost", () => {
    const { page } = openedOn();
    const openAsPage = vi.fn();
    openProfileOverCurrentScreen("u_42", openAsPage);
    vi.advanceTimersByTime(NATIVE_PROFILE_OVERLAY_WAIT_MS - 1);
    expect(openAsPage).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(openAsPage).toHaveBeenCalledTimes(1);
    // An overlay that comes later finds nothing to open.
    expect(page[NATIVE_PROFILE_LINK_WINDOW_KEY]).toBeUndefined();
  });

  it("lets the later of two taps win while the overlay is still coming", () => {
    openedOn();
    const first = vi.fn();
    const second = vi.fn();
    openProfileOverCurrentScreen("u_1", first);
    vi.advanceTimersByTime(500);
    openProfileOverCurrentScreen("u_2", second);
    vi.advanceTimersByTime(NATIVE_PROFILE_OVERLAY_WAIT_MS * 2);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});
