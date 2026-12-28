import type { VoiceCallRecord, VoiceStore, VoiceTx } from "@/server/voice/voice-calls";

// In-memory VoiceStore for unit tests. Mirrors the Prisma store's semantics:
// one live call per channel, participant rows kept after leaving.

type ParticipantRow = {
  callId: string;
  userId: string;
  interpretOn: boolean;
  speechLanguage: string | null;
  joinedAt: Date;
  leftAt: Date | null;
  role?: string;
  handRaisedAt?: Date | null;
};

export type MemoryVoiceStore = VoiceStore & {
  calls: Array<VoiceCallRecord & { endedAt: Date | null; durationSec: number | null }>;
  participants: ParticipantRow[];
  endedEvents: Array<{ channelId: string; callId: string; durationSec: number; participantCount: number; lastUserId?: string }>;
  presence: Array<{ callId: string; userId: string; kind: "joined" | "left"; last?: boolean }>;
  names: Map<string, string>;
};

export function createMemoryVoiceStore(): MemoryVoiceStore {
  let seq = 0;
  const memory: MemoryVoiceStore = {
    calls: [],
    participants: [],
    endedEvents: [],
    presence: [],
    names: new Map(),
    async withChannelLock(_channelId, fn) {
      return fn(tx);
    },
    async findCallByRoom(livekitRoom) {
      return memory.calls.find((call) => call.livekitRoom === livekitRoom) ?? null;
    },
  };

  const tx: VoiceTx = {
    async findLiveCall(channelId) {
      return memory.calls.find((call) => call.channelId === channelId && call.status === "live") ?? null;
    },
    async createCall(input) {
      seq += 1;
      const call = {
        id: `call-${seq}`,
        channelId: input.channelId,
        livekitRoom: input.livekitRoom,
        status: "live",
        startedAt: new Date(Date.UTC(2026, 9, 31, 12, 0, 0)),
        maxParticipants: 8,
        startedByUserId: input.startedByUserId,
        endedAt: null,
        durationSec: null,
      };
      memory.calls.push(call);
      return call;
    },
    async listActiveParticipants(callId) {
      return memory.participants
        .filter((row) => row.callId === callId && row.leftAt === null)
        .map((row) => ({
          userId: row.userId,
          name: memory.names.get(row.userId) ?? null,
          image: null,
          interpretOn: row.interpretOn,
          speechLanguage: row.speechLanguage,
          joinedAt: row.joinedAt,
          role: row.role ?? "speaker",
          handRaisedAt: row.handRaisedAt ?? null,
        }));
    },
    async upsertActiveParticipant(input) {
      const existing = memory.participants.find((row) => row.callId === input.callId && row.userId === input.userId);
      if (existing) {
        existing.leftAt = null;
        existing.interpretOn = input.interpretOn;
        existing.speechLanguage = input.speechLanguage;
        existing.handRaisedAt = null;
        if (input.role) existing.role = input.role;
        return;
      }
      memory.participants.push({ ...input, joinedAt: new Date(), leftAt: null });
    },
    async leftStageSince(channelId, userId, since) {
      const callIds = new Set(memory.calls.filter((call) => call.channelId === channelId).map((call) => call.id));
      return memory.participants.some((row) => callIds.has(row.callId) && row.userId === userId
        && (row.role ?? "speaker") === "speaker" && row.leftAt !== null && row.leftAt >= since);
    },
    async findParticipant(callId, userId) {
      const row = memory.participants.find((entry) => entry.callId === callId && entry.userId === userId);
      return row ? { role: row.role ?? "speaker", active: row.leftAt === null, leftAt: row.leftAt } : null;
    },
    async giveUpKeptStageSeat(input) {
      const callIds = new Set(memory.calls.filter((call) => call.channelId === input.channelId).map((call) => call.id));
      for (const row of memory.participants) {
        if (row.userId !== input.userId || row.leftAt === null || (row.role ?? "speaker") !== "speaker") continue;
        const inLiveCall = input.liveCallId !== null && row.callId === input.liveCallId;
        const leftJustNow = callIds.has(row.callId) && row.leftAt >= input.since;
        if (inLiveCall || leftJustNow) row.role = "listener";
      }
    },
    async updateParticipantStage(input) {
      const row = memory.participants.find((entry) => entry.callId === input.callId && entry.userId === input.userId && entry.leftAt === null);
      if (!row) return;
      if (input.role) row.role = input.role;
      if (input.handRaisedAt !== undefined) row.handRaisedAt = input.handRaisedAt;
    },
    async markParticipantLeft(input) {
      for (const row of memory.participants) {
        if (row.callId === input.callId && row.userId === input.userId && row.leftAt === null) row.leftAt = input.at;
      }
    },
    async countAllParticipants(callId) {
      return memory.participants.filter((row) => row.callId === callId).length;
    },
    async endCallIfLive(input) {
      const call = memory.calls.find((row) => row.id === input.callId && row.status === "live");
      if (!call) return false;
      call.status = "ended";
      call.endedAt = input.at;
      call.durationSec = input.durationSec;
      for (const row of memory.participants) {
        if (row.callId === call.id && row.leftAt === null) row.leftAt = input.at;
      }
      return true;
    },
    async recordCallEnded(input) {
      memory.endedEvents.push(input);
    },
    async recordPresence({ callId, userId, kind, last }) {
      memory.presence.push({ callId, userId, kind, ...(last ? { last } : {}) });
    },
  };

  return memory;
}
