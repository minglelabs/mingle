import { describe, expect, it } from 'vitest'
import { NIGHT_ANSWER_SHARE, NIGHT_ANSWER_SHARE_NEW, nightFor, operatorSleepState, operatorTimeZone, sleepAdjustedDue, sleptOnSkips, upAtNightFor } from './sleep'
import { autoReplyDueAt, autoReplyLeftUnanswered, autoReplyRescues, autoReplySkips, type AutoReplyCandidate } from './worker'
import { GOOD_NIGHT_INSTRUCTION, NIGHT_INSTRUCTION, SLEPT_ON_INSTRUCTION, WIND_DOWN_INSTRUCTION, sleepInstruction } from './generate'

// Owner, 2026-12-21: a Korean account answered at 3 a.m. like at noon and
// never said good night. Accounts sleep, say good night, and drop some chats.
// Owner, 2026-12-30: at night only the chance goes down, somebody does answer.

const seoul = (iso: string) => new Date(`${iso}+09:00`)
const account = (userId: string) => ({ userId, personaCountry: 'KR', locationCountry: 'South Korea' })

describe('operator sleep', () => {
  it('lives where the profile says, else in the persona country; unknown never sleeps', () => {
    expect(operatorTimeZone({ locationCountry: 'South Korea', personaCountry: 'JP' })).toBe('Asia/Seoul')
    expect(operatorTimeZone({ locationCountry: 'Türkiye' })).toBe('Europe/Istanbul')
    expect(operatorTimeZone({ locationCountry: null, personaCountry: 'JP' })).toBe('Asia/Tokyo')
    expect(operatorTimeZone({})).toBeNull()
    expect(operatorSleepState({ userId: 'x' }, seoul('2026-12-21T03:00:00')).phase).toBe('awake')
  })

  it('goes to bed between 22:35 and 01:25 and sleeps 6-8.5 hours, a little differently each night', () => {
    const beds = new Set<number>()
    for (let index = 0; index < 300; index += 1) {
      const night = nightFor(`op-${index}`, '2026-12-21')
      expect(night.bed).toBeGreaterThanOrEqual(22 * 60 + 35)
      expect(night.bed).toBeLessThanOrEqual(25 * 60 + 25)
      expect(night.wake - night.bed).toBeGreaterThanOrEqual(380)
      expect(night.wake - night.bed).toBeLessThanOrEqual(500)
      beds.add(night.bed)
    }
    expect(beds.size).toBeGreaterThan(50)
    expect(nightFor('op-1', '2026-12-21')).not.toEqual(nightFor('op-1', '2026-12-22'))
  })

  it('is asleep at 3 a.m. and awake at noon, and winds down then says good night before bed', () => {
    for (let index = 0; index < 50; index += 1) {
      const who = account(`op-${index}`)
      expect(operatorSleepState(who, seoul('2026-12-21T03:00:00')).phase).toBe('asleep')
      expect(operatorSleepState(who, seoul('2026-12-21T12:00:00')).phase).toBe('awake')
      const night = nightFor(who.userId, '2026-12-21')
      const at = (minutesBeforeBed: number) => new Date(seoul('2026-12-21T00:00:00').getTime() + (night.bed - minutesBeforeBed) * 60_000)
      expect(operatorSleepState(who, at(40)).phase).toBe('winding_down')
      expect(operatorSleepState(who, at(10)).phase).toBe('good_night')
      const asleep = operatorSleepState(who, at(-1))
      expect(asleep.phase).toBe('asleep')
      expect(asleep.wakeAt!.getTime() - at(0).getTime()).toBe((night.wake - night.bed) * 60_000)
    }
    expect(operatorSleepState(account('op-1'), seoul('2026-12-21T12:34:00')).localTime).toBe('Mon 12:34')
  })

  /** An id the account is, or is not, up for at night. */
  const idFor = (up: boolean, prefix: string, more: (id: string) => boolean = () => true) =>
    Array.from({ length: 500 }, (_, index) => `${prefix}${index}`).find((id) => upAtNightFor(id, NIGHT_ANSWER_SHARE_NEW) === up && upAtNightFor(id) === up && more(id))!
  const NIGHT = seoul('2026-12-21T03:00:00')
  const waiting = (over: Partial<AutoReplyCandidate>): AutoReplyCandidate => ({
    conversationId: 'c', sessionKey: 's', operatorUserId: 'op-7', messageId: 'm', createdAt: NIGHT, senderId: 'user_1',
    followers: 0, activeRooms: 0, unanswered: true, personaCountry: 'KR', locationCountry: 'South Korea', ...over,
  })

  it('answers part of what comes due at night there and then, more of it for someone new', () => {
    const who = account('op-7')
    expect(sleepAdjustedDue(who, idFor(true, 'm'), NIGHT)).toEqual({ dueAt: NIGHT, sleptOn: false })
    const share = (chance: number) => Array.from({ length: 2000 }, (_, index) => !sleepAdjustedDue(who, `m${index}`, NIGHT, chance).sleptOn).filter(Boolean).length / 2000
    expect(share(NIGHT_ANSWER_SHARE)).toBeCloseTo(NIGHT_ANSWER_SHARE, 1)
    expect(share(NIGHT_ANSWER_SHARE_NEW)).toBeCloseTo(NIGHT_ANSWER_SHARE_NEW, 1)
    // Less than by day, never nothing.
    expect(NIGHT_ANSWER_SHARE).toBeLessThan(1)
    expect(NIGHT_ANSWER_SHARE).toBeGreaterThan(0.3)
  })

  it('answers the rest 5-90 minutes after waking, and drops about half of them', () => {
    const who = account('op-7')
    const id = idFor(false, 'm')
    const { dueAt, sleptOn } = sleepAdjustedDue(who, id, NIGHT)
    const wakeAt = operatorSleepState(who, NIGHT).wakeAt!
    expect(sleptOn).toBe(true)
    expect(dueAt.getTime() - wakeAt.getTime()).toBeGreaterThanOrEqual(5 * 60_000)
    expect(dueAt.getTime() - wakeAt.getTime()).toBeLessThanOrEqual(90 * 60_000)
    expect(sleepAdjustedDue(who, id, seoul('2026-12-21T15:00:00')).sleptOn).toBe(false)
    const dropped = Array.from({ length: 1000 }, (_, index) => sleptOnSkips(`m${index}`)).filter(Boolean).length
    expect(dropped).toBeGreaterThan(400)
    expect(dropped).toBeLessThan(600)
  })

  it('answers a new member at 3 a.m. within minutes when it is up for them, else in the morning', () => {
    const now = autoReplyDueAt(waiting({ messageId: idFor(true, 'night-') }), 30)
    expect(now.sleptOn).toBe(false)
    expect(now.dueAt.getTime() - NIGHT.getTime()).toBeLessThanOrEqual(3 * 60_000)
    const asleep = waiting({ messageId: idFor(false, 'night-') })
    expect(autoReplyDueAt(asleep, 30).sleptOn).toBe(true)
    expect(autoReplyDueAt(asleep, 30).dueAt.getTime()).toBeGreaterThan(seoul('2026-12-21T06:00:00').getTime())
    // Without a place to live nothing changes.
    expect(autoReplyDueAt({ ...asleep, personaCountry: null, locationCountry: null }, 30).sleptOn).toBe(false)
  })

  it('has one account answer the same night when all of them sleep on or skip what someone wrote', () => {
    const later = (minutes: number) => new Date(NIGHT.getTime() + minutes * 60_000)
    const sleptOn = waiting({ messageId: idFor(false, 'a', (id) => !autoReplySkips({ messageId: id, followers: 0, activeRooms: 0 })) })
    const skipped = waiting({ messageId: idFor(true, 'b', (id) => autoReplySkips({ messageId: id, followers: 0, activeRooms: 0 })), operatorUserId: 'op-8', sessionKey: 's2', createdAt: later(1) })
    expect(autoReplyRescues([sleptOn, skipped], later(5), 30)).toEqual([sleptOn])
    // Not before the time of each has come.
    expect(autoReplyRescues([sleptOn, skipped], later(1.5), 30)).toEqual([])
    // One of them is about to answer: no need.
    const answers = waiting({ messageId: idFor(true, 'c', (id) => !autoReplySkips({ messageId: id, followers: 0, activeRooms: 0 })), operatorUserId: 'op-9', sessionKey: 's3' })
    expect(autoReplyRescues([sleptOn, answers], later(5), 30)).toEqual([])
    // Heard from someone since: no second one.
    expect(autoReplyRescues([sleptOn, skipped].map((room) => ({ ...room, lastOperatorReplyAt: later(4) })), later(5), 30)).toEqual([])
    // A single room: a member of under 14 days, after two hours.
    const newcomer = { ...sleptOn, senderJoinedAt: later(-5) }
    expect(autoReplyRescues([newcomer], later(5), 30)).toEqual([])
    expect(autoReplyRescues([newcomer], later(121), 30)).toEqual([newcomer])
    // Awake again, its morning reply is on the way: nothing to rescue yet.
    const wakeAt = operatorSleepState(account('op-7'), NIGHT).wakeAt!
    const kept = { ...newcomer, messageId: idFor(false, 'd', (id) => !autoReplySkips({ messageId: id, followers: 0, activeRooms: 0 }) && !sleptOnSkips(id)) }
    expect(autoReplyLeftUnanswered(kept, 30)).toBe(false)
    expect(autoReplyRescues([kept], new Date(wakeAt.getTime() + 60_000), 30)).toEqual([])
  })

  it('tells the model to wind down, say good night, answer at night, or answer as a morning reply', () => {
    expect(sleepInstruction('awake', false)).toBeNull()
    expect(sleepInstruction('winding_down', false)).toBe(WIND_DOWN_INSTRUCTION)
    expect(sleepInstruction('good_night', false)).toBe(GOOD_NIGHT_INSTRUCTION)
    expect(sleepInstruction('asleep', false)).toBe(NIGHT_INSTRUCTION)
    expect(sleepInstruction('awake', true)).toBe(SLEPT_ON_INSTRUCTION)
  })
})
