// The small line in a room when somebody comes into or leaves its voice talk
// (owner, 2026-12-24). Drawn like "<name> left": not a message.

export type VoiceTalkNotice = {
  id: string
  callId: string
  userId: string
  name: string | null
  kind: 'joined' | 'left'
  atMs: number
}

/** Out and in again within this long is a connection that dropped, not somebody who left. */
export const VOICE_TALK_RECONNECT_MS = 20_000

export function normalizeVoiceTalkNotices(value: unknown): VoiceTalkNotice[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((raw) => {
    const row = raw as Partial<VoiceTalkNotice> | null
    if (!row || typeof row.id !== 'string' || typeof row.callId !== 'string' || typeof row.userId !== 'string') return []
    if ((row.kind !== 'joined' && row.kind !== 'left') || typeof row.atMs !== 'number' || !(row.atMs > 0)) return []
    return [{ id: row.id, callId: row.callId, userId: row.userId, name: typeof row.name === 'string' ? row.name : null, kind: row.kind, atMs: row.atMs }]
  })
}

/** A page of the room brings the notices of its own stretch: added to those known. The same array when nothing is new. */
export function mergeVoiceTalkNotices(current: VoiceTalkNotice[], incoming: VoiceTalkNotice[]): VoiceTalkNotice[] {
  const byId = new Map(current.map((notice) => [notice.id, notice]))
  let changed = false
  for (const notice of incoming) {
    const known = byId.get(notice.id)
    if (known && known.name === notice.name) continue
    byId.set(notice.id, notice)
    changed = true
  }
  return changed ? [...byId.values()].sort((a, b) => a.atMs - b.atMs) : current
}

/**
 * What a visitor of a voice room reads: from their own coming in on, as in a
 * live room (people come and go there all day). Its host reads all of it.
 */
export function voiceTalkNoticesSinceJoining(notices: VoiceTalkNotice[], viewerUserId: string): VoiceTalkNotice[] {
  const joinedAt = notices.findLastIndex((notice) => notice.userId === viewerUserId && notice.kind === 'joined')
  return joinedAt < 0 ? [] : notices.slice(joinedAt)
}

/**
 * The lines to draw: a drop and its return a moment later are both left out,
 * also when the return started a new call (whoever drops alone ends the old one).
 */
export function visibleVoiceTalkNotices(notices: readonly VoiceTalkNotice[]): VoiceTalkNotice[] {
  const hidden = new Set<string>()
  const lastLeft = new Map<string, VoiceTalkNotice>()
  for (const notice of notices) {
    const key = notice.userId
    if (notice.kind === 'left') { lastLeft.set(key, notice); continue }
    const left = lastLeft.get(key)
    if (left && notice.atMs - left.atMs <= VOICE_TALK_RECONNECT_MS) { hidden.add(left.id); hidden.add(notice.id) }
    lastLeft.delete(key)
  }
  return notices.filter((notice) => !hidden.has(notice.id))
}
