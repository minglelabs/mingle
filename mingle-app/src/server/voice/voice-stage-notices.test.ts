import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Owner, 2026-12-30: "거절도 메시지로 띄워" and "이거는 주인장한테만 보여야돼".
const mocks = vi.hoisted(() => ({ create: vi.fn(), count: vi.fn(), events: vi.fn(), findEvent: vi.fn(), updateEvent: vi.fn(), notify: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    appEventLog: { create: mocks.create, findMany: mocks.events, findFirst: mocks.findEvent, update: mocks.updateEvent },
    appVoiceCallParticipant: { count: mocks.count },
  },
}));
vi.mock("@/server/conversation-realtime", () => ({ notifyConversationMessage: mocks.notify }));

import { declineStageInvite, inviteToStage, resetStageInvitesForTests, STAGE_INVITE_MS } from "@/server/voice/voice-stage-invites";
import { noteStageInviteDeclined, resetStageNoticesForTests, watchStageInvite } from "@/server/voice/voice-stage-notices";
import { markVoiceTalkLeftByChoice, readVoiceTalkNotices } from "@/server/voice/voice-talk-presence";

const invite = { conversationId: "room", sessionKey: "s", callId: "call", userId: "guest" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-30T15:00:00Z"));
  mocks.count.mockResolvedValue(1);
  mocks.notify.mockResolvedValue(undefined);
});
afterEach(() => {
  resetStageNoticesForTests();
  resetStageInvitesForTests();
  vi.useRealTimers();
});

describe("what came of an invitation to the stage, in the chat", () => {
  it("writes a no at once, and nothing more when the minute is over", async () => {
    inviteToStage("call", "guest", Date.now());
    watchStageInvite(invite);
    expect(declineStageInvite("call", "guest", Date.now())).toBe(true);
    await noteStageInviteDeclined(invite);
    expect(mocks.create.mock.calls).toEqual([[{ data: { eventType: "voice_stage_declined", sessionKey: "s", metadata: { callId: "call", userId: "guest" } } }]]);
    expect(mocks.notify).toHaveBeenCalledWith("s", [], undefined, { timeoutMs: 3000 });
    await vi.advanceTimersByTimeAsync(STAGE_INVITE_MS + 1_000);
    expect(mocks.create).toHaveBeenCalledTimes(1);
    // A second "no" to the same invitation is no news.
    expect(declineStageInvite("call", "guest", Date.now())).toBe(false);
  });

  it("writes an unanswered one when its time is over, unless they are gone", async () => {
    inviteToStage("call", "guest", Date.now());
    watchStageInvite(invite);
    await vi.advanceTimersByTimeAsync(STAGE_INVITE_MS + 1_000);
    expect(mocks.create.mock.calls[0][0].data.eventType).toBe("voice_stage_missed");
    mocks.create.mockClear();
    mocks.count.mockResolvedValue(0);
    inviteToStage("call", "guest", Date.now());
    watchStageInvite(invite);
    await vi.advanceTimersByTimeAsync(STAGE_INVITE_MS + 1_000);
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("is read by the host alone; everybody reads who came and went", async () => {
    const at = new Date("2026-12-30T14:00:00Z");
    mocks.events.mockResolvedValue([
      { id: "2", eventType: "voice_stage_declined", metadata: { callId: "call", userId: "guest" }, createdAt: at },
      { id: "1", eventType: "voice_call_left", metadata: { callId: "call", userId: "guest", byChoice: true }, createdAt: at },
    ]);
    const personOf = () => ({ name: "Mina", image: "https://photo", country: "KR" });
    const read = await readVoiceTalkNotices({ sessionKey: "s", since: null, forHost: true, personOf });
    expect(read.map((notice) => [notice.kind, notice.byChoice]).sort()).toEqual([["left", true], ["stage_declined", undefined]]);
    expect(read[0]).toMatchObject({ name: "Mina", image: "https://photo", country: "KR" });
    await readVoiceTalkNotices({ sessionKey: "s", since: null, forHost: false, personOf });
    const kinds = mocks.events.mock.calls.map(([query]) => (query as { where: { eventType: { in: string[] } } }).where.eventType.in);
    expect(kinds[0]).toContain("voice_stage_declined");
    expect(kinds[0]).toContain("voice_stage_missed");
    expect(kinds[1]).toEqual(["voice_call_joined", "voice_call_left"]);
  });

  it("marks the line of somebody who left with the button, also when the media server wrote it", async () => {
    mocks.findEvent.mockResolvedValue({ id: "e", metadata: { callId: "call", userId: "guest" } });
    await markVoiceTalkLeftByChoice("s", "guest");
    expect(mocks.findEvent.mock.calls[0][0].where).toMatchObject({ sessionKey: "s", eventType: "voice_call_left", metadata: { path: ["userId"], equals: "guest" } });
    expect(mocks.updateEvent).toHaveBeenCalledWith({ where: { id: "e" }, data: { metadata: { callId: "call", userId: "guest", byChoice: true } } });
  });
});
