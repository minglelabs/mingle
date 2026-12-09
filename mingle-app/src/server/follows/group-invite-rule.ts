import { prisma } from '@/lib/prisma'

/**
 * A room of three or more takes only people who follow each other with the
 * one inviting (owner, 2026-12-09): someone who does not follow back can be
 * messaged 1:1, never added to a group. Returns the invitees that break
 * this; empty when the room stays 1:1 (the inviter and one other person) or
 * when every invitee is a mutual follow.
 *
 * `conversationId`: the existing room people are being added to; without it
 * the invitees are for a new room.
 */
export async function findNonMutualGroupInvitees(args: {
  userId: string
  inviteeUserIds: readonly string[]
  conversationId?: string | null
}): Promise<string[]> {
  const inviteeIds = [...new Set(args.inviteeUserIds.map((id) => id.trim()))]
    .filter((id) => id && id !== args.userId)
  if (inviteeIds.length === 0) return []

  let othersAlreadyIn = 0
  if (args.conversationId) {
    const room = await prisma.appConversationChannel.findUnique({
      where: { id: args.conversationId },
      select: {
        pendingInviteeUserIds: true,
        members: { where: { leftAt: null }, select: { userId: true } },
      },
    })
    if (room) {
      const others = new Set([
        ...room.members.map((member) => member.userId),
        ...room.pendingInviteeUserIds,
      ])
      others.delete(args.userId)
      for (const id of inviteeIds) others.delete(id)
      othersAlreadyIn = others.size
    }
  }
  // The inviter and one other person: a 1:1 room, open to anyone.
  if (othersAlreadyIn + inviteeIds.length <= 1) return []

  const [following, followers] = await Promise.all([
    prisma.userFollow.findMany({
      where: { followerId: args.userId, followingId: { in: inviteeIds } },
      select: { followingId: true },
    }),
    prisma.userFollow.findMany({
      where: { followingId: args.userId, followerId: { in: inviteeIds } },
      select: { followerId: true },
    }),
  ])
  const followingIds = new Set(following.map((row) => row.followingId))
  const followerIds = new Set(followers.map((row) => row.followerId))
  return inviteeIds.filter((id) => !(followingIds.has(id) && followerIds.has(id)))
}
