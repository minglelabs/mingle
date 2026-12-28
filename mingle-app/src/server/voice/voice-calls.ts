// Group voice room state machine. Pure logic over a small VoiceStore so the
// rules (8-person cap, one live call per channel, idempotent end) are testable
// without a database. prisma-voice-store.ts is the production store.

export const VOICE_MAX_PARTICIPANTS = 8;
export const INTERPRETER_IDENTITY_PREFIX = "interpreter-";

// How a voice talk's room on the LiveKit server is named. Production has no
// scope: "voice-<channel>-<time>". A devbox shares that LiveKit server, so
// scripts/devbox.sh gives its app and its interpreter (mingle-voice-agent) a
// VOICE_ROOM_SCOPE of their own and the rooms become "<scope>-voice-...". The
// production interpreter takes only rooms that start with "voice-" and a
// devbox interpreter only those of its own scope, so neither walks into the
// other's calls (they share one identity per room and would throw each other
// out of it every few seconds). mingle-voice-agent/service-logic.ts holds the
// same rule.
export const VOICE_ROOM_PREFIX = "voice-";
const VOICE_ROOM_SCOPE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function voiceRoomPrefix(env: Record<string, string | undefined> = process.env): string {
  const scope = (env.VOICE_ROOM_SCOPE || "").trim();
  if (!scope) return VOICE_ROOM_PREFIX;
  // No "voice" part: a scoped name must never start with "voice-", nor with
  // another scope's whole prefix.
  if (scope.length > 32 || !VOICE_ROOM_SCOPE.test(scope) || scope.split("-").includes("voice")) {
    throw new Error("VOICE_ROOM_SCOPE must be lowercase letters and digits joined by single dashes (at most 32 characters), without a \"voice\" part");
  }
  return `${scope}-${VOICE_ROOM_PREFIX}`;
}

export type VoiceCallRecord = {
  id: string;
  channelId: string;
  livekitRoom: string;
  status: string;
  startedAt: Date;
  maxParticipants: number;
  /** Who started the call (stores that predate it may leave it out). */
  startedByUserId?: string;
};

export type VoiceParticipantRecord = {
  userId: string;
  name: string | null;
  image: string | null;
  /** 국적 (ISO 3166-1 alpha-2) for the flag on the seat's photo. */
  country?: string | null;
  interpretOn: boolean;
  speechLanguage: string | null;
  joinedAt: Date;
  /** "speaker" (the default) or "listener". */
  role?: string;
  handRaisedAt?: Date | null;
};

export type VoiceRole = "speaker" | "listener";

// Every method runs inside the channel-scoped transaction opened by
// VoiceStore.withChannelLock, so reads and writes see one consistent state.
export interface VoiceTx {
  findLiveCall(channelId: string): Promise<VoiceCallRecord | null>;
  createCall(input: { channelId: string; livekitRoom: string; startedByUserId: string }): Promise<VoiceCallRecord>;
  listActiveParticipants(callId: string): Promise<VoiceParticipantRecord[]>;
  upsertActiveParticipant(input: {
    callId: string;
    userId: string;
    interpretOn: boolean;
    speechLanguage: string | null;
    /** Set on a new row and on a returning one; left out, the role stays as it is. */
    role?: VoiceRole;
  }): Promise<void>;
  /** This person's row in the call, in it now or not. */
  findParticipant(callId: string, userId: string): Promise<{ role: string; active: boolean; leftAt: Date | null } | null>;
  /** Did this person leave a call of this room as a speaker at or after `since` (any call, ended or not). */
  leftStageSince(channelId: string, userId: string, since: Date): Promise<boolean>;
  /**
   * This person, not in the call now, loses a stage seat that was kept for
   * their return: in the live call (`liveCallId`), and in any call of the room
   * they left at or after `since`.
   */
  giveUpKeptStageSeat(input: { channelId: string; userId: string; liveCallId: string | null; since: Date }): Promise<void>;
  /** Changes the role and/or the raised hand of someone in the call. */
  updateParticipantStage(input: { callId: string; userId: string; role?: VoiceRole; handRaisedAt?: Date | null }): Promise<void>;
  markParticipantLeft(input: { callId: string; userId: string; at: Date }): Promise<void>;
  countAllParticipants(callId: string): Promise<number>;
  // Flips live -> ended. Returns true only for the caller that actually ended it.
  endCallIfLive(input: { callId: string; at: Date; durationSec: number }): Promise<boolean>;
  recordCallEnded(input: {
    channelId: string;
    callId: string;
    durationSec: number;
    participantCount: number;
    /** Who left last, where it is known. */
    lastUserId?: string;
  }): Promise<void>;
  /**
   * Somebody came into the room's call, or left it. `last`: nobody is in it
   * any more, which only a voice room says like this (a chat room has the card
   * of the ended call).
   */
  recordPresence(input: { channelId: string; callId: string; userId: string; kind: "joined" | "left"; at: Date; last?: boolean }): Promise<void>;
}

