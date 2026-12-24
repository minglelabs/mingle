import { prisma } from "@/lib/prisma";
import { readRoyceRoomIds } from "@/server/voice/royce-room-id";

/**
 * A voice room is its voice talk (owner, 2026-12-25: "보이스톡 밖으로 나가면 바로
 * 대화방에서도 나가져야돼"): whoever leaves the talk leaves the room, unlike a chat
 * room, whose people stay when its voice talk is over.
 *
 * Leaving with the button is at once (leaveVoiceRoomNow). A talk that only broke
 * off (no signal, the app was closed) keeps the person in the room for a while,
 * so joining again needs no new way in; then they are out too. The last one out
 * closes the room. Royce stays in Royce's own room (server/voice/royce-room.ts).
 */
export const VOICE_ROOM_AWAY_MS = 5 * 60_000;

// In memory: the app runs as one server. One lost in a restart leaves only a
// membership nobody sees: voice rooms show and count the people in the talk.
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
    where: { id: conversationId, isVoiceRoom: true, isPublic: true, isDeleted: false },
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

export function resetVoiceRoomLeaveForTests(): void {
  for (const timer of timers.values()) clearTimeout(timer);
  timers.clear();
}
