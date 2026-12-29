import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  resolveOrCreateUserIdForRequest: vi.fn(),
  findDirectConversation: vi.fn(),
  findExisting: vi.fn(),
  findOrCreate: vi.fn(),
  blockedForMen: vi.fn(),
  needs: vi.fn(),
  dailyLimit: vi.fn(),
  quote: vi.fn(),
  charge: vi.fn(),
}));

vi.mock("next-auth", () => ({ getServerSession: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/auth-options", () => ({ getAuthOptions: () => ({}) }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/posthog-server", () => ({ captureMingleEvent: vi.fn() }));
vi.mock("@/lib/app-analytics", () => ({ ensureTrackingContext: vi.fn() }));
vi.mock("@/lib/app-conversations", () => ({
  findDirectConversation: m.findDirectConversation,
  findExistingConversationWithExactMembers: m.findExisting,
  findOrCreateDirectConversation: m.findOrCreate,
  MAX_CONVERSATION_MEMBERS: 10,
}));
vi.mock("@/lib/request-user-identity", () => ({
  normalizeSessionUserIdentity: vi.fn(),
  requestAllowsLegacyAnonymousUser: vi.fn(),
  resolveOrCreateUserIdForRequest: m.resolveOrCreateUserIdForRequest,
  resolveTrackingExternalUserId: vi.fn(),
  resolveTrackingSessionKey: vi.fn(),
  sanitizeRequestIdentityValue: (value: string) => (value || "").trim().slice(0, 128),
}));
vi.mock("@/server/male-dm-block", () => ({ isNewRoomBlockedForMen: m.blockedForMen }));
vi.mock("@/server/first-message-gate", () => ({ readFirstMessageNeeds: m.needs }));
vi.mock("@/server/daily-new-chat-limit", () => ({ checkDailyNewChatLimit: m.dailyLimit }));
vi.mock("@/server/dm-open-charge", () => ({ quoteDmOpen: m.quote, chargeDmOpen: m.charge }));

import { postDirectConversationResponse } from "./conversations-controller";

const open = (body: Record<string, unknown> = {}) => postDirectConversationResponse(new NextRequest("https://example.com/api/conversations/direct", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ targetUserId: "mina", locale: "ko", ...body }),
}));
const answer = async (response: Response) => ({ status: response.status, ...(await response.json()) });

