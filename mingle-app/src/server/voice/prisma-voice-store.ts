import { resolveNationalityCountry } from "@/lib/nationality";
import { prisma } from "@/lib/prisma";
import {
  VOICE_CALL_ENDED_MESSAGE_TEXT,
  buildVoiceCallEndedMessageClientId,
  buildVoiceCallMessageClientId,
} from "@/lib/voice-call-message";
import { VOICE_CALL_JOINED_EVENT_TYPE, VOICE_CALL_LEFT_EVENT_TYPE } from "@/server/voice/voice-talk-presence";
import type { VoiceCallRecord, VoiceStore, VoiceTx } from "@/server/voice/voice-calls";
import { leaveVoiceRoomLater, stayInVoiceRoom } from "@/server/voice/voice-room-leave";

// Event recorded on the room's timeline when a call ends. The chat UI can
// render it as "Voice talk 12:34"; metadata carries the numbers.
export const VOICE_CALL_ENDED_EVENT_TYPE = "voice_call_ended";

const callSelect = {
  id: true,
  channelId: true,
  livekitRoom: true,
  status: true,
  startedAt: true,
  maxParticipants: true,
  startedByUserId: true,
} as const;

type PrismaTx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/**
 * What open rooms have to load once the change is committed, and who came into
 * the talk or is out of it (in a voice room, out of the room too: voice-room-leave.ts).
 */
type RoomChange = { sessionKey: string | null; listsToo: boolean; inTalk: Map<string, boolean> };

function bindTx(tx: PrismaTx, change: RoomChange): VoiceTx {
  // The message "<name> started a voice talk" of this call. None in Royce's
  // room, whose talk is always on, nor in the hidden room of a 1:1 voice talk
  // from a post.
  const announced = async (channelId: string, callId: string) => {
    const channel = await tx.appConversationChannel.findUnique({
      where: { id: channelId },
      select: { sessionKey: true, isVoiceRoom: true },
    });
    if (!channel) return null;
    const message = await tx.appMessage.findUnique({
      where: { sessionKey_clientMessageId: { sessionKey: channel.sessionKey, clientMessageId: buildVoiceCallMessageClientId(callId) } },
      select: { userId: true },
    });
    return message ? { ...channel, starterUserId: message.userId } : null;
  };
  return {
    async findLiveCall(channelId) {
      return tx.appVoiceCall.findFirst({ where: { channelId, status: "live" }, select: callSelect });
    },
    async createCall(input) {
      return tx.appVoiceCall.create({
        data: { channelId: input.channelId, livekitRoom: input.livekitRoom, startedByUserId: input.startedByUserId },
        select: callSelect,
      });
    },
    async listActiveParticipants(callId) {
      const rows = await tx.appVoiceCallParticipant.findMany({
        where: { callId, leftAt: null },
        orderBy: { joinedAt: "asc" },
        select: {
          userId: true,
          interpretOn: true,
          speechLanguage: true,
          joinedAt: true,
          role: true,
          handRaisedAt: true,
          user: { select: { name: true, image: true, nationalityCountry: true, primaryLanguages: true } },
        },
      });
      return rows.map((row) => ({
        userId: row.userId,
        name: row.user?.name ?? null,
        image: row.user?.image ?? null,
        country: row.user ? resolveNationalityCountry(row.user.nationalityCountry, row.user.primaryLanguages) : null,
        interpretOn: row.interpretOn,
        speechLanguage: row.speechLanguage,
        joinedAt: row.joinedAt,
        role: row.role,
        handRaisedAt: row.handRaisedAt,
      }));
    },
    async upsertActiveParticipant(input) {
      change.inTalk.set(input.userId, true);
      await tx.appVoiceCallParticipant.upsert({
        where: { callId_userId: { callId: input.callId, userId: input.userId } },
        create: {
          callId: input.callId,
          userId: input.userId,
          interpretOn: input.interpretOn,
          speechLanguage: input.speechLanguage,
          ...(input.role ? { role: input.role } : {}),
        },
        update: {
          leftAt: null,
          interpretOn: input.interpretOn,
          speechLanguage: input.speechLanguage,
          // Coming back in: a raised hand from before does not carry over.
          handRaisedAt: null,
          ...(input.role ? { role: input.role } : {}),
        },
      });
    },
    // Any call of the room, so a seat survives the call restarting under a reconnect.
    async leftStageSince(channelId, userId, since) {
      const row = await tx.appVoiceCallParticipant.findFirst({
        where: { userId, role: "speaker", leftAt: { gte: since }, call: { channelId } },
        select: { callId: true },
      });
      return row !== null;
    },
    async findParticipant(callId, userId) {
      const row = await tx.appVoiceCallParticipant.findUnique({
        where: { callId_userId: { callId, userId } },
        select: { role: true, leftAt: true },
      });
      return row ? { role: row.role, active: row.leftAt === null, leftAt: row.leftAt } : null;
    },
    async giveUpKeptStageSeat(input) {
      await tx.appVoiceCallParticipant.updateMany({
        where: {
          userId: input.userId,
          role: "speaker",
          leftAt: { not: null },
          OR: [
            ...(input.liveCallId ? [{ callId: input.liveCallId }] : []),
            { leftAt: { gte: input.since }, call: { channelId: input.channelId } },
          ],
        },
        data: { role: "listener" },
      });
    },
    async updateParticipantStage(input) {
      await tx.appVoiceCallParticipant.updateMany({
        where: { callId: input.callId, userId: input.userId, leftAt: null },
        data: {
          ...(input.role ? { role: input.role } : {}),
          ...(input.handRaisedAt !== undefined ? { handRaisedAt: input.handRaisedAt } : {}),
        },
      });
    },
    async markParticipantLeft(input) {
      const { count } = await tx.appVoiceCallParticipant.updateMany({
        where: { callId: input.callId, userId: input.userId, leftAt: null },
        data: { leftAt: input.at },
      });
      if (count > 0) change.inTalk.set(input.userId, false);
    },
    async countAllParticipants(callId) {
      return tx.appVoiceCallParticipant.count({ where: { callId } });
    },
    async endCallIfLive(input) {
      const result = await tx.appVoiceCall.updateMany({
        where: { id: input.callId, status: "live" },
        data: { status: "ended", endedAt: input.at, durationSec: input.durationSec },
      });
      if (result.count === 1) {
        const stillIn = await tx.appVoiceCallParticipant.findMany({ where: { callId: input.callId, leftAt: null }, select: { userId: true } });
        for (const { userId } of stillIn) change.inTalk.set(userId, false);
        await tx.appVoiceCallParticipant.updateMany({
          where: { callId: input.callId, leftAt: null },
          data: { leftAt: input.at },
        });
      }
      return result.count === 1;
    },
    async recordCallEnded(input) {
      const channel = await tx.appConversationChannel.findUnique({
        where: { id: input.channelId },
        select: { sessionKey: true },
      });
      await tx.appEventLog.create({
        data: {
          eventType: VOICE_CALL_ENDED_EVENT_TYPE,
          sessionKey: channel?.sessionKey ?? null,
          metadata: {
            kind: VOICE_CALL_ENDED_EVENT_TYPE,
            callId: input.callId,
            durationSec: input.durationSec,
            participantCount: input.participantCount,
          },
        },
      });
      // The room is told, in the same card as the start. Not a voice room:
      // entering and leaving one starts and ends its talk every time.
      const room = await announced(input.channelId, input.callId);
      if (!room || room.isVoiceRoom) return;
      const clientMessageId = buildVoiceCallEndedMessageClientId(input.callId);
      await tx.appMessage.upsert({
        where: { sessionKey_clientMessageId: { sessionKey: room.sessionKey, clientMessageId } },
        update: {},
        create: {
          userId: input.lastUserId ?? room.starterUserId,
          sessionKey: room.sessionKey,
          clientMessageId,
          sourceLanguage: "en",
          metadata: { voiceCall: { callId: input.callId, ended: true, durationSec: input.durationSec } },
          contents: { create: { contentType: "SOURCE", language: "en", text: VOICE_CALL_ENDED_MESSAGE_TEXT } },
        },
      });
      change.sessionKey = room.sessionKey;
      change.listsToo = true;
    },
    async recordPresence(input) {
      // A voice room always says who comes and goes, Royce's too (owner,
      // 2026-12-28); a chat room only of a talk it was told of, and the last
      // one out of that leaves the card of the ended talk instead.
      const channel = await tx.appConversationChannel.findUnique({
        where: { id: input.channelId },
        select: { sessionKey: true, isVoiceRoom: true },
      });
      const room = channel?.isVoiceRoom ? channel : input.last ? null : await announced(input.channelId, input.callId);
      if (!room) return;
      await tx.appEventLog.create({
        data: {
          eventType: input.kind === "joined" ? VOICE_CALL_JOINED_EVENT_TYPE : VOICE_CALL_LEFT_EVENT_TYPE,
          sessionKey: room.sessionKey,
          metadata: { callId: input.callId, userId: input.userId },
          createdAt: input.at,
        },
      });
      change.sessionKey = room.sessionKey;
    },
  };
}

