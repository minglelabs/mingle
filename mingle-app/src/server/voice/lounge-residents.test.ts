import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Owner, 2026-12-08/09: one of a few Korean male operator accounts is always
// in the lounge (one at a time, changing now and then, not all of them). It
// shows as a listener in its voice talk and counts among its people, in no
// other room, and an account switched off or deleted drops out.

const mocks = vi.hoisted(() => ({ settingFindMany: vi.fn(), userFindMany: vi.fn() }));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    adminSetting: { findMany: mocks.settingFindMany },
    user: { findMany: mocks.userFindMany },
  },
}));

import { loungeResidentsBesides, readLoungeResidents, residentOnShift, resetLoungeResidentsCacheForTests, VOICE_LOUNGE_RESIDENTS_SETTING_KEY, withLoungeResidents } from "@/server/voice/lounge-residents";
import type { VoiceCallView } from "@/server/voice/voice-calls";

const T0 = Date.parse("2026-12-09T10:00:00.000Z");

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(T0);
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

afterEach(() => {
  vi.useRealTimers();
});

const call: VoiceCallView = {
  id: "call", status: "live", room: "voice-lounge-x", startedAt: "2026-12-09T10:00:00.000Z", maxParticipants: 8, startedBy: null,
  participants: [{ userId: "host", name: "Host", image: null, interpretOn: false, speechLanguage: "ko", joinedAt: "2026-12-09T10:00:00.000Z", role: "speaker", handRaised: false }],
};

describe("lounge residents", () => {
  it("puts exactly one of them in the lounge's call, as a listener", async () => {
    const shown = await withLoungeResidents(call, "lounge");
    expect(shown.participants).toHaveLength(2);
    const resident = shown.participants[1];
    expect(["r1", "r2"]).toContain(resident.userId);
    expect(resident).toMatchObject({ role: "listener", handRaised: false });
  });

  it("adds no one to any other room", async () => {
    expect(await withLoungeResidents(call, "other-room")).toBe(call);
    expect(await loungeResidentsBesides("other-room", [])).toEqual([]);
  });

  it("shows nobody when none are set", async () => {
    mocks.settingFindMany.mockResolvedValue([{ key: "voice_lounge_conversation_id", value: "lounge" }]);
    expect(await loungeResidentsBesides("lounge", [])).toEqual([]);
  });

  it("the one in changes over the day and every one gets a turn", async () => {
    const pool = ["a", "b", "c", "d", "e"];
    const seen = new Set<string>();
    for (let shift = 0; shift < 36; shift += 1) {
      const on = residentOnShift(pool, T0 + shift * 40 * 60_000);
      expect(on).toHaveLength(1);
      seen.add(on[0]);
    }
    expect(seen.size).toBe(5);
    // Same answer within a shift (every server and request agrees).
    expect(residentOnShift(pool, T0)).toEqual(residentOnShift(pool, T0 + 60_000));
    expect((await readLoungeResidents()).residents).toHaveLength(1);
  });
});
