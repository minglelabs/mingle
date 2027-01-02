import { beforeEach, describe, expect, it, vi } from "vitest";

// Royce's voice room is emptied every midnight (owner, 2027-01-03): whoever
// comes in later sees neither what was said before nor who came and went.
const mocks = vi.hoisted(() => ({ channel: vi.fn(), messages: vi.fn(), count: vi.fn(), events: vi.fn(), cleared: vi.fn(), invites: vi.fn() }));
const CLEARED_AT = Date.parse("2027-01-04T00:00:00+09:00");

vi.mock("@/lib/prisma", () => ({
  prisma: {
    appConversationChannel: { findFirst: mocks.channel },
    appConversationChannelMember: { findMany: async () => [] },
    appConversationChannelInvite: { findMany: mocks.invites },
    user: { findMany: async () => [] },
    userBlock: { findMany: async () => [] },
    appMessage: { findMany: mocks.messages, count: mocks.count },
    appEventLog: { findFirst: async () => null, findMany: mocks.events },
  },
}));
vi.mock("@/server/voice/royce-room-id", () => ({ readRoomClearedAtMs: mocks.cleared, readRoyceRoomIds: async () => ({ roomId: null, oldLoungeId: null, clearedAtMs: null }) }));

import { getConversationHydrationStateForUser } from "@/lib/app-conversations";

const line = (id: string, userId: string, eventType: string, atMs: number) => ({ id, eventType, metadata: { userId, callId: "call" }, createdAt: new Date(atMs) });
const room = (isVoiceRoom: boolean) => mocks.channel.mockResolvedValue({
  id: "room", sequenceNumber: 1, title: "Royce’s room", status: "active", sessionKey: "session", ownerUserId: "royce", isVoiceRoom, isPublic: isVoiceRoom,
  selectedLanguages: ["en"], speechLanguages: ["en"], translationLanguagesLinked: true, defaultDisplayLanguage: null, pendingInviteeUserIds: [],
  createdAt: new Date(0), updatedAt: new Date(0), pausedAt: null, userEditedTitleAt: null, shareToken: null, shareEnabled: false, sharedAt: null, sharedTitle: null,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.messages.mockResolvedValue([]);
  mocks.count.mockResolvedValue(0);
  mocks.cleared.mockResolvedValue(CLEARED_AT);
  mocks.invites.mockResolvedValue([{ inviteeUserId: "x", invitedByUserId: "royce", createdAt: new Date(CLEARED_AT - 1) }]);
  mocks.events.mockResolvedValue([
    line("3", "b", "voice_call_joined", CLEARED_AT + 1000),
    line("2", "me", "voice_call_joined", CLEARED_AT - 1000),
    line("1", "a", "voice_call_left", CLEARED_AT - 2000),
  ]);
});

describe("the history of a room emptied at midnight", () => {
  it("starts at that midnight, for guests and for the host", async () => {
    room(true);
    for (const userId of ["me", "royce"]) {
      const state = await getConversationHydrationStateForUser({ conversationId: "room", userId });
      expect(state?.clearedAtMs).toBe(CLEARED_AT);
      expect(state?.voiceTalkNotices?.map((notice) => notice.id)).toEqual(["3"]);
      expect(state?.inviteNotices).toEqual([]);
    }
    const since = { createdAt: { gte: new Date(CLEARED_AT) } };
    expect(mocks.messages.mock.calls[0][0].where.AND).toContainEqual(since);
    expect(mocks.count.mock.calls[0][0].where.AND).toContainEqual(since);
  });

  it("is never asked about, nor cut, in an ordinary chat", async () => {
    room(false);
    const state = await getConversationHydrationStateForUser({ conversationId: "room", userId: "royce" });
    expect(mocks.cleared).not.toHaveBeenCalled();
    expect(state).not.toHaveProperty("clearedAtMs");
    expect(state?.voiceTalkNotices).toHaveLength(3);
    expect(state?.inviteNotices).toHaveLength(1);
  });
});
