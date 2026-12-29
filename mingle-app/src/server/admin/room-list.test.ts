import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ findMany: vi.fn(), groupBy: vi.fn(), exits: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: { appConversationChannel: { findMany: m.findMany }, appMessage: { groupBy: m.groupBy } },
}));

vi.mock("@/server/direct-exits", async (original) => ({ ...(await original<object>()), loadDirectExits: m.exits }));

import { RoomListSection } from "@/app/admin/dashboard/room-list-section";
import { ADMIN_ROOM_LIST_LIMIT, formatSttDuration, loadAdminRoomList, resolveAdminRoomKind } from "./room-list";

const range = { dayKeys: ["2026-12-01"], rangeStart: new Date("2026-12-01T00:00:00Z"), rangeEnd: new Date("2026-12-02T00:00:00Z") };
const user = (id: string, extra: Record<string, unknown> = {}) => ({ id, externalUserId: `ext_${id}`, name: `이름${id}`, handle: id, isOperator: false, ...extra });
const room = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  title: `방 ${id}`,
  roomCode: 1234567,
  sessionKey: `conv_${id}`,
  isDeleted: null,
  isDuoCall: false,
  isVoiceRoom: false,
  isPublic: false,
  pendingInviteeUserIds: [],
  createdAt: new Date("2026-12-01T03:00:00Z"),
  ownerUserId: "a",
  owner: user("a"),
  members: [{ leftAt: null, user: user("a") }],
  ...extra,
});

describe("admin room list (dashboard 대화방 tab)", () => {
  beforeEach(() => {
    m.findMany.mockReset();
    m.groupBy.mockReset();
    m.exits.mockReset().mockResolvedValue([{ kind: "room", targetId: "pair" }, { kind: "post", targetId: "solo" }]);
  });

  it("reads the range's newest rooms, then counts messages only for those rooms", async () => {
    m.findMany.mockResolvedValue([
      room("solo"),
      room("pair", { members: [{ leftAt: null, user: user("a") }, { leftAt: null, user: user("b", { isOperator: true }) }, { leftAt: new Date(), user: user("c") }] }),
    ]);
    m.groupBy.mockResolvedValue([
      { sessionKey: "conv_pair", _count: { _all: 12 }, _sum: { sttDurationMs: 200_400 }, _max: { createdAt: new Date("2026-12-03T01:00:00Z") } },
    ]);

    const list = await loadAdminRoomList(range);

    expect(m.findMany.mock.calls[0][0]).toMatchObject({
      where: { createdAt: { gte: range.rangeStart, lt: range.rangeEnd } },
      orderBy: { createdAt: "desc" },
      take: ADMIN_ROOM_LIST_LIMIT + 1,
    });
    expect(m.groupBy.mock.calls[0][0].where).toEqual({ sessionKey: { in: ["conv_solo", "conv_pair"] } });
    expect(list.truncated).toBe(false);
    const [solo, pair] = list.rows;
    expect(solo).toMatchObject({ others: [], messageCount: 0, sttSeconds: 0, exits: 0, lastMessageAt: null, usedOnLaterDay: false });
    expect(pair).toMatchObject({ messageCount: 12, sttSeconds: 200, exits: 1, usedOnLaterDay: true });
    expect(pair.others.map((person) => [person.id, person.isOperator, person.left])).toEqual([["b", true, false], ["c", false, true]]);
  });

  it("does not touch messages when the range has no room, and cuts at the limit", async () => {
    m.findMany.mockResolvedValue([]);
    expect(await loadAdminRoomList(range)).toEqual({ rows: [], truncated: false });
    expect(m.groupBy).not.toHaveBeenCalled();

    m.findMany.mockResolvedValue(Array.from({ length: ADMIN_ROOM_LIST_LIMIT + 1 }, (_, index) => room(`r${index}`)));
    m.groupBy.mockResolvedValue([]);
    const list = await loadAdminRoomList(range);
    expect(list.rows).toHaveLength(ADMIN_ROOM_LIST_LIMIT);
    expect(list.truncated).toBe(true);
  });

  it("names the room kind and the STT time", () => {
    expect(resolveAdminRoomKind({ isDuoCall: true, isVoiceRoom: false, isPublic: false })).toBe("duo_call");
    expect(resolveAdminRoomKind({ isDuoCall: false, isVoiceRoom: true, isPublic: true })).toBe("voice");
    expect(resolveAdminRoomKind({ isDuoCall: false, isVoiceRoom: false, isPublic: true })).toBe("open");
    expect(resolveAdminRoomKind({ isDuoCall: false, isVoiceRoom: false, isPublic: false })).toBe("chat");
    expect(formatSttDuration(0)).toBe("-");
    expect(formatSttDuration(45)).toBe("45초");
    expect(formatSttDuration(120)).toBe("2분");
    expect(formatSttDuration(200)).toBe("3분 20초");
  });

  it("shows who opened it with whom, alone or not, with the name, STT time and message count", async () => {
    m.findMany.mockResolvedValue([
      room("solo", { pendingInviteeUserIds: ["x"] }),
      room("pair", { title: "도쿄 여행", members: [{ leftAt: null, user: user("a") }, { leftAt: null, user: user("b") }] }),
    ]);
    m.groupBy.mockResolvedValue([
      { sessionKey: "conv_pair", _count: { _all: 12 }, _sum: { sttDurationMs: 200_000 }, _max: { createdAt: new Date("2026-12-01T04:00:00Z") } },
    ]);
    const html = renderToStaticMarkup(await RoomListSection({ loadPromise: loadAdminRoomList(range) }));
    expect(html).toContain("혼자 (초대 1명, 아직 메시지 없음)");
    expect(html).toContain("도쿄 여행");
    expect(html).toContain("이름b");
    expect(html).toContain("3분 20초");
    expect(html).toContain("12개");
    expect(html).toContain("/admin/conversations?userId=ext_a&amp;channelId=pair");
    expect(html).not.toContain("다른 날에도 사용");

    const failed = renderToStaticMarkup(await RoomListSection({ loadPromise: Promise.reject(new Error("db")) }));
    expect(failed).toContain("대화방 목록을 불러오지 못했습니다.");
  });
});
