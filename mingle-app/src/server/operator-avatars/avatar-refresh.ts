import { prisma } from '@/lib/prisma'
import { writeAdminAudit } from '@/server/admin/audit'
import type { AdminContext } from '@/server/admin/guard'
import { candidateDrawing } from '@/server/operators/avatar-candidate'
import { neutralizeReferenceLook } from '@/server/operator-post-reserve/post-image'
import { claimAvatarReference } from '@/server/reference-library/avatar-reference'
import { releaseReferencePhoto } from '@/server/reference-library/library'
import { canDrawImagesHere, generateOperatorAvatar } from './generate'

/**
 * Profile photos change now and then (owner, 2026-12-02: posts were the only
 * thing new on an account). A live account with a face photo gets a new photo
 * of the same person, drawn from its current photo as the face reference. It
 * goes to the review board as a candidate ("새 프사로"), like every other
 * change to a live account, and the current photo stays until staff take it.
 */

/** An account's photo is not redrawn within this long of its last one. */
export const AVATAR_REFRESH_MIN_AGE_MS = 21 * 24 * 60 * 60_000
export const AVATAR_REFRESH_DEFAULT_PER_DAY = 2

const FACE_CATEGORIES = new Set(['face', 'partial'])

/** True for a photo that shows the person's face (not an anime icon, a pet, a thing or a back view). */
export function isFaceAvatarSpec(spec: unknown): boolean {
  const value = spec && typeof spec === 'object' ? spec as { category?: unknown; subtype?: unknown } : null
  return Boolean(value && FACE_CATEGORIES.has(String(value.category)) && value.subtype !== 'anime_icon')
}

export type AvatarRefreshCandidate = { id: string; avatarGeneratedAt: Date | null; createdAt: Date }

/**
 * Which accounts get a new photo today: from those whose photo is oldest,
 * `count` at random, so the same few are not always first.
 */
export function pickAvatarRefreshAccounts(accounts: readonly AvatarRefreshCandidate[], count: number, random: () => number = Math.random): string[] {
  const oldestFirst = [...accounts].sort((a, b) => (a.avatarGeneratedAt ?? a.createdAt).getTime() - (b.avatarGeneratedAt ?? b.createdAt).getTime())
  const pool = oldestFirst.slice(0, Math.max(count * 5, 10))
  const picked: string[] = []
  while (picked.length < count && pool.length > 0) {
    picked.push(pool.splice(Math.floor(random() * pool.length), 1)[0].id)
  }
  return picked
}

/** Live operator accounts whose face photo may be redrawn now. */
export async function listAvatarRefreshCandidates(now: Date): Promise<AvatarRefreshCandidate[]> {
  const rows = await prisma.user.findMany({
    where: {
      isOperator: true, isDeleted: false, isActive: true, image: { not: null },
      moderationHiddenAt: null, moderationRestrictedAt: null,
      operatorAccount: {
        is: {
          reviewState: 'approved', personaCountry: { not: null }, pendingImage: null, pendingDrawingAt: null,
          OR: [{ avatarGeneratedAt: null }, { avatarGeneratedAt: { lt: new Date(now.getTime() - AVATAR_REFRESH_MIN_AGE_MS) } }],
        },
      },
    },
    select: { id: true, createdAt: true, operatorAccount: { select: { avatarGeneratedAt: true, avatarSpec: true } } },
    take: 3000,
  })
  return rows
    .filter((row) => isFaceAvatarSpec(row.operatorAccount?.avatarSpec))
    .map((row) => ({ id: row.id, createdAt: row.createdAt, avatarGeneratedAt: row.operatorAccount?.avatarGeneratedAt ?? null }))
}

export type AvatarRefreshStart =
  | { ok: true; state: 'drawing' }
  | { ok: false; error: 'not_found' | 'not_live' | 'no_face_photo' | 'busy' | 'cannot_draw' }
  /** No unused library photo fits the account; `need` says in Korean which photo to upload. */
  | { ok: false; error: 'no_reference'; need: string }

/**
 * Starts drawing a same-face photo for one account in the background; it lands
 * on the review board. `ctx` is null for the worker.
 */
export async function startAvatarRefresh(
  ctx: AdminContext | null,
  userId: string,
  /** Staff pressed it: a photo with no recorded spec (uploaded or drawn by hand) is taken as a face photo; staff can see it. */
  options: { byStaff?: boolean } = {},
): Promise<AvatarRefreshStart> {
  const user = await prisma.user.findFirst({
    where: { id: userId, isOperator: true, isDeleted: false },
    select: { image: true, isActive: true, operatorAccount: { select: { reviewState: true, avatarSpec: true, pendingImage: true, pendingDrawingAt: true } } },
  })
  const account = user?.operatorAccount
  if (!user || !account) return { ok: false, error: 'not_found' }
  if (!user.isActive || account.reviewState !== 'approved') return { ok: false, error: 'not_live' }
  const faceSpec = isFaceAvatarSpec(account.avatarSpec) || (options.byStaff === true && account.avatarSpec == null)
  if (!user.image || !faceSpec) return { ok: false, error: 'no_face_photo' }
  if (account.pendingImage || candidateDrawing(account.pendingDrawingAt)) return { ok: false, error: 'busy' }
  if (!canDrawImagesHere()) return { ok: false, error: 'cannot_draw' }

  const claimed = await prisma.operatorAccount.updateMany({ where: { userId, pendingDrawingAt: null, pendingImage: null }, data: { pendingDrawingAt: new Date() } })
  if (claimed.count === 0) return { ok: false, error: 'busy' }
  // The new photo is a reference-library shot with this face (owner, 2026-12-08),
  // never drawn without one, like post photos.
  const library = await claimAvatarReference(userId).catch(() => ({ ok: false as const, need: '' }))
  if (!library.ok) {
    await prisma.operatorAccount.updateMany({ where: { userId }, data: { pendingDrawingAt: null } }).catch(() => {})
    return { ok: false, error: 'no_reference', need: library.need }
  }
  const image = user.image
  void (async () => {
    let drawn = false
    try {
      const response = await fetch(image, { signal: AbortSignal.timeout(20_000) })
      if (!response.ok) throw new Error('reference_fetch_failed')
      const reference = await neutralizeReferenceLook({ bytes: Buffer.from(await response.arrayBuffer()), mimeType: response.headers.get('content-type') ?? 'image/jpeg' })
      const result = await generateOperatorAvatar(ctx, userId, { candidate: true, sameFace: reference, libraryReference: library.libraryReference })
      drawn = result.ok
    } catch (error) {
      console.warn('[avatar-refresh] failed', { userId, error: error instanceof Error ? error.message : 'unknown' })
    } finally {
      if (!drawn) await releaseReferencePhoto(library.id).catch(() => {})
      await prisma.operatorAccount.updateMany({ where: { userId }, data: { pendingDrawingAt: null } }).catch(() => {})
      await writeAdminAudit(ctx, { action: 'operator.review', operatorUserId: userId, targetType: 'user', targetId: userId, metadata: { decision: 'candidate_same_face', drawn, referenceId: library.id } })
    }
  })()
  return { ok: true, state: 'drawing' }
}

/** The worker's daily step: starts up to `perDay` redraws. Returns how many started. */
export async function refreshOperatorAvatarsForDay(now: Date, perDay: number, random: () => number = Math.random): Promise<number> {
  if (!canDrawImagesHere()) return 0
  const picked = pickAvatarRefreshAccounts(await listAvatarRefreshCandidates(now), perDay, random)
  let started = 0
  for (const userId of picked) {
    const result = await startAvatarRefresh(null, userId)
    if (result.ok) started += 1
  }
  return started
}