describe("POST /conversations/direct (message this person)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    m.resolveOrCreateUserIdForRequest.mockResolvedValue({
      userId: "me",
      identity: { id: "me", email: "", externalUserId: "", sessionKey: "" },
      tracking: null,
    });
    m.findDirectConversation.mockResolvedValue(null);
    m.findExisting.mockResolvedValue(null);
    m.findOrCreate.mockResolvedValue({ conversation: { id: "new-room" }, reused: false });
    m.blockedForMen.mockResolvedValue(false);
    m.needs.mockResolvedValue([]);
    m.dailyLimit.mockResolvedValue({ allowed: true });
    m.quote.mockResolvedValue(null);
    m.charge.mockResolvedValue(undefined);
  });

  it("opens the room the two have, and asks nothing else", async () => {
    m.findDirectConversation.mockResolvedValue({ id: "old-room" });
    expect(await answer(await open())).toEqual({ status: 200, conversation: { id: "old-room" }, reused: true });
    for (const other of [m.findExisting, m.findOrCreate, m.blockedForMen, m.needs, m.dailyLimit, m.quote, m.charge]) {
      expect(other).not.toHaveBeenCalled();
    }
  });

  it("makes a room when there is none", async () => {
    expect(await answer(await open())).toEqual({ status: 201, conversation: { id: "new-room" }, reused: false });
    expect(m.findOrCreate).toHaveBeenCalledWith({ userId: "me", targetUserId: "mina", locale: "ko", force: false });
    expect(m.charge).not.toHaveBeenCalled();
  });

  it("does not look for a room when a new one was asked for, and lets it through between two who have one", async () => {
    m.findExisting.mockResolvedValue({ id: "old-room" });
    m.dailyLimit.mockResolvedValue({ allowed: false, limit: 3 });
    expect((await answer(await open({ force: true }))).status).toBe(201);
    expect(m.findDirectConversation).not.toHaveBeenCalled();
    expect(m.findOrCreate).toHaveBeenCalledWith(expect.objectContaining({ force: true }));
  });

  it.each([
    ["target_user_blocked", 403],
    ["target_user_not_found", 404],
    ["invalid_target_user", 400],
  ])("answers %s with %d", async (error, status) => {
    m.findDirectConversation.mockRejectedValue(new Error(error));
    expect(await answer(await open())).toEqual({ status, error });
    expect(m.findOrCreate).not.toHaveBeenCalled();
  });

  it("starts the checks for a first room together", async () => {
    let release: (room: null) => void = () => undefined;
    m.findExisting.mockReturnValue(new Promise((resolve) => { release = resolve; }));
    const pending = open();
    await vi.waitFor(() => expect(m.quote).toHaveBeenCalledTimes(1));
    for (const check of [m.blockedForMen, m.needs, m.dailyLimit]) expect(check).toHaveBeenCalledTimes(1);
    expect(m.findOrCreate).not.toHaveBeenCalled();
    release(null);
    expect((await pending).status).toBe(201);
  });

  it("hears them in the old order: who she takes messages from, what is missing, how many today, the price", async () => {
    m.blockedForMen.mockResolvedValue(true);
    m.needs.mockResolvedValue(["face_photo"]);
    m.dailyLimit.mockResolvedValue({ allowed: false, limit: 3 });
    m.quote.mockResolvedValue({ coins: 100, refundHours: 48, balance: 20 });
    expect(await answer(await open())).toEqual({ status: 403, error: "recipient_blocks_men" });
    m.blockedForMen.mockResolvedValue(false);
    expect(await answer(await open())).toEqual({ status: 403, error: "first_message_setup", needs: ["face_photo"] });
    m.needs.mockResolvedValue([]);
    expect(await answer(await open())).toEqual({ status: 429, error: "daily_new_chat_limit", limit: 3 });
    m.dailyLimit.mockResolvedValue({ allowed: true });
    expect(await answer(await open())).toEqual({ status: 402, error: "dm_open_coins_short", coins: 100, refundHours: 48, balance: 20 });
    m.quote.mockResolvedValue({ coins: 100, refundHours: 48, balance: 500 });
    expect(await answer(await open())).toEqual({ status: 402, error: "dm_open_price", coins: 100, refundHours: 48, balance: 500 });
    expect(m.findOrCreate).not.toHaveBeenCalled();
    expect(m.charge).not.toHaveBeenCalled();
  });

  it("takes the price only for a room it made", async () => {
    m.quote.mockResolvedValue({ coins: 100, refundHours: 48, balance: 500 });
    expect((await answer(await open({ acceptDmOpenCoins: 100 }))).status).toBe(201);
    expect(m.charge).toHaveBeenCalledWith({ userId: "me", targetUserId: "mina", channelId: "new-room", coins: 100 });
    m.charge.mockClear();
    m.findOrCreate.mockResolvedValue({ conversation: { id: "old-room" }, reused: true });
    expect((await answer(await open({ acceptDmOpenCoins: 100 }))).status).toBe(200);
    expect(m.charge).not.toHaveBeenCalled();
  });

  it("lets the room through when a check fails, and a late failure harms nothing", async () => {
    m.dailyLimit.mockRejectedValue(new Error("database"));
    expect((await answer(await open())).status).toBe(201);
    m.blockedForMen.mockResolvedValue(true);
    m.quote.mockRejectedValue(new Error("database"));
    expect((await answer(await open())).status).toBe(403);
  });
});
