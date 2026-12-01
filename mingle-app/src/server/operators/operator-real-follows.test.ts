import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))
vi.mock('@/server/follows/follow-notification', () => ({ notifyNewFollower: vi.fn() }))

import { MAX_OPERATOR_FOLLOWERS, eligibleMembers, pickFollower } from './operator-real-follows'

// Owner, 2026-12-02: operators only ever followed each other; they now follow a few real members too.
describe('operator accounts following real members', () => {
  const now = new Date('2026-12-02T12:00:00Z')
  const member = { id: 'm1', nationalityCountry: 'KR', operatorFollowers: 0, lastOperatorFollowAt: null }

  it('gives a member only a few, days apart', () => {
    expect(eligibleMembers([member], now)).toHaveLength(1)
    expect(eligibleMembers([{ ...member, operatorFollowers: MAX_OPERATOR_FOLLOWERS }], now)).toHaveLength(0)
    expect(eligibleMembers([{ ...member, operatorFollowers: 1, lastOperatorFollowAt: new Date('2026-12-01T12:00:00Z') }], now)).toHaveLength(0)
    expect(eligibleMembers([{ ...member, operatorFollowers: 1, lastOperatorFollowAt: new Date('2026-11-28T12:00:00Z') }], now)).toHaveLength(1)
  })

  it('prefers a follower from another country and skips ones already following or blocked', () => {
    const ops = [{ id: 'kr', nationalityCountry: 'KR' }, { id: 'jp', nationalityCountry: 'JP' }, { id: 'us', nationalityCountry: 'US' }]
    expect(pickFollower(member, ops, new Set(['jp']), () => 0)?.id).toBe('us')
    expect(pickFollower(member, ops, new Set(['jp', 'us']), () => 0)?.id).toBe('kr')
    expect(pickFollower(member, ops, new Set(['jp', 'us', 'kr']), () => 0)).toBeNull()
  })
})
