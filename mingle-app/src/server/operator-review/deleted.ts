import { prisma } from '@/lib/prisma'
import type { AdminContext } from '@/server/admin/guard'
import { writeAdminAudit } from '@/server/admin/audit'
import { frontOfReviewRank } from '@/server/operator-automation/worker'
import { reserveExtraImages } from '@/server/operator-post-reserve/extra-images'

/**
 * What staff deleted (owner, 2026-12-24: 삭제 must keep a record). Nothing is
 * erased: a post in review is `cancelled`, a published post and an account are
 * marked deleted, and their photos stay in storage. This lists them, newest
 * deletion first, and puts one back.
 */
export type DeletedKind = 'reserve' | 'post' | 'account'

export type DeletedItem = {
  kind: DeletedKind
  id: string
  deletedAt: string
  /** The post's text, or the account's bio. */
  text: string
  /** Storage keys of a post's photos. */
  photoKeys: string[]
  /** 삭제 was pressed with this note. */
  feedback: string | null
  account: { userId: string; name: string | null; handle: string; image: string | null; isDeleted: boolean }
}

export const DELETED_ITEMS_PER_PAGE = 20

const DELETED_SQL = `
  SELECT 'reserve' AS kind, r.id, max(l.created_at) AS at
  FROM app.app_admin_audit_logs l JOIN app.app_operator_post_reserve r ON r.id = l.target_id AND r.state = 'cancelled'
  WHERE l.action = 'operator_post.review' AND l.metadata->>'decision' = 'delete'
  GROUP BY r.id
  UNION ALL
  SELECT 'post', p.id, COALESCE(p.deleted_at, p.created_at)
  FROM app.app_posts p JOIN app.app_users u ON u.id = p.author_id
  WHERE u.is_operator AND p.is_deleted
  UNION ALL
  SELECT 'account', u.id, COALESCE(u.deleted_at, o.updated_at)
  FROM app.app_users u JOIN app.app_operator_accounts o ON o.user_id = u.id
  WHERE u.is_operator AND u.is_deleted`

const ACCOUNT_SELECT = { id: true, name: true, handle: true, image: true, isDeleted: true } as const
const accountOf = (user: { id: string; name: string | null; handle: string; image: string | null; isDeleted: boolean }) => ({
  userId: user.id, name: user.name, handle: user.handle, image: user.image, isDeleted: user.isDeleted,
})

export async function countDeletedItems(): Promise<number> {
  const [row] = await prisma.$queryRawUnsafe<Array<{ n: number }>>(`SELECT count(*)::int AS n FROM (${DELETED_SQL}) d`)
  return row?.n ?? 0
}

export async function listDeletedItems(page: number): Promise<{ items: DeletedItem[]; hasMore: boolean }> {
  const offset = Math.max(0, page - 1) * DELETED_ITEMS_PER_PAGE
  const found = await prisma.$queryRawUnsafe<Array<{ kind: DeletedKind; id: string; at: Date }>>(
    `SELECT kind, id, at FROM (${DELETED_SQL}) d ORDER BY at DESC, id LIMIT $1 OFFSET $2`, DELETED_ITEMS_PER_PAGE + 1, offset,
  )
  const rows = found.slice(0, DELETED_ITEMS_PER_PAGE)
  const ids = (kind: DeletedKind) => rows.filter((row) => row.kind === kind).map((row) => row.id)
  const [reserves, posts, users] = await Promise.all([
    prisma.operatorPostReserve.findMany({
      where: { id: { in: ids('reserve') } },
      select: { id: true, text: true, imageObjectKey: true, extraImages: true, reviewFeedback: true, operatorUser: { select: ACCOUNT_SELECT } },
    }),
    prisma.post.findMany({
      where: { id: { in: ids('post') } },
      select: { id: true, sourceText: true, imageObjectKey: true, extraImages: { orderBy: { position: 'asc' }, select: { imageObjectKey: true } }, author: { select: ACCOUNT_SELECT } },
    }),
    prisma.user.findMany({
      where: { id: { in: ids('account') } },
      select: { ...ACCOUNT_SELECT, bio: true, operatorAccount: { select: { reviewFeedback: true } } },
    }),
  ])
  const byKey = new Map<string, Omit<DeletedItem, 'deletedAt'>>()
  for (const row of reserves) {
    const extra = row.imageObjectKey ? reserveExtraImages(row.extraImages).map((image) => image.objectKey) : []
    byKey.set(`reserve:${row.id}`, { kind: 'reserve', id: row.id, text: row.text, photoKeys: row.imageObjectKey ? [row.imageObjectKey, ...extra] : [], feedback: row.reviewFeedback, account: accountOf(row.operatorUser) })
  }
  for (const row of posts) {
    byKey.set(`post:${row.id}`, { kind: 'post', id: row.id, text: row.sourceText ?? '', photoKeys: row.imageObjectKey ? [row.imageObjectKey, ...row.extraImages.map((image) => image.imageObjectKey)] : [], feedback: null, account: accountOf(row.author) })
  }
  for (const row of users) {
    byKey.set(`account:${row.id}`, { kind: 'account', id: row.id, text: row.bio ?? '', photoKeys: [], feedback: row.operatorAccount?.reviewFeedback ?? null, account: accountOf(row) })
  }
  return {
    items: rows.flatMap((row) => {
      const item = byKey.get(`${row.kind}:${row.id}`)
      return item ? [{ ...item, deletedAt: row.at.toISOString() }] : []
    }),
    hasMore: found.length > rows.length,
  }
}

