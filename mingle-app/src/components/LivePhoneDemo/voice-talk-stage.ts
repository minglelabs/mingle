// The stage of an open room's voice talk, as the panel reads it from the
// server's call (see server/voice/voice-stage.ts): who speaks, who listens,
// who raised a hand, and what this viewer may do. A chat room's call has no
// stage: everyone in it speaks.

export type VoiceStageRole = 'speaker' | 'listener'

type StageCall = {
  participants: ReadonlyArray<{ userId: string; name: string | null; image: string | null; country?: string | null; role?: string; handRaised?: boolean; invited?: boolean; inviteResult?: string; away?: boolean }>
  stage?: { hostUserId: string; open?: boolean; hostRing?: string } | null
} | null

export type VoiceStageInviteResult = 'declined' | 'missed'

export type VoiceStageListener = { userId: string; name: string | null; image: string | null; country?: string | null; handRaised: boolean; /** Asked up by the host, no answer yet. */ invited: boolean; /** For the host: the invitation came to nothing a moment ago. */ inviteResult?: VoiceStageInviteResult; /** Shown listening but not connected (Royce's room): nobody to invite. */ away?: boolean }

export type VoiceStageView = {
  /** The room's call has a stage. */
  enabled: boolean
  /** Anyone steps up to take the mic: the host is not in the call, so nobody would see a hand. */
  open: boolean
  isHost: boolean
  /** This viewer's role in the call, or null when they are not in it. */
  myRole: VoiceStageRole | null
  /** Did this viewer raise a hand. */
  myHandRaised: boolean
  /** The host asked this listener up on the stage: yes or no? */
  myInvited: boolean
  /** The people who only listen, raised hands first. */
  listeners: VoiceStageListener[]
  listenerIds: ReadonlySet<string>
  /** The people the server's call has on the stage. */
  speakerIds: ReadonlySet<string>
  /** The always-open room's host is not in yet: being called, or did not come. */
  hostRing: 'calling' | 'missed' | null
}

const NONE: VoiceStageView = { enabled: false, open: false, isHost: false, myRole: null, myHandRaised: false, myInvited: false, listeners: [], listenerIds: new Set(), speakerIds: new Set(), hostRing: null }

export function resolveVoiceStage(call: StageCall, viewerUserId: string | null | undefined): VoiceStageView {
  if (!call?.stage) return NONE
  const listeners = call.participants
    .filter((participant) => participant.role === 'listener')
    .map((participant) => ({ userId: participant.userId, name: participant.name, image: participant.image, country: participant.country ?? null, handRaised: participant.handRaised === true, invited: participant.invited === true, ...(participant.inviteResult === 'declined' || participant.inviteResult === 'missed' ? { inviteResult: participant.inviteResult as VoiceStageInviteResult } : {}), ...(participant.away ? { away: true } : {}) }))
    .sort((left, right) => Number(right.handRaised) - Number(left.handRaised))
  const me = viewerUserId ? call.participants.find((participant) => participant.userId === viewerUserId) : undefined
  return {
    enabled: true,
    open: call.stage.open === true,
    isHost: !!viewerUserId && call.stage.hostUserId === viewerUserId,
    myRole: me ? (me.role === 'listener' ? 'listener' : 'speaker') : null,
    myHandRaised: me?.role === 'listener' && me.handRaised === true,
    myInvited: me?.role === 'listener' && me.invited === true,
    listeners,
    listenerIds: new Set(listeners.map((listener) => listener.userId)),
    speakerIds: new Set(call.participants.filter((participant) => participant.role !== 'listener').map((participant) => participant.userId)),
    hostRing: call.stage.hostRing === 'calling' || call.stage.hostRing === 'missed' ? call.stage.hostRing : null,
  }
}

/**
 * The people of a call with a stage, split into the seats and the audience.
 * Somebody the media server has and the server's call does not name yet (it is
 * read every few seconds) has just come in: a listener, as everybody is who
 * comes in. Taken for a speaker, they stood on the stage for a moment (owner,
 * 2026-12-30: "나간사람 다시 들어오니까 스테이지에 바로 올라와 있던데").
 */
export function splitStageSeats<T extends { userId: string; name: string; image: string | null; country?: string | null; isLocal: boolean }>(
  stage: VoiceStageView,
  seats: readonly T[],
  hostUserId: string | null,
): { onStage: T[]; listeners: VoiceStageListener[] } {
  if (!stage.enabled) return { onStage: [...seats], listeners: [] }
  const onStage = seats.filter((seat) => stage.speakerIds.has(seat.userId) || seat.userId === hostUserId)
  const arrivals = seats
    .filter((seat) => !onStage.includes(seat) && !stage.listenerIds.has(seat.userId))
    .map((seat): VoiceStageListener => ({ userId: seat.userId, name: seat.name || null, image: seat.image, country: seat.country ?? null, handRaised: false, invited: false, away: true }))
  return { onStage, listeners: [...stage.listeners, ...arrivals] }
}

/**
 * What changed for this viewer between two reads of the call: put on the
 * stage (the app reconnects to get the right to send its voice) or taken off
 * it (its mic goes off). Joining and leaving the call are neither.
 */
export function voiceStageTransition(previous: VoiceStageRole | null, next: VoiceStageRole | null): 'promoted' | 'demoted' | null {
  if (previous === 'listener' && next === 'speaker') return 'promoted'
  if (previous === 'speaker' && next === 'listener') return 'demoted'
  return null
}

/**
 * Someone stepped onto the stage since the last read of the same room: a
 * folded stage opens again (owner, 2026-12-12). Folded, a new speaker was
 * only a 24px face in the status row. The first read of a room (previous
 * null) is nobody's arrival, and someone leaving the stage opens nothing.
 */
export function someoneSteppedUp(previous: ReadonlySet<string> | null, current: readonly string[]): boolean {
  if (!previous) return false
  return current.some((userId) => !previous.has(userId))
}
