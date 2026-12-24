import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  user: { update: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(async () => []) , delete: vi.fn() },
  operatorAccount: { update: vi.fn() },
  operatorPostReserve: { findMany: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn() },
  post: { findFirst: vi.fn(), findMany: vi.fn(async () => []), update: vi.fn() },
  adminAuditLog: { findFirst: vi.fn() },
  $transaction: vi.fn(async (work: unknown[]) => work),
  $queryRawUnsafe: vi.fn(),
}))
const audit = vi.hoisted(() => vi.fn())
vi.mock('@/lib/prisma', () => ({ prisma: db }))
vi.mock('@/server/admin/audit', () => ({ writeAdminAudit: audit }))
vi.mock('@/server/operator-automation/worker', () => ({ frontOfReviewRank: async () => -3 }))

import { deleteOperatorAccount, DELETED_ITEMS_PER_PAGE, listDeletedItems, restoreDeletedItem } from './deleted'

const ctx = { sessionId: 's1', ip: null } as never
beforeEach(() => vi.clearAllMocks())

describe('deleting an operator account', () => {
  it('marks it deleted and cancels its waiting posts, erasing nothing', async () => {
    db.operatorPostReserve.findMany.mockResolvedValue([{ id: 'r1' }, { id: 'r2' }])
    await deleteOperatorAccount(ctx, 'op1', '중복')
    expect(db.user.update).toHaveBeenCalledWith({ where: { id: 'op1' }, data: { isDeleted: true, deletedAt: expect.any(Date), isActive: false } })
    expect(db.operatorPostReserve.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { state: 'cancelled', releaseAt: null } }))
    expect(db.user.delete).not.toHaveBeenCalled()
    expect(audit).toHaveBeenCalledWith(ctx, expect.objectContaining({ metadata: { decision: 'delete', feedback: '중복', reserveIds: ['r1', 'r2'] } }))
  })

  it('comes back to review with the posts that went with it', async () => {
    db.user.findFirst.mockResolvedValue({ id: 'op1' })
    db.adminAuditLog.findFirst.mockResolvedValue({ metadata: { reserveIds: ['r1', 7] } })
    await expect(restoreDeletedItem(ctx, 'account', 'op1')).resolves.toEqual({ ok: true })
    expect(db.user.update).toHaveBeenCalledWith({ where: { id: 'op1' }, data: { isDeleted: false, deletedAt: null, isActive: false } })
    expect(db.operatorPostReserve.updateMany).toHaveBeenCalledWith({ where: { id: { in: ['r1'] }, operatorUserId: 'op1', state: 'cancelled' }, data: { state: 'review', error: null } })
  })
})

describe('putting a deleted post back', () => {
  it('returns a review post to the front of review', async () => {
    db.operatorPostReserve.findUnique.mockResolvedValue({ state: 'cancelled', operatorUserId: 'op1', operatorUser: { isDeleted: false } })
    db.adminAuditLog.findFirst.mockResolvedValue({ id: 'a1' })
    db.operatorPostReserve.updateMany.mockResolvedValue({ count: 1 })
    await expect(restoreDeletedItem(ctx, 'reserve', 'r1')).resolves.toEqual({ ok: true })
    expect(db.operatorPostReserve.updateMany).toHaveBeenCalledWith({ where: { id: 'r1', state: 'cancelled' }, data: { state: 'review', releaseAt: null, error: null, reviewRank: -3 } })
  })

  it('refuses a post nobody deleted, and one whose account is deleted', async () => {
    db.operatorPostReserve.findUnique.mockResolvedValue({ state: 'cancelled', operatorUserId: 'op1', operatorUser: { isDeleted: false } })
    db.adminAuditLog.findFirst.mockResolvedValue(null)
    await expect(restoreDeletedItem(ctx, 'reserve', 'r1')).resolves.toEqual({ ok: false, error: 'not_found' })
    db.operatorPostReserve.findUnique.mockResolvedValue({ state: 'cancelled', operatorUserId: 'op1', operatorUser: { isDeleted: true } })
    await expect(restoreDeletedItem(ctx, 'reserve', 'r1')).resolves.toEqual({ ok: false, error: 'account_deleted' })
    db.post.findFirst.mockResolvedValue({ authorId: 'op1', author: { isDeleted: true } })
    await expect(restoreDeletedItem(ctx, 'post', 'p1')).resolves.toEqual({ ok: false, error: 'account_deleted' })
    expect(db.post.update).not.toHaveBeenCalled()
  })
})

it('lists a page of deletions with their photos and says whether more follow', async () => {
  db.$queryRawUnsafe.mockResolvedValue(Array.from({ length: DELETED_ITEMS_PER_PAGE + 1 }, (_, i) => ({ kind: 'reserve', id: `r${i}`, at: new Date('2026-12-24T00:00:00Z') })))
  db.operatorPostReserve.findMany.mockResolvedValue([{ id: 'r0', text: 'hi', imageObjectKey: 'post-images/op1/a.jpg', extraImages: [{ objectKey: 'post-images/op1/b.jpg', width: 1, height: 1 }], reviewFeedback: null, operatorUser: { id: 'op1', name: 'n', handle: 'h', image: null, isDeleted: false } }])
  const page = await listDeletedItems(1)
  expect(page.hasMore).toBe(true)
  expect(page.items).toHaveLength(1)
  expect(page.items[0]).toMatchObject({ kind: 'reserve', text: 'hi', photoKeys: ['post-images/op1/a.jpg', 'post-images/op1/b.jpg'], deletedAt: '2026-12-24T00:00:00.000Z' })
})
