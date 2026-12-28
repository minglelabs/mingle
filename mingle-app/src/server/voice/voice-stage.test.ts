import { beforeEach, describe, expect, it } from "vitest";
import { createMemoryVoiceStore } from "@/server/voice/memory-voice-store";
import { mintVoiceJoinToken, setRoomParticipantCanPublish, verifyHs256 } from "@/server/voice/livekit-auth";
import { joinVoiceCall, leaveVoiceCall, reconcileLiveCall, VOICE_STAGE_RECONNECT_MS, VoiceRoomFullError } from "@/server/voice/voice-calls";
import { changeVoiceStage, isVoiceStageAction, isVoiceStageOpen } from "@/server/voice/voice-stage";
import { isInvitedToStage, resetStageInvitesForTests, stageInviteResult, STAGE_INVITE_MS, STAGE_INVITE_RESULT_MS } from "@/server/voice/voice-stage-invites";

const CHANNEL = "room-1";
const stage = { hostUserId: "host" };
const join = (store: ReturnType<typeof createMemoryVoiceStore>, userId: string, withStage = true) =>
  joinVoiceCall(store, { channelId: CHANNEL, userId, lang: "ko", interpretOn: false, ...(withStage ? { stage } : {}) });
/** The listener asks with a raised hand, and the host puts them up. */
const putOnStage = async (store: ReturnType<typeof createMemoryVoiceStore>, userId: string) => {
  await changeVoiceStage(store, { channelId: CHANNEL, actorUserId: userId, hostUserId: "host", action: "raise" });
  return changeVoiceStage(store, { channelId: CHANNEL, actorUserId: "host", hostUserId: "host", action: "invite", targetUserId: userId });
};
beforeEach(() => resetStageInvitesForTests());
const roleOf = (call: { participants: Array<{ userId: string; role: string }> }, userId: string) =>
  call.participants.find((participant) => participant.userId === userId)?.role;

