import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { directExitMetricRows, shapeMetrics, USER_ACTIVITY_METRICS } from './user-activity-stats'

describe('shapeMetrics', () => {
  it('lists every metric in order, zero when there is no row, and rounds Hash to 0.1', () => {
    const metrics = shapeMetrics([
      { metric: 'messages_sent', total: 12, last7: 3, last30: 12, first: new Date('2026-11-01T00:00:00Z'), last: new Date('2026-11-20T00:00:00Z') },
      { metric: 'hash_spent', total: 12.345, last7: 0.04, last30: 12.345, first: null, last: null },
    ])
    expect(metrics.map((metric) => metric.key)).toEqual(USER_ACTIVITY_METRICS.map((metric) => metric.key))
    expect(metrics.find((metric) => metric.key === 'messages_sent')).toMatchObject({ total: 12, last7: 3, unit: 'count', first: '2026-11-01T00:00:00.000Z' })
    expect(metrics.find((metric) => metric.key === 'hash_spent')).toMatchObject({ total: 12.3, last7: 0, unit: 'hash' })
    expect(metrics.find((metric) => metric.key === 'posts')).toMatchObject({ total: 0, first: null })
  })
})

describe('directExitMetricRows', () => {
  it('counts who left right after this person\'s post, profile or a room with them', () => {
    const now = new Date('2026-12-29T00:00:00Z')
    const exit = (kind: 'post' | 'profile' | 'room', day: string, aboutUserIds: string[]) =>
      ({ userId: 'x', kind, targetId: 't', exitAt: new Date(`${day}T00:00:00Z`), actAt: new Date(`${day}T00:00:00Z`), ko: false, aboutUserIds })
    const rows = directExitMetricRows([
      exit('profile', '2026-12-28', ['me']), exit('profile', '2026-12-10', ['me']), exit('profile', '2026-10-01', ['me']),
      exit('room', '2026-12-27', ['other', 'me']), exit('post', '2026-12-28', ['other']),
    ], 'me', now)
    expect(rows).toEqual([
      expect.objectContaining({ metric: 'exits_after_profile', total: 3, last7: 1, last30: 2, first: new Date('2026-10-01T00:00:00Z'), last: new Date('2026-12-28T00:00:00Z') }),
      expect.objectContaining({ metric: 'exits_after_room', total: 1, last7: 1 }),
    ])
  })
})
