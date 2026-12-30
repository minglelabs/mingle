import { prisma } from "@/lib/prisma";

/**
 * An invitation to a voice room (owner, 2026-12-30: "친구 초대하면 바로 초대돼?
 * 초대장을 받앗습니다 알림이 가는게 아니고?"). The invited person gets a
 * notification and its push, and is in the room only once they come in: a voice
 * room is its voice talk, so nobody is put into it from outside. A chat room
 * still adds the person at once. The notification itself is sent by
 * voice-room-invite-notify.ts.
 */
export const VOICE_ROOM_INVITE_TYPE = "voice_room_invite";
/** Another tap on "invite" within this long rings nobody again. */
export const VOICE_ROOM_INVITE_AGAIN_MS = 60_000;
/** An invited person needs no password this long. */
export const VOICE_ROOM_INVITE_VALID_MS = 24 * 60 * 60_000;

/** Who is in the room's talk right now: the only ones there is no point in inviting. */
export async function readVoiceTalkUserIds(conversationId: string): Promise<string[]> {
  const rows = await prisma.appVoiceCallParticipant.findMany({
    where: { leftAt: null, call: { channelId: conversationId, status: "live" } },
    select: { userId: true },
  });
  return rows.map((row) => row.userId);
}

/** Invited a short while ago: comes in without the room's password. */
export async function wasInvitedToRoom(conversationId: string, userId: string, now: Date = new Date()): Promise<boolean> {
  const invite = await prisma.appConversationChannelInvite.findFirst({
    where: { channelId: conversationId, inviteeUserId: userId, createdAt: { gte: new Date(now.getTime() - VOICE_ROOM_INVITE_VALID_MS) } },
    select: { id: true },
  });
  return invite !== null;
}