describe("open room call: who is on the stage when they join", () => {
  it("puts the one who starts the call and the host on the stage, everyone else in as a listener", async () => {
    const store = createMemoryVoiceStore();
    expect(roleOf(await join(store, "starter"), "starter")).toBe("speaker");
    expect(roleOf(await join(store, "guest"), "guest")).toBe("listener");
    expect(roleOf(await join(store, "host"), "host")).toBe("speaker");
  });

  it("does not count listeners against the stage's seats", async () => {
    const store = createMemoryVoiceStore();
    await join(store, "host");
    for (let i = 0; i < 12; i += 1) await join(store, `guest-${i}`);
    const call = await join(store, "guest-12");
    expect(call.participants).toHaveLength(14);
    expect(call.participants.filter((participant) => participant.role === "speaker")).toHaveLength(1);
  });

  it("keeps a chat room's call as it was: everyone speaks, and the ninth is refused", async () => {
    const store = createMemoryVoiceStore();
    for (let i = 0; i < 8; i += 1) expect(roleOf(await join(store, `user-${i}`, false), `user-${i}`)).toBe("speaker");
    await expect(join(store, "user-8", false)).rejects.toBeInstanceOf(VoiceRoomFullError);
  });

  it("keeps a seat the host gave across a reconnect", async () => {
    const store = createMemoryVoiceStore();
    await join(store, "host");
    await join(store, "guest");
    await putOnStage(store, "guest");
    await leaveVoiceCall(store, { channelId: CHANNEL, userId: "guest" });
    expect(roleOf(await join(store, "guest"), "guest")).toBe("speaker");
  });

  // Entering a room joins its call without a tap. A seat kept for good opened
  // the microphone of someone who had left and only opened the room again.
  it("keeps the seat for a moment only: someone who left and comes back later comes in listening", async () => {
    const store = createMemoryVoiceStore();
    const t0 = new Date("2026-12-12T10:00:00Z");
    const at = (ms: number) => new Date(t0.getTime() + ms);
    const joinAt = (userId: string, ms: number) => joinVoiceCall(store, { channelId: CHANNEL, userId, lang: "ko", interpretOn: false, stage, now: at(ms) });
    await joinAt("host", 0);
    await joinAt("guest", 0);
    await putOnStage(store, "guest");
    await leaveVoiceCall(store, { channelId: CHANNEL, userId: "guest", now: at(60_000) });
    expect(roleOf(await joinAt("guest", 60_000 + VOICE_STAGE_RECONNECT_MS), "guest")).toBe("speaker");
    await leaveVoiceCall(store, { channelId: CHANNEL, userId: "guest", now: at(200_000) });
    expect(roleOf(await joinAt("guest", 200_000 + VOICE_STAGE_RECONNECT_MS + 1), "guest")).toBe("listener");
  });

  it("keeps the seat of someone still in the call who joins again", async () => {
    const store = createMemoryVoiceStore();
    const t0 = new Date("2026-12-12T10:00:00Z");
    await joinVoiceCall(store, { channelId: CHANNEL, userId: "host", lang: "ko", interpretOn: false, stage, now: t0 });
    await joinVoiceCall(store, { channelId: CHANNEL, userId: "guest", lang: "ko", interpretOn: false, stage, now: t0 });
    await putOnStage(store, "guest");
    const again = await joinVoiceCall(store, { channelId: CHANNEL, userId: "guest", lang: "ko", interpretOn: false, stage, now: new Date(t0.getTime() + 3_600_000) });
    expect(roleOf(again, "guest")).toBe("speaker");
  });

  it("keeps no seat for someone the media server lost a while ago", async () => {
    const store = createMemoryVoiceStore();
    // The store stamps a join with the real clock, and the grace for people
    // mid-join is counted from that stamp: a fixed date here falls behind it.
    const t0 = new Date();
    await joinVoiceCall(store, { channelId: CHANNEL, userId: "host", lang: "ko", interpretOn: false, stage, now: t0 });
    await joinVoiceCall(store, { channelId: CHANNEL, userId: "guest", lang: "ko", interpretOn: false, stage, now: t0 });
    await putOnStage(store, "guest");
    // The guest's app was closed. Found out when they open the room again, an hour later.
    const later = new Date(t0.getTime() + 3_600_000);
    const reconciled = await reconcileLiveCall(store, { channelId: CHANNEL, listIdentities: async () => ["host"], now: later });
    expect(reconciled.dropped).toEqual(["guest"]);
    const back = await joinVoiceCall(store, { channelId: CHANNEL, userId: "guest", lang: "ko", interpretOn: false, stage, now: later });
    expect(roleOf(back, "guest")).toBe("listener");
  });
});

