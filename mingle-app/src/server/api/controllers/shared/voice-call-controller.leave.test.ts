import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ sessionKey: vi.fn(), rejoin: vi.fn(), leaveRoom: vi.fn(), stage: { hostUserId: "host" } as { hostUserId: string; alwaysOn?: boolean } }));
const later = vi.hoisted(() => vi.fn());
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: () => undefined }));
vi.mock("next-auth", () => ({ getServerSession: async () => null }));
vi.mock("@/lib/auth-options", () => ({ getAuthOptions: () => ({}) }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: async () => ({ name: "Guest" }) }, appConversationChannel: { findUnique: async () => ({ isDuoCall: false }) } } }));
vi.mock("@/lib/request-user-identity", () => ({ resolveOrCreateUserIdForRequest: async ({ request }: { request: { user: string } }) => ({ userId: request.user }) }));
vi.mock("@/lib/app-conversations", () => ({ getConversationSessionKeyForMember: mocks.sessionKey, listChannelMemberUserIdsBySessionKey: async () => [], rejoinVoiceRoom: mocks.rejoin }));
vi.mock("@/server/conversation-realtime", () => ({ notifyConversationMessage: vi.fn() }));
vi.mock("@/server/push-notifications", () => ({ sendPushNotificationForVoiceCallStarted: vi.fn() }));
vi.mock("@/server/coins/wallet", () => ({ canSpendCoins: async () => true }));
vi.mock("@/server/voice/prisma-voice-store", () => ({ prismaVoiceStore: {} }));
vi.mock("@/server/voice/royce-room", () => ({ resolveRoyceRoomHost: async () => null, withRoyceInCall: async (call: object) => call }));
vi.mock("@/server/voice/royce-room-ring", () => ({ endRoyceRing: vi.fn(), royceRing: () => null, ringRoyce: vi.fn() }));
vi.mock("@/server/voice/voice-room-leave", () => ({ leaveVoiceRoomNow: mocks.leaveRoom, leaveVoiceRoomLater: later, VOICE_ROOM_CLOSED_CALL_MS: 20_000 }));

import {
  postVoiceCallLeaveResponse, postVoiceCallStageResponse, postVoiceCallTokenResponse, setVoiceStageForTests, setVoiceStoreForTests,
} from "@/server/api/controllers/shared/voice-call-controller";
import { createMemoryVoiceStore, type MemoryVoiceStore } from "@/server/voice/memory-voice-store";
import { joinVoiceCall } from "@/server/voice/voice-calls";
import { resetStageInvitesForTests } from "@/server/voice/voice-stage-invites";

const request = (user: string, body?: object) => ({ user, json: async () => { if (!body) throw new Error("no body"); return body; } }) as unknown as NextRequest;
let store: MemoryVoiceStore;
const join = (userId: string) => joinVoiceCall(store, { channelId: "room", userId, lang: "ko", interpretOn: false, stage: mocks.stage });
const inCall = () => store.participants.filter((participant) => !participant.leftAt).map((participant) => participant.userId);

beforeEach(async () => {
  vi.clearAllMocks();
  resetStageInvitesForTests();
  store = createMemoryVoiceStore();
  setVoiceStoreForTests(store, async () => null);
  setVoiceStageForTests({ findStage: async () => mocks.stage, updateCanPublish: vi.fn(async () => true) as never });
  mocks.sessionKey.mockResolvedValue("session");
  mocks.rejoin.mockResolvedValue(false);
  mocks.leaveRoom.mockResolvedValue(true);
  await join("host");
  await join("guest");
});

describe("leaving the talk of a voice room", () => {
  it("is leaving the room at once when the person says so", async () => {
    expect((await postVoiceCallLeaveResponse(request("guest", { leaveRoom: true }), "room")).status).toBe(200);
    expect(inCall()).toEqual(["host"]);
    expect(mocks.leaveRoom).toHaveBeenCalledWith({ conversationId: "room", userId: "guest" });
  });

  it("only leaves the call when the app closes it, which it also does to join again", async () => {
    await postVoiceCallLeaveResponse(request("guest"), "room");
    expect(inCall()).toEqual(["host"]);
    expect(mocks.leaveRoom).not.toHaveBeenCalled();
    // Out of the room too, unless they are back a moment later.
    expect(later).toHaveBeenCalledWith("room", "guest", 20_000);
  });

  it("leaves nobody behind in the call who is out of the room already", async () => {
    mocks.sessionKey.mockResolvedValue(null);
    expect((await postVoiceCallLeaveResponse(request("guest"), "room")).status).toBe(200);
    expect(inCall()).toEqual(["host"]);
  });

  it("lets somebody back in whose talk had broken off, and nobody else", async () => {
    mocks.sessionKey.mockResolvedValue(null);
    expect((await postVoiceCallTokenResponse(request("stranger", { lang: "ko" }), "room")).status).toBe(403);
    expect(mocks.rejoin).toHaveBeenCalledWith({ conversationId: "room", userId: "stranger" });
    mocks.sessionKey.mockReset().mockResolvedValueOnce(null).mockResolvedValue("session");
    mocks.rejoin.mockResolvedValue(true);
    expect((await postVoiceCallTokenResponse(request("guest", { lang: "ko" }), "room")).status).not.toBe(403);
  });
});

describe("the host's invitation to the stage", () => {
  const stage = async (user: string, body: object) => await (await postVoiceCallStageResponse(request(user, body), "room")).json() as {
    invited: string | null; changed: object | null; call: { participants: Array<{ userId: string; role: string; invited?: boolean; inviteResult?: string }> };
  };

  it("shows as a question to the listener, who answers it", async () => {
    const asked = await stage("host", { action: "invite", userId: "guest" });
    expect(asked).toMatchObject({ invited: "guest", changed: null });
    expect(asked.call.participants.find((participant) => participant.userId === "guest")).toMatchObject({ role: "listener", invited: true });
    const answered = await stage("guest", { action: "accept_invite" });
    expect(answered.changed).toEqual({ userId: "guest", role: "speaker" });
    expect(answered.call.participants.find((participant) => participant.userId === "guest")?.invited).toBeUndefined();
  });

  it("tells the host, and nobody else, that the listener said no", async () => {
    await stage("host", { action: "invite", userId: "guest" });
    const said = await stage("guest", { action: "decline_invite" });
    const guestIn = (answer: typeof said) => answer.call.participants.find((participant) => participant.userId === "guest");
    expect(guestIn(said)?.inviteResult).toBeUndefined();
    const asked = guestIn(await stage("host", { action: "lower" }));
    expect(asked).toMatchObject({ role: "listener", inviteResult: "declined" });
    expect(asked?.invited).toBeUndefined();
  });
});
