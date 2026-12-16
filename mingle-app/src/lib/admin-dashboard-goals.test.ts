import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { __GOAL_SQL_FOR_CHECKS, latestCompleteRetention, share } from './admin-dashboard-goals'

describe('December goals on the dashboard (owner, 2026-12-16)', () => {
  it('reads the goal from the latest finished week', () => {
    const rows = [
      { weekStart: '2026-12-14', active: 10, kept: 1, complete: false },
      { weekStart: '2026-12-07', active: 0, kept: 0, complete: true },
      { weekStart: '2026-11-30', active: 65, kept: 20, complete: true },
    ]
    expect(latestCompleteRetention(rows)?.weekStart).toBe('2026-11-30')
    expect(share(20, 65)).toBeCloseTo(0.3077, 3)
    expect(share(1, 0)).toBeNull()
  })

  it('counts app opens, and not the team accounts every sign-up follows by itself', () => {
    expect(__GOAL_SQL_FOR_CHECKS.WEEKLY_RETENTION_SQL).toContain(`l."event_type" = 'app_open'`)
    expect(__GOAL_SQL_FOR_CHECKS.WEEKLY_RETENTION_SQL).toContain(`f."is_official" = false and f."handle" not in ('royce'`)
    expect(__GOAL_SQL_FOR_CHECKS.NEW_CONVERSATIONS_SQL).toContain(`x."created_at" <= t.first_sent + interval '24 hour'`)
  })
})