export interface VoiceStore {
  withChannelLock<T>(channelId: string, fn: (tx: VoiceTx) => Promise<T>): Promise<T>;
  findCallByRoom(livekitRoom: string): Promise<VoiceCallRecord | null>;
}

export type VoiceCallView = {
  id: string;
  status: "live" | "ended" | string;
  room: string;
  startedAt: string;
  maxParticipants: number;
  /**
   * Who started the call. `name` is null when they are no longer in it and
   * the caller has not looked it up (the controller does).
   */
  startedBy: { userId: string; name: string | null } | null;
  participants: Array<{
    userId: string;
    name: string | null;
    image: string | null;
    /** 국적 (ISO 3166-1 alpha-2) for the flag on the seat's photo. */
    country?: string | null;
    interpretOn: boolean;
    speechLanguage: string | null;
    joinedAt: string;
    role: VoiceRole;
    /** A listener asking for the stage. */
    handRaised: boolean;
    /** The host asked this listener up on the stage, and waits for an answer (voice-stage-invites.ts). */
    invited?: boolean;
    /** For the host only: the invitation came to nothing a moment ago. */
    inviteResult?: "declined" | "missed";
    /** Shown in the call but not connected to it: Royce, and an operator account listening, in Royce's room (royce-room.ts). */
    away?: boolean;
  }>;
};

export function participantRole(participant: { role?: string | null }): VoiceRole {
  return participant.role === "listener" ? "listener" : "speaker";
}

/** Seats on the stage of a call (also the cap of a chat room's call, where everyone is on it). */
export function voiceStageSeats(call: { maxParticipants: number }): number {
  return Math.min(call.maxParticipants, VOICE_MAX_PARTICIPANTS);
}

/** How long a speaker's seat on a stage is kept after they left the call: a reconnect, not a return. */
export const VOICE_STAGE_RECONNECT_MS = 30_000;

export class VoiceRoomFullError extends Error {
  constructor() {
    super("voice_room_full");
    this.name = "VoiceRoomFullError";
  }
}

export function isInterpreterIdentity(identity: string | null | undefined): boolean {
  return typeof identity === "string" && identity.startsWith(INTERPRETER_IDENTITY_PREFIX);
}

export function buildLiveKitRoomName(channelId: string, now: Date = new Date(), prefix: string = voiceRoomPrefix()): string {
  return `${prefix}${channelId}-${now.getTime().toString(36)}`;
}

export function toCallView(call: VoiceCallRecord, participants: VoiceParticipantRecord[]): VoiceCallView {
  return {
    id: call.id,
    status: call.status,
    room: call.livekitRoom,
    startedAt: call.startedAt.toISOString(),
    maxParticipants: call.maxParticipants,
    startedBy: call.startedByUserId
      ? {
          userId: call.startedByUserId,
          name: participants.find((participant) => participant.userId === call.startedByUserId)?.name ?? null,
        }
      : null,
    participants: participants.map((participant) => ({
      userId: participant.userId,
      name: participant.name,
      image: participant.image,
      country: participant.country ?? null,
      interpretOn: participant.interpretOn,
      speechLanguage: participant.speechLanguage,
      joinedAt: participant.joinedAt.toISOString(),
      role: participantRole(participant),
      handRaised: participantRole(participant) === "listener" && Boolean(participant.handRaisedAt),
    })),
  };
}

