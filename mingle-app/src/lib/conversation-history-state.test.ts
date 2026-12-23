import { describe, expect, it } from "vitest";
import {
  buildConversationHistoryState,
  buildConversationListEntryState,
  CONVERSATION_HISTORY_ROUTE_STATE_KEY,
  readConversationHistoryRouteFromState,
} from "@/lib/conversation-history-state";

describe("an entry that is turned into the chat list", () => {
  it("loses the mark of the room that was open, so the way back does not open it again", () => {
    const roomEntry = buildConversationHistoryState("room-a", { __NA: true });
    const listEntry = buildConversationListEntryState(roomEntry);
    expect(readConversationHistoryRouteFromState(roomEntry)).toBe("room-a");
    expect(readConversationHistoryRouteFromState(listEntry)).toBeNull();
    expect(listEntry).not.toHaveProperty("conversationId");
  });

  it("keeps the router's own fields and nothing of the screen it was", () => {
    expect(buildConversationListEntryState({
      __NA: true,
      __PRIVATE_NEXTJS_INTERNALS_TREE: { tree: [] },
      __mingle_slide_surface_history: [{ scope: "conversation", id: "profile" }],
      __mingle_live_phone_demo_menu_depth: 2,
      __MINGLE_NATIVE_PROFILE_OVERLAY__: { userId: "u" },
    })).toEqual({
      __NA: true,
      __PRIVATE_NEXTJS_INTERNALS_TREE: { tree: [] },
      [CONVERSATION_HISTORY_ROUTE_STATE_KEY]: null,
    });
  });

  it("is marked as the list also when the entry had no state", () => {
    for (const state of [null, undefined, "x", []]) {
      expect(buildConversationListEntryState(state)).toEqual({ [CONVERSATION_HISTORY_ROUTE_STATE_KEY]: null });
    }
  });
});
