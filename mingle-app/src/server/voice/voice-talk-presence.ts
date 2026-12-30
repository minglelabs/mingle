import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import type { VoiceTalkNotice, VoiceTalkNoticeKind } from '@/lib/voice-talk-notice'

/** Who came into and went out of a room's voice talks. Kept as room events, not as messages: no unread count, no push, no list preview. */
export const VOICE_CALL_JOINED_EVENT_TYPE = 'voice_call_joined'
export const VOICE_CALL_LEFT_EVENT_TYPE = 'voice_call_left'
/** An invitation to the stage that was turned down, or not answered (voice-stage-notices.ts). */
export const VOICE_STAGE_DECLINED_EVENT_TYPE = 'voice_stage_declined'
export const VOICE_STAGE_MISSED_EVENT_TYPE = 'voice_stage_missed'
const KIND_BY_EVENT: Record<string, VoiceTalkNoticeKind> = {
  [VOICE_CALL_JOINED_EVENT_TYPE]: 'joined',
  [VOICE_CALL_LEFT_EVENT_TYPE]: 'left',
  [VOICE_STAGE_DECLINED_EVENT_TYPE]: 'stage_declined',
  [VOICE_STAGE_MISSED_EVENT_TYPE]: 'stage_missed',
}
const NOTICE_LIMIT = 200

/**
 * This person left with the button. The media server may have said so first,
 * as a connection that ended, so the line just written is marked: somebody who
 * is back a moment later is not taken for a reconnect.
 */
export async function markVoiceTalkLeftByChoice(sessionKey: string, userId: string, now: Date = new Date()): Promise<void> {
  const row = await prisma.appEventLog.findFirst({
    where: {
      sessionKey,
      eventType: VOICE_CALL_LEFT_EVENT_TYPE,
      createdAt: { gte: new Date(now.getTime() - 30_000) },
      metadata: { path: ['userId'], equals: userId },
    },
    orderBy: { createdAt: 'desc' },
    select: { id: true, metadata: true },
  })
  if (!row) return
  await prisma.appEventLog.update({ where: { id: row.id }, data: { metadata: { ...(row.metadata as Prisma.JsonObject), byChoice: true } } })
}

export async function readVoiceTalkNotices(input: { sessionKey: string; since: Date | null; /** The room's host: reads what came of the invitations to the stage too. */ forHost: boolean; personOf: (userId: string) => { name: string | null; image?: string | null; country?: string | null } }): Promise<VoiceTalkNotice[]> {
  const rows = await prisma.appEventLog.findMany({
    where: {
      sessionKey: input.sessionKey,
      eventType: { in: [VOICE_CALL_JOINED_EVENT_TYPE, VOICE_CALL_LEFT_EVENT_TYPE, ...(input.forHost ? [VOICE_STAGE_DECLINED_EVENT_TYPE, VOICE_STAGE_MISSED_EVENT_TYPE] : [])] },
      ...(input.since ? { createdAt: { gte: input.since } } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: NOTICE_LIMIT,
    select: { id: true, eventType: true, metadata: true, createdAt: true },
  })
  return rows.flatMap((row) => {
    const metadata = row.metadata as Prisma.JsonObject | null
    const userId = typeof metadata?.userId === 'string' ? metadata.userId : ''
    const callId = typeof metadata?.callId === 'string' ? metadata.callId : ''
    const kind = KIND_BY_EVENT[row.eventType]
    if (!userId || !callId || !kind) return []
    const person = input.personOf(userId)
    return [{
      id: row.id, callId, userId, name: person.name,
      ...(person.image ? { image: person.image } : {}),
      ...(person.country ? { country: person.country } : {}),
      kind,
      atMs: row.createdAt.getTime(),
      ...(metadata?.byChoice === true ? { byChoice: true as const } : {}),
    }]
  }).reverse()
}
