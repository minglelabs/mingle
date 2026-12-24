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
  type Layer = { zIndex?: number; transform?: string };
  const SCALED_FRAME: Layer = { transform: "matrix(0.975, 0, 0, 0.975, 0, 0)" };

  /** A page whose middle is inside these elements, the first one lying on <body>. */
  function openedOn(...layers: Layer[]) {
    const body = {};
    let onTop: Record<string, unknown> = body;
    for (const layer of layers) onTop = { ...layer, parentElement: onTop };
    const page = Object.assign(new EventTarget(), {
      innerWidth: 390,
      innerHeight: 844,
      setTimeout,
      clearTimeout,
      getComputedStyle: ({ zIndex, transform }: Layer) => ({ zIndex: String(zIndex ?? "auto"), transform: transform ?? "none", willChange: "auto" }),
    }) as unknown as Record<string, unknown> & EventTarget;
    vi.stubGlobal("window", page);
    vi.stubGlobal("CustomEvent", class extends Event {
      detail: unknown;
      constructor(type: string, init?: { detail?: unknown }) { super(type); this.detail = init?.detail; }
    });
    vi.stubGlobal("document", { body, elementFromPoint: () => onTop });
    return page;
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
    const screens: Record<string, Layer[]> = {
      "a page": [{}, SCALED_FRAME, {}],
      "a page's own dialog, inside its scaled frame": [{}, SCALED_FRAME, { zIndex: 150 }],
      "a chat room": [{ zIndex: 101 }, { zIndex: 300 }],
      "a shared chat, or another profile": [{ zIndex: NATIVE_LINK_OVERLAY_Z_INDEX }],
      "a profile over a shared chat": [{ zIndex: NATIVE_LINK_OVERLAY_Z_INDEX + 1 }],
    };
    for (const [screen, layers] of Object.entries(screens)) {
      const opened = mountOverlay(openedOn(...layers));
      const openAsPage = vi.fn();
      openProfileOverCurrentScreen("u_42", openAsPage);
      expect(opened, screen).toEqual([{ userId: "u_42" }]);
      vi.advanceTimersByTime(NATIVE_PROFILE_OVERLAY_WAIT_MS * 2);
      expect(openAsPage, screen).not.toHaveBeenCalled();
    }
  });

  it("goes to the page at once when an open sheet would cover the profile", () => {
    const screens: Record<string, Layer[]> = {
      "the coin store": [{ zIndex: 130 }, {}],
      "a photo": [{ zIndex: 10010 }],
      // A phone of 400pt or wider: the page's frame is not scaled.
      "a page's own dialog": [{}, {}, { zIndex: 150 }],
    };
    for (const [screen, layers] of Object.entries(screens)) {
      const page = openedOn(...layers);
      const opened = mountOverlay(page);
      const openAsPage = vi.fn();
      openProfileOverCurrentScreen("u_42", openAsPage);
      expect(openAsPage, screen).toHaveBeenCalledTimes(1);
      expect(opened, screen).toEqual([]);
      expect(page[NATIVE_PROFILE_LINK_WINDOW_KEY], screen).toBeUndefined();
    }
  });

  it("goes to the page when the overlay does not come up, so a tap is never lost", () => {
    const page = openedOn();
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
