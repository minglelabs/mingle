import { prisma } from '@/lib/prisma'

/**
 * Nothing new is made for operator accounts by itself while this many things
 * already wait for staff (owner, 2026-12-24: "포스팅, 계정 전부 검수중인거
 * (예약도 안되어 있는거) 10개 이상이면 추가로 만들지말자"). What staff start by
 * hand is not held back.
 */
export const REVIEW_QUEUE_LIMIT = 10

/** Posts with no time set, new accounts and new profile photos that wait for staff or are being redrawn for them. */
export async function countWaitingForReview(): Promise<number> {
  const [posts, accounts] = await Promise.all([
    prisma.operatorPostReserve.count({ where: { state: { in: ['review', 'regenerating'] }, releaseAt: null } }),
    prisma.operatorAccount.count({
      where: {
        user: { isDeleted: false },
        OR: [{ reviewState: { not: 'approved' } }, { pendingImage: { not: null } }, { pendingDrawingAt: { not: null } }],
      },
    }),
  ])
  return posts + accounts
}

export async function isReviewQueueFull(): Promise<boolean> {
  return (await countWaitingForReview()) >= REVIEW_QUEUE_LIMIT
}
