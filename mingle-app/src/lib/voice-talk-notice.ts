// The small line in a room when somebody comes into or leaves its voice talk
// (owner, 2026-12-24). Drawn like "<name> left": not a message. The two about an
// invitation to the stage reach the room's host alone (owner, 2026-12-30).

export type VoiceTalkNoticeKind = 'joined' | 'left' | 'stage_declined' | 'stage_missed'

export type VoiceTalkNotice = {
  id: string
  callId: string
  userId: string
  name: string | null
  image?: string | null
  /** 국적 for the flag on the photo. */
  country?: string | null
  kind: VoiceTalkNoticeKind
  atMs: number
  /** Left by choice, with the leave button: never a connection that dropped. */
  byChoice?: true
}

/** Out and in again within this long is a connection that dropped, not somebody who left. */
export const VOICE_TALK_RECONNECT_MS = 20_000

const KINDS: ReadonlySet<string> = new Set<VoiceTalkNoticeKind>(['joined', 'left', 'stage_declined', 'stage_missed'])

export function normalizeVoiceTalkNotices(value: unknown): VoiceTalkNotice[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((raw) => {
    const row = raw as Partial<VoiceTalkNotice> | null
    if (!row || typeof row.id !== 'string' || typeof row.callId !== 'string' || typeof row.userId !== 'string') return []
    if (!row.kind || !KINDS.has(row.kind) || typeof row.atMs !== 'number' || !(row.atMs > 0)) return []
    return [{
      id: row.id, callId: row.callId, userId: row.userId, name: typeof row.name === 'string' ? row.name : null,
      ...(typeof row.image === 'string' && row.image ? { image: row.image } : {}),
      ...(typeof row.country === 'string' && row.country ? { country: row.country } : {}),
      kind: row.kind, atMs: row.atMs,
      ...(row.byChoice === true ? { byChoice: true as const } : {}),
    }]
  })
}

/** A page of the room brings the notices of its own stretch: added to those known. The same array when nothing is new. */
export function mergeVoiceTalkNotices(current: VoiceTalkNotice[], incoming: VoiceTalkNotice[]): VoiceTalkNotice[] {
  const byId = new Map(current.map((notice) => [notice.id, notice]))
  let changed = false
  for (const notice of incoming) {
    const known = byId.get(notice.id)
    if (known && known.name === notice.name && known.image === notice.image && known.country === notice.country && known.byChoice === notice.byChoice) continue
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
 * also when the return started a new call (whoever drops alone ends the old
 * one). Somebody who left with the button and is back, invited again say, has
 * both lines (owner, 2026-12-30: "진짜 들어왔다는 메시지는 없었는데").
 */
export function visibleVoiceTalkNotices(notices: readonly VoiceTalkNotice[]): VoiceTalkNotice[] {
  const hidden = new Set<string>()
  const lastLeft = new Map<string, VoiceTalkNotice>()
  for (const notice of notices) {
    const key = notice.userId
    if (notice.kind === 'left') { lastLeft.set(key, notice); continue }
    if (notice.kind !== 'joined') continue
    const left = lastLeft.get(key)
    if (left && !left.byChoice && notice.atMs - left.atMs <= VOICE_TALK_RECONNECT_MS) { hidden.add(left.id); hidden.add(notice.id) }
    lastLeft.delete(key)
  }
  return notices.filter((notice) => !hidden.has(notice.id))
}