describe("open room call: raising a hand and the host's stage", () => {
  const setUp = async () => {
    const store = createMemoryVoiceStore();
    await join(store, "host");
    await join(store, "guest");
    return store;
  };
  const act = (store: ReturnType<typeof createMemoryVoiceStore>, actorUserId: string, action: Parameters<typeof changeVoiceStage>[1]["action"], targetUserId?: string) =>
    changeVoiceStage(store, { channelId: CHANNEL, actorUserId, hostUserId: "host", action, targetUserId });

  it("lets a listener raise a hand and take it back", async () => {
    const store = await setUp();
    const raised = await act(store, "guest", "raise");
    expect(raised.ok && raised.call.participants.find((participant) => participant.userId === "guest")?.handRaised).toBe(true);
    expect(raised.ok && raised.changed).toBeNull();
    const lowered = await act(store, "guest", "lower");
    expect(lowered.ok && lowered.call.participants.find((participant) => participant.userId === "guest")?.handRaised).toBe(false);
  });

  it("lets only the host put someone on the stage, which clears their hand", async () => {
    const store = await setUp();
    await act(store, "guest", "raise");
    expect(await act(store, "guest", "invite", "host")).toEqual({ ok: false, error: "forbidden" });
    const invited = await act(store, "host", "invite", "guest");
    expect(invited.ok && invited.changed).toEqual({ userId: "guest", role: "speaker" });
    expect(invited.ok && invited.call.participants.find((participant) => participant.userId === "guest")).toMatchObject({ role: "speaker", handRaised: false });
  });

  it("lets the host take a speaker off the stage, and a speaker step down", async () => {
    const store = await setUp();
    await putOnStage(store, "guest");
    const removed = await act(store, "host", "remove", "guest");
    expect(removed.ok && removed.changed).toEqual({ userId: "guest", role: "listener" });
    await putOnStage(store, "guest");
    const stepped = await act(store, "guest", "step_down");
    expect(stepped.ok && stepped.changed).toEqual({ userId: "guest", role: "listener" });
  });

  it("refuses an invite when the stage is full, and a target who is not in the call", async () => {
    const store = createMemoryVoiceStore();
    await join(store, "host");
    for (let i = 0; i < 8; i += 1) await join(store, `guest-${i}`);
    for (let i = 0; i < 7; i += 1) await putOnStage(store, `guest-${i}`);
    expect(await act(store, "host", "invite", "guest-7")).toEqual({ ok: false, error: "stage_full" });
    expect(await act(store, "host", "invite", "nobody")).toEqual({ ok: false, error: "invalid_target" });
    expect(await act(store, "host", "remove", "host")).toEqual({ ok: false, error: "invalid_target" });
  });

  // Owner, 2026-12-25: "방장이 위로 끌어올리는게 강제로 되네. 그러면 안되고 모달을 띄워야함".
  it("asks a listener who did not raise a hand, and puts them up only on their yes", async () => {
    const store = await setUp();
    const asked = await act(store, "host", "invite", "guest");
    expect(asked).toMatchObject({ ok: true, changed: null, invitedUserId: "guest" });
    expect(asked.ok && roleOf(asked.call, "guest")).toBe("listener");
    const yes = await act(store, "guest", "accept_invite");
    expect(yes.ok && yes.changed).toEqual({ userId: "guest", role: "speaker" });
    expect(yes.ok && roleOf(yes.call, "guest")).toBe("speaker");
  });

  it("leaves a listener who says no where they are, and an invitation is used once", async () => {
    const store = await setUp();
    expect(await act(store, "guest", "accept_invite")).toEqual({ ok: false, error: "not_invited" });
    await act(store, "host", "invite", "guest");
    const no = await act(store, "guest", "decline_invite");
    expect(no.ok && roleOf(no.call, "guest")).toBe("listener");
    expect(await act(store, "guest", "accept_invite")).toEqual({ ok: false, error: "not_invited" });
  });

  it("lets an invitation run out after a minute", async () => {
    const store = await setUp();
    const t0 = new Date("2026-12-25T10:00:00Z");
    await changeVoiceStage(store, { channelId: CHANNEL, actorUserId: "host", hostUserId: "host", action: "invite", targetUserId: "guest", now: t0 });
    const callId = store.calls[0].id;
    expect(isInvitedToStage(callId, "guest", t0.getTime() + STAGE_INVITE_MS - 1)).toBe(true);
    expect(isInvitedToStage(callId, "guest", t0.getTime() + STAGE_INVITE_MS)).toBe(false);
    expect(isInvitedToStage(callId, "host", t0.getTime())).toBe(false);
  });

  it("answers stage_full when the last seat went before the yes", async () => {
    const store = createMemoryVoiceStore();
    await join(store, "host");
    for (let i = 0; i < 8; i += 1) await join(store, `guest-${i}`);
    await act(store, "host", "invite", "guest-7");
    for (let i = 0; i < 7; i += 1) await putOnStage(store, `guest-${i}`);
    expect(await act(store, "guest-7", "accept_invite")).toEqual({ ok: false, error: "stage_full" });
  });

  it("answers no_call and not_in_call", async () => {
    const store = createMemoryVoiceStore();
    expect(await act(store, "host", "raise")).toEqual({ ok: false, error: "no_call" });
    await join(store, "host");
    expect(await act(store, "stranger", "raise")).toEqual({ ok: false, error: "not_in_call" });
    expect(isVoiceStageAction("invite")).toBe(true);
    expect(isVoiceStageAction("kick")).toBe(false);
  });
});

