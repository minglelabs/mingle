import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import type { VoiceTalkNotice } from '@/lib/voice-talk-notice'

/** Who came into and went out of a room's voice talks. Kept as room events, not as messages: no unread count, no push, no list preview. */
export const VOICE_CALL_JOINED_EVENT_TYPE = 'voice_call_joined'
export const VOICE_CALL_LEFT_EVENT_TYPE = 'voice_call_left'
const NOTICE_LIMIT = 200

export async function readVoiceTalkNotices(input: { sessionKey: string; since: Date | null; nameOf: (userId: string) => string | null }): Promise<VoiceTalkNotice[]> {
  const rows = await prisma.appEventLog.findMany({
    where: {
      sessionKey: input.sessionKey,
      eventType: { in: [VOICE_CALL_JOINED_EVENT_TYPE, VOICE_CALL_LEFT_EVENT_TYPE] },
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
    if (!userId || !callId) return []
    return [{
      id: row.id, callId, userId, name: input.nameOf(userId),
      kind: row.eventType === VOICE_CALL_JOINED_EVENT_TYPE ? 'joined' as const : 'left' as const,
      atMs: row.createdAt.getTime(),
    }]
  }).reverse()
}
