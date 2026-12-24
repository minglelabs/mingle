import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Owner, 2026-12-25: "보이스톡 밖으로 나가면 바로 대화방에서도 나가져야돼".
const mocks = vi.hoisted(() => ({ room: vi.fn(), talking: vi.fn(), leave: vi.fn(), notify: vi.fn(), ids: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: { appConversationChannel: { findFirst: mocks.room }, appVoiceCallParticipant: { count: mocks.talking } },
}));
vi.mock("@/lib/app-conversations", () => ({ leaveConversationChannel: mocks.leave, listChannelMemberUserIdsBySessionKey: async () => ["host"] }));
vi.mock("@/server/conversation-realtime", () => ({ notifyConversationMessage: mocks.notify }));
vi.mock("@/server/voice/royce-room-id", () => ({ readRoyceRoomIds: mocks.ids }));

import { leaveVoiceRoomLater, leaveVoiceRoomNow, resetVoiceRoomLeaveForTests, stayInVoiceRoom, VOICE_ROOM_AWAY_MS } from "@/server/voice/voice-room-leave";

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  resetVoiceRoomLeaveForTests();
  mocks.room.mockResolvedValue({ ownerUserId: "host" });
  mocks.talking.mockResolvedValue(0);
  mocks.leave.mockResolvedValue({ sessionKey: "s" });
  mocks.notify.mockResolvedValue(undefined);
  mocks.ids.mockResolvedValue({ roomId: "royce-room", oldLoungeId: null });
});
afterEach(() => vi.useRealTimers());

describe("leaving a voice room with its talk", () => {
  it("takes the person out of the room and tells the ones who stay", async () => {
    expect(await leaveVoiceRoomNow({ conversationId: "room", userId: "guest" })).toBe(true);
    expect(mocks.leave).toHaveBeenCalledWith({ conversationId: "room", userId: "guest" });
    expect(mocks.notify).toHaveBeenCalledWith("s", ["host"], undefined, { timeoutMs: 3000 });
  });

  it("does nothing in a chat room, nor to somebody who is back in the talk", async () => {
    mocks.room.mockResolvedValue(null);
    expect(await leaveVoiceRoomNow({ conversationId: "chat", userId: "guest" })).toBe(false);
    mocks.room.mockResolvedValue({ ownerUserId: "host" });
    mocks.talking.mockResolvedValue(1);
    expect(await leaveVoiceRoomNow({ conversationId: "room", userId: "guest" })).toBe(false);
    expect(mocks.leave).not.toHaveBeenCalled();
  });

  it("keeps Royce in Royce's room, and lets a guest out of it", async () => {
    expect(await leaveVoiceRoomNow({ conversationId: "royce-room", userId: "host" })).toBe(false);
    expect(await leaveVoiceRoomNow({ conversationId: "royce-room", userId: "guest" })).toBe(true);
    // The host of any other room leaves like everyone.
    expect(await leaveVoiceRoomNow({ conversationId: "room", userId: "host" })).toBe(true);
  });

  it("waits for a talk that only broke off, and forgets it when they are back", async () => {
    leaveVoiceRoomLater("room", "guest");
    await vi.advanceTimersByTimeAsync(VOICE_ROOM_AWAY_MS - 1);
    stayInVoiceRoom("room", "guest");
    await vi.advanceTimersByTimeAsync(VOICE_ROOM_AWAY_MS);
    expect(mocks.leave).not.toHaveBeenCalled();
    leaveVoiceRoomLater("room", "guest");
    await vi.advanceTimersByTimeAsync(VOICE_ROOM_AWAY_MS);
    expect(mocks.leave).toHaveBeenCalledTimes(1);
  });
});
