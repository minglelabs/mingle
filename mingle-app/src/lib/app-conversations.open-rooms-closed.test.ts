import { beforeEach, describe, expect, it, vi } from "vitest";

// Owner, 2026-12-08: a voice room everyone had left still showed under
// "참여 중인 오픈챗" with "9 people" (everyone who ever opened it). A voice
// room is the people in its voice talk now; with nobody there it is closed.
// A chat room everyone left is closed too.

const mocks = vi.hoisted(() => ({
  channelFindMany: vi.fn(),
  memberFindMany: vi.fn(),
  callFindMany: vi.fn(),
  userFindUnique: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    appConversationChannel: { findMany: mocks.channelFindMany },
    appConversationChannelMember: { findMany: mocks.memberFindMany },
    appVoiceCall: { findMany: mocks.callFindMany },
    user: { findUnique: mocks.userFindUnique },
  },
}));
vi.mock("@/server/voice/reconcile-listed-calls", () => ({ reconcileListedLiveCalls: async () => undefined }));

import { listOpenRooms } from "@/lib/app-conversations";

const T0 = new Date("2026-12-08T09:00:00.000Z");

function room(id: string, isVoiceRoom: boolean) {
  return { id, title: id, topic: null, passwordHash: null, ownerUserId: "host", selectedLanguages: ["ko"], updatedAt: T0, womenOnly: false, isVoiceRoom };
}

function member(channelId: string, userId: string, leftAt: Date | null = null) {
  return {
    channelId, userId, displayLanguage: null, selectedLanguages: ["ko"], status: "paused", pausedAt: null, lastReadAt: null,
    joinedAt: T0, leftAt,
    user: { name: userId, handle: userId, image: null, imageCropScale: null, imageCropX: null, imageCropY: null, defaultConversationLanguages: ["ko"], defaultDisplayLanguage: null, nationality: null, primaryLanguages: ["ko"], isOfficial: false, isOperator: false },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.userFindUnique.mockResolvedValue(null);
});

vi.mock("@/server/voice/royce-room-id", () => ({ readRoyceRoomIds: async () => ({ roomId: "royce-room", oldLoungeId: "old-lounge" }) }));

describe("listOpenRooms: rooms nobody is in are closed", () => {
  it("lists a voice room only while someone is in its voice talk, counting only them", async () => {
    mocks.channelFindMany.mockImplementation(async (args: { where: { hashRushActiveAt?: unknown } }) => (
      args.where.hashRushActiveAt ? [] : [room("empty-voice", true), room("live-voice", true)]
    ));
    mocks.memberFindMany.mockResolvedValue([
      ...["a", "b", "c", "viewer"].map((userId) => member("empty-voice", userId)),
      ...["host", "a", "b", "viewer"].map((userId) => member("live-voice", userId)),
    ]);
    mocks.callFindMany.mockResolvedValue([{ channelId: "live-voice", participants: [{ userId: "host" }, { userId: "a" }] }]);

    const rooms = await listOpenRooms("viewer", { voiceRooms: true, now: T0 });

    expect(rooms.map((entry) => entry.id)).toEqual(["live-voice"]);
    expect(rooms[0]).toMatchObject({ memberCount: 2, voiceCallParticipantCount: 2, isMember: false });
    expect(rooms[0].members.map((person) => person.userId)).toEqual(["host", "a"]);
    // Whose flag stands on each photo.
    expect(rooms[0].members.map((person) => person.country)).toEqual(["KR", "KR"]);
  });

  it("keeps Royce's room (asked for by id) even when nobody is in its talk", async () => {
    mocks.channelFindMany.mockImplementation(async (args: { where: { hashRushActiveAt?: unknown } }) => (
      args.where.hashRushActiveAt ? [] : [room("royce-room", true)]
    ));
    mocks.memberFindMany.mockResolvedValue([member("royce-room", "host")]);
    mocks.callFindMany.mockResolvedValue([]);

    const rooms = await listOpenRooms("viewer", { ids: ["royce-room"], now: T0 });

    expect(rooms).toHaveLength(1);
    // Who is shown in it is filled in by server/voice/royce-room.ts.
    expect(rooms[0].voiceCallParticipantCount).toBe(0);
  });

  // Owner, 2026-12-24: a room stood on the voice tab for a moment and went away.
  it("leaves Royce's room (put first elsewhere) and the lounge it replaced out of the voice rooms", async () => {
    mocks.channelFindMany.mockImplementation(async (args: { where: { hashRushActiveAt?: unknown } }) => (
      args.where.hashRushActiveAt ? [] : [room("royce-room", true), room("old-lounge", true), room("live-voice", true)]
    ));
    mocks.memberFindMany.mockResolvedValue([member("royce-room", "host"), member("old-lounge", "host"), member("live-voice", "host")]);
    mocks.callFindMany.mockResolvedValue(["royce-room", "old-lounge", "live-voice"].map((channelId) => ({ channelId, participants: [{ userId: "host" }] })));

    const rooms = await listOpenRooms("viewer", { voiceRooms: true, now: T0 });

    expect(rooms.map((entry) => entry.id)).toEqual(["live-voice"]);
  });

  it("drops a chat room everyone left", async () => {
    mocks.channelFindMany.mockImplementation(async (args: { where: { hashRushActiveAt?: unknown } }) => (
      args.where.hashRushActiveAt ? [] : [room("left-chat", false), room("chat", false)]
    ));
    mocks.memberFindMany.mockResolvedValue([
      member("left-chat", "a", T0),
      member("chat", "host"), member("chat", "b", T0),
    ]);
    mocks.callFindMany.mockResolvedValue([]);

    const rooms = await listOpenRooms("viewer", { now: T0 });

    expect(rooms.map((entry) => entry.id)).toEqual(["chat"]);
    expect(rooms[0].memberCount).toBe(1);
  });
});
