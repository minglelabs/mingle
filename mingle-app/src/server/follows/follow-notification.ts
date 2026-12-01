import { prisma } from "@/lib/prisma";
import { notifyOperatorActivity } from "@/server/operator-activity/notify";
import { sendPushNotificationForUserNotification } from "@/server/push-notifications";

/**
 * Create the follow notification (and its push) at most once per
 * (follower, followed) pair, and only when the followed user's app
 * notifications are on. Unfollowing and following again reuses the first row
 * instead of notifying again. Never throws into the follow action.
 */
export async function notifyNewFollower(args: { followerId: string; followingId: string; notificationsEnabled: boolean }): Promise<void> {
  if (!args.notificationsEnabled) return;
  try {
    const existing = await prisma.userNotification.findFirst({
      where: { recipientId: args.followingId, actorId: args.followerId, type: "follow" },
      select: { id: true },
    });
    if (existing) return;

    const notification = await prisma.userNotification.create({
      data: {
        recipientId: args.followingId,
        actorId: args.followerId,
        type: "follow",
      },
    });

    try {
      await sendPushNotificationForUserNotification(notification.id);
    } catch (error) {
      console.error("[PushNotifications] follow notification delivery failed", error);
    }
    // A followed operator account is read by staff in /admin/activity.
    await notifyOperatorActivity({ type: "follow", recipientId: args.followingId, actorId: args.followerId });
  } catch (error) {
    console.error("[follow] notification failed", error);
  }
}

