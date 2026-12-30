/**
 * The host's invitations to the stage (owner, 2026-12-25: "방장이 위로 끌어올리는게
 * 강제로 되네. 그러면 안되고 모달을 띄워야함 헬로톡처럼"): a listener who did not ask
 * for the stage is asked, and goes up only when they say yes.
 *
 * In memory: an invitation lasts a minute, the app runs as one server, and one
 * lost in a restart is only sent again.
 */
export const STAGE_INVITE_MS = 60_000;
/** How long the host is told what came of an invitation (owner, 2026-12-28); the app reads the call every few seconds. */
export const STAGE_INVITE_RESULT_MS = 10_000;

/** They said no, or let the minute pass. */
export type StageInviteResult = "declined" | "missed";

const invitedAt = new Map<string, number>();
const declinedAt = new Map<string, number>();
const keyOf = (callId: string, userId: string) => `${callId}:${userId}`;

export function inviteToStage(callId: string, userId: string, now: number): void {
  for (const [key, at] of invitedAt) if (now - at >= STAGE_INVITE_MS + STAGE_INVITE_RESULT_MS) invitedAt.delete(key);
  for (const [key, at] of declinedAt) if (now - at >= STAGE_INVITE_RESULT_MS) declinedAt.delete(key);
  declinedAt.delete(keyOf(callId, userId));
  invitedAt.set(keyOf(callId, userId), now);
}

export function isInvitedToStage(callId: string, userId: string, now: number): boolean {
  const at = invitedAt.get(keyOf(callId, userId));
  return at !== undefined && now - at < STAGE_INVITE_MS;
}

export function resetStageInvitesForTests(): void {
  invitedAt.clear();
  declinedAt.clear();
}

/** The listener said no: the host is told. Not when there was nothing to answer any more. */
export function declineStageInvite(callId: string, userId: string, now: number): boolean {
  const asked = isInvitedToStage(callId, userId, now);
  if (asked) declinedAt.set(keyOf(callId, userId), now);
  endStageInvite(callId, userId);
  return asked;
}

/** For the host: an invitation that came to nothing a moment ago. */
export function stageInviteResult(callId: string, userId: string, now: number): StageInviteResult | null {
  const key = keyOf(callId, userId);
  const declined = declinedAt.get(key);
  if (declined !== undefined && now - declined < STAGE_INVITE_RESULT_MS) return "declined";
  const asked = invitedAt.get(key);
  const over = asked === undefined ? -1 : now - asked - STAGE_INVITE_MS;
  return over >= 0 && over < STAGE_INVITE_RESULT_MS ? "missed" : null;
}

/** Answered, or no longer of use. */
export function endStageInvite(callId: string, userId: string): void {
  invitedAt.delete(keyOf(callId, userId));
}
