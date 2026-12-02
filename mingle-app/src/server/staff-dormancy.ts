import { prisma } from '@/lib/prisma'
import { writeAdminAudit } from '@/server/admin/audit'
import type { AdminContext } from '@/server/admin/guard'
import { isReviewAccount } from '@/server/app-access'

/**
 * Staff put a member's account to sleep from the app, or wake it (owner,
 * 2026-12-02). Dormant is the same state the no-photo accounts were put in
 * (`User.dormantAt`, src/server/dormancy.ts): out of explore, and the owner sees
 * only the dormant screen. Waking it here clears it at once; the owner can
 * still wake it themselves the usual way (a face photo, and the selfie check
 * for men). Operator, official, deleted and store-review accounts have no
 * button.
 */
export type StaffDormancyState = 'awake' | 'dormant'

const SELECT = { dormantAt: true, isOperator: true, isOfficial: true, isDeleted: true, email: true, phoneE164: true } as const

export async function readStaffDormancyState(userId: string): Promise<StaffDormancyState | null> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: SELECT })
  if (!user || user.isOperator || user.isOfficial || user.isDeleted || isReviewAccount(user)) return null
  return user.dormantAt ? 'dormant' : 'awake'
}

export async function setDormancyByStaff(
  ctx: AdminContext | null,
  userId: string,
  dormant: boolean,
  options: { staffUserId?: string | null } = {},
): Promise<StaffDormancyState | null> {
  const state = await readStaffDormancyState(userId)
  if (!state) return null
  if ((state === 'dormant') === dormant) return state
  await prisma.user.updateMany({
    where: { id: userId, isOperator: false, dormantAt: dormant ? null : { not: null } },
    data: { dormantAt: dormant ? new Date() : null },
  })
  await writeAdminAudit(ctx, {
    action: dormant ? 'user.dormant_by_staff' : 'user.woken_by_staff',
    targetType: 'user',
    targetId: userId,
    metadata: options.staffUserId ? { staffUserId: options.staffUserId } : null,
  })
  return readStaffDormancyState(userId)
}
