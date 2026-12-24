/**
 * The host's invitations to the stage (owner, 2026-12-25: "방장이 위로 끌어올리는게
 * 강제로 되네. 그러면 안되고 모달을 띄워야함 헬로톡처럼"): a listener who did not ask
 * for the stage is asked, and goes up only when they say yes.
 *
 * In memory: an invitation lasts a minute, the app runs as one server, and one
 * lost in a restart is only sent again.
 */
export const STAGE_INVITE_MS = 60_000;

const invitedAt = new Map<string, number>();
const keyOf = (callId: string, userId: string) => `${callId}:${userId}`;

export function inviteToStage(callId: string, userId: string, now: number): void {
  for (const [key, at] of invitedAt) if (now - at >= STAGE_INVITE_MS) invitedAt.delete(key);
  invitedAt.set(keyOf(callId, userId), now);
}

export function isInvitedToStage(callId: string, userId: string, now: number): boolean {
  const at = invitedAt.get(keyOf(callId, userId));
  return at !== undefined && now - at < STAGE_INVITE_MS;
}

export function resetStageInvitesForTests(): void {
  invitedAt.clear();
}

/** Answered. */
export function endStageInvite(callId: string, userId: string): void {
  invitedAt.delete(keyOf(callId, userId));
}
