import { beforeEach, describe, expect, it, vi } from "vitest";
import { ROYCE_USER_ID } from "@/lib/signup-welcome-onboarding";

// Owner, 2026-12-25: the old lounge (27 members) goes, and a new room stands
// open with nobody but Royce in it.
const mocks = vi.hoisted(() => ({
  settings: new Map<string, unknown>(),
  operator: vi.fn(), talk: vi.fn(), talking: vi.fn(), upsertMember: vi.fn(),
  list: vi.fn(), create: vi.fn(), remove: vi.fn(), retire: vi.fn(),
}));
vi.mock("@/lib/signup-welcome-onboarding", () => ({ ROYCE_USER_ID: "royce" }));
vi.mock("@/lib/prisma", () => {
  const adminSetting = {
    findMany: async ({ where }: { where: { key: { in: string[] } } }) => where.key.in.filter((key) => mocks.settings.has(key)).map((key) => ({ key, value: mocks.settings.get(key) })),
    findUnique: async ({ where }: { where: { key: string } }) => (mocks.settings.has(where.key) ? { value: mocks.settings.get(where.key) } : null),
    upsert: async ({ where, update }: { where: { key: string }; update: { value: unknown } }) => { mocks.settings.set(where.key, update.value); },
    deleteMany: async ({ where }: { where: { key: { in: string[] } } }) => { for (const key of where.key.in) mocks.settings.delete(key); },
  };
  return {
    prisma: {
      adminSetting,
      user: { findFirst: async () => ({ name: "Royce Nam", image: "royce.jpg", nationalityCountry: "KR", primaryLanguages: ["ko", "en"] }) },
      appVoiceCall: { findFirst: mocks.talk },
      appVoiceCallParticipant: { count: mocks.talking },
      appConversationChannelMember: { upsert: mocks.upsertMember },
      $transaction: async (fn: (tx: unknown) => unknown) => fn({ adminSetting }),
    },
  };
});
vi.mock("@/server/voice/royce-room-operator", () => ({ readOperatorsInRoyceRoom: mocks.operator }));
vi.mock("@/lib/app-conversations", () => ({
  listOpenRooms: mocks.list, createOpenRoom: mocks.create, deleteConversationChannel: mocks.remove, retireConversationChannel: mocks.retire,
}));

import { getRoyceRoom, resetRoyceRoomForTests, resolveRoyceRoomHost, withRoyceInCall } from "@/server/voice/royce-room";
import type { VoiceCallView } from "@/server/voice/voice-calls";

const rooms = new Set<string>();
const person = (userId: string, country = "US") => ({ userId, user: { name: userId, image: null, nationalityCountry: country, primaryLanguages: [] } });

beforeEach(() => {
  vi.clearAllMocks();
  resetRoyceRoomForTests();
  mocks.settings.clear();
  rooms.clear();
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  mocks.operator.mockResolvedValue([]);
  mocks.talk.mockResolvedValue(null);
  mocks.talking.mockResolvedValue(0);
  mocks.create.mockImplementation(async () => { rooms.add("new-room"); return { id: "new-room" }; });
  mocks.list.mockImplementation(async (_viewer: string | null, { ids }: { ids: string[] }) => (
    ids.filter((id) => rooms.has(id)).map((id) => ({ id, title: "t", languages: ["ko"], members: [{ userId: ROYCE_USER_ID }], isMember: false }))
  ));
});

