import { describe, expect, it } from 'vitest'
import { nightFor, operatorSleepState, operatorTimeZone, sleepAdjustedDue, sleptOnSkips } from './sleep'
import { autoReplyDueAt, autoReplyLeftUnanswered, type AutoReplyCandidate } from './worker'
import { GOOD_NIGHT_INSTRUCTION, SLEPT_ON_INSTRUCTION, WIND_DOWN_INSTRUCTION, sleepInstruction } from './generate'

// Owner, 2026-12-21: a Korean account answered at 3 a.m. like at noon and
// never said good night. Accounts sleep, say good night, and drop some chats.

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

  it('answers a message that comes due at night 5-90 minutes after waking, and drops about half of them', () => {
    const who = account('op-7')
    const { dueAt, sleptOn } = sleepAdjustedDue(who, 'm1', seoul('2026-12-21T03:00:00'))
    const wakeAt = operatorSleepState(who, seoul('2026-12-21T03:00:00')).wakeAt!
    expect(sleptOn).toBe(true)
    expect(dueAt.getTime() - wakeAt.getTime()).toBeGreaterThanOrEqual(5 * 60_000)
    expect(dueAt.getTime() - wakeAt.getTime()).toBeLessThanOrEqual(90 * 60_000)
    expect(sleepAdjustedDue(who, 'm1', seoul('2026-12-21T15:00:00')).sleptOn).toBe(false)
    const dropped = Array.from({ length: 1000 }, (_, index) => sleptOnSkips(`m${index}`)).filter(Boolean).length
    expect(dropped).toBeGreaterThan(400)
    expect(dropped).toBeLessThan(600)
  })

  it('pushes a new member\'s 3 a.m. message to the morning, where the fast path would answer at once', () => {
    const candidate: AutoReplyCandidate = {
      conversationId: 'c', sessionKey: 's', operatorUserId: 'op-7', messageId: 'night-1', createdAt: seoul('2026-12-21T03:00:00'),
      followers: 0, activeRooms: 0, unanswered: true, personaCountry: 'KR', locationCountry: 'South Korea',
    }
    const { dueAt, sleptOn } = autoReplyDueAt(candidate, 30)
    expect(sleptOn).toBe(true)
    expect(dueAt.getTime()).toBeGreaterThan(seoul('2026-12-21T06:00:00').getTime())
    expect(typeof autoReplyLeftUnanswered(candidate, 30)).toBe('boolean')
    // Without a place to live nothing changes.
    expect(autoReplyDueAt({ ...candidate, personaCountry: null, locationCountry: null }, 30).sleptOn).toBe(false)
  })

  it('tells the model to wind down, say good night, or answer as a morning reply', () => {
    expect(sleepInstruction('awake', false)).toBeNull()
    expect(sleepInstruction('winding_down', false)).toBe(WIND_DOWN_INSTRUCTION)
    expect(sleepInstruction('good_night', false)).toBe(GOOD_NIGHT_INSTRUCTION)
    expect(sleepInstruction('awake', true)).toBe(SLEPT_ON_INSTRUCTION)
  })
})
