import { prisma } from "@/lib/prisma";
import { STAGE_INVITE_MS, stageInviteResult } from "@/server/voice/voice-stage-invites";
import { VOICE_STAGE_DECLINED_EVENT_TYPE, VOICE_STAGE_MISSED_EVENT_TYPE } from "@/server/voice/voice-talk-presence";

/**
 * What came of an invitation to the stage, as a line in the room's chat for its
 * host alone (owner, 2026-12-30: "거절도 메시지로 띄워. 위에 패널에만 띄우지말고", "이거는
 * 주인장한테만 보여야돼"). A "no" is written at once; an invitation nobody answered
 * when its minute is over. In memory like the invitations themselves
 * (voice-stage-invites.ts): one lost in a restart leaves no line.
 */
type Invite = { conversationId: string; sessionKey: string; callId: string; userId: string };

const timers = new Map<string, ReturnType<typeof setTimeout>>();
const keyOf = (invite: Pick<Invite, "callId" | "userId">) => `${invite.callId}:${invite.userId}`;

function stopWatching(invite: Pick<Invite, "callId" | "userId">): void {
  const timer = timers.get(keyOf(invite));
  if (timer !== undefined) clearTimeout(timer);
  timers.delete(keyOf(invite));
}

async function write(invite: Invite, result: "declined" | "missed"): Promise<void> {
  await prisma.appEventLog.create({
    data: {
      eventType: result === "declined" ? VOICE_STAGE_DECLINED_EVENT_TYPE : VOICE_STAGE_MISSED_EVENT_TYPE,
      sessionKey: invite.sessionKey,
      metadata: { callId: invite.callId, userId: invite.userId },
    },
  });
  const { notifyConversationMessage } = await import("@/server/conversation-realtime");
  await notifyConversationMessage(invite.sessionKey, [], undefined, { timeoutMs: 3000 });
}

const failed = (error: unknown) => console.warn("[voice] stage_notice_failed", error instanceof Error ? error.name : "unknown");

export async function noteStageInviteDeclined(invite: Invite): Promise<void> {
  stopWatching(invite);
  await write(invite, "declined").catch(failed);
}

/** Looks once the minute is over whether the invitation was answered. Somebody who left the talk meanwhile has their own line. */
export function watchStageInvite(invite: Invite): void {
  stopWatching(invite);
  const timer = setTimeout(() => {
    timers.delete(keyOf(invite));
    void (async () => {
      if (stageInviteResult(invite.callId, invite.userId, Date.now()) !== "missed") return;
      const here = await prisma.appVoiceCallParticipant.count({
        where: { callId: invite.callId, userId: invite.userId, leftAt: null, role: "listener", call: { status: "live" } },
      });
      if (here > 0) await write(invite, "missed");
    })().catch(failed);
  }, STAGE_INVITE_MS + 500);
  timer.unref?.();
  timers.set(keyOf(invite), timer);
}

export function resetStageNoticesForTests(): void {
  for (const timer of timers.values()) clearTimeout(timer);
  timers.clear();
}
