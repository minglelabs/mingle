import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemoryVoiceStore } from "@/server/voice/memory-voice-store";
import {
  applyLiveKitWebhookEvent,
  buildLiveKitRoomName,
  getLiveCallView,
  joinVoiceCall,
  leaveVoiceCall,
  reconcileLiveCall,
  RECONCILE_GRACE_MS,
  setVoiceInterpret,
  voiceCaptionPayer,
  voiceCaptionViewers,
  voiceRoomPrefix,
  VoiceRoomFullError,
} from "@/server/voice/voice-calls";

const CHANNEL = "chan-1";

// Some tests give the app a room scope (VOICE_ROOM_SCOPE), as a devbox has.
afterEach(() => {
  vi.unstubAllEnvs();
});

async function joinMany(store: ReturnType<typeof createMemoryVoiceStore>, count: number) {
  for (let index = 1; index <= count; index += 1) {
    await joinVoiceCall(store, { channelId: CHANNEL, userId: `user-${index}`, lang: "ko", interpretOn: true });
  }
}

describe("voice calls", () => {
  it("starts one live call per channel and reuses it for later joiners", async () => {
    const store = createMemoryVoiceStore();
    const first = await joinVoiceCall(store, { channelId: CHANNEL, userId: "user-1", lang: "ko", interpretOn: true });
    const second = await joinVoiceCall(store, { channelId: CHANNEL, userId: "user-2", lang: "ja", interpretOn: false });

    expect(second.id).toBe(first.id);
    // Only the join that started the call says so (it triggers the start push).
    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.room).toMatch(/^voice-chan-1-/);
    expect(second.participants.map((p) => p.userId)).toEqual(["user-1", "user-2"]);
    expect(second.participants[1]).toMatchObject({ speechLanguage: "ja", interpretOn: false });
    expect(store.calls).toHaveLength(1);
  });

  it("rejects the 9th person but lets an existing participant rejoin", async () => {
    const store = createMemoryVoiceStore();
    await joinMany(store, 8);

    await expect(
      joinVoiceCall(store, { channelId: CHANNEL, userId: "user-9", lang: "ko", interpretOn: true }),
    ).rejects.toBeInstanceOf(VoiceRoomFullError);

    const rejoined = await joinVoiceCall(store, { channelId: CHANNEL, userId: "user-3", lang: "en", interpretOn: true });
    expect(rejoined.participants).toHaveLength(8);
  });

  it("frees a seat when someone leaves", async () => {
    const store = createMemoryVoiceStore();
    await joinMany(store, 8);
    await leaveVoiceCall(store, { channelId: CHANNEL, userId: "user-1" });
    const view = await joinVoiceCall(store, { channelId: CHANNEL, userId: "user-9", lang: "ko", interpretOn: true });
    expect(view.participants).toHaveLength(8);
  });

  it("ends the call and records one end event when the last person leaves", async () => {
    const store = createMemoryVoiceStore();
    await joinMany(store, 2);
    expect(await leaveVoiceCall(store, { channelId: CHANNEL, userId: "user-1" })).toEqual({ ended: false });
    const done = await leaveVoiceCall(store, {
      channelId: CHANNEL,
      userId: "user-2",
      now: new Date(Date.UTC(2026, 9, 31, 12, 12, 34)),
    });

    expect(done).toEqual({ ended: true });
    expect(await getLiveCallView(store, CHANNEL)).toBeNull();
    expect(store.endedEvents).toEqual([
      { channelId: CHANNEL, callId: "call-1", durationSec: 754, participantCount: 2, lastUserId: "user-2" },
    ]);
  });

  it("starts a fresh room after a call has ended", async () => {
    const store = createMemoryVoiceStore();
    const first = await joinVoiceCall(store, { channelId: CHANNEL, userId: "user-1", lang: "ko", interpretOn: true });
    await leaveVoiceCall(store, { channelId: CHANNEL, userId: "user-1" });
    const second = await joinVoiceCall(store, { channelId: CHANNEL, userId: "user-1", lang: "ko", interpretOn: true });
    expect(second.id).not.toBe(first.id);
  });
});

describe("reconcileLiveCall", () => {
  const later = () => new Date(Date.now() + RECONCILE_GRACE_MS + 1000);

  it("frees seats of people LiveKit no longer has, so a full room opens up", async () => {
    const store = createMemoryVoiceStore();
    await joinMany(store, 8);
    const result = await reconcileLiveCall(store, {
      channelId: CHANNEL,
      listIdentities: async () => ["user-1", "user-2"],
      now: later(),
    });
    expect(result.dropped).toHaveLength(6);
    expect(result.ended).toBe(false);
    const view = await joinVoiceCall(store, { channelId: CHANNEL, userId: "user-9", lang: "ko", interpretOn: true });
    expect(view.participants.map((p) => p.userId)).toEqual(["user-1", "user-2", "user-9"]);
  });

  it("ends the call when LiveKit has nobody, and does nothing when LiveKit cannot be asked", async () => {
    const store = createMemoryVoiceStore();
    await joinMany(store, 2);
    expect(await reconcileLiveCall(store, { channelId: CHANNEL, listIdentities: async () => null, now: later() }))
      .toEqual({ dropped: [], ended: false });
    const result = await reconcileLiveCall(store, { channelId: CHANNEL, listIdentities: async () => [], now: later() });
    expect(result).toEqual({ dropped: ["user-1", "user-2"], ended: true });
    expect(store.endedEvents).toHaveLength(1);
  });

  it("keeps people who only just joined", async () => {
    const store = createMemoryVoiceStore();
    await joinMany(store, 1);
    const result = await reconcileLiveCall(store, { channelId: CHANNEL, listIdentities: async () => [] });
    expect(result).toEqual({ dropped: [], ended: false });
  });
});

