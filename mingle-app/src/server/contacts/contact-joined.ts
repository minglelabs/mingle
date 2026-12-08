import { prisma } from "@/lib/prisma";
import { sendPushNotificationForUserNotification } from "@/server/push-notifications";

/**
 * "A friend from your contacts joined" (owner, 2026-12-08). Contact sync keeps
 * the hash of each contact's number (ContactAvoid, src/server/contact-avoid.ts),
 * so when an account's number is verified, everyone who has that number in
 * their synced contacts gets an in-app notification (and its push) with the
 * new account as the actor, once per pair. It reveals no more than syncing
 * contacts again would: the matched friend list shows the same account.
 */
export const CONTACT_JOINED_TYPE = "contact_joined";

/** Notifications from one number at most; a number saved by very many is a shared or business line. */
export const CONTACT_JOINED_MAX_RECIPIENTS = 200;

export async function notifyContactsOfNewMember(userId: string, phoneHash: string): Promise<number> {
  try {
    const owners = await prisma.contactAvoid.findMany({
      where: {
        contactHash: phoneHash,
        ownerId: { not: userId },
        owner: { isDeleted: false, isActive: true, inAppNotificationsEnabled: true, bannedAt: null },
      },
      select: { ownerId: true },
      take: CONTACT_JOINED_MAX_RECIPIENTS + 1,
    });
    // A number saved by too many people is a shop or a shared line, not a friend.
    if (!owners.length || owners.length > CONTACT_JOINED_MAX_RECIPIENTS) return 0;
    const ownerIds = owners.map((row) => row.ownerId);
    const already = new Set((await prisma.userNotification.findMany({
      where: { actorId: userId, type: CONTACT_JOINED_TYPE, recipientId: { in: ownerIds } },
      select: { recipientId: true },
    })).map((row) => row.recipientId));
    const blocked = new Set((await prisma.userBlock.findMany({
      where: { OR: [{ blockerId: userId, blockedId: { in: ownerIds } }, { blockedId: userId, blockerId: { in: ownerIds } }] },
      select: { blockerId: true, blockedId: true },
    })).map((row) => (row.blockerId === userId ? row.blockedId : row.blockerId)));
    let sent = 0;
    for (const recipientId of ownerIds) {
      if (already.has(recipientId) || blocked.has(recipientId)) continue;
      const notification = await prisma.userNotification.create({
        data: { recipientId, actorId: userId, type: CONTACT_JOINED_TYPE },
        select: { id: true },
      });
      sent += 1;
      await sendPushNotificationForUserNotification(notification.id).catch((error: unknown) => {
        console.error("[contact-joined] push failed", error instanceof Error ? error.name : "unknown");
      });
    }
    return sent;
  } catch (error) {
    console.error("[contact-joined] notify failed", error instanceof Error ? error.name : "unknown");
    return 0;
  }
}
