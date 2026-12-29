import { prisma } from '@/lib/prisma'
import { listPhotoSources } from '@/server/operator-post-reserve/photo-sources'
import { listReferencePhotos, releaseAbandonedReferences, type ReferencePhoto } from './library'

/** Whether what a used photo went into is out in the app: 게시됨, or still waiting (검수 중·예약). */
export type ReferenceUseStatus = 'published' | 'pending'

/** A library photo as the page shows it: with the account it went to, and whether that went out. */
export type ReferencePhotoView = ReferencePhoto & {
  usedByAccount: { userId: string; name: string | null; handle: string; image: string | null } | null
  useStatus: ReferenceUseStatus | null
}

export async function listReferencePhotoViews(): Promise<ReferencePhotoView[]> {
  // Uses that never went out (deleted unpublished) free their photo first.
  await releaseAbandonedReferences()
  const items = await listReferencePhotos()
  const used = new Set(items.flatMap((item) => (item.usedBy?.kind === 'post' ? [item.id] : [])))
  // Photos drawn again from the drawn one (현재 사진으로): the post may be out with one of these.
  const later = (await listPhotoSources().catch(() => [])).filter((photo) => photo.referenceId && used.has(photo.referenceId))
  const imageKeys = [...items.flatMap((item) => (item.usedBy?.kind === 'post' && item.usedBy.imageKey ? [item.usedBy.imageKey] : [])), ...later.map((photo) => photo.key)]
  const reserves = imageKeys.length
    ? await prisma.operatorPostReserve.findMany({ where: { imageObjectKey: { in: imageKeys } }, select: { imageObjectKey: true, state: true } })
    : []
  const reserveState = new Map(reserves.map((row) => [row.imageObjectKey, row.state]))
  const publishedLater = new Map(later.filter((photo) => reserveState.get(photo.key) === 'published').map((photo) => [photo.referenceId, photo.key]))
  const userIds = [...new Set(items.flatMap((item) => (item.usedBy && item.usedBy.userId !== 'pending' ? [item.usedBy.userId] : [])))]
  const users = userIds.length
    ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true, handle: true, image: true, operatorAccount: { select: { reviewState: true } } } })
    : []
  const byId = new Map(users.map((user) => [user.id, user]))
  return items.map((item) => {
    const user = item.usedBy ? byId.get(item.usedBy.userId) : undefined
    const useStatus: ReferenceUseStatus | null = !item.usedBy
      ? null
      : item.usedBy.kind === 'avatar'
        // An account that no longer exists published nothing (it was deleted in review).
        ? user && (user.operatorAccount?.reviewState ?? 'approved') === 'approved' ? 'published' : 'pending'
        : publishedLater.has(item.id) || (item.usedBy.imageKey && reserveState.get(item.usedBy.imageKey) === 'published') ? 'published' : 'pending'
    // Shown with the photo that went out.
    const usedBy = item.usedBy && publishedLater.has(item.id) ? { ...item.usedBy, imageKey: publishedLater.get(item.id) } : item.usedBy
    return { ...item, usedBy, usedByAccount: user ? { userId: user.id, name: user.name, handle: user.handle, image: user.image } : null, useStatus }
  })
}