describe("LiveKit webhook events", () => {
  it("tracks humans, ignores the interpreter, and ends the call once", async () => {
    const store = createMemoryVoiceStore();
    const call = await joinVoiceCall(store, { channelId: CHANNEL, userId: "user-1", lang: "ko", interpretOn: true });
    const room = { name: call.room };

    await applyLiveKitWebhookEvent(store, {
      event: "participant_joined",
      room,
      participant: { identity: "user-2", attributes: { lang: "ja", interpret: "off" } },
    });
    await applyLiveKitWebhookEvent(store, {
      event: "participant_joined",
      room,
      participant: { identity: `interpreter-${call.room}` },
    });
    const view = await getLiveCallView(store, CHANNEL);
    expect(view?.participants.map((p) => p.userId)).toEqual(["user-1", "user-2"]);
    expect(view?.participants[1]).toMatchObject({ speechLanguage: "ja", interpretOn: false });

    const first = await applyLiveKitWebhookEvent(store, { event: "room_finished", room });
    const again = await applyLiveKitWebhookEvent(store, { event: "room_finished", room });
    expect(first).toEqual({ handled: true, ended: true });
    expect(again).toEqual({ handled: true, ended: false });
    expect(store.endedEvents).toHaveLength(1);
  });

  it("ignores rooms that are not voice rooms or unknown", async () => {
    const store = createMemoryVoiceStore();
    expect(await applyLiveKitWebhookEvent(store, { event: "room_finished", room: { name: "other" } })).toEqual({ handled: false });
    expect(await applyLiveKitWebhookEvent(store, { event: "room_finished", room: { name: "voice-x-1" } })).toEqual({ handled: false });
  });

  it("leaves a call of another scope alone, even one it could find", async () => {
    // One database, two apps (a devbox's and another's): only the app whose
    // scope named the room acts on its events.
    const store = createMemoryVoiceStore();
    vi.stubEnv("VOICE_ROOM_SCOPE", "dev-ab12cd34");
    const call = await joinVoiceCall(store, { channelId: CHANNEL, userId: "user-1", lang: "ko", interpretOn: true });
    expect(call.room).toMatch(/^dev-ab12cd34-voice-chan-1-/);

    vi.stubEnv("VOICE_ROOM_SCOPE", "");
    expect(await applyLiveKitWebhookEvent(store, { event: "room_finished", room: { name: call.room } })).toEqual({ handled: false });
    expect((await getLiveCallView(store, CHANNEL))?.room).toBe(call.room);

    vi.stubEnv("VOICE_ROOM_SCOPE", "dev-ab12cd34");
    expect(await applyLiveKitWebhookEvent(store, { event: "room_finished", room: { name: call.room } })).toEqual({ handled: true, ended: true });
  });
});

describe("voice room names", () => {
  it("are voice-<channel>-<time> without a scope, as production's are", () => {
    expect(voiceRoomPrefix({})).toBe("voice-");
    expect(voiceRoomPrefix({ VOICE_ROOM_SCOPE: "  " })).toBe("voice-");
    vi.stubEnv("VOICE_ROOM_SCOPE", "");
    expect(buildLiveKitRoomName("chan-1", new Date(36 ** 3))).toBe("voice-chan-1-1000");
  });

  it("start with the scope when one is set, never with voice-", () => {
    expect(voiceRoomPrefix({ VOICE_ROOM_SCOPE: "dev-ab12cd34" })).toBe("dev-ab12cd34-voice-");
    expect(voiceRoomPrefix({ VOICE_ROOM_SCOPE: " dev2 " })).toBe("dev2-voice-");
    vi.stubEnv("VOICE_ROOM_SCOPE", "dev-ab12cd34");
    expect(buildLiveKitRoomName("chan-1", new Date(36 ** 3))).toBe("dev-ab12cd34-voice-chan-1-1000");
    expect(buildLiveKitRoomName("chan-1", new Date(36 ** 3), "x-voice-")).toBe("x-voice-chan-1-1000");
  });

  it("refuse a scope that could land on production's names or on another scope's", () => {
    // "voice..." would be read by the production interpreter; "dev-voice" would
    // make "dev-voice-voice-", which the scope "dev" ("dev-voice-") also takes.
    for (const scope of ["voice", "voice-dev", "dev-voice", "dev-voice-2", "Dev", "dev_1", "dev--1", "-dev", "dev-", "dev 1", "a".repeat(33)]) {
      expect(() => voiceRoomPrefix({ VOICE_ROOM_SCOPE: scope }), scope).toThrow(/VOICE_ROOM_SCOPE/);
    }
    const scopes = ["dev", "dev-1", "dev-ab12cd34", "dev-ab12cd34-2", "voicemail"];
    const prefixes = scopes.map((scope) => voiceRoomPrefix({ VOICE_ROOM_SCOPE: scope }));
    for (const prefix of prefixes) {
      expect(prefix.startsWith("voice-")).toBe(false);
      expect(prefixes.filter((other) => other.startsWith(prefix))).toEqual([prefix]);
    }
  });
});

