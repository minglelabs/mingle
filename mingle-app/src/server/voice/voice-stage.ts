// The stage of an open room's call. The host and whoever starts the call
// speak; everyone else comes in as a listener (see joinVoiceCall's `stage`).
// A listener raises a hand and the host puts them on the stage, or the host
// invites a listener, who goes up when they say yes. Logic over the VoiceStore,
// like voice-calls.ts; invitations are in voice-stage-invites.ts.

import {
  VOICE_STAGE_RECONNECT_MS,
  participantRole,
  toCallView,
  voiceStageSeats,
  type VoiceCallView,
  type VoiceRole,
  type VoiceStore,
} from "@/server/voice/voice-calls";
import { declineStageInvite, endStageInvite, inviteToStage, isInvitedToStage } from "@/server/voice/voice-stage-invites";

export type VoiceStageAction =
  /** A listener asks for the stage. */
  | "raise"
  /** A listener takes the request back. */
  | "lower"
  /**
   * The host wants a listener on the stage. One who raised a hand goes up at
   * once; anyone else is asked first (owner, 2026-12-25).
   */
  | "invite"
  /** A listener says yes to the host's invitation, and goes up. */
  | "accept_invite"
  /** A listener says no to it. */
  | "decline_invite"
  /** The host takes a speaker off the stage. */
  | "remove"
  /**
   * A speaker steps off the stage. Also from outside the call: someone who
   * left it, or whose app was closed, gives up the seat that is kept for a
   * reconnect, so they come back listening.
   */
  | "step_down"
  /** A listener goes up on an open stage (its host is not in the call) themselves, while a seat is free. */
  | "step_up";

export const VOICE_STAGE_ACTIONS: readonly VoiceStageAction[] = ["raise", "lower", "invite", "accept_invite", "decline_invite", "remove", "step_down", "step_up"];

export function isVoiceStageAction(value: unknown): value is VoiceStageAction {
  return typeof value === "string" && (VOICE_STAGE_ACTIONS as readonly string[]).includes(value);
}

/**
 * Anyone may step up on the stage, without a raised hand, in a room whose host
 * is not in the call, where no one would see a hand (owner, 2026-12-12). With
 * the host in the call, a listener raises a hand and the host puts them up;
 * in Royce's room too (owner, 2026-12-28: "상대는 손들수있어야하고").
 */
export function isVoiceStageOpen(stage: { hostUserId: string }, activeUserIds: Iterable<string>): boolean {
  for (const userId of activeUserIds) if (userId === stage.hostUserId) return false;
  return true;
}

export type VoiceStageResult =
  | { ok: true; call: VoiceCallView; /** Whose right to talk changed, for the media server. */ changed: { userId: string; role: VoiceRole } | null; /** The host's `invite` asked this listener. */ invitedUserId?: string; /** This listener said no to an open invitation. */ declined?: true }
  | { ok: false; error: "no_call" | "not_in_call" | "forbidden" | "stage_full" | "invalid_target" | "not_invited" };

