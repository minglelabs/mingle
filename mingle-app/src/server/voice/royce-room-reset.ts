import { prisma } from '@/lib/prisma'
import { forgetRoyceRoomIds, readRoyceRoomIds, ROYCE_ROOM_CLEARED_AT_SETTING_KEY } from '@/server/voice/royce-room-id'

/**
 * Royce's always-open voice room starts empty every day (owner, 2027-01-03: "리셋
 * 안 하면 나중에 들어온 사람도 다 볼 수 있잖아. 누가 들락날락 했는지도"). At midnight
 * in Korea everything in it goes from the screens: what was said and written,
 * photos, and the lines of who came and went.
 *
 * Nothing is erased: messages are marked deleted, and the room's history is read
 * from `royce_voice_room_cleared_at` on (app-conversations.ts). The first run
 * ever clears the room at once. A missed midnight (a deploy, a server that was
 * down) is made up for by the next tick, still cutting at that midnight.
 */
export const ROYCE_ROOM_RESET_TICK_MS = 60_000
const FIRST_TICK_MS = 15_000
const KST_OFFSET_MS = 9 * 60 * 60_000
const DAY_MS = 24 * 60 * 60_000

/** The latest midnight in Korea at or before this moment. */
export function lastKstMidnight(now: number): number {
  return Math.floor((now + KST_OFFSET_MS) / DAY_MS) * DAY_MS - KST_OFFSET_MS
}

/** From when on the room is to be read, when it is due for a reset; else null. */
export function royceRoomResetDue(clearedAtMs: number | null, now: number): number | null {
  if (clearedAtMs === null) return now
  const midnight = lastKstMidnight(now)
  return clearedAtMs < midnight ? midnight : null
}

export async function resetRoyceRoomWhenDue(now: number = Date.now()): Promise<{ hidden: number; clearedAtMs: number } | null> {
  const { roomId, clearedAtMs } = await readRoyceRoomIds(now)
  if (!roomId) return null
  const cutoff = royceRoomResetDue(clearedAtMs, now)
  if (cutoff === null) return null
  const room = await prisma.appConversationChannel.findUnique({ where: { id: roomId }, select: { sessionKey: true } })
  if (!room?.sessionKey) return null
  // The messages first: if this fails, the next tick tries the whole reset again.
  const { count } = await prisma.appMessage.updateMany({
    where: { sessionKey: room.sessionKey, createdAt: { lt: new Date(cutoff) }, OR: [{ isDeleted: false }, { isDeleted: null }] },
    data: { isDeleted: true },
  })
  await prisma.adminSetting.upsert({
    where: { key: ROYCE_ROOM_CLEARED_AT_SETTING_KEY },
    create: { key: ROYCE_ROOM_CLEARED_AT_SETTING_KEY, value: cutoff },
    update: { value: cutoff },
  })
  forgetRoyceRoomIds()
  return { hidden: count, clearedAtMs: cutoff }
}

const STATE_KEY = Symbol.for('mingle.royceRoomReset.v1')

/** Starts the tick once per process. */
export function startRoyceRoomReset(): void {
  const holder = globalThis as typeof globalThis & { [STATE_KEY]?: { running: boolean } }
  if (holder[STATE_KEY]) return
  const state = { running: false }
  holder[STATE_KEY] = state
  const tick = async () => {
    if (state.running) return
    state.running = true
    try {
      const done = await resetRoyceRoomWhenDue()
      if (done) console.info('[royce-room] reset', done)
    } catch (error) {
      console.error('[royce-room] reset_failed', error instanceof Error ? error.name : 'unknown')
    } finally {
      state.running = false
    }
  }
  setTimeout(() => { void tick() }, FIRST_TICK_MS).unref?.()
  setInterval(() => { void tick() }, ROYCE_ROOM_RESET_TICK_MS).unref?.()
}
