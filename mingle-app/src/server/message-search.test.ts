import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findFirst: vi.fn(),
  findMany: vi.fn(),
  queryRaw: vi.fn(),
  executeRaw: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    appConversationChannel: { findFirst: mocks.findFirst },
    user: { findMany: mocks.findMany },
    $queryRaw: mocks.queryRaw,
    $executeRaw: mocks.executeRaw,
    $transaction: (jobs: unknown[]) => Promise.all(jobs),
  },
}));

import { normalizeMessageSearchQuery, parseMessageSearchHits, splitAroundHit } from "@/lib/message-search";
import { searchRoomMessages } from "@/server/message-search";

beforeEach(() => vi.clearAllMocks());

describe("message search", () => {
  it("is only for the room's own people", async () => {
    mocks.findFirst.mockResolvedValue(null);
    expect(await searchRoomMessages({ conversationId: "room", userId: "me", query: "안녕" })).toBeNull();
    expect(mocks.findFirst.mock.calls[0][0].where.members).toEqual({ some: { userId: "me", leftAt: null } });
    expect(mocks.queryRaw).not.toHaveBeenCalled();
  });

  it("stays inside the room, leaves out talk lines this person may not read, and names the timeline's own ids", async () => {
    mocks.findFirst.mockResolvedValue({ sessionKey: "key" });
    mocks.queryRaw.mockResolvedValue([
      { id: "1", client_message_id: "client-1", user_id: "li", created_at: new Date(2000), language: "ko", text: "안녕하세요" },
      { id: "2", client_message_id: null, user_id: null, created_at: new Date(1000), language: "en", text: "hello" },
    ]);
    mocks.findMany.mockResolvedValue([{ id: "li", name: "李伟", handle: "li" }]);
    const hits = await searchRoomMessages({ conversationId: "room", userId: "me", query: "안녕" });
    expect(hits?.map((hit) => [hit.id, hit.speakerName, hit.sentAtMs])).toEqual([["client-1", "李伟", 2000], ["db-2", null, 1000]]);
    const [sql, ...values] = mocks.queryRaw.mock.calls[0];
    expect(sql.join("?")).toContain("session_key = ?");
    expect(sql.join("?")).toContain("position(lower(?::text) in lower(c.text))");
    expect(values).toEqual(expect.arrayContaining(["key", '["me"]', "안녕"]));
  });

  it("looks for the letters as typed and marks them", () => {
    expect(normalizeMessageSearchQuery("  50% off ")).toBe("50% off");
    expect(normalizeMessageSearchQuery("   ")).toBeNull();
    expect(splitAroundHit("See you\nTomorrow at 5", "tomorrow")).toEqual({ before: "See you ", hit: "Tomorrow", after: " at 5" });
    expect(splitAroundHit("가".repeat(40) + "나", "나")?.before).toBe("…" + "가".repeat(24));
    expect(splitAroundHit("hello", "bye")).toBeNull();
    expect(parseMessageSearchHits({ hits: [{ id: "a", text: "t", sentAtMs: 1 }, { id: 3 }] })).toHaveLength(1);
  });
});
