import { beforeEach, describe, expect, it, vi } from "vitest";

// Owner, 2026-12-19: strangers walked into a private chat because any member
// could turn it public. A private room stays private; an open room's host may
// close it.

const mocks = vi.hoisted(() => ({
  channelFindFirst: vi.fn(),
  channelFindUnique: vi.fn(),
  channelUpdate: vi.fn(),
  memberFindFirst: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    appConversationChannel: { findFirst: mocks.channelFindFirst, findUnique: mocks.channelFindUnique, update: mocks.channelUpdate },
    appConversationChannelMember: { findFirst: mocks.memberFindFirst },
  },
}));

import { setConversationPublic } from "@/lib/app-conversations";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.channelFindFirst.mockResolvedValue({ sessionKey: "session" });
  mocks.memberFindFirst.mockResolvedValue({ id: "m", channel: { sessionKey: "session" } });
  mocks.channelUpdate.mockRejectedValue(new Error("reached_update"));
});

describe("setConversationPublic", () => {
  it("never opens a private room, not even for its owner", async () => {
    mocks.channelFindUnique.mockResolvedValue({ isPublic: false, ownerUserId: "host" });
    for (const userId of ["host", "member"]) {
      await expect(setConversationPublic({ conversationId: "r", userId, isPublic: true })).rejects.toThrow("room_stays_private");
    }
    expect(mocks.channelUpdate).not.toHaveBeenCalled();
  });

  it("lets only the host close an open room", async () => {
    mocks.channelFindUnique.mockResolvedValue({ isPublic: true, ownerUserId: "host" });
    await expect(setConversationPublic({ conversationId: "r", userId: "member", isPublic: false })).rejects.toThrow("host_only");
    expect(mocks.channelUpdate).not.toHaveBeenCalled();
    await expect(setConversationPublic({ conversationId: "r", userId: "host", isPublic: false })).rejects.toThrow("reached_update");
    expect(mocks.channelUpdate.mock.calls[0][0].data).toEqual({ isPublic: false });
  });
});
