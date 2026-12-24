import { buildClientApiPath } from '@/lib/api-contract'

/**
 * Out of a voice room's talk is out of the room (owner, 2026-12-25; the server's
 * side is server/voice/voice-room-leave.ts). A chat room only leaves its call.
 */
export const VOICE_ROOM_LEFT_EVENT = 'mingle:voice-room-left'

const leaving = new Map<string, number>()

/** Leaves the talk and the room now. Lists reload once the server has it. */
export async function leaveVoiceRoom(conversationId: string): Promise<void> {
  keepVoiceRoom(conversationId)
  try {
    await fetch(buildClientApiPath(`/conversations/${encodeURIComponent(conversationId)}/voice/leave`), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ leaveRoom: true }),
      keepalive: true,
    })
  } catch {
    // The server takes this phone out of the room a little later by itself.
  }
  window.dispatchEvent(new CustomEvent(VOICE_ROOM_LEFT_EVENT, { detail: { conversationId } }))
}

/** Leaves the room once "undo" is over. The talk is left already. */
export function leaveVoiceRoomAfter(conversationId: string, ms: number): void {
  keepVoiceRoom(conversationId)
  leaving.set(conversationId, window.setTimeout(() => {
    leaving.delete(conversationId)
    void leaveVoiceRoom(conversationId)
  }, ms))
}

/** Back in the room before that. */
export function keepVoiceRoom(conversationId: string): void {
  const timer = leaving.get(conversationId)
  if (timer === undefined) return
  window.clearTimeout(timer)
  leaving.delete(conversationId)
}
