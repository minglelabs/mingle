import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { __GOAL_SQL_FOR_CHECKS, latestCompleteRetention, share } from './admin-dashboard-goals'

describe('December goals on the dashboard (owner, 2026-12-16)', () => {
  it('reads the goal from the latest finished week', () => {
    const rows = [
      { weekStart: '2026-12-14', active: 10, kept: 1, interacted: 5, interactedKept: 1, complete: false },
      { weekStart: '2026-12-07', active: 0, kept: 0, interacted: 0, interactedKept: 0, complete: true },
      { weekStart: '2026-11-30', active: 65, kept: 20, interacted: 40, interactedKept: 14, complete: true },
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

  it('reads the weekly return by interaction too, without app opens and post views (owner, 2026-12-25)', () => {
    const sql = __GOAL_SQL_FOR_CHECKS.WEEKLY_RETENTION_SQL
    const interaction = sql.slice(sql.lastIndexOf('from chats as x', sql.indexOf('as interacted,')), sql.indexOf('as interacted,'))
    for (const table of ['chats', 'talks', 'app_post_likes', 'app_post_comments', 'app_posts', 'app_user_follows']) expect(interaction).toContain(table)
    expect(interaction).not.toContain('opens')
    expect(interaction).not.toContain('app_post_views')
    expect(sql).toContain('count(*) filter (where interacted and interacted_next)')
    expect(sql).toContain(`o."user_id" <> cm."user_id" and ou."is_official" = false`)
  })
})
