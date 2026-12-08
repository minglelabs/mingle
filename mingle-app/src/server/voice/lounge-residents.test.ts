import { beforeEach, describe, expect, it, vi } from "vitest";

// Owner, 2026-12-08: a few Korean male operator accounts are always in the
// lounge. They show as listeners in its voice talk and count among its people,
// in no other room, and an account switched off or deleted drops out.

const mocks = vi.hoisted(() => ({ settingFindMany: vi.fn(), userFindMany: vi.fn() }));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    adminSetting: { findMany: mocks.settingFindMany },
    user: { findMany: mocks.userFindMany },
  },
}));

import { loungeResidentsBesides, resetLoungeResidentsCacheForTests, VOICE_LOUNGE_RESIDENTS_SETTING_KEY, withLoungeResidents } from "@/server/voice/lounge-residents";
import type { VoiceCallView } from "@/server/voice/voice-calls";

beforeEach(() => {
  vi.clearAllMocks();
  resetLoungeResidentsCacheForTests();
  mocks.settingFindMany.mockResolvedValue([
    { key: "voice_lounge_conversation_id", value: "lounge" },
    { key: VOICE_LOUNGE_RESIDENTS_SETTING_KEY, value: ["r1", "r2", "gone", "r1"] },
  ]);
  // "gone" is deleted or switched off: the query leaves it out.
  mocks.userFindMany.mockResolvedValue([
    { id: "r2", name: "Two", image: "https://cdn/2.jpg" },
    { id: "r1", name: "One", image: null },
  ]);
});

const call: VoiceCallView = {
  id: "call", status: "live", room: "voice-lounge-x", startedAt: "2026-12-08T10:00:00.000Z", maxParticipants: 8, startedBy: null,
  participants: [{ userId: "r1", name: "One", image: null, interpretOn: false, speechLanguage: "ko", joinedAt: "2026-12-08T10:00:00.000Z", role: "speaker", handRaised: false }],
};

describe("lounge residents", () => {
  it("adds the residents not already in the lounge's call, as listeners, in the stored order", async () => {
    const shown = await withLoungeResidents(call, "lounge");
    expect(shown.participants.map((participant) => [participant.userId, participant.role])).toEqual([["r1", "speaker"], ["r2", "listener"]]);
    expect(shown.participants[1]).toMatchObject({ name: "Two", image: "https://cdn/2.jpg", handRaised: false });
  });

  it("adds no one to any other room", async () => {
    expect(await withLoungeResidents(call, "other-room")).toBe(call);
    expect(await loungeResidentsBesides("other-room", [])).toEqual([]);
  });

  it("lists them all for an empty lounge, and nobody when none are set", async () => {
    expect((await loungeResidentsBesides("lounge", [])).map((resident) => resident.userId)).toEqual(["r1", "r2"]);
    resetLoungeResidentsCacheForTests();
    mocks.settingFindMany.mockResolvedValue([{ key: "voice_lounge_conversation_id", value: "lounge" }]);
    expect(await loungeResidentsBesides("lounge", [])).toEqual([]);
  });
});
