import { beforeEach, describe, expect, it, vi } from 'vitest'

const prismaMock = vi.hoisted(() => ({
  appConversationChannel: { findUnique: vi.fn() },
  userFollow: { findMany: vi.fn() },
}))
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))

import { findNonMutualGroupInvitees } from './group-invite-rule'

/** me follows `iFollow`; `followMe` follow me. */
function follows(iFollow: string[], followMe: string[]) {
  prismaMock.userFollow.findMany.mockImplementation(async (query: { where: { followerId?: unknown } }) => (
    query.where.followerId === 'me'
      ? iFollow.map((followingId) => ({ followingId }))
      : followMe.map((followerId) => ({ followerId }))
  ))
}

describe('findNonMutualGroupInvitees', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    follows([], [])
  })

  it('lets anyone into a new 1:1 room', async () => {
    expect(await findNonMutualGroupInvitees({ userId: 'me', inviteeUserIds: ['stranger'] })).toEqual([])
    expect(prismaMock.userFollow.findMany).not.toHaveBeenCalled()
  })

  it('names the ones who are not mutual in a new group', async () => {
    follows(['a', 'b', 'c'], ['a', 'd'])
    expect(await findNonMutualGroupInvitees({ userId: 'me', inviteeUserIds: ['a', 'b', 'd'] })).toEqual(['b', 'd'])
  })

  it('passes a new group of mutual follows', async () => {
    follows(['a', 'b'], ['a', 'b'])
    expect(await findNonMutualGroupInvitees({ userId: 'me', inviteeUserIds: ['a', 'b'] })).toEqual([])
  })

  it('lets anyone into a room the inviter is alone in', async () => {
    prismaMock.appConversationChannel.findUnique.mockResolvedValue({ pendingInviteeUserIds: [], members: [{ userId: 'me' }] })
    expect(await findNonMutualGroupInvitees({ userId: 'me', inviteeUserIds: ['stranger'], conversationId: 'room' })).toEqual([])
  })

  it('needs a mutual follow to add a third person, a pending invitee counted', async () => {
    prismaMock.appConversationChannel.findUnique.mockResolvedValue({ pendingInviteeUserIds: ['x'], members: [{ userId: 'me' }] })
    follows(['stranger'], [])
    expect(await findNonMutualGroupInvitees({ userId: 'me', inviteeUserIds: ['stranger'], conversationId: 'room' })).toEqual(['stranger'])
    follows(['friend'], ['friend'])
    expect(await findNonMutualGroupInvitees({ userId: 'me', inviteeUserIds: ['friend'], conversationId: 'room' })).toEqual([])
  })
})