describe("Royce's always-open room", () => {
  it("is made once, as Royce's own voice room, with Royce alone in it", async () => {
    const card = await getRoyceRoom("viewer");
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ userId: ROYCE_USER_ID, voiceRoom: true }));
    expect(card).toMatchObject({ id: "new-room", memberCount: 1, voiceCallParticipantCount: 1, isMember: false, owner: { userId: ROYCE_USER_ID, country: "KR" } });
    expect(card?.members.map((member) => member.userId)).toEqual([ROYCE_USER_ID]);
    await getRoyceRoom("viewer");
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(await resolveRoyceRoomHost("new-room")).toBe(ROYCE_USER_ID);
    expect(await resolveRoyceRoomHost("another")).toBeNull();
  });

  it("shows the people in its talk after Royce, each with a country, and Royce once", async () => {
    await getRoyceRoom(null);
    mocks.talk.mockResolvedValue({ participants: [person("viewer", "IN"), person(ROYCE_USER_ID, "KR")] });
    const card = await getRoyceRoom("viewer");
    expect(card?.members.map((member) => [member.userId, member.country])).toEqual([[ROYCE_USER_ID, "KR"], ["viewer", "IN"]]);
    expect(card).toMatchObject({ memberCount: 2, voiceCallParticipantCount: 2, isMember: true });
  });

  // Owner, 2026-12-25: "운영 계정도 로테이션 돌면서 넣어줘. 마이크는 꺼져 있어야 돼".
  it("shows the operator account whose turn it is, last and without a microphone, and nobody twice", async () => {
    mocks.operator.mockResolvedValue([{ userId: "op", name: "Ava", image: "ava.jpg", country: "US", languages: ["en"] }]);
    await getRoyceRoom(null);
    const card = await getRoyceRoom("viewer");
    expect(card?.members).toEqual([expect.objectContaining({ userId: ROYCE_USER_ID }), { userId: "op", name: "Ava", image: "ava.jpg", country: "US" }]);
    expect(card).toMatchObject({ memberCount: 2, voiceCallParticipantCount: 2, isMember: false });
    const call = { id: "c", startedAt: "2026-12-25T00:00:00.000Z", participants: [{ userId: "guest", role: "speaker" }] } as unknown as VoiceCallView;
    const ids = async (viewer: string) => (await withRoyceInCall(call, viewer)).participants.map((participant) => [participant.userId, participant.role, participant.away]);
    expect(await ids("guest")).toEqual([[ROYCE_USER_ID, "speaker", true], ["guest", "speaker", undefined], ["op", "listener", true]]);
    expect(await ids(ROYCE_USER_ID)).toEqual([["guest", "speaker", undefined], ["op", "listener", true]]);
    mocks.talk.mockResolvedValue({ participants: [person("op", "US")] });
    expect((await getRoyceRoom("viewer"))?.memberCount).toBe(2);
  });

  it("closes the old lounge, but not while people are talking in it", async () => {
    mocks.settings.set("voice_lounge_conversation_id", "old");
    mocks.settings.set("voice_lounge_resident_user_ids", ["a", "b"]);
    mocks.talking.mockResolvedValue(1);
    expect((await getRoyceRoom("viewer"))?.id).toBe("new-room");
    expect(mocks.retire).not.toHaveBeenCalled();
    mocks.talking.mockResolvedValue(0);
    expect((await getRoyceRoom("viewer"))?.id).toBe("new-room");
    expect(mocks.retire).toHaveBeenCalledWith("old");
    expect([...mocks.settings.keys()]).toEqual(["royce_voice_room_conversation_id"]);
    await getRoyceRoom("viewer");
    expect(mocks.retire).toHaveBeenCalledTimes(1);
  });

  it("is made again when it was deleted", async () => {
    mocks.settings.set("royce_voice_room_conversation_id", "gone");
    expect((await getRoyceRoom("viewer"))?.id).toBe("new-room");
    expect(mocks.settings.get("royce_voice_room_conversation_id")).toBe("new-room");
  });

  it("puts Royce on the stage for the people waiting, without a microphone, until Royce is really in", async () => {
    const call = { id: "c", startedAt: "2026-12-25T00:00:00.000Z", participants: [{ userId: "guest", role: "listener" }] } as unknown as VoiceCallView;
    const shown = await withRoyceInCall(call, "guest");
    expect(shown.participants.map((participant) => [participant.userId, participant.role, participant.away])).toEqual([[ROYCE_USER_ID, "speaker", true], ["guest", "listener", undefined]]);
    expect(await withRoyceInCall(call, ROYCE_USER_ID)).toBe(call);
    const together = { ...call, participants: [...call.participants, { userId: ROYCE_USER_ID, role: "speaker" }] } as unknown as VoiceCallView;
    expect(await withRoyceInCall(together, "guest")).toBe(together);
  });
});
