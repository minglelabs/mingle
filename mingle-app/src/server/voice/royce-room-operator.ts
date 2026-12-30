import { createHash } from 'node:crypto'
import type { OpenRoomPerson } from '@/lib/open-room'
import { prisma } from '@/lib/prisma'
import { resolveNationalityCountry } from '@/lib/nationality'
import { operatorSleepState } from '@/server/operator-auto-reply/sleep'

/**
 * Operator accounts sit in Royce's always-open room now and then (owner,
 * 2026-12-25). Two separate chances, drawn anew every shift, so never two women
 * or two men, and both together now and then (three people with Royce).
 *
 * They come and go like visitors (owner, 2026-12-30: "로테이션 더 자주 해줘.
 * 나가있는 경우 많이 만들어주고"): a shift is 20 minutes, a woman comes in half
 * of them and a man in an eighth, and whoever comes stays only 5 to 15 minutes
 * of it. Somebody is there about 30 % of the time, Royce is alone otherwise.
 *
 * They are only shown there, as listeners without a microphone: in no call,
 * saying and writing nothing, ringing nobody, with no seat on the stage.
 */
export const OPERATOR_SHIFT_MS = 20 * 60_000
export const OPERATOR_STAY_MIN_MS = 5 * 60_000
export const OPERATOR_STAY_MAX_MS = 15 * 60_000
const SEATS = [
  { gender: 'female', chance: 0.5, startsAt: 0 },
  // Half a shift later, so that two of them do not come and go in the same minute.
  { gender: 'male', chance: 0.125, startsAt: OPERATOR_SHIFT_MS / 2 },
] as const
const POOL_CACHE_MS = 5 * 60_000

export type OperatorInRoom = OpenRoomPerson & { languages: string[]; handle: string | null; /** When this stay began. */ sinceMs: number }
type Candidate = { userId: string; gender: string | null; locationCountry: string | null; personaCountry: string | null }
type PoolEntry = Omit<OperatorInRoom, 'sinceMs'> & Candidate

let pool: { value: PoolEntry[]; at: number } | null = null

export function resetOperatorsInRoomForTests() {
  pool = null
}

/** A number in [0, 1), the same on every server; a real hash, as the seeds of two shifts differ in one digit only. */
function chanceOf(seed: string): number {
  return createHash('sha256').update(seed).digest().readUInt32BE(0) / 0x100000000
}

/** Who is in the room now, and since when: at most one woman and one man, each awake where they live. */
export function operatorsOnShift<T extends Candidate>(entries: readonly T[], now: number): Array<T & { sinceMs: number }> {
  return SEATS.flatMap((seat) => {
    const shift = Math.floor((now - seat.startsAt) / OPERATOR_SHIFT_MS)
    if (chanceOf(`royce-room:${seat.gender}:${shift}`) >= seat.chance) return []
    const start = shift * OPERATOR_SHIFT_MS + seat.startsAt
    const stay = OPERATOR_STAY_MIN_MS + chanceOf(`royce-room:${seat.gender}:${shift}:stay`) * (OPERATOR_STAY_MAX_MS - OPERATOR_STAY_MIN_MS)
    const sinceMs = Math.round(start + chanceOf(`royce-room:${seat.gender}:${shift}:from`) * (OPERATOR_SHIFT_MS - stay))
    if (now < sinceMs || now >= sinceMs + stay) return []
    let picked: T | null = null
    let best = -1
    for (const entry of entries) {
      if (entry.gender !== seat.gender) continue
      // Up for the whole shift, so nobody goes to bed in the middle of it.
      if ([start, start + OPERATOR_SHIFT_MS].some((at) => operatorSleepState(entry, new Date(at)).phase === 'asleep')) continue
      // By id, not by place in the list: an account added or taken down changes nobody else's turn.
      const score = chanceOf(`royce-room:${seat.gender}:${shift}:${entry.userId}`)
      if (score > best) [picked, best] = [entry, score]
    }
    return picked ? [{ ...(picked as T), sinceMs }] : []
  })
}

export async function readOperatorsInRoyceRoom(now: number = Date.now()): Promise<OperatorInRoom[]> {
  if (!pool || now - pool.at >= POOL_CACHE_MS) {
    const value = await loadPool().catch((error) => {
      console.warn('[royce-room] operators_read_failed', error instanceof Error ? error.name : 'unknown')
      return pool?.value ?? []
    })
    pool = { value, at: now }
  }
  return operatorsOnShift(pool.value, now).map(({ userId, name, handle, image, country, languages, sinceMs }) => ({ userId, name, handle, image, country, languages, sinceMs }))
}

/** Published personas only, as in server/operator-presence.ts: never a staff account, one taken down or one without a photo. */
async function loadPool(): Promise<PoolEntry[]> {
  const rows = await prisma.user.findMany({
    where: {
      isOperator: true, isOfficial: false, isActive: true, isDeleted: false,
      moderationHiddenAt: null, moderationRestrictedAt: null,
      image: { not: null },
      operatorAccount: { personaCountry: { not: null } },
    },
    select: { id: true, name: true, handle: true, image: true, gender: true, nationalityCountry: true, primaryLanguages: true, locationCountry: true, operatorAccount: { select: { personaCountry: true, personaGender: true } } },
    take: 2000,
  })
  return rows.map((row) => ({
    userId: row.id,
    name: row.name ?? null,
    handle: row.handle ?? null,
    image: row.image ?? null,
    country: resolveNationalityCountry(row.nationalityCountry, row.primaryLanguages),
    languages: row.primaryLanguages.slice(0, 5),
    gender: row.operatorAccount?.personaGender ?? row.gender ?? null,
    locationCountry: row.locationCountry ?? null,
    personaCountry: row.operatorAccount?.personaCountry ?? null,
  }))
}
