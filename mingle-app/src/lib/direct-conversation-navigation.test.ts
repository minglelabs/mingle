import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  type DirectConversationNavigationRouter,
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

  it("does nothing when window is unavailable (SSR guard)", () => {
    vi.unstubAllGlobals();
    replaceWithConversationListThenPush(router, "/pt/conversations", "conversation-1");
    expect(router.push).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });
});
