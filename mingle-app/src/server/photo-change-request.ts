import { prisma } from '@/lib/prisma'
import type { PhotoChangeReason } from '@/lib/photo-change-reason'
import { writeAdminAudit } from '@/server/admin/audit'
import type { AdminContext } from '@/server/admin/guard'
import { isReviewAccount } from '@/server/app-access'

/**
 * Staff ask a member for another profile photo (owner, 2026-12-30: a photo of
 * a comic character; "휴면까지는 아닌데 … 뭔가를 쓰려고 하면 프로필 사진
 * 이미지를 바꿔주세요 라고 화면 띄워주자"). The account stays as it is for
 * everyone else. Its owner can look around, but the first tap on anything
 * brings up a screen (`PhotoChangeGate`), closable since 2026-12-31 and back at
 * the next tap, until a new photo is uploaded, which clears the request (`/api/profile/image`). Operator,
 * official, deleted and store-review accounts are never asked.
 */
export type PhotoChangeState = 'none' | 'requested'

type PhotoChangeUser = {
  photoChangeRequestedAt: Date | null
  isOperator: boolean
  isOfficial: boolean
  email: string | null
  phoneE164: string | null
}

export function isPhotoChangeRequested(user: PhotoChangeUser, env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(user.photoChangeRequestedAt) && !user.isOperator && !user.isOfficial && !isReviewAccount(user, env)
}

const SELECT = { photoChangeRequestedAt: true, isOperator: true, isOfficial: true, isDeleted: true, email: true, phoneE164: true } as const

export async function readPhotoChangeState(userId: string): Promise<PhotoChangeState | null> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: SELECT })
  if (!user || user.isOperator || user.isOfficial || user.isDeleted || isReviewAccount(user)) return null
  return user.photoChangeRequestedAt ? 'requested' : 'none'
}

export type PhotoChangeRequest = { state: PhotoChangeState; reason: string | null; requestedAt: Date | null }

/** What staff see on a profile: whether it was asked, why and when. */
export async function readPhotoChangeRequest(userId: string): Promise<PhotoChangeRequest | null> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { ...SELECT, photoChangeReason: true } })
  if (!user || user.isOperator || user.isOfficial || user.isDeleted || isReviewAccount(user)) return null
  const requestedAt = user.photoChangeRequestedAt ?? null
  return { state: requestedAt ? 'requested' : 'none', reason: requestedAt ? user.photoChangeReason ?? null : null, requestedAt }
}

export async function setPhotoChangeByStaff(
  ctx: AdminContext | null,
  userId: string,
  requested: boolean,
  options: { staffUserId?: string | null; reason?: PhotoChangeReason | null } = {},
): Promise<PhotoChangeState | null> {
  const state = await readPhotoChangeState(userId)
  if (!state) return null
  // Asked again with a reason: the screen says the new one.
  if ((state === 'requested') === requested && !(requested && options.reason)) return state
  await prisma.user.updateMany({
    where: { id: userId, isOperator: false },
    data: { photoChangeRequestedAt: requested ? new Date() : null, photoChangeReason: requested ? options.reason ?? null : null },
  })
  await writeAdminAudit(ctx, {
    action: requested ? 'user.photo_change_requested' : 'user.photo_change_cancelled',
    targetType: 'user',
    targetId: userId,
    metadata: options.staffUserId || options.reason ? { ...(options.staffUserId ? { staffUserId: options.staffUserId } : {}), ...(options.reason ? { reason: options.reason } : {}) } : null,
  })
  return readPhotoChangeState(userId)
}
