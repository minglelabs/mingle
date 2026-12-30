import { beforeEach, describe, expect, it, vi } from "vitest";
import { operatorSleepState } from "@/server/operator-auto-reply/sleep";

// Owner, 2026-12-25: a woman and a man now and then, never two of the same,
// otherwise Royce alone. 2026-12-30: "로테이션 더 자주 해줘. 나가있는 경우 많이".
const mocks = vi.hoisted(() => ({ users: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findMany: mocks.users } } }));

import { OPERATOR_SHIFT_MS, OPERATOR_STAY_MAX_MS, OPERATOR_STAY_MIN_MS, operatorsOnShift, readOperatorsInRoyceRoom, resetOperatorsInRoomForTests } from "@/server/voice/royce-room-operator";

const T0 = Math.ceil(Date.parse("2026-12-25T00:00:00.000Z") / OPERATOR_SHIFT_MS) * OPERATOR_SHIFT_MS;
const people = (gender: string, country: string, count: number) => Array.from({ length: count }, (_, index) => ({ userId: `${gender}-${country}-${index}`, gender, locationCountry: null, personaCountry: country }));
const pool = [...people("female", "KR", 8), ...people("female", "US", 4), ...people("male", "KR", 4), ...people("male", "US", 3)];
const MINUTE = 60_000;
// Thirty days, every two minutes.
const times = Array.from({ length: 720 * 30 }, (_, index) => T0 + index * 2 * MINUTE);
const share = (count: number) => count / times.length;

beforeEach(() => {
  vi.clearAllMocks();
  resetOperatorsInRoomForTests();
});

describe("the operator accounts listening in Royce's room", () => {
  it("are there about 30 % of the time, mostly a woman, never two of the same", () => {
    const rooms = times.map((at) => operatorsOnShift(pool, at).map((entry) => entry.gender));
    expect(rooms.every((room) => new Set(room).size === room.length && room.length <= 2)).toBe(true);
    expect(share(rooms.filter((room) => room.includes("female")).length)).toBeCloseTo(0.25, 1);
    expect(share(rooms.filter((room) => room.includes("male")).length)).toBeCloseTo(0.06, 1);
    const empty = share(rooms.filter((room) => room.length === 0).length);
    expect(empty).toBeGreaterThan(0.62);
    expect(empty).toBeLessThan(0.78);
    expect(rooms.some((room) => room.length === 2)).toBe(true);
  });

  it("come for 5 to 15 minutes at a time, many of them, one after the other", () => {
    const stays = new Map<string, { from: number; to: number; userId: string }>();
    for (let at = T0; at < T0 + 10 * 24 * 60 * MINUTE; at += MINUTE / 2) {
      for (const on of operatorsOnShift(pool, at)) {
        if (on.gender !== "female") continue;
        const stay = stays.get(`${on.sinceMs}`) ?? { from: at, to: at, userId: on.userId };
        expect(stay.userId).toBe(on.userId);
        expect(at).toBeGreaterThanOrEqual(on.sinceMs);
        stays.set(`${on.sinceMs}`, { ...stay, to: at });
      }
    }
    // Half of the 72 shifts of a day.
    expect(stays.size / 10).toBeGreaterThan(25);
    expect(new Set([...stays.values()].map((stay) => stay.userId)).size).toBe(12);
    for (const { from, to } of stays.values()) {
      expect(to - from).toBeGreaterThan(OPERATOR_STAY_MIN_MS - MINUTE - 1);
      expect(to - from).toBeLessThanOrEqual(OPERATOR_STAY_MAX_MS);
    }
  });

  it("are never asleep at that time where they live", () => {
    for (const at of times.slice(0, 720 * 7)) {
      for (const on of operatorsOnShift(pool, at)) expect(operatorSleepState(on, new Date(at)).phase).not.toBe("asleep");
    }
  });

  it("come from the published operator accounts, with a flag, and nobody comes when they cannot be read", async () => {
    mocks.users.mockResolvedValue(pool.map((entry) => ({ id: entry.userId, name: "Ava", handle: "ava", image: "ava.jpg", gender: null, nationalityCountry: "US", primaryLanguages: ["en"], locationCountry: null, operatorAccount: { personaCountry: entry.personaCountry, personaGender: entry.gender } })));
    const at = times.find((time) => operatorsOnShift(pool, time).length === 2)!;
    const expected = operatorsOnShift(pool, at).map((entry) => ({ userId: entry.userId, name: "Ava", handle: "ava", image: "ava.jpg", country: "US", languages: ["en"], sinceMs: entry.sinceMs }));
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
