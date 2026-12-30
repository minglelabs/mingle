import { prisma } from "@/lib/prisma";
import { sendPushNotificationForUserNotification } from "@/server/push-notifications";
import { VOICE_ROOM_INVITE_AGAIN_MS, VOICE_ROOM_INVITE_TYPE } from "@/server/voice/voice-room-invite";

/** "You got an invitation": the row in the notification list, and its push. */
export async function notifyVoiceRoomInvitees(input: {
  conversationId: string;
  roomTitle: string;
  inviterUserId: string;
  inviteeUserIds: readonly string[];
  now?: Date;
}): Promise<number> {
  const now = input.now ?? new Date();
  const invitees = await prisma.user.findMany({
    where: { id: { in: [...input.inviteeUserIds] }, isDeleted: false, isActive: true, bannedAt: null, inAppNotificationsEnabled: true },
    select: { id: true },
  });
  let sent = 0;
  for (const { id: recipientId } of invitees) {
    const which = { recipientId, actorId: input.inviterUserId, type: VOICE_ROOM_INVITE_TYPE, targetId: input.conversationId };
    const before = await prisma.userNotification.findFirst({ where: which, orderBy: { createdAt: "desc" }, select: { id: true, createdAt: true } });
    if (before && now.getTime() - before.createdAt.getTime() < VOICE_ROOM_INVITE_AGAIN_MS) continue;
    // Invited again to the same room by the same person: the row they have, new again.
    const row = before
      ? await prisma.userNotification.update({ where: { id: before.id }, data: { createdAt: now, readAt: null, body: input.roomTitle }, select: { id: true } })
      : await prisma.userNotification.create({ data: { ...which, body: input.roomTitle, createdAt: now }, select: { id: true } });
    sent += 1;
    await sendPushNotificationForUserNotification(row.id).catch((error: unknown) => {
      console.error("[voice-room-invite] push_failed", error instanceof Error ? error.name : "unknown");
    });
  }
  return sent;
}
