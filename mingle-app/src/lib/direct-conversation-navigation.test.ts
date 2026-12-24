import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  CHAT_LIST_START_WAIT_MS,
  type DirectConversationNavigationRouter,
  isRoomOverVoiceTab,
  isVoiceTabPath,
  pushRoomOverVoiceTab,
  replaceWithConversationListThenPush,
  setChatListRoomOpener,
} from "@/lib/direct-conversation-navigation";

describe("replaceWithConversationListThenPush", () => {
  let router: DirectConversationNavigationRouter & { replace: ReturnType<typeof vi.fn>; push: ReturnType<typeof vi.fn> };
  let replaceState: ReturnType<typeof vi.fn>;
  let historyState: unknown;

  beforeEach(() => {
    router = { replace: vi.fn(), push: vi.fn() };
    // A room is open: its entry carries the room's mark.
    historyState = {
      __NA: true,
      __PRIVATE_NEXTJS_INTERNALS_TREE: { tree: [] },
      __MINGLE_CONVERSATION_HISTORY_ROUTE__: "open-room",
      conversationId: "open-room",
    };
    replaceState = vi.fn((state: unknown) => {
      historyState = state;
    });
    vi.stubGlobal("window", {
      location: { href: "http://example.com/pt/users/some-profile" },
      history: {
        get state() {
          return historyState;
        },
        replaceState,
      },
    });
  });

  afterEach(() => {
    setChatListRoomOpener(null);
    vi.unstubAllGlobals();
  });

  it("never calls router.replace — the list entry is rewritten silently instead", () => {
    replaceWithConversationListThenPush(
      router,
      "/pt/conversations?nativeTabRoot=1&nativeSkipConversationRestore=1",
      "conversation-1",
    );

    expect(router.replace).not.toHaveBeenCalled();
  });

  it("turns the current history entry into the list: its URL, and no mark of the room that was open", () => {
    replaceWithConversationListThenPush(
      router,
      "/pt/conversations?nativeTabRoot=1&conversation=stale-id",
      "conversation-1",
    );

    expect(replaceState).toHaveBeenCalledTimes(1);
    const [statePassed, , hrefPassed] = replaceState.mock.calls[0];
    // The mark brought the open room back on the next swipe back (owner, 2026-12-24).
    expect(statePassed).toEqual({
      __NA: true,
      __PRIVATE_NEXTJS_INTERNALS_TREE: { tree: [] },
      __MINGLE_CONVERSATION_HISTORY_ROUTE__: null,
    });
    expect(hrefPassed).toBe("/pt/conversations?nativeTabRoot=1");
  });

  it("pushes the room URL with the new conversation id and without native tab-root/restore markers", () => {
    replaceWithConversationListThenPush(
      router,
      "/pt/conversations?nativeTabRoot=1&nativeSkipConversationRestore=1",
      "conversation-1",
    );

    expect(router.push).toHaveBeenCalledTimes(1);
    const [hrefPushed] = router.push.mock.calls[0];
    const pushedUrl = new URL(hrefPushed, "http://example.com");
    expect(pushedUrl.searchParams.get("conversation")).toBe("conversation-1");
    expect(pushedUrl.searchParams.has("nativeTabRoot")).toBe(false);
    expect(pushedUrl.searchParams.has("nativeSkipConversationRestore")).toBe(false);
  });

  it("lets the chat list open the room itself while it is on screen: no route, no history of its own", () => {
    const openRoom = vi.fn(() => true);
    setChatListRoomOpener(openRoom);
    replaceWithConversationListThenPush(router, "/pt/conversations?nativeTabRoot=1", "conversation-1");

    expect(openRoom).toHaveBeenCalledWith("conversation-1");
    expect(replaceState).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("goes by the route when the list cannot open it now, or is not on screen", () => {
    setChatListRoomOpener(() => false);
    replaceWithConversationListThenPush(router, "/pt/conversations", "conversation-1");
    expect(router.push).toHaveBeenCalledTimes(1);

    setChatListRoomOpener(null);
    replaceWithConversationListThenPush(router, "/pt/conversations", "conversation-1");
    expect(router.push).toHaveBeenCalledTimes(2);
  });

  describe("on the chat list page while the list is still starting (the app was opened from a notification)", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      Object.assign(window, {
        location: { href: "http://example.com/ko/conversations?nativeUi=1", pathname: "/ko/conversations" },
        setTimeout: (callback: () => void, ms: number) => setTimeout(callback, ms),
        clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
      });
    });
    afterEach(() => {
      vi.advanceTimersByTime(CHAT_LIST_START_WAIT_MS);
      vi.useRealTimers();
    });

    it("waits for the list, which opens the room as soon as it is ready", () => {
      replaceWithConversationListThenPush(router, "/ko/conversations?nativeUi=1", "conversation-1");
      expect(router.push).not.toHaveBeenCalled();

      const openRoom = vi.fn(() => true);
      setChatListRoomOpener(openRoom);
      setChatListRoomOpener(openRoom);
      vi.advanceTimersByTime(CHAT_LIST_START_WAIT_MS * 2);
      expect(openRoom.mock.calls).toEqual([["conversation-1"]]);
      expect(router.push).not.toHaveBeenCalled();
      expect(replaceState).not.toHaveBeenCalled();
    });

    it("goes by the route when the list does not come, or cannot open it", () => {
      replaceWithConversationListThenPush(router, "/ko/conversations?nativeUi=1", "conversation-1");
      setChatListRoomOpener(() => false);
      vi.advanceTimersByTime(CHAT_LIST_START_WAIT_MS - 1);
      expect(router.push).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(router.push.mock.calls).toEqual([["/ko/conversations?nativeUi=1&conversation=conversation-1"]]);
    });

    it("opens only the later of two rooms", () => {
      replaceWithConversationListThenPush(router, "/ko/conversations", "conversation-1");
      replaceWithConversationListThenPush(router, "/ko/conversations", "conversation-2");
      const openRoom = vi.fn(() => true);
      setChatListRoomOpener(openRoom);
      vi.advanceTimersByTime(CHAT_LIST_START_WAIT_MS * 2);
      expect(openRoom.mock.calls).toEqual([["conversation-2"]]);
      expect(router.push).not.toHaveBeenCalled();
    });

    it("lets go when the member has gone to another screen meanwhile", () => {
      replaceWithConversationListThenPush(router, "/ko/conversations", "conversation-1");
      Object.assign(window, { location: { href: "http://example.com/ko/feed", pathname: "/ko/feed" } });
      vi.advanceTimersByTime(CHAT_LIST_START_WAIT_MS);
      expect(router.push).not.toHaveBeenCalled();
    });
  });

  it("does nothing when window is unavailable (SSR guard)", () => {
    vi.unstubAllGlobals();
    replaceWithConversationListThenPush(router, "/pt/conversations", "conversation-1");
    expect(router.push).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });
});