export async function getLiveCallView(store: VoiceStore, channelId: string): Promise<VoiceCallView | null> {
  return store.withChannelLock(channelId, async (tx) => {
    const call = await tx.findLiveCall(channelId);
    if (!call) return null;
    return toCallView(call, await tx.listActiveParticipants(call.id));
  });
}

export async function joinVoiceCall(
  store: VoiceStore,
  input: {
    channelId: string;
    userId: string;
    lang: string | null;
    interpretOn: boolean;
    now?: Date;
    /**
     * An open room's call has a stage: the host and whoever starts the call
     * speak, everyone else comes in as a listener (and is not counted against
     * the stage's seats). Someone on the stage keeps the seat across a
     * reconnect while one is free: still in the call, or back within
     * VOICE_STAGE_RECONNECT_MS of leaving it. Later than that they come in
     * listening. Left out: a chat room's call, where everyone speaks.
     *
     * `alwaysOn` (Royce's room, owner 2026-12-08): the call is always on.
     * Everyone comes in listening, the one who happens to start it too.
     */
    stage?: { hostUserId: string; alwaysOn?: boolean };
  },
): Promise<VoiceCallView & { created: boolean }> {
  const now = input.now ?? new Date();
  return store.withChannelLock(input.channelId, async (tx) => {
    let call = await tx.findLiveCall(input.channelId);
    const created = !call;
    if (!call) {
      call = await tx.createCall({
        channelId: input.channelId,
        livekitRoom: buildLiveKitRoomName(input.channelId, now),
        startedByUserId: input.userId,
      });
    }
    const active = await tx.listActiveParticipants(call.id);
    const alreadyIn = active.some((participant) => participant.userId === input.userId);
    let role: VoiceRole | undefined;
    if (input.stage) {
      const previous = await tx.findParticipant(call.id, input.userId);
      const speakersElsewhere = active.filter((participant) => participant.userId !== input.userId && participantRole(participant) === "speaker").length;
      // In the always-on room, stepping up makes the app reconnect for the right to
      // talk. Alone in the room, that reconnect ends the call and starts a new
      // one: the seat taken a moment ago is kept across it.
      const reconnectSince = new Date(now.getTime() - VOICE_STAGE_RECONNECT_MS);
      const justOnStage = created && input.stage.alwaysOn === true
        && await tx.leftStageSince(input.channelId, input.userId, reconnectSince);
      // The seat of someone still in the call (a second join, a connection
      // lost without the server hearing of it) or gone for a moment only.
      // Not of someone who left and comes back later: entering a room joins
      // its call without a tap, and a seat kept for good opened the
      // microphone of a person who only opened the room (seen 2026-12-12).
      const keptSeat = previous !== null && participantRole(previous) === "speaker"
        && (previous.active || (previous.leftAt !== null && previous.leftAt.getTime() >= reconnectSince.getTime()));
      const wantsStage = justOnStage || (created && !input.stage.alwaysOn) || input.userId === input.stage.hostUserId || keptSeat;
      role = wantsStage && speakersElsewhere < voiceStageSeats(call) ? "speaker" : "listener";
    } else if (!alreadyIn && active.length >= voiceStageSeats(call)) {
      throw new VoiceRoomFullError();
    }
    await tx.upsertActiveParticipant({
      callId: call.id,
      userId: input.userId,
      interpretOn: input.interpretOn,
      speechLanguage: input.lang,
      ...(role ? { role } : {}),
    });
    // Starting it has a message of its own, except where the call is always on.
    if (!alreadyIn && (!created || input.stage?.alwaysOn)) await tx.recordPresence({ channelId: input.channelId, callId: call.id, userId: input.userId, kind: "joined", at: now });
    // `created`: this join started the call, so the room's other members are told.
    return { ...toCallView(call, await tx.listActiveParticipants(call.id)), created };
  });
}

