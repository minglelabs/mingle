import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { __GOAL_SQL_FOR_CHECKS, latestCompleteRetention, share } from './admin-dashboard-goals'

describe('December goals on the dashboard (owner, 2026-12-16)', () => {
  it('reads the goal from the latest sign-up week whose 14 days have passed for everyone', () => {
    const counts = (eligible: number, back = 0, interacted = 0) => ({ eligible, back, interacted })
    const rows = [
      { weekStart: '2026-12-14', signups: 118, week1: counts(79, 28, 25), week2: counts(0) },
      { weekStart: '2026-12-07', signups: 60, week1: counts(60, 14, 11), week2: counts(41, 7, 5) },
      { weekStart: '2026-11-30', signups: 46, week1: counts(46, 19, 15), week2: counts(46, 10, 8) },
    ]
    expect(latestCompleteRetention(rows)?.weekStart).toBe('2026-11-30')
    expect(latestCompleteRetention([])).toBeNull()
    expect(share(20, 65)).toBeCloseTo(0.3077, 3)
    expect(share(1, 0)).toBeNull()
  })

  it('counts app opens, and not the team accounts every sign-up follows by itself', () => {
    expect(__GOAL_SQL_FOR_CHECKS.NEW_MEMBER_RETENTION_SQL).toContain(`l."event_type" = 'app_open'`)
    expect(__GOAL_SQL_FOR_CHECKS.NEW_MEMBER_RETENTION_SQL).toContain(`f."is_official" = false and coalesce(f."handle", '') not in ('royce'`)
    expect(__GOAL_SQL_FOR_CHECKS.NEW_CONVERSATIONS_SQL).toContain(`x."created_at" <= t.first_sent + interval '24 hour'`)
  })

  it('reads the return by interaction too, without app opens and post views (owner, 2026-12-25)', () => {
    const sql = __GOAL_SQL_FOR_CHECKS.NEW_MEMBER_RETENTION_SQL
    const interactions = sql.slice(sql.indexOf('interactions as materialized'), sql.indexOf('visits as materialized'))
    for (const table of ['app_messages', 'app_voice_call_participants', 'app_post_likes', 'app_post_comments', 'app_posts', 'app_user_follows']) expect(interactions).toContain(table)
    expect(interactions).not.toContain('app_open')
    expect(interactions).not.toContain('app_post_views')
    expect(sql).toContain(`o."user_id" <> s."id" and ou."is_official" = false`)
  })
})
