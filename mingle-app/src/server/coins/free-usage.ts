import { Prisma } from '@prisma/client/index'
import { prisma } from '@/lib/prisma'
import { MICRO_PER_COIN, microToDisplayCoins } from '@/lib/coin-units'

/**
 * Translation, interpreting, reading aloud and photo translation are free
 * (owner, 2026-12-30: "그냥 공짜로 하고 많이 쓰시면 넣어드립니다"). Members left
 * calling it expensive with nothing spent, while everyone's use together costs
 * about $6.5 a month. Each use is still written down with its cost; it takes
 * nothing from the wallet until a person has used `max` Hash worth in 24 hours
 * (the most anyone ever used is 565). Past `daily` they are told that more was
 * put in for them; only past `max` does the wallet pay, as it did before.
 *
 * Hash itself stays for what is paid: a man's first message to a woman, seeing
 * a profile visitor, gifts.
 *
 * COIN_FREE_USAGE_COINS (default 1,000; 0 or "off" makes use paid again) and
 * COIN_FREE_USAGE_MAX_COINS (default 3,000) set the two numbers.
 */
export type FreeUsageLimits = { dailyMicro: bigint; maxMicro: bigint }

export const FREE_USAGE_WINDOW_MS = 24 * 60 * 60 * 1000
const DEFAULT_DAILY_COINS = 1_000
const DEFAULT_MAX_COINS = 3_000

function readCoins(raw: string | undefined, fallback: number): number {
  const value = (raw ?? '').trim().toLowerCase()
  if (!value) return fallback
  if (['0', 'off', 'false', 'no'].includes(value)) return 0
  const coins = Number.parseInt(value, 10)
  return Number.isFinite(coins) && coins >= 0 ? coins : fallback
}

/** Null when use is paid from the wallet from the first Hash on. */
export function resolveFreeUsageLimits(env: Readonly<Record<string, string | undefined>> = process.env): FreeUsageLimits | null {
  const daily = readCoins(env.COIN_FREE_USAGE_COINS, DEFAULT_DAILY_COINS)
  if (daily === 0) return null
  const max = Math.max(daily, readCoins(env.COIN_FREE_USAGE_MAX_COINS, DEFAULT_MAX_COINS))
  return { dailyMicro: BigInt(daily) * MICRO_PER_COIN, maxMicro: BigInt(max) * MICRO_PER_COIN }
}

/** What this person used in the last 24 hours, at today's prices, whether or not it was charged. */
export async function readRecentUsageMicro(userId: string, now: Date): Promise<bigint> {
  const since = new Date(now.getTime() - FREE_USAGE_WINDOW_MS).toISOString().replace('T', ' ').replace('Z', '')
  // micro-coins = micro-USD x 1,000 x margin / 10,000 (see quoteCoinUsage). Served by the (user_id, created_at) index.
  const rows = await prisma.$queryRaw<Array<{ used: bigint | null }>>(Prisma.sql`
    SELECT (COALESCE(SUM(cost_usd_micro * margin_bps), 0) / 10)::bigint AS used
    FROM app.app_coin_usage_charges
    WHERE user_id = ${userId} AND created_at > ${since}::timestamp`)
  return BigInt(rows[0]?.used ?? 0n)
}

/** True while use costs this person nothing. */
export async function isUsageFreeFor(userId: string, now = new Date()): Promise<boolean> {
  const limits = resolveFreeUsageLimits()
  return limits !== null && (await readRecentUsageMicro(userId, now)) < limits.maxMicro
}

/** What the app is told about it. */
export type FreeUsageState = {
  usedCoins: number
  /** More than the usual day's worth: it was topped up, and the app says so once. */
  extended: boolean
  /** Used up: the wallet pays until older use falls out of the 24 hours. */
  over: boolean
}

export function describeFreeUsage(usedMicro: bigint, limits: FreeUsageLimits): FreeUsageState {
  const over = usedMicro >= limits.maxMicro
  return { usedCoins: microToDisplayCoins(usedMicro), extended: !over && usedMicro >= limits.dailyMicro, over }
}

export async function readFreeUsage(userId: string, now = new Date()): Promise<FreeUsageState | null> {
  const limits = resolveFreeUsageLimits()
  return limits ? describeFreeUsage(await readRecentUsageMicro(userId, now), limits) : null
}
