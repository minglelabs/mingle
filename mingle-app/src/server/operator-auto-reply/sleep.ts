import { seededRandom } from '@/server/operator-avatars/taxonomy'

/**
 * Operator accounts sleep (owner, 2026-12-21: a Korean account answered at
 * 3 a.m. as readily as at noon, and never said good night). Each account goes
 * to bed between about 23:00 and 01:30 where it lives, a little differently
 * each night, and sleeps 6-8.5 hours.
 *
 * - Within the hour before bed it winds down, and in the last 20 minutes it
 *   says good night (`./generate.ts`).
 * - At night it answers less, not nothing (owner, 2026-12-30: "잘 시간에도 확률만
 *   낮아지지 답장은 해야 될 거 아니냐"; from 12-22 to 12-29, when it answered
 *   nothing, 1 of the 80 people who wrote between 1 and 6 a.m. heard back
 *   before 7). A message that comes due while it sleeps is answered there and
 *   then `NIGHT_ANSWER_SHARE` of the time. The others are answered some time
 *   after it wakes, as a morning reply, and about half of those never are.
 * - Follow-ups and openers wait until it is up.
 *
 * Where the account lives: the profile's country, else the persona's. An
 * account with neither never sleeps.
 */

const TIME_ZONES: Record<string, string> = {
  KR: 'Asia/Seoul', JP: 'Asia/Tokyo', TW: 'Asia/Taipei', CN: 'Asia/Shanghai', HK: 'Asia/Hong_Kong',
  PH: 'Asia/Manila', TH: 'Asia/Bangkok', VN: 'Asia/Ho_Chi_Minh', ID: 'Asia/Jakarta', MY: 'Asia/Kuala_Lumpur',
  SG: 'Asia/Singapore', IN: 'Asia/Kolkata', UZ: 'Asia/Tashkent', AE: 'Asia/Dubai', SA: 'Asia/Riyadh',
  TR: 'Europe/Istanbul', RU: 'Europe/Moscow', DE: 'Europe/Berlin', FR: 'Europe/Paris', ES: 'Europe/Madrid',
  IT: 'Europe/Rome', GB: 'Europe/London', NL: 'Europe/Amsterdam', PL: 'Europe/Warsaw', UA: 'Europe/Kyiv',
  US: 'America/New_York', CA: 'America/Toronto', MX: 'America/Mexico_City', BR: 'America/Sao_Paulo',
  AR: 'America/Argentina/Buenos_Aires', AU: 'Australia/Sydney', NZ: 'Pacific/Auckland',
}

const regionNames = new Intl.DisplayNames(['en'], { type: 'region' })
const CODE_BY_NAME = new Map<string, string>(
  Object.keys(TIME_ZONES).map((code) => [(regionNames.of(code) ?? code).toLowerCase(), code]),
)
CODE_BY_NAME.set('turkey', 'TR').set('türkiye', 'TR').set('korea', 'KR').set('usa', 'US').set('uk', 'GB')

/** The account's time zone: where its profile says it lives, else its persona's country; null when neither is known. */
export function operatorTimeZone(account: { locationCountry?: string | null; personaCountry?: string | null }): string | null {
  const location = account.locationCountry?.trim()
  if (location) {
    const code = location.length === 2 ? location.toUpperCase() : CODE_BY_NAME.get(location.toLowerCase())
    if (code && TIME_ZONES[code]) return TIME_ZONES[code]
  }
  const persona = account.personaCountry?.trim().toUpperCase()
  return persona ? TIME_ZONES[persona] ?? null : null
}

const DAY_MINUTES = 24 * 60
/** Bed between 23:00 and 01:00 for the account, then up to 25 minutes either way per night. */
const BED_FROM = 23 * 60
export const WIND_DOWN_MINUTES = 60
export const GOOD_NIGHT_MINUTES = 20

type LocalClock = { dateKey: string; minute: number; label: string }

function localClock(at: Date, timeZone: string): LocalClock {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(at).map((part) => [part.type, part.value]),
  )
  const hour = Number(parts.hour) % 24
  const minute = Number(parts.minute)
  return {
    dateKey: `${parts.year}-${parts.month}-${parts.day}`,
    minute: hour * 60 + minute,
    label: `${parts.weekday} ${String(hour).padStart(2, '0')}:${parts.minute}`,
  }
}

/** "Friday, 25 December 2026, 12:25 (midday)": the date too, so that a holiday is not taken for over or yet to come. */
export function describeLocalTime(at: Date, timeZone: string | null | undefined): string | null {
  if (!timeZone) return null
  try {
    const day = new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(at)
    const { minute, label } = localClock(at, timeZone)
    const hour = minute / 60
    const part = hour < 5 ? 'night' : hour < 11 ? 'morning' : hour < 14 ? 'midday' : hour < 18 ? 'afternoon' : hour < 22 ? 'evening' : 'night'
    return `${day}, ${label.split(' ')[1]} (${part})`
  } catch {
    return null
  }
}

