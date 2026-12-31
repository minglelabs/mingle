import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { __GOAL_SQL_FOR_CHECKS, share, splitLatestReturn } from './admin-dashboard-goals'

describe('December goals on the dashboard (owner, 2026-12-16)', () => {
  it('reads the goal from the newest seven sign-up days whose 14 days have passed (owner, 2026-12-31)', () => {
    const counts = (eligible: number, back = 0, interacted = 0) => ({ eligible, back, interacted })
    const week = { weekStart: '2026-12-14', signups: 118, week1: counts(79, 28, 25), week2: counts(0) }
    const newest = { weekStart: 'latest', signups: 300, week1: { ...counts(120, 40, 30), from: '2026-12-17', to: '2026-12-23' }, week2: { ...counts(70, 15, 11), from: '2026-12-10', to: '2026-12-16' } }
    expect(splitLatestReturn([newest, week])).toEqual({ retention: [week], latest: { week1: newest.week1, week2: newest.week2 } })
    expect(splitLatestReturn([]).latest.week2.eligible).toBe(0)
    expect(__GOAL_SQL_FOR_CHECKS.NEW_MEMBER_RETENTION_SQL).toContain('day >= today - 21 and day < today - 14')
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
