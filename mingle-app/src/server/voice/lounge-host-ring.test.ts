import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Owner, 2026-12-24: someone who comes into the always-open room rings its
// host's phone: a real call, and the app's push again until somebody answers.
const mocks = vi.hoisted(() => ({ findUser: vi.fn(), countDevices: vi.fn(), push: vi.fn(), call: vi.fn(), config: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: mocks.findUser }, userPushToken: { count: mocks.countDevices } } }));
vi.mock("@/server/push-notifications", () => ({ sendPushNotificationForVoiceCallStarted: mocks.push }));
vi.mock("@/server/solapi-sms", () => ({ callWithSolapiVoice: mocks.call, readSolapiConfig: mocks.config }));

import { endLoungeHostRing, HOST_CALL_TEXT, loungeHostRing, MAX_PHONE_CALLS_PER_DAY, resetLoungeHostRingForTests, ringLoungeHost } from "@/server/voice/lounge-host-ring";

const T0 = Date.parse("2026-12-24T14:00:00.000Z");
const MINUTE = 60_000;
let operators: string[] = [];

const ring = (visitorUserId: string, stillWaiting: () => Promise<boolean> = async () => true) => ringLoungeHost({
  conversationId: "room", callId: "call", visitorUserId, hostUserId: "host", stillWaiting, wait: async () => undefined,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  resetLoungeHostRingForTests();
  operators = [];
  mocks.findUser.mockImplementation(async ({ where }: { where: { id: string } }) => ({ isOperator: operators.includes(where.id), phoneE164: "+821000000000" }));
  mocks.countDevices.mockResolvedValue(1);
  mocks.config.mockReturnValue({ apiKey: "k", apiSecret: "s", sender: "01000000000" });
  mocks.call.mockResolvedValue(undefined);
  mocks.push.mockResolvedValue(undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("ringing the host of the always-open room", () => {
  it("calls the phone once and pushes until the host is in", async () => {
    let asked = 0;
    await ring("guest", async () => (asked += 1) < 2);
    expect(mocks.call).toHaveBeenCalledTimes(1);
    expect(mocks.call.mock.calls[0].slice(1)).toEqual(["+821000000000", HOST_CALL_TEXT]);
    // At once, once more, then the host was in.
    expect(mocks.push).toHaveBeenCalledTimes(2);
    expect(mocks.push.mock.calls[0][0]).toEqual({ channelId: "room", callId: "call", starterUserId: "guest", memberUserIds: ["host"] });
  });

  it("tells the people waiting, and stops once the host came in", async () => {
    await ring("guest");
    expect(loungeHostRing("room", T0 + 10_000)).toBe("calling");
    expect(loungeHostRing("room", T0 + 2 * MINUTE)).toBe("missed");
    expect(loungeHostRing("room", T0 + 11 * MINUTE)).toBeNull();
    expect(loungeHostRing("other", T0 + 10_000)).toBeNull();
    endLoungeHostRing();
    expect(loungeHostRing("room", T0 + 10_000)).toBeNull();
  });

  it("does not ring again for the next guest at once, nor for the same one going in and out", async () => {
    await ring("guest");
    vi.setSystemTime(T0 + 30_000);
    await ring("another");
    expect(mocks.call).toHaveBeenCalledTimes(1);
    vi.setSystemTime(T0 + 2 * MINUTE);
    await ring("guest");
    expect(mocks.call).toHaveBeenCalledTimes(1);
    await ring("another");
    expect(mocks.call).toHaveBeenCalledTimes(2);
    vi.setSystemTime(T0 + 6 * MINUTE);
    await ring("guest");
    expect(mocks.call).toHaveBeenCalledTimes(3);
  });

  it("stays quiet for the team's own accounts, and says nothing when the host cannot be reached", async () => {
    operators = ["staff"];
    await ring("staff");
    mocks.config.mockReturnValue(null);
    mocks.countDevices.mockResolvedValue(0);
    await ring("guest");
    expect(mocks.call).not.toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
    expect(loungeHostRing("room", T0)).toBeNull();
  });

  it("goes on with the push when the call fails or the day's calls are used up", async () => {
    mocks.call.mockRejectedValueOnce(new Error("solapi_send_403_Forbidden"));
    await ring("guest-0");
    expect(mocks.push).toHaveBeenCalledTimes(3);
    for (let i = 1; i <= MAX_PHONE_CALLS_PER_DAY; i += 1) {
      vi.setSystemTime(T0 + i * MINUTE);
      await ring(`guest-${i}`);
    }
    expect(mocks.call).toHaveBeenCalledTimes(MAX_PHONE_CALLS_PER_DAY);
    expect(mocks.push).toHaveBeenCalledTimes(3 * (MAX_PHONE_CALLS_PER_DAY + 1));
  });

  it("is rung by joining the lounge's call only, and never by the host", () => {
    const source = readFileSync("src/server/api/controllers/shared/voice-call-controller.ts", "utf8");
    expect(source).toContain("if (stage?.open) {\n    const { hostUserId } = stage;");
    expect(source).toContain("if (member.userId === hostUserId) endLoungeHostRing();\n    else if (!hostIsIn(call)) {");
  });
});
