import { prisma } from "@/lib/prisma";
import { readRoyceRoomIds } from "@/server/voice/royce-room-id";

/**
 * A voice room is its voice talk (owner, 2026-12-25: "보이스톡 밖으로 나가면 바로
 * 대화방에서도 나가져야돼"): whoever leaves the talk leaves the room, unlike a chat
 * room, whose people stay when its voice talk is over.
 *
 * Leaving with the button is at once (leaveVoiceRoomNow). An app that closed the
 * call without it (it could not connect, or joins again) has a moment to come
 * back, and a talk that broke off (no signal, the app was closed) a little
 * longer. Whoever comes in and never gets into the talk is out as well. The app
 * may join again after that too (rejoinVoiceRoom). The last one out closes the
 * room. Royce stays in Royce's own room (server/voice/royce-room.ts).
 */
export const VOICE_ROOM_AWAY_MS = 60_000;
export const VOICE_ROOM_CLOSED_CALL_MS = 20_000;

// Most rooms have no value here at all (null): `isDeleted: false` alone finds none of them.
const NOT_DELETED = { OR: [{ isDeleted: false }, { isDeleted: null }] };

// In memory: the app runs as one server. What a restart loses, clearLeftBehindVoiceRoomMembers
// takes up.
const timers = new Map<string, ReturnType<typeof setTimeout>>();
const keyOf = (channelId: string, userId: string) => `${channelId}:${userId}`;

/** Back in the talk (or coming in again): not on the way out any more. */
export function stayInVoiceRoom(channelId: string, userId: string): void {
  const timer = timers.get(keyOf(channelId, userId));
  if (timer === undefined) return;
  clearTimeout(timer);
  timers.delete(keyOf(channelId, userId));
}

/** This person's talk in the room is over: out of the room too, unless they are back by then. */
export function leaveVoiceRoomLater(channelId: string, userId: string, afterMs: number = VOICE_ROOM_AWAY_MS): void {
  stayInVoiceRoom(channelId, userId);
  const timer = setTimeout(() => {
    timers.delete(keyOf(channelId, userId));
    void leaveVoiceRoomNow({ conversationId: channelId, userId })
      .catch((error) => console.warn("[voice-room] leave_failed", error instanceof Error ? error.name : "unknown"));
  }, afterMs);
  timer.unref?.();
  timers.set(keyOf(channelId, userId), timer);
}

/** Takes someone who is not in its talk out of a voice room. False for any other room, and for Royce at home. */
export async function leaveVoiceRoomNow(input: { conversationId: string; userId: string }): Promise<boolean> {
  const { conversationId, userId } = input;
  stayInVoiceRoom(conversationId, userId);
  const room = await prisma.appConversationChannel.findFirst({
    where: { id: conversationId, isVoiceRoom: true, isPublic: true, ...NOT_DELETED },
    select: { ownerUserId: true },
  });
  if (!room) return false;
  if (room.ownerUserId === userId && (await readRoyceRoomIds()).roomId === conversationId) return false;
  const talking = await prisma.appVoiceCallParticipant.count({
    where: { userId, leftAt: null, call: { channelId: conversationId, status: "live" } },
  });
  if (talking > 0) return false;
  // Imported here: app-conversations reaches the voice store, which calls this module.
  const { leaveConversationChannel, listChannelMemberUserIdsBySessionKey } = await import("@/lib/app-conversations");
  const left = await leaveConversationChannel({ conversationId, userId });
  if (!left) return false;
  const { notifyConversationMessage } = await import("@/server/conversation-realtime");
  const memberUserIds = await listChannelMemberUserIdsBySessionKey(left.sessionKey).catch(() => []);
  await notifyConversationMessage(left.sessionKey, memberUserIds, undefined, { timeoutMs: 3000 }).catch(() => undefined);
  return true;
}

/**
 * After a restart: the people whose talk in a voice room was over while the
 * server had yet to take them out of it.
 */
export async function clearLeftBehindVoiceRoomMembers(now: Date = new Date()): Promise<number> {
  const calls = await prisma.appVoiceCallParticipant.findMany({
    where: { leftAt: { gte: new Date(now.getTime() - 24 * 60 * 60_000), lte: new Date(now.getTime() - VOICE_ROOM_AWAY_MS) }, call: { channel: { isVoiceRoom: true, isPublic: true, ...NOT_DELETED } } },
    select: { userId: true, call: { select: { channelId: true } } },
    take: 2000,
  });
  const pairs = new Map(calls.map((row) => [keyOf(row.call.channelId, row.userId), { conversationId: row.call.channelId, userId: row.userId }]));
  let left = 0;
  for (const pair of pairs.values()) {
    if (await leaveVoiceRoomNow(pair).catch(() => false)) left += 1;
  }
  if (left > 0) console.log("[voice-room] left_behind_cleared", left);
  return left;
}

export function resetVoiceRoomLeaveForTests(): void {
  for (const timer of timers.values()) clearTimeout(timer);
  timers.clear();
}
