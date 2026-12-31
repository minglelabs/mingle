import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ transaction: vi.fn(), queryRaw: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { $executeRaw: vi.fn(), $queryRaw: mocks.queryRaw, $transaction: mocks.transaction } }));

import { searchOwnRooms } from "@/server/conversation-search";

beforeEach(() => vi.clearAllMocks());

describe("search over a member's rooms", () => {
  it("starts from the rooms they are in and answers with the timeline's ids, newest first", async () => {
    mocks.transaction.mockResolvedValue([0, [{ id: "r1" }], [
      { conversation_id: "r1", id: "1", client_message_id: null, created_at: new Date(1000), text: "a" },
      { conversation_id: "r2", id: "2", client_message_id: "c2", created_at: new Date(2000), text: "b" },
    ]]);
    const found = await searchOwnRooms({ userId: "me", query: "서울" });
    expect(found?.people).toEqual(["r1"]);
    expect(found?.hits.map((hit) => [hit.conversationId, hit.id])).toEqual([["r2", "c2"], ["r1", "db-1"]]);
    const sql = mocks.queryRaw.mock.calls[1][0].join("?");
    expect(sql).toContain("mine.user_id = ? AND mine.left_at IS NULL");
    expect(sql).toContain("session_key = rooms.session_key");
    expect(sql).toContain("'viewers' @> ?::jsonb");
  });

  it("reads for one search at a time, and skips those typed over", async () => {
    let finish: (value: unknown) => void = () => {};
    mocks.transaction.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; })).mockResolvedValue([0, [], []]);
    const first = searchOwnRooms({ userId: "me", query: "서" });
    const second = searchOwnRooms({ userId: "me", query: "서우" });
    const third = searchOwnRooms({ userId: "me", query: "서울" });
    await vi.waitFor(() => expect(mocks.transaction).toHaveBeenCalledTimes(1));
    finish([0, [], []]);
    expect(await first).toEqual({ people: [], hits: [] });
    expect(await second).toBeNull();
    expect(await third).toEqual({ people: [], hits: [] });
    expect(mocks.transaction).toHaveBeenCalledTimes(2);
  });
});