async function endCallInTx(tx: VoiceTx, call: VoiceCallRecord, at: Date, lastUserId?: string): Promise<boolean> {
  const durationSec = Math.max(0, Math.round((at.getTime() - call.startedAt.getTime()) / 1000));
  const ended = await tx.endCallIfLive({ callId: call.id, at, durationSec });
  if (!ended) return false;
  await tx.recordCallEnded({
    channelId: call.channelId,
    callId: call.id,
    durationSec,
    participantCount: await tx.countAllParticipants(call.id),
    ...(lastUserId ? { lastUserId } : {}),
  });
  return true;
}

export async function leaveVoiceCall(
  store: VoiceStore,
  input: { channelId: string; userId: string; now?: Date },
): Promise<{ ended: boolean }> {
  const now = input.now ?? new Date();
  return store.withChannelLock(input.channelId, async (tx) => {
    const call = await tx.findLiveCall(input.channelId);
    if (!call) return { ended: false };
    const wasIn = (await tx.findParticipant(call.id, input.userId))?.active === true;
    await tx.markParticipantLeft({ callId: call.id, userId: input.userId, at: now });
    const remaining = await tx.listActiveParticipants(call.id);
    if (remaining.length > 0) {
      if (wasIn) await tx.recordPresence({ channelId: input.channelId, callId: call.id, userId: input.userId, kind: "left", at: now });
      return { ended: false };
    }
    if (wasIn) await tx.recordPresence({ channelId: input.channelId, callId: call.id, userId: input.userId, kind: "left", at: now, last: true });
    return { ended: await endCallInTx(tx, call, now, wasIn ? input.userId : undefined) };
  });
}

// Seats held by apps that crashed or lost signal never call leave, and without
// the webhook nothing frees them, so 8 of them would lock the room. Before a
// join, drop anyone LiveKit no longer has (after a grace for people mid-join),
// and end the call if nobody is left.
export const RECONCILE_GRACE_MS = 45_000;

export async function reconcileLiveCall(
  store: VoiceStore,
  input: {
    channelId: string;
    listIdentities: (room: string) => Promise<string[] | null>;
    now?: Date;
  },
): Promise<{ dropped: string[]; ended: boolean }> {
  const now = input.now ?? new Date();
  const live = await store.withChannelLock(input.channelId, (tx) => tx.findLiveCall(input.channelId));
  if (!live) return { dropped: [], ended: false };
  const present = await input.listIdentities(live.livekitRoom);
  if (present === null) return { dropped: [], ended: false };
  const here = new Set(present);
  return store.withChannelLock(input.channelId, async (tx) => {
    const call = await tx.findLiveCall(input.channelId);
    if (!call || call.id !== live.id) return { dropped: [], ended: false };
    const dropped: string[] = [];
    for (const participant of await tx.listActiveParticipants(call.id)) {
      if (here.has(participant.userId)) continue;
      if (now.getTime() - participant.joinedAt.getTime() < RECONCILE_GRACE_MS) continue;
      await tx.markParticipantLeft({ callId: call.id, userId: participant.userId, at: now });
      // Gone from the media server for a while, found out only now: the time
      // of leaving is not known, so no stage seat is kept for their return.
      await tx.giveUpKeptStageSeat({ channelId: input.channelId, userId: participant.userId, liveCallId: call.id, since: now });
      dropped.push(participant.userId);
    }
    const last = dropped.length > 0 && (await tx.listActiveParticipants(call.id)).length === 0;
    for (const userId of dropped) await tx.recordPresence({ channelId: input.channelId, callId: call.id, userId, kind: "left", at: now, ...(last ? { last } : {}) });
    if (last) return { dropped, ended: await endCallInTx(tx, call, now, dropped[dropped.length - 1]) };
    return { dropped, ended: false };
  });
}

export type LiveKitWebhookEvent = {
  event?: string;
  room?: { name?: string };
  participant?: { identity?: string; attributes?: Record<string, string> };
};