// Owner, 2026-12-08: Royce's voice talk is always on. While Royce is not in it,
// taking the mic is going up on the stage, on one's own; with Royce there a hand
// is raised, as in every room (owner, 2026-12-28).
describe("the always-open room", () => {
  const openStage = { hostUserId: "host", alwaysOn: true };
  const joinOpen = (store: ReturnType<typeof createMemoryVoiceStore>, userId: string) =>
    joinVoiceCall(store, { channelId: CHANNEL, userId, lang: "ko", interpretOn: false, stage: openStage });
  const act = (store: ReturnType<typeof createMemoryVoiceStore>, actorUserId: string, action: Parameters<typeof changeVoiceStage>[1]["action"]) =>
    changeVoiceStage(store, { channelId: CHANNEL, actorUserId, hostUserId: "host", action });

  it("lets everyone in listening, the one who starts the call too", async () => {
    const store = createMemoryVoiceStore();
    expect(roleOf(await joinOpen(store, "starter"), "starter")).toBe("listener");
    expect(roleOf(await joinOpen(store, "guest"), "guest")).toBe("listener");
  });

  it("lets a listener step up and down on their own", async () => {
    const store = createMemoryVoiceStore();
    await joinOpen(store, "guest");
    const up = await act(store, "guest", "step_up");
    expect(up.ok && up.changed).toEqual({ userId: "guest", role: "speaker" });
    const down = await act(store, "guest", "step_down");
    expect(down.ok && down.changed).toEqual({ userId: "guest", role: "listener" });
    expect(isVoiceStageAction("step_up")).toBe(true);
  });

  // Found on the phone, 2026-12-08: alone in the always-open room, stepping up reconnects
  // the app, which ends the call; the new call put them back in the audience.
  it("keeps the seat of someone alone who stepped up across the reconnect that restarts the call", async () => {
    const store = createMemoryVoiceStore();
    const t0 = new Date("2026-12-08T10:00:00Z");
    await joinVoiceCall(store, { channelId: CHANNEL, userId: "solo", lang: "ko", interpretOn: false, stage: openStage, now: t0 });
    await changeVoiceStage(store, { channelId: CHANNEL, actorUserId: "solo", hostUserId: "host", action: "step_up" });
    await leaveVoiceCall(store, { channelId: CHANNEL, userId: "solo", now: new Date(t0.getTime() + 1000) });
    const back = await joinVoiceCall(store, { channelId: CHANNEL, userId: "solo", lang: "ko", interpretOn: false, stage: openStage, now: new Date(t0.getTime() + 2000) });
    expect(back.created).toBe(true);
    expect(roleOf(back, "solo")).toBe("speaker");
    // Much later, a new call starts with them listening again.
    await leaveVoiceCall(store, { channelId: CHANNEL, userId: "solo", now: new Date(t0.getTime() + 3000) });
    const later = await joinVoiceCall(store, { channelId: CHANNEL, userId: "solo", lang: "ko", interpretOn: false, stage: openStage, now: new Date(t0.getTime() + 120_000) });
    expect(roleOf(later, "solo")).toBe("listener");
  });

  // Entering a room joins its call without a tap: a seat kept past a leave
  // would open the microphone of someone who only opened the room.
  it("gives up the seat of someone who left, when they say so from outside the call", async () => {
    const store = createMemoryVoiceStore();
    const joinOpen = (userId: string, now?: Date) => joinVoiceCall(store, { channelId: CHANNEL, userId, lang: "ko", interpretOn: false, stage: openStage, now });
    const stepDown = (userId: string, now?: Date) => changeVoiceStage(store, { channelId: CHANNEL, actorUserId: userId, hostUserId: "host", action: "step_down", now });
    await joinOpen("other");
    await joinOpen("guest");
    await changeVoiceStage(store, { channelId: CHANNEL, actorUserId: "other", hostUserId: "host", action: "step_up" });
    await changeVoiceStage(store, { channelId: CHANNEL, actorUserId: "guest", hostUserId: "host", action: "step_up" });
    await leaveVoiceCall(store, { channelId: CHANNEL, userId: "guest" });

    const result = await stepDown("guest");
    expect(result.ok && result.changed).toBeNull();
    expect(result.ok && roleOf(result.call, "other")).toBe("speaker");

    expect(roleOf(await joinOpen("guest"), "guest")).toBe("listener");
    // Someone who never had a seat, and someone still on the stage, lose nothing.
    expect((await stepDown("stranger")).ok).toBe(true);
    expect(roleOf(await joinOpen("other"), "other")).toBe("speaker");
  });

  it("gives up the seat of someone alone who left, so the next call starts with them listening", async () => {
    const store = createMemoryVoiceStore();
    const t0 = new Date("2026-12-12T10:00:00Z");
    await joinVoiceCall(store, { channelId: CHANNEL, userId: "solo", lang: "ko", interpretOn: false, stage: openStage, now: t0 });
    await changeVoiceStage(store, { channelId: CHANNEL, actorUserId: "solo", hostUserId: "host", action: "step_up", now: t0 });
    // The app's own leave got to the server first and ended the call.
    await leaveVoiceCall(store, { channelId: CHANNEL, userId: "solo", now: new Date(t0.getTime() + 1000) });
    expect(await changeVoiceStage(store, { channelId: CHANNEL, actorUserId: "solo", hostUserId: "host", action: "step_down", now: new Date(t0.getTime() + 1500) }))
      .toEqual({ ok: false, error: "no_call" });
    const back = await joinVoiceCall(store, { channelId: CHANNEL, userId: "solo", lang: "ko", interpretOn: false, stage: openStage, now: new Date(t0.getTime() + 2000) });
    expect(back.created).toBe(true);
    expect(roleOf(back, "solo")).toBe("listener");
  });

  it("refuses stepping up on a room's stage with a host, and on a full stage", async () => {
    const store = createMemoryVoiceStore();
    await join(store, "host");
    await join(store, "guest");
    expect(await act(store, "guest", "step_up")).toEqual({ ok: false, error: "forbidden" });

    const full = createMemoryVoiceStore();
    for (let i = 0; i < 9; i += 1) await joinOpen(full, `guest-${i}`);
    for (let i = 0; i < 8; i += 1) await act(full, `guest-${i}`, "step_up");
    expect(await act(full, "guest-8", "step_up")).toEqual({ ok: false, error: "stage_full" });
  });
});

