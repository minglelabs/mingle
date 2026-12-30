import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Owner, 2026-12-24: someone who comes into the always-open room rings its
// host's phone, with the app's push until somebody answers; no phone call (12-25).
const mocks = vi.hoisted(() => ({ findUser: vi.fn(), countDevices: vi.fn(), push: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: mocks.findUser }, userPushToken: { count: mocks.countDevices } } }));
vi.mock("@/server/push-notifications", () => ({ sendPushNotificationForVoiceCallStarted: mocks.push }));

import { endRoyceRing, resetRoyceRingForTests, ringRoyce, royceRing } from "@/server/voice/royce-room-ring";

const T0 = Date.parse("2026-12-24T14:00:00.000Z");
const MINUTE = 60_000;
let operators: string[] = [];

const ring = (visitorUserId: string, stillWaiting: () => Promise<boolean> = async () => true) => ringRoyce({
  conversationId: "room", callId: "call", visitorUserId, hostUserId: "host", stillWaiting, wait: async () => undefined,
});

/** Who rang, one entry for each ring (three pushes when nobody answers). */
const rung = () => mocks.push.mock.calls.map(([sent]) => sent.starterUserId as string).filter((_, index) => index % 3 === 0);

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  resetRoyceRingForTests();
  operators = [];
  mocks.findUser.mockImplementation(async ({ where }: { where: { id: string } }) => ({ isOperator: operators.includes(where.id) }));
  mocks.countDevices.mockResolvedValue(1);
  mocks.push.mockResolvedValue(undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("ringing the host of the always-open room", () => {
  it("pushes until the host is in", async () => {
    let asked = 0;
    await ring("guest", async () => (asked += 1) < 2);
    // At once, once more, then the host was in.
    expect(mocks.push).toHaveBeenCalledTimes(2);
    expect(mocks.push.mock.calls[0][0]).toEqual({ channelId: "room", callId: "call", starterUserId: "guest", memberUserIds: ["host"], evenIfLeft: true, ownRoomVisit: true });
  });

  it("tells the people waiting, and stops once the host came in", async () => {
    await ring("guest");
    expect(royceRing("room", T0 + 10_000)).toBe("calling");
    expect(royceRing("room", T0 + 2 * MINUTE)).toBe("missed");
    expect(royceRing("room", T0 + 11 * MINUTE)).toBeNull();
    expect(royceRing("other", T0 + 10_000)).toBeNull();
    endRoyceRing();
    expect(royceRing("room", T0 + 10_000)).toBeNull();
  });

  it("does not ring again for the next guest at once, nor for the same one going in and out", async () => {
    await ring("guest");
    vi.setSystemTime(T0 + 30_000);
    await ring("another");
    expect(rung()).toEqual(["guest"]);
    vi.setSystemTime(T0 + 2 * MINUTE);
    await ring("guest");
    expect(rung()).toEqual(["guest"]);
    await ring("another");
    expect(rung()).toEqual(["guest", "another"]);
    vi.setSystemTime(T0 + 6 * MINUTE);
    await ring("guest");
    expect(rung()).toEqual(["guest", "another", "guest"]);
  });

  it("stays quiet for the team's own accounts, and says nothing when the host cannot be reached", async () => {
    operators = ["staff"];
    await ring("staff");
    mocks.countDevices.mockResolvedValue(0);
    await ring("guest");
    expect(mocks.push).not.toHaveBeenCalled();
    expect(royceRing("room", T0)).toBeNull();
  });

  it("goes on when one push fails", async () => {
    mocks.push.mockRejectedValueOnce(new Error("apns_unavailable"));
    await ring("guest");
    expect(mocks.push).toHaveBeenCalledTimes(3);
  });

  it("is rung by joining the always-open room's call only, and never by the host", () => {
    const source = readFileSync("src/server/api/controllers/shared/voice-call-controller.ts", "utf8");
    expect(source).toContain("if (stage?.alwaysOn) {\n    const { hostUserId } = stage;");
    expect(source).toContain("if (member.userId === hostUserId) endRoyceRing();\n    else if (!hostIsIn(call)) {");
  });
});