// Applies one LiveKit webhook event. Interpreter participants never count as
// humans. room_finished ends the call at most once, however often it repeats.
// Rooms of another scope (a devbox's, seen by production) are not looked up.
export async function applyLiveKitWebhookEvent(
  store: VoiceStore,
  event: LiveKitWebhookEvent,
  now: Date = new Date(),
  roomPrefix: string = voiceRoomPrefix(),
): Promise<{ handled: boolean; ended?: boolean }> {
  const roomName = event.room?.name;
  if (!roomName || !roomName.startsWith(roomPrefix)) return { handled: false };
  const call = await store.findCallByRoom(roomName);
  if (!call) return { handled: false };
  const identity = event.participant?.identity;

  return store.withChannelLock(call.channelId, async (tx) => {
    const live = await tx.findLiveCall(call.channelId);
    const current = live && live.id === call.id ? live : null;

    switch (event.event) {
      case "participant_joined": {
        if (!current || !identity || isInterpreterIdentity(identity)) return { handled: true };
        const attributes = event.participant?.attributes ?? {};
        // The join itself has said so already; this is somebody back after a drop.
        const wasIn = (await tx.findParticipant(call.id, identity))?.active === true;
        if (!wasIn) await tx.recordPresence({ channelId: call.channelId, callId: call.id, userId: identity, kind: "joined", at: now });
        await tx.upsertActiveParticipant({
          callId: call.id,
          userId: identity,
          interpretOn: attributes.interpret !== "off",
          speechLanguage: attributes.lang || null,
        });
        return { handled: true };
      }
      case "participant_left": {
        if (!current || !identity || isInterpreterIdentity(identity)) return { handled: true };
        const wasIn = (await tx.findParticipant(call.id, identity))?.active === true;
        await tx.markParticipantLeft({ callId: call.id, userId: identity, at: now });
        if (wasIn) {
          const last = (await tx.listActiveParticipants(call.id)).length === 0;
          await tx.recordPresence({ channelId: call.channelId, callId: call.id, userId: identity, kind: "left", at: now, ...(last ? { last } : {}) });
        }
        return { handled: true };
      }
      case "room_finished": {
        if (!current) return { handled: true, ended: false };
        return { handled: true, ended: await endCallInTx(tx, current, now) };
      }
      default:
        return { handled: true };
    }
  });
}

// ---------- interpretation (captions and the interpreted voice) ----------
//
// A person in a call turns interpretation on to read and hear what the others
// say. While anyone has it on, every phone in the call writes down its own
// speech (its room speech-to-text), and those lines reach only the people
// who had it on at that moment, plus the one who said them.

/** Turns this person's interpretation on or off in the room's live call. Null when they are not in one. */
export async function setVoiceInterpret(
  store: VoiceStore,
  input: { channelId: string; userId: string; on: boolean },
): Promise<VoiceCallView | null> {
  return store.withChannelLock(input.channelId, async (tx) => {
    const call = await tx.findLiveCall(input.channelId);
    if (!call) return null;
    const self = (await tx.listActiveParticipants(call.id)).find((participant) => participant.userId === input.userId);
    if (!self) return null;
    if (self.interpretOn !== input.on) {
      await tx.upsertActiveParticipant({
        callId: call.id,
        userId: input.userId,
        interpretOn: input.on,
        speechLanguage: self.speechLanguage,
      });
    }
    return toCallView(call, await tx.listActiveParticipants(call.id));
  });
}

/** Who reads a line said in the call right now: everyone with interpretation on. */
export function voiceCaptionViewers(call: { participants: ReadonlyArray<{ userId: string; interpretOn: boolean }> } | null): string[] {
  return (call?.participants ?? []).filter((participant) => participant.interpretOn).map((participant) => participant.userId);
}

/**
 * Who pays for writing down `speakerUserId`'s speech: the speaker when they
 * have interpretation on themselves (also when nobody else has: they read
 * their own lines), else the first other person who has it on (in joining
 * order). Null when nobody has it on, so it is not written down at all.
 */
export function voiceCaptionPayer(call: { participants: ReadonlyArray<{ userId: string; interpretOn: boolean }> } | null, speakerUserId: string): string | null {
  const participants = call?.participants ?? [];
  const self = participants.find((participant) => participant.userId === speakerUserId);
  if (!self) return null;
  if (self.interpretOn) return speakerUserId;
  return participants.find((participant) => participant.interpretOn && participant.userId !== speakerUserId)?.userId ?? null;
}