/** States a post still waiting to go out can be in; deleting its account cancels it. */
const WAITING_STATES = ['review', 'regenerating', 'scheduled', 'queued']

/**
 * 삭제 for an account in review: marked deleted, not erased. An account taken
 * down with 내리고 검토로 was public before, so erasing it would also erase its
 * posts and its members' conversations with it.
 */
export async function deleteOperatorAccount(ctx: AdminContext | null, userId: string, feedback: string | null): Promise<void> {
  const waiting = await prisma.operatorPostReserve.findMany({ where: { operatorUserId: userId, state: { in: WAITING_STATES } }, select: { id: true } })
  const reserveIds = waiting.map((row) => row.id)
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { isDeleted: true, deletedAt: new Date(), isActive: false } }),
    prisma.operatorAccount.update({ where: { userId }, data: { reviewState: 'pending', ...(feedback ? { reviewFeedback: feedback } : {}) } }),
    prisma.operatorPostReserve.updateMany({ where: { id: { in: reserveIds }, state: { in: WAITING_STATES } }, data: { state: 'cancelled', releaseAt: null } }),
  ])
  await writeAdminAudit(ctx, { action: 'operator.review', operatorUserId: userId, targetType: 'user', targetId: userId, metadata: { decision: 'delete', feedback, reserveIds } })
}

export type RestoreDeletedResult = { ok: true } | { ok: false; error: 'not_found' | 'account_deleted' }

/**
 * Puts a deleted item back: a review post and an account return to the front
 * of review (an account with the posts that were deleted with it), a published
 * post is up in the app again.
 */
export async function restoreDeletedItem(ctx: AdminContext, kind: DeletedKind, id: string): Promise<RestoreDeletedResult> {
  if (kind === 'account') {
    const user = await prisma.user.findFirst({ where: { id, isOperator: true, isDeleted: true, operatorAccount: { isNot: null } }, select: { id: true } })
    if (!user) return { ok: false, error: 'not_found' }
    const log = await prisma.adminAuditLog.findFirst({
      where: { operatorUserId: id, action: 'operator.review', metadata: { path: ['decision'], equals: 'delete' } },
      orderBy: { createdAt: 'desc' }, select: { metadata: true },
    })
    const saved = (log?.metadata as { reserveIds?: unknown } | null)?.reserveIds
    const reserveIds = Array.isArray(saved) ? saved.filter((value): value is string => typeof value === 'string') : []
    const reviewRank = await frontOfReviewRank()
    await prisma.$transaction([
      prisma.user.update({ where: { id }, data: { isDeleted: false, deletedAt: null, isActive: false } }),
      prisma.operatorAccount.update({ where: { userId: id }, data: { reviewState: 'pending', reviewRank } }),
      prisma.operatorPostReserve.updateMany({ where: { id: { in: reserveIds }, operatorUserId: id, state: 'cancelled' }, data: { state: 'review', error: null } }),
    ])
    await writeAdminAudit(ctx, { action: 'operator.review', operatorUserId: id, targetType: 'user', targetId: id, metadata: { decision: 'undelete', posts: reserveIds.length } })
    return { ok: true }
  }

  if (kind === 'reserve') {
    const row = await prisma.operatorPostReserve.findUnique({ where: { id }, select: { state: true, operatorUserId: true, operatorUser: { select: { isDeleted: true } } } })
    if (!row || row.state !== 'cancelled') return { ok: false, error: 'not_found' }
    if (row.operatorUser.isDeleted) return { ok: false, error: 'account_deleted' }
    // Only what 삭제 on the review page cancelled: a copy dropped by 다시 올리기 is up as its post already.
    const log = await prisma.adminAuditLog.findFirst({
      where: { operatorUserId: row.operatorUserId, action: 'operator_post.review', targetId: id, metadata: { path: ['decision'], equals: 'delete' } }, select: { id: true },
    })
    if (!log) return { ok: false, error: 'not_found' }
    const restored = await prisma.operatorPostReserve.updateMany({ where: { id, state: 'cancelled' }, data: { state: 'review', releaseAt: null, error: null, reviewRank: await frontOfReviewRank() } })
    if (restored.count === 0) return { ok: false, error: 'not_found' }
    await writeAdminAudit(ctx, { action: 'operator_post.review', operatorUserId: row.operatorUserId, targetType: 'reserve', targetId: id, metadata: { decision: 'undelete' } })
    return { ok: true }
  }

  const post = await prisma.post.findFirst({ where: { id, isDeleted: true, author: { isOperator: true } }, select: { authorId: true, author: { select: { isDeleted: true } } } })
  if (!post) return { ok: false, error: 'not_found' }
  if (post.author.isDeleted) return { ok: false, error: 'account_deleted' }
  await prisma.post.update({ where: { id }, data: { isDeleted: false, deletedAt: null, moderationHiddenAt: null } })
  await writeAdminAudit(ctx, { action: 'operator_post.restore', operatorUserId: post.authorId, targetType: 'post', targetId: id, metadata: { from: 'deleted' } })
  return { ok: true }
}