/** Open rooms load the new line or card; a failure only delays it until their next refresh. */
async function tellRoom(change: RoomChange): Promise<void> {
  if (!change.sessionKey) return;
  try {
    // Imported here: app-conversations reaches this module.
    const { listChannelMemberUserIdsBySessionKey } = await import("@/lib/app-conversations");
    const { notifyConversationMessage } = await import("@/server/conversation-realtime");
    const members = change.listsToo ? await listChannelMemberUserIdsBySessionKey(change.sessionKey) : [];
    await notifyConversationMessage(change.sessionKey, members, undefined, { timeoutMs: 3000 });
  } catch (error) {
    console.warn("[voice] room_notice_failed", error instanceof Error ? error.name : "unknown");
  }
}

export const prismaVoiceStore: VoiceStore = {
  async withChannelLock(channelId, fn) {
    const change: RoomChange = { sessionKey: null, listsToo: false, inTalk: new Map() };
    const result = await prisma.$transaction(async (tx) => {
      // Serialize joins/leaves per channel so the 8-person cap and the
      // single-live-call rule hold under concurrent requests.
      await tx.$queryRaw`SELECT id FROM app.app_conversation_channels WHERE id = ${channelId} FOR UPDATE`;
      return fn(bindTx(tx, change));
    });
    for (const [userId, inTalk] of change.inTalk) {
      if (inTalk) stayInVoiceRoom(channelId, userId);
      else leaveVoiceRoomLater(channelId, userId);
    }
    void tellRoom(change);
    return result;
  },
  async findCallByRoom(livekitRoom): Promise<VoiceCallRecord | null> {
    return prisma.appVoiceCall.findUnique({ where: { livekitRoom }, select: callSelect });
  },
};