export async function changeVoiceStage(
  store: VoiceStore,
  input: {
    channelId: string;
    actorUserId: string;
    /** The room's host. */
    hostUserId: string;
    action: VoiceStageAction;
    /** For invite and remove. */
    targetUserId?: string | null;
    now?: Date;
  },
): Promise<VoiceStageResult> {
  const now = input.now ?? new Date();
  return store.withChannelLock(input.channelId, async (tx): Promise<VoiceStageResult> => {
    const call = await tx.findLiveCall(input.channelId);
    const active = call ? await tx.listActiveParticipants(call.id) : [];
    const actor = active.find((participant) => participant.userId === input.actorUserId);
    if (input.action === "step_down" && !actor) {
      // A seat is kept for whoever was on the stage and comes back (a
      // reconnect). Entering a room joins its call without a tap, so a seat
      // kept past a leave would open the microphone of someone who only
      // opened the room. The app gives it up when the call is left by choice
      // and before it joins by itself.
      await tx.giveUpKeptStageSeat({
        channelId: input.channelId,
        userId: input.actorUserId,
        liveCallId: call?.id ?? null,
        since: new Date(now.getTime() - VOICE_STAGE_RECONNECT_MS),
      });
      if (!call) return { ok: false, error: "no_call" };
      return { ok: true, call: toCallView(call, active), changed: null };
    }
    if (!call) return { ok: false, error: "no_call" };
    if (!actor) return { ok: false, error: "not_in_call" };
    const isHost = input.actorUserId === input.hostUserId;
    const done = async (changed: { userId: string; role: VoiceRole } | null): Promise<VoiceStageResult> => ({
      ok: true,
      call: toCallView(call, await tx.listActiveParticipants(call.id)),
      changed,
    });

    if (input.action === "raise" || input.action === "lower") {
      if (participantRole(actor) !== "listener") return done(null);
      await tx.updateParticipantStage({ callId: call.id, userId: actor.userId, handRaisedAt: input.action === "raise" ? now : null });
      return done(null);
    }

    if (input.action === "decline_invite") {
      const declined = declineStageInvite(call.id, actor.userId, now.getTime());
      return { ok: true, call: toCallView(call, active), changed: null, ...(declined ? { declined: true as const } : {}) };
    }

    if (input.action === "accept_invite") {
      if (participantRole(actor) !== "listener") return done(null);
      if (!isInvitedToStage(call.id, actor.userId, now.getTime())) return { ok: false, error: "not_invited" };
      const speakers = active.filter((participant) => participantRole(participant) === "speaker").length;
      if (speakers >= voiceStageSeats(call)) return { ok: false, error: "stage_full" };
      endStageInvite(call.id, actor.userId);
      await tx.updateParticipantStage({ callId: call.id, userId: actor.userId, role: "speaker", handRaisedAt: null });
      return done({ userId: actor.userId, role: "speaker" });
    }

    if (input.action === "step_up") {
      if (participantRole(actor) !== "listener") return done(null);
      const open = isVoiceStageOpen({ hostUserId: input.hostUserId }, active.map((participant) => participant.userId));
      if (!open && !isHost) return { ok: false, error: "forbidden" };
      const speakers = active.filter((participant) => participantRole(participant) === "speaker").length;
      if (speakers >= voiceStageSeats(call)) return { ok: false, error: "stage_full" };
      await tx.updateParticipantStage({ callId: call.id, userId: actor.userId, role: "speaker", handRaisedAt: null });
      return done({ userId: actor.userId, role: "speaker" });
    }

    if (input.action === "step_down") {
      if (participantRole(actor) !== "speaker") return done(null);
      await tx.updateParticipantStage({ callId: call.id, userId: actor.userId, role: "listener", handRaisedAt: null });
      return done({ userId: actor.userId, role: "listener" });
    }

    // invite / remove: the host only, on someone else in the call.
    if (!isHost) return { ok: false, error: "forbidden" };
    const target = active.find((participant) => participant.userId === input.targetUserId);
    if (!target || target.userId === input.actorUserId) return { ok: false, error: "invalid_target" };

    if (input.action === "invite") {
      if (participantRole(target) === "speaker") return done(null);
      const speakers = active.filter((participant) => participantRole(participant) === "speaker").length;
      if (speakers >= voiceStageSeats(call)) return { ok: false, error: "stage_full" };
      if (!target.handRaisedAt) {
        inviteToStage(call.id, target.userId, now.getTime());
        return { ok: true, call: toCallView(call, active), changed: null, invitedUserId: target.userId };
      }
      endStageInvite(call.id, target.userId);
      await tx.updateParticipantStage({ callId: call.id, userId: target.userId, role: "speaker", handRaisedAt: null });
      return done({ userId: target.userId, role: "speaker" });
    }

    if (participantRole(target) === "listener") return done(null);
    await tx.updateParticipantStage({ callId: call.id, userId: target.userId, role: "listener", handRaisedAt: null });
    return done({ userId: target.userId, role: "listener" });
  });
}
