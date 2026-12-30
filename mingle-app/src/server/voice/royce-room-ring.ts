import { prisma } from "@/lib/prisma";
import { sendPushNotificationForVoiceCallStarted } from "@/server/push-notifications";

/**
 * Someone came into the always-open room while its host (@royce) is not there:
 * the host gets the app's push, whose tap opens the room, and again while nobody
 * has answered. People stayed 23 seconds (median of 69 visits), so it starts at
 * once.
 *
 * A real phone call was planned with it and dropped (owner, 2026-12-25: "그냥
 * 앱알림만 받을게"): the phone company takes no call from a number to itself, and
 * a second number costs money every month.
 */

/** One ring at a time, whoever comes in. */
const RING_GAP_MS = 60_000;
/** The same person going in and out does not ring again and again. */
const VISITOR_GAP_MS = 5 * 60_000;
const PUSH_AT_MS = [0, 8_000, 16_000];
const CALLING_MS = 60_000;
const MISSED_MS = 10 * 60_000;

export type HostRingState = "calling" | "missed";

// In memory: the app runs as one server, and a restart only lets one more ring through.
let lastRing: { conversationId: string; at: number } | null = null;
const visitorRangAt = new Map<string, number>();

export function resetRoyceRingForTests() {
  lastRing = null;
  visitorRangAt.clear();
}

/** What the room tells the people waiting: the host is being called, or did not come. Null when nobody rang lately. */
export function royceRing(conversationId: string, now: number = Date.now()): HostRingState | null {
  if (lastRing?.conversationId !== conversationId) return null;
  const since = now - lastRing.at;
  return since < CALLING_MS ? "calling" : since < MISSED_MS ? "missed" : null;
}

/** The host came in. */
export function endRoyceRing() {
  lastRing = null;
}

function mayRing(visitorUserId: string, now: number): boolean {
  if (lastRing && now - lastRing.at < RING_GAP_MS) return false;
  return now - (visitorRangAt.get(visitorUserId) ?? -Infinity) >= VISITOR_GAP_MS;
}

export async function ringRoyce(input: {
  conversationId: string;
  callId: string;
  visitorUserId: string;
  hostUserId: string;
  /** Somebody is still in the room and the host is not. */
  stillWaiting: () => Promise<boolean>;
  wait?: (ms: number) => Promise<void>;
}): Promise<void> {
  const now = Date.now();
  if (!mayRing(input.visitorUserId, now)) return;
  const [visitor, devices] = await Promise.all([
    prisma.user.findUnique({ where: { id: input.visitorUserId }, select: { isOperator: true } }),
    prisma.userPushToken.count({ where: { userId: input.hostUserId } }),
  ]);
  // The team's own accounts looking around are no guests.
  if (visitor?.isOperator || devices === 0 || !mayRing(input.visitorUserId, now)) return;

  lastRing = { conversationId: input.conversationId, at: now };
  visitorRangAt.set(input.visitorUserId, now);
  if (visitorRangAt.size > 500) {
    for (const [userId, at] of visitorRangAt) if (now - at >= VISITOR_GAP_MS) visitorRangAt.delete(userId);
  }

  const wait = input.wait ?? ((ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); }));
  let waited = 0;
  for (const at of PUSH_AT_MS) {
    if (at > waited) {
      await wait(at - waited);
      waited = at;
      if (!(await input.stillWaiting().catch(() => false))) break;
    }
    await sendPushNotificationForVoiceCallStarted({
      channelId: input.conversationId,
      callId: input.callId,
      starterUserId: input.visitorUserId,
      memberUserIds: [input.hostUserId],
      evenIfLeft: true,
      ownRoomVisit: true,
    }).catch((error) => console.error("[royce-room] host_push_failed", error instanceof Error ? error.name : "unknown"));
  }
}
