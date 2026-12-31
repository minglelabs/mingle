import { prisma } from '@/lib/prisma'

/** A voice talk the same person starts again this soon does not notify the room again. */
export const VOICE_CALL_PUSH_REPEAT_MS = 5 * 60_000

/**
 * Whether this person already started a voice talk in this room a moment ago:
 * leaving and pressing again is a new call each time, and each was a push of
 * its own (owner, 2027-01-01: three within 70 seconds). Royce's room has had
 * the same rule since 2026-12-31.
 */
export async function startedVoiceCallJustBefore(args: { channelId: string; starterUserId: string; callId: string; now?: Date }): Promise<boolean> {
  const since = new Date((args.now ?? new Date()).getTime() - VOICE_CALL_PUSH_REPEAT_MS)
  const earlier = await prisma.appVoiceCall.findFirst({
    where: { channelId: args.channelId, startedByUserId: args.starterUserId, id: { not: args.callId }, startedAt: { gte: since } },
    select: { id: true },
  })
  return Boolean(earlier)
}
