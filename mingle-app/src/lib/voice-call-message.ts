// The room message a voice talk leaves when it starts: "<name> started a
// voice talk", with a Join button. It is an ordinary room message (so the room
// list, unread counts and history carry it) whose metadata names the call.

export type VoiceCallMessage = {
  /** The call this message announces. The button joins it while it is live. */
  callId: string
  /** The message the call leaves when it is over (owner, 2026-12-24). */
  ended?: true
  durationSec?: number
  /** Sent from the call by somebody in it: "come into the voice talk", with the same Join button. */
  invite?: true
}

/** The invitation's source text. */
export const VOICE_CALL_INVITE_MESSAGE_TEXT = '📞 Join the voice talk!'

/** A second press within this long is the same invitation. */
export const VOICE_CALL_INVITE_INTERVAL_MS = 10_000

export function buildVoiceCallInviteMessageClientId(callId: string, userId: string, now: number): string {
  return `voice-call-invite-${callId}-${userId}-${Math.floor(now / VOICE_CALL_INVITE_INTERVAL_MS)}`
}

/** The ended call's message, stored as its source text. */
export const VOICE_CALL_ENDED_MESSAGE_TEXT = '📞 Voice talk ended'

const VOICE_CALL_ENDED_MESSAGE_ID_PREFIX = 'voice-call-ended-'

export function buildVoiceCallEndedMessageClientId(callId: string): string {
  return `${VOICE_CALL_ENDED_MESSAGE_ID_PREFIX}${callId}`
}

/** Stored as the message's source text; shown where only text fits (room list preview). */
export const VOICE_CALL_MESSAGE_TEXT = '📞 Voice talk'

/** One announcement per call: a retried start writes the same message. */
export function buildVoiceCallMessageClientId(callId: string): string {
  return `voice-call-${callId}`
}

export function normalizeVoiceCallMessage(value: unknown): VoiceCallMessage | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const { callId, ended, durationSec, invite } = value as { callId?: unknown; ended?: unknown; durationSec?: unknown; invite?: unknown }
  if (typeof callId !== 'string' || !callId.trim()) return null
  return {
    callId: callId.trim(),
    ...(ended === true ? { ended: true as const } : {}),
    ...(ended === true && typeof durationSec === 'number' && durationSec >= 0 ? { durationSec } : {}),
    ...(invite === true && ended !== true ? { invite: true as const } : {}),
  }
}

/**
 * The call message a room message is. Its id says too that the call is over:
 * a page from before that message existed kept a copy on the phone without the
 * mark, which read "<name> started a voice talk".
 */
export function voiceCallMessageOf(message: { id: string; voiceCall?: unknown }): VoiceCallMessage | null {
  const voiceCall = normalizeVoiceCallMessage(message.voiceCall)
  return voiceCall && message.id.startsWith(VOICE_CALL_ENDED_MESSAGE_ID_PREFIX) ? { ...voiceCall, ended: true } : voiceCall
}

/** When an open room looks for a call message that has not arrived, after the call changed. */
export const VOICE_CALL_MESSAGE_CHECKS_MS = [1_000, 3_000, 8_000]

/** A call older than this began before the room was opened; its message came with the room's history. */
const VOICE_CALL_MESSAGE_FRESH_MS = 120_000

/**
 * The message an open room should have by now: the start of the call that just
 * began, or the end of the one that was live a moment ago. The push that
 * brings it can be lost (the phone still on the old server during a deploy).
 */
export function awaitedVoiceCallMessageId(input: {
  previousCallId: string | null
  call: { id: string; startedAtMs: number | null } | null
  now: number
}): string | null {
  const { call, previousCallId } = input
  if (!call) return previousCallId ? buildVoiceCallEndedMessageClientId(previousCallId) : null
  if (call.id === previousCallId || call.startedAtMs === null) return null
  return Math.abs(input.now - call.startedAtMs) < VOICE_CALL_MESSAGE_FRESH_MS ? buildVoiceCallMessageClientId(call.id) : null
}

/** What the Join button of an announcement does, given the room's call right now. */
export type VoiceCallMessageState = 'joinable' | 'joined' | 'ended'

export function resolveVoiceCallMessageState(input: {
  message: VoiceCallMessage
  /** The room's live call, or null when none is live. */
  liveCallId: string | null
  /** This phone is in the live call. */
  joined: boolean
}): VoiceCallMessageState {
  if (input.message.ended || !input.liveCallId || input.liveCallId !== input.message.callId) return 'ended'
  return input.joined ? 'joined' : 'joinable'
}

/** How far a phone's clock and the server's may disagree about when the join's announcement was written. */
export const VOICE_CALL_JOIN_ANNOUNCEMENT_SLACK_MS = 30_000

/**
 * The call this phone is joining, before the room's status reports it as live
 * (the status follows the join by a few seconds, longer on a slow phone): the
 * announcement the join itself just left in the room. Without it that card
 * read "Voice talk ended" while the panel still said "Connecting...".
 * `announcements` are the room's call messages, oldest first.
 */
export function resolveJoiningVoiceCallId(input: {
  /** This phone is joining or in a call. */
  joined: boolean
  /** The room's live call as the status reports it. */
  liveCallId: string | null
  /** When this phone began joining (its own clock). */
  joinStartedAtMs: number | null
  announcements: ReadonlyArray<{ callId: string; createdAtMs: number | null }>
}): string | null {
  if (!input.joined || input.liveCallId || input.joinStartedAtMs === null) return null
  const latest = input.announcements[input.announcements.length - 1]
  if (!latest || latest.createdAtMs === null) return null
  return latest.createdAtMs >= input.joinStartedAtMs - VOICE_CALL_JOIN_ANNOUNCEMENT_SLACK_MS ? latest.callId : null
}