// Owner, 2026-12-12: with the host in the call a listener raises a hand; with
// no host in it, nobody would see the hand, so anyone steps up on their own.
describe("a room whose host is not in the call: an open stage", () => {
  const act = (store: ReturnType<typeof createMemoryVoiceStore>, actorUserId: string, action: Parameters<typeof changeVoiceStage>[1]["action"]) =>
    changeVoiceStage(store, { channelId: CHANNEL, actorUserId, hostUserId: "host", action });

  it("is open where the host is not in the call", () => {
    expect(isVoiceStageOpen({ hostUserId: "host" }, ["starter", "guest"])).toBe(true);
    expect(isVoiceStageOpen({ hostUserId: "host" }, [])).toBe(true);
    expect(isVoiceStageOpen({ hostUserId: "host" }, ["guest", "host"])).toBe(false);
  });

  it("lets a listener step up while the host is away, and asks for a hand again once the host is in", async () => {
    const store = createMemoryVoiceStore();
    await join(store, "starter");
    await join(store, "guest");
    const up = await act(store, "guest", "step_up");
    expect(up.ok && up.changed).toEqual({ userId: "guest", role: "speaker" });

    await join(store, "host");
    await join(store, "late");
    expect(await act(store, "late", "step_up")).toEqual({ ok: false, error: "forbidden" });
    const raised = await act(store, "late", "raise");
    expect(raised.ok && raised.call.participants.find((participant) => participant.userId === "late")?.handRaised).toBe(true);
  });

  it("opens again when the host leaves", async () => {
    const store = createMemoryVoiceStore();
    await join(store, "host");
    await join(store, "guest");
    expect(await act(store, "guest", "step_up")).toEqual({ ok: false, error: "forbidden" });
    await leaveVoiceCall(store, { channelId: CHANNEL, userId: "host" });
    const up = await act(store, "guest", "step_up");
    expect(up.ok && up.changed).toEqual({ userId: "guest", role: "speaker" });
  });
});

