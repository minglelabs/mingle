import { prisma } from "@/lib/prisma";
import { sendPushNotificationForVoiceCallStarted } from "@/server/push-notifications";
import { callWithSolapiVoice, readSolapiConfig } from "@/server/solapi-sms";

/**
 * Someone came into the always-open room while its host (@royce) is not there:
 * the host's phone rings (owner, 2026-12-24: "켜진 상태에서 누군가 들어오면
 * 나한테 전화를 줘"). A real phone call reads one sentence out, and the app's push,
 * whose tap opens the room, comes with it and again while nobody has answered.
 * People stayed 23 seconds (median of 69 visits), so both start at once.
 *
 * The visitor's name is in the push only: it is not given to the phone company.
 */
export const HOST_CALL_TEXT = "해시챗이에요. 지금 보이스룸에 손님이 들어왔어요. 앱 알림을 누르면 바로 들어갈 수 있어요.";

/** One ring at a time, whoever comes in. */
const RING_GAP_MS = 60_000;
/** The same person going in and out does not ring again and again. */
const VISITOR_GAP_MS = 5 * 60_000;
/** A call costs money (about 300 won): past this many in a day only the push rings. */
export const MAX_PHONE_CALLS_PER_DAY = 50;
const PUSH_AT_MS = [0, 8_000, 16_000];
const CALLING_MS = 60_000;
const MISSED_MS = 10 * 60_000;

export type HostRingState = "calling" | "missed";

// In memory: the app runs as one server, and a restart only lets one more ring through.
let lastRing: { conversationId: string; at: number } | null = null;
let phoneCalls = { day: "", count: 0 };
const visitorRangAt = new Map<string, number>();

export function resetLoungeHostRingForTests() {
  lastRing = null;
  phoneCalls = { day: "", count: 0 };
  visitorRangAt.clear();
}

/** What the room tells the people waiting: the host is being called, or did not come. Null when nobody rang lately. */
export function loungeHostRing(conversationId: string, now: number = Date.now()): HostRingState | null {
  if (lastRing?.conversationId !== conversationId) return null;
  const since = now - lastRing.at;
  return since < CALLING_MS ? "calling" : since < MISSED_MS ? "missed" : null;
}

/** The host came in. */
export function endLoungeHostRing() {
  lastRing = null;
}

function mayRing(visitorUserId: string, now: number): boolean {
  if (lastRing && now - lastRing.at < RING_GAP_MS) return false;
  return now - (visitorRangAt.get(visitorUserId) ?? -Infinity) >= VISITOR_GAP_MS;
}

function takePhoneCall(now: number): boolean {
  const day = new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);
  if (phoneCalls.day !== day) phoneCalls = { day, count: 0 };
  if (phoneCalls.count >= MAX_PHONE_CALLS_PER_DAY) return false;
  phoneCalls.count += 1;
  return true;
}

export async function ringLoungeHost(input: {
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
  const [visitor, host, devices] = await Promise.all([
    prisma.user.findUnique({ where: { id: input.visitorUserId }, select: { isOperator: true } }),
    prisma.user.findUnique({ where: { id: input.hostUserId }, select: { phoneE164: true } }),
    prisma.userPushToken.count({ where: { userId: input.hostUserId } }),
  ]);
  // The team's own accounts looking around are no guests.
  if (!host || visitor?.isOperator) return;
  const solapi = readSolapiConfig();
  const canCall = solapi !== null && host.phoneE164 !== null;
  if ((!canCall && devices === 0) || !mayRing(input.visitorUserId, now)) return;

  lastRing = { conversationId: input.conversationId, at: now };
  visitorRangAt.set(input.visitorUserId, now);
  if (visitorRangAt.size > 500) {
    for (const [userId, at] of visitorRangAt) if (now - at >= VISITOR_GAP_MS) visitorRangAt.delete(userId);
  }

  const call = canCall && takePhoneCall(now)
    ? callWithSolapiVoice(solapi, host.phoneE164!, HOST_CALL_TEXT)
      .then(() => console.log("[voice-lounge] host_called"))
      .catch((error) => console.error("[voice-lounge] host_call_failed", error instanceof Error ? error.message : "unknown"))
    : Promise.resolve();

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
    }).catch((error) => console.error("[voice-lounge] host_push_failed", error instanceof Error ? error.name : "unknown"));
  }
  await call;
}