function previousDateKey(dateKey: string): string {
  const [year, month, day] = dateKey.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day - 1)).toISOString().slice(0, 10)
}

/** The night that starts on `dateKey`: bed and wake, in minutes from that day's local midnight. */
export function nightFor(userId: string, dateKey: string): { bed: number; wake: number } {
  const own = seededRandom(`sleep:${userId}`)
  const tonight = seededRandom(`sleep:${userId}:${dateKey}`)
  const bed = BED_FROM + Math.round(own() * 120) + Math.round((tonight() - 0.5) * 50)
  const length = 400 + Math.round(own() * 80) + Math.round((tonight() - 0.5) * 40)
  return { bed, wake: bed + length }
}

export type SleepPhase = 'awake' | 'winding_down' | 'good_night' | 'asleep'

export type SleepState = {
  phase: SleepPhase
  /** The account's own day and time, e.g. "Mon 23:40"; null when it has no time zone. */
  localTime: string | null
  /** While asleep: when it wakes up. */
  wakeAt: Date | null
}

const AWAKE: SleepState = { phase: 'awake', localTime: null, wakeAt: null }

export function operatorSleepState(
  account: { userId: string; locationCountry?: string | null; personaCountry?: string | null },
  at: Date,
): SleepState {
  const timeZone = operatorTimeZone(account)
  if (!timeZone) return AWAKE
  const clock = localClock(at, timeZone)
  const last = nightFor(account.userId, previousDateKey(clock.dateKey))
  const tonight = nightFor(account.userId, clock.dateKey)
  // Both nights in minutes from today's local midnight.
  const nights = [{ bed: last.bed - DAY_MINUTES, wake: last.wake - DAY_MINUTES }, tonight]
  for (const night of nights) {
    if (clock.minute >= night.bed && clock.minute < night.wake) {
      return { phase: 'asleep', localTime: clock.label, wakeAt: new Date(at.getTime() + (night.wake - clock.minute) * 60_000) }
    }
  }
  const untilBed = Math.min(...nights.map((night) => night.bed - clock.minute).filter((minutes) => minutes > 0))
  const phase: SleepPhase = untilBed <= GOOD_NIGHT_MINUTES ? 'good_night' : untilBed <= WIND_DOWN_MINUTES ? 'winding_down' : 'awake'
  return { phase, localTime: clock.label, wakeAt: null }
}

/** The share of the messages that come due at night which the account is up for, of those it would answer by day... */
export const NIGHT_ANSWER_SHARE = 0.6
/** ...and when it is the person's first message in the room, or their first day here. */
export const NIGHT_ANSWER_SHARE_NEW = 0.85

/** Whether the account is up for this message although it is night there (fixed per message). */
export function upAtNightFor(messageId: string, share: number = NIGHT_ANSWER_SHARE): boolean {
  return seededRandom(`night-answer:${messageId}`)() < share
}

/** A message it was not up for waits until this long after waking. */
const AFTER_WAKE_MIN_MS = 5 * 60_000
const AFTER_WAKE_MAX_MS = 90 * 60_000
/** The share of those the account never gets back to. */
export const SLEPT_ON_SKIP = 0.5

/**
 * When a message that would come due at `dueAt` is really answered: then, or,
 * when the account sleeps through it, 5-90 minutes after it wakes.
 * `sleptOn` marks the morning case.
 */
export function sleepAdjustedDue(
  account: { userId: string; locationCountry?: string | null; personaCountry?: string | null },
  messageId: string,
  dueAt: Date,
  nightShare: number = NIGHT_ANSWER_SHARE,
): { dueAt: Date; sleptOn: boolean } {
  const state = operatorSleepState(account, dueAt)
  if (state.phase !== 'asleep' || !state.wakeAt || upAtNightFor(messageId, nightShare)) return { dueAt, sleptOn: false }
  const random = seededRandom(`sleep-wake:${messageId}`)
  return { dueAt: new Date(state.wakeAt.getTime() + AFTER_WAKE_MIN_MS + random() * (AFTER_WAKE_MAX_MS - AFTER_WAKE_MIN_MS)), sleptOn: true }
}

/** Whether a message the account slept on is one it never gets back to (fixed per message). */
export function sleptOnSkips(messageId: string): boolean {
  return seededRandom(`sleep-skip:${messageId}`)() < SLEPT_ON_SKIP
}
