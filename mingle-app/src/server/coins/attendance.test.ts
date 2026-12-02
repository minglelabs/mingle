import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PRIMARY_UI_LOCALES } from '@/i18n/mingle-locales'
import { resolveAttendanceCopy } from '@/i18n/attendance-copy'
import { readStampCard, stampSlots } from '@/components/coins/attendance-stamp-sheet'
import { attendanceStatusFrom, kstDate, nextStreakDay, readAttendanceCoins } from './attendance'

describe('attendance', () => {
  it('reads the day in Korea time', () => {
    expect(kstDate(new Date('2026-11-26T14:59:00Z'))).toBe('2026-11-26')
    expect(kstDate(new Date('2026-11-26T15:00:00Z'))).toBe('2026-11-27')
  })

  it('counts a streak from yesterday, starts again after a gap, and wraps after seven', () => {
    expect(nextStreakDay(null, '2026-11-26')).toBe(1)
    expect(nextStreakDay({ date: '2026-11-25', day: 3 }, '2026-11-26')).toBe(4)
    expect(nextStreakDay({ date: '2026-11-24', day: 3 }, '2026-11-26')).toBe(1)
    expect(nextStreakDay({ date: '2026-11-25', day: 7 }, '2026-11-26')).toBe(1)
    expect(nextStreakDay({ date: '2026-11-30', day: 2 }, '2026-12-01')).toBe(3)
  })

  it('reads the amounts, 0 turning a part off', () => {
    expect(readAttendanceCoins({} as unknown as NodeJS.ProcessEnv)).toEqual({ daily: 100, weekBonus: 300 })
    expect(readAttendanceCoins({ ATTENDANCE_DAILY_COINS: '50', ATTENDANCE_WEEK_BONUS_COINS: '0' } as unknown as NodeJS.ProcessEnv)).toEqual({ daily: 50, weekBonus: 0 })
  })

  // Owner, 2026-12-02: the Hash is not paid by opening the app; my page shows
  // a stamp card for the week and the member stamps the day there.
  it('tells the stamp card where today is in the week, and whether it is stamped', () => {
    const amounts = { daily: 100, weekBonus: 300 }
    expect(attendanceStatusFrom(null, '2026-12-02', amounts)).toEqual({ status: 'on', day: 1, stamped: false, coins: 100, weekBonus: 300 })
    expect(attendanceStatusFrom({ date: '2026-12-01', day: 3 }, '2026-12-02', amounts)).toMatchObject({ day: 4, stamped: false })
    expect(attendanceStatusFrom({ date: '2026-12-02', day: 4 }, '2026-12-02', amounts)).toMatchObject({ day: 4, stamped: true })
    // A missed day starts the week again.
    expect(attendanceStatusFrom({ date: '2026-11-30', day: 6 }, '2026-12-02', amounts)).toMatchObject({ day: 1, stamped: false })
  })

  it('draws the seven places: stamped, today, ahead', () => {
    expect(stampSlots({ day: 3, stamped: false })).toEqual(['stamped', 'stamped', 'today', 'ahead', 'ahead', 'ahead', 'ahead'])
    expect(stampSlots({ day: 3, stamped: true })).toEqual(['stamped', 'stamped', 'stamped', 'ahead', 'ahead', 'ahead', 'ahead'])
    expect(stampSlots({ day: 7, stamped: true })).toEqual(Array(7).fill('stamped'))
    expect(readStampCard({ attendance: { status: 'off' } })).toBeNull()
    expect(readStampCard({ error: 'unauthorized' })).toBeNull()
    expect(readStampCard({ attendance: { status: 'on', day: 2, stamped: false, coins: 100, weekBonus: 300 } }))
      .toEqual({ day: 2, stamped: false, coins: 100, weekBonus: 300 })
  })

  it('is never paid by the app opening: only the stamp request claims', () => {
    const route = readFileSync(join(process.cwd(), 'src/app/api/coins/attendance/route.ts'), 'utf8')
    expect(route.match(/claimAttendance\(/g)).toHaveLength(1)
    expect(route).toContain('body?.stamp === true')
    const gate = readFileSync(join(process.cwd(), 'src/components/dm-open-coins-gate.tsx'), 'utf8')
    expect(gate).not.toContain('copy.attendance')
  })

  it('has the card in every app language', () => {
    const en = resolveAttendanceCopy('en')
    for (const locale of PRIMARY_UI_LOCALES) {
      const copy = resolveAttendanceCopy(locale)
      for (const [key, text] of Object.entries(copy)) {
        expect(text, `${locale}.${key}`).toBeTruthy()
        if (locale !== 'en' && key !== 'ok') expect(text, `${locale}.${key}`).not.toBe(en[key as keyof typeof en])
      }
      expect(copy.body).toContain('{coins}')
      expect(copy.bonusBody).toContain('{bonus}')
      expect(copy.stamp).toContain('{coins}')
      expect(copy.done).toContain('{day}')
      expect(copy.doneBonus).toContain('{bonus}')
    }
  })
})