// Owner, 2026-12-28: "스테이지로 초대했을때 상대가 거절했는지 아닌지도 알 수 있어야하고".
describe("what came of the host's invitation", () => {
  const t0 = Date.parse("2026-12-28T10:00:00Z");
  const setUp = async () => {
    const store = createMemoryVoiceStore();
    await join(store, "host");
    const call = await join(store, "guest");
    const act = (actorUserId: string, action: Parameters<typeof changeVoiceStage>[1]["action"], ms: number, targetUserId?: string) =>
      changeVoiceStage(store, { channelId: CHANNEL, actorUserId, hostUserId: "host", action, targetUserId, now: new Date(t0 + ms) });
    await act("host", "invite", 0, "guest");
    return { act, result: (ms: number) => stageInviteResult(call.id, "guest", t0 + ms) };
  };

  it("is a no for a moment after they said no, until they are asked again", async () => {
    const { act, result } = await setUp();
    expect(result(1_000)).toBeNull();
    await act("guest", "decline_invite", 5_000);
    expect(result(6_000)).toBe("declined");
    expect(result(5_000 + STAGE_INVITE_RESULT_MS)).toBeNull();
    await act("guest", "decline_invite", 7_000);
    await act("host", "invite", 8_000, "guest");
    expect(result(9_000)).toBeNull();
  });

  it("is no answer once the minute is over, and nothing after a yes", async () => {
    const quiet = await setUp();
    expect(quiet.result(STAGE_INVITE_MS)).toBe("missed");
    // A tap on "no" that comes too late is still no answer.
    await quiet.act("guest", "lower", STAGE_INVITE_MS + 1);
    expect(quiet.result(STAGE_INVITE_MS + STAGE_INVITE_RESULT_MS)).toBeNull();
    resetStageInvitesForTests();
    const { act, result } = await setUp();
    await act("guest", "accept_invite", 3_000);
    expect(result(4_000)).toBeNull();
    expect(result(STAGE_INVITE_MS)).toBeNull();
  });
});

describe("open room call: the media server follows the stage", () => {
  const config = { url: "wss://lk.example", apiKey: "key", apiSecret: "secret" };

  it("gives a listener a token that cannot send a voice", () => {
    const read = (canPublish?: boolean) => {
      const token = mintVoiceJoinToken({ config, room: "r", identity: "u", name: "U", attributes: {}, ...(canPublish === undefined ? {} : { canPublish }) });
      return (verifyHs256(token, config.apiSecret)?.video as { canPublish?: boolean }).canPublish;
    };
    expect(read(false)).toBe(false);
    expect(read(true)).toBe(true);
    expect(read()).toBe(true);
  });

  it("tells LiveKit to stop or allow a participant's voice", async () => {
    const calls: Array<{ url: string; body: unknown }> = [];
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init?.body)) });
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    expect(await setRoomParticipantCanPublish(config, { room: "voice-r", identity: "guest", canPublish: false }, fetchImpl)).toBe(true);
    expect(calls[0].url).toBe("https://lk.example/twirp/livekit.RoomService/UpdateParticipant");
    expect(calls[0].body).toMatchObject({ room: "voice-r", identity: "guest", permission: { can_publish: false, can_subscribe: true } });
    const failing = (async () => new Response("", { status: 500 })) as unknown as typeof fetch;
    expect(await setRoomParticipantCanPublish(config, { room: "voice-r", identity: "guest", canPublish: true }, failing)).toBe(false);
  });
});
