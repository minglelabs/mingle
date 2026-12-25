import { beforeEach, describe, expect, it, vi } from "vitest";
import { operatorSleepState } from "@/server/operator-auto-reply/sleep";

// Owner, 2026-12-25: a female operator account 40 % of the time, a male one
// 10 %, never two of the same, otherwise Royce alone.
const mocks = vi.hoisted(() => ({ users: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findMany: mocks.users } } }));

import { OPERATOR_SHIFT_MS, operatorsOnShift, readOperatorsInRoyceRoom, resetOperatorsInRoomForTests } from "@/server/voice/royce-room-operator";

const T0 = Math.ceil(Date.parse("2026-12-25T00:00:00.000Z") / OPERATOR_SHIFT_MS) * OPERATOR_SHIFT_MS;
const people = (gender: string, country: string, count: number) => Array.from({ length: count }, (_, index) => ({ userId: `${gender}-${country}-${index}`, gender, locationCountry: null, personaCountry: country }));
const pool = [...people("female", "KR", 8), ...people("female", "US", 4), ...people("male", "KR", 4), ...people("male", "US", 3)];
// Sixty days, every 20 minutes (a man's turn starts half a shift after a woman's).
const times = Array.from({ length: 72 * 60 }, (_, index) => T0 + index * OPERATOR_SHIFT_MS / 2);
const share = (count: number) => count / times.length;

beforeEach(() => {
  vi.clearAllMocks();
  resetOperatorsInRoomForTests();
});

describe("the operator accounts listening in Royce's room", () => {
  it("are a woman 40 % of the time and a man 10 %, never two of the same", () => {
    const rooms = times.map((at) => operatorsOnShift(pool, at).map((entry) => entry.gender));
    expect(rooms.every((room) => new Set(room).size === room.length && room.length <= 2)).toBe(true);
    expect(share(rooms.filter((room) => room.includes("female")).length)).toBeCloseTo(0.4, 1);
    expect(share(rooms.filter((room) => room.includes("male")).length)).toBeCloseTo(0.1, 1);
    expect(share(rooms.filter((room) => room.length === 0).length)).toBeCloseTo(0.54, 1);
    expect(rooms.some((room) => room.length === 2)).toBe(true);
  });

  it("take turns, and stay for the whole shift", () => {
    const women = times.flatMap((at) => operatorsOnShift(pool, at).filter((entry) => entry.gender === "female"));
    expect(new Set(women.map((entry) => entry.userId)).size).toBe(12);
    for (let at = T0; at < T0 + 50 * OPERATOR_SHIFT_MS; at += OPERATOR_SHIFT_MS) {
      const woman = (when: number) => operatorsOnShift(pool, when).find((entry) => entry.gender === "female");
      expect(woman(at)).toBe(woman(at + OPERATOR_SHIFT_MS - 1));
    }
  });

  it("are never asleep at that time where they live", () => {
    for (const at of times.slice(0, 72 * 14)) {
      for (const on of operatorsOnShift(pool, at)) expect(operatorSleepState(on, new Date(at + 10 * 60_000)).phase).not.toBe("asleep");
    }
  });

  it("come from the published operator accounts, with a flag, and nobody comes when they cannot be read", async () => {
    mocks.users.mockResolvedValue(pool.map((entry) => ({ id: entry.userId, name: "Ava", image: "ava.jpg", gender: null, nationalityCountry: "US", primaryLanguages: ["en"], locationCountry: null, operatorAccount: { personaCountry: entry.personaCountry, personaGender: entry.gender } })));
    const at = times.find((time) => operatorsOnShift(pool, time).length === 2)!;
    const expected = operatorsOnShift(pool, at).map((entry) => ({ userId: entry.userId, name: "Ava", image: "ava.jpg", country: "US", languages: ["en"] }));
    expect(await readOperatorsInRoyceRoom(at)).toEqual(expected);
    expect(mocks.users.mock.calls[0][0].where).toMatchObject({ isOperator: true, isOfficial: false, isActive: true, isDeleted: false, moderationHiddenAt: null, image: { not: null } });
    await readOperatorsInRoyceRoom(at + 60_000);
    expect(mocks.users).toHaveBeenCalledTimes(1);
    resetOperatorsInRoomForTests();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    mocks.users.mockRejectedValue(new Error("down"));
    expect(await readOperatorsInRoyceRoom(at)).toEqual([]);
  });
});
