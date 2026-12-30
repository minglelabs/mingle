import { beforeEach, describe, expect, it, vi } from "vitest";

// Owner, 2026-12-30: "친구 초대하면 바로 초대돼? 초대장을 받앗습니다 알림이 가는게 아니고?"
const mocks = vi.hoisted(() => ({ users: vi.fn(), before: vi.fn(), create: vi.fn(), update: vi.fn(), push: vi.fn(), invite: vi.fn(), talking: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findMany: mocks.users },
    userNotification: { findFirst: mocks.before, create: mocks.create, update: mocks.update },
    appConversationChannelInvite: { findFirst: mocks.invite },
    appVoiceCallParticipant: { findMany: mocks.talking },
  },
}));
vi.mock("@/server/push-notifications", () => ({ sendPushNotificationForUserNotification: mocks.push }));

import { readVoiceTalkUserIds, wasInvitedToRoom } from "@/server/voice/voice-room-invite";
import { notifyVoiceRoomInvitees } from "@/server/voice/voice-room-invite-notify";

const now = new Date("2026-12-30T15:00:00Z");
const input = { conversationId: "room", roomTitle: "Royce’s room", inviterUserId: "host", inviteeUserIds: ["a", "b"], now };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.users.mockResolvedValue([{ id: "a" }]);
  mocks.before.mockResolvedValue(null);
  mocks.create.mockResolvedValue({ id: "new" });
  mocks.update.mockResolvedValue({ id: "old" });
  mocks.push.mockResolvedValue(undefined);
});

describe("an invitation to a voice room", () => {
  it("is a notification with the room in it, and a push, for those who take notifications", async () => {
    expect(await notifyVoiceRoomInvitees(input)).toBe(1);
    expect(mocks.users.mock.calls[0][0].where).toMatchObject({ id: { in: ["a", "b"] }, isDeleted: false, isActive: true, bannedAt: null, inAppNotificationsEnabled: true });
    expect(mocks.create.mock.calls).toEqual([[{ data: { recipientId: "a", actorId: "host", type: "voice_room_invite", targetId: "room", body: "Royce’s room", createdAt: now }, select: { id: true } }]]);
    expect(mocks.push.mock.calls).toEqual([["new"]]);
  });

  it("sent again, is the same row made new; sent twice in a minute, once", async () => {
    mocks.before.mockResolvedValue({ id: "old", createdAt: new Date(now.getTime() - 5 * 60_000) });
    expect(await notifyVoiceRoomInvitees(input)).toBe(1);
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.update.mock.calls[0][0]).toMatchObject({ where: { id: "old" }, data: { createdAt: now, readAt: null } });
    mocks.before.mockResolvedValue({ id: "old", createdAt: new Date(now.getTime() - 20_000) });
    expect(await notifyVoiceRoomInvitees(input)).toBe(0);
    expect(mocks.push).toHaveBeenCalledTimes(1);
  });

  it("lets the invited person past the password for a day", async () => {
    mocks.invite.mockResolvedValue({ id: "i" });
    expect(await wasInvitedToRoom("room", "a", now)).toBe(true);
    expect(mocks.invite.mock.calls[0][0].where).toEqual({ channelId: "room", inviteeUserId: "a", createdAt: { gte: new Date("2026-12-29T15:00:00Z") } });
    mocks.invite.mockResolvedValue(null);
    expect(await wasInvitedToRoom("room", "a", now)).toBe(false);
  });

  it("knows who is in the talk already", async () => {
    mocks.talking.mockResolvedValue([{ userId: "x" }]);
    expect(await readVoiceTalkUserIds("room")).toEqual(["x"]);
    expect(mocks.talking.mock.calls[0][0].where).toEqual({ leftAt: null, call: { channelId: "room", status: "live" } });
  });
});