describe('interpretation in a call', () => {
  const people = (flags: Record<string, boolean>) => ({
    participants: Object.entries(flags).map(([userId, interpretOn]) => ({ userId, interpretOn })),
  })

  it('names the readers: everyone with interpretation on', () => {
    expect(voiceCaptionViewers(people({ a: true, b: false, c: true }))).toEqual(['a', 'c'])
    expect(voiceCaptionViewers(people({ a: false }))).toEqual([])
    expect(voiceCaptionViewers(null)).toEqual([])
  })

  it('charges the speaker when they read too, else the first other reader, else nobody', () => {
    expect(voiceCaptionPayer(people({ a: true, b: true }), 'a')).toBe('a')
    expect(voiceCaptionPayer(people({ a: false, b: true, c: true }), 'a')).toBe('b')
    expect(voiceCaptionPayer(people({ a: true, b: false }), 'a')).toBe('a')
    expect(voiceCaptionPayer(people({ a: true }), 'a')).toBe('a')
    expect(voiceCaptionPayer(people({ a: false, b: false }), 'a')).toBeNull()
    expect(voiceCaptionPayer(people({ b: true }), 'a')).toBeNull()
  })

  it('turns one person\'s switch on and off, only inside a live call they are in', async () => {
    const store = createMemoryVoiceStore()
    expect(await setVoiceInterpret(store, { channelId: 'ch', userId: 'a', on: true })).toBeNull()
    await joinVoiceCall(store, { channelId: 'ch', userId: 'a', lang: 'ko', interpretOn: false })
    await joinVoiceCall(store, { channelId: 'ch', userId: 'b', lang: 'en', interpretOn: false })
    expect(await setVoiceInterpret(store, { channelId: 'ch', userId: 'zz', on: true })).toBeNull()
    const on = await setVoiceInterpret(store, { channelId: 'ch', userId: 'b', on: true })
    expect(voiceCaptionViewers(on)).toEqual(['b'])
    const off = await setVoiceInterpret(store, { channelId: 'ch', userId: 'b', on: false })
    expect(voiceCaptionViewers(off)).toEqual([])
  })
})

describe("who comes and goes in a call", () => {
  const join = (store: ReturnType<typeof createMemoryVoiceStore>, userId: string) => joinVoiceCall(store, { channelId: "ch", userId, lang: "ko", interpretOn: false });

  it("tells of everyone but the one who started it and the one who ended it", async () => {
    const store = createMemoryVoiceStore();
    const call = await join(store, "a");
    await join(store, "b");
    await join(store, "b");
    await leaveVoiceCall(store, { channelId: "ch", userId: "a" });
    await leaveVoiceCall(store, { channelId: "ch", userId: "a" });
    await leaveVoiceCall(store, { channelId: "ch", userId: "b" });
    expect(store.presence).toEqual([
      { callId: call.id, userId: "b", kind: "joined" },
      { callId: call.id, userId: "a", kind: "left" },
      // Drawn in a voice room only: a chat room has the card of the ended talk.
      { callId: call.id, userId: "b", kind: "left", last: true },
    ]);
    expect(store.endedEvents).toMatchObject([{ callId: call.id, lastUserId: "b" }]);
  });

  it("tells of the first one in too, where the call is always on", async () => {
    const store = createMemoryVoiceStore();
    await joinVoiceCall(store, { channelId: "ch", userId: "a", lang: "ko", interpretOn: false, stage: { hostUserId: "host", alwaysOn: true } });
    await leaveVoiceCall(store, { channelId: "ch", userId: "a" });
    expect(store.presence).toMatchObject([{ userId: "a", kind: "joined" }, { userId: "a", kind: "left", last: true }]);
  });

  it("does not say twice what the media server reports too", async () => {
    const store = createMemoryVoiceStore();
    const call = await join(store, "a");
    await join(store, "b");
    const event = (name: string, identity: string) => applyLiveKitWebhookEvent(store, { event: name, room: { name: call.room }, participant: { identity } }, new Date());
    await event("participant_joined", "b");
    await event("participant_left", "b");
    await event("participant_left", "b");
    await event("participant_joined", "b");
    expect(store.presence.map((entry) => entry.kind)).toEqual(["joined", "left", "joined"]);
  });
});