describe("pushRoomOverVoiceTab", () => {
  const listHref = "/ko/conversations?nativeTabRoot=1&nativeSkipConversationRestore=1&nativeUi=1";
  const replaceState = vi.fn();
  let stored: Map<string, string>;

  beforeEach(() => {
    stored = new Map();
    replaceState.mockClear();
    vi.stubGlobal("window", {
      location: { href: "http://example.com/ko/voice?nativeTabRoot=1", pathname: "/ko/voice" },
      history: { state: {}, replaceState },
      sessionStorage: {
        getItem: (key: string) => stored.get(key) ?? null,
        setItem: (key: string, value: string) => stored.set(key, value),
        removeItem: (key: string) => stored.delete(key),
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("leaves the voice tab's entry under the room", () => {
    const router = { replace: vi.fn(), push: vi.fn() };
    pushRoomOverVoiceTab(router, listHref, "room-1");
    expect(router.push).toHaveBeenCalledWith("/ko/conversations?nativeUi=1&conversation=room-1");
    expect(replaceState).not.toHaveBeenCalled();
    expect(isRoomOverVoiceTab("room-1")).toBe(true);
    expect(isRoomOverVoiceTab("room-2")).toBe(false);
  });

  it("is over once a room is opened any other way", () => {
    const router = { replace: vi.fn(), push: vi.fn() };
    pushRoomOverVoiceTab(router, listHref, "room-1");
    replaceWithConversationListThenPush(router, listHref, "room-1");
    expect(isRoomOverVoiceTab("room-1")).toBe(false);
  });

  it("knows the voice tab's address", () => {
    expect(isVoiceTabPath("/ko/voice")).toBe(true);
    expect(isVoiceTabPath("/ko/conversations")).toBe(false);
  });
});
