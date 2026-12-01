import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ findUnique: vi.fn(), update: vi.fn(), audit: vi.fn(), firstComment: vi.fn(), firstLike: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: {
  post: { findUnique: mocks.findUnique, update: mocks.update },
  postComment: { findFirst: mocks.firstComment },
  postLike: { findFirst: mocks.firstLike },
} }))
vi.mock('@/server/admin/audit', () => ({ writeAdminAudit: mocks.audit }))

import { editOperatorPostTime } from './edit'

const NOW = new Date('2026-11-24T08:00:00Z')
const ctx = { sessionId: 's', ip: null, userAgent: null } as never

describe('moving a published operator post to another time', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.findUnique.mockResolvedValue({ id: 'p1', authorId: 'op1', bodyVersion: 1, sourceText: 'x', sourceLanguage: 'ko', author: { isOperator: true } })
    mocks.firstComment.mockResolvedValue(null)
    mocks.firstLike.mockResolvedValue(null)
  })

  const savedAt = () => mocks.update.mock.calls[0][0].data.publishedAt as Date

  // Owner, 2026-12-02: a staff-picked time sat exactly on :00.000, and a post moved later had older comments.
  it('sets both its publish and creation time, in the picked minute at an ordinary second', async () => {
    await expect(editOperatorPostTime(ctx, 'p1', '2026-11-24T05:37:00.000Z', NOW)).resolves.toEqual({ ok: true })
    const at = savedAt()
    expect(mocks.update).toHaveBeenCalledWith({ where: { id: 'p1' }, data: { publishedAt: at, createdAt: at } })
    expect(Math.floor(at.getTime() / 60_000) * 60_000).toBe(Date.parse('2026-11-24T05:37:00.000Z'))
  })

  it('never puts the post after its first comment or like', async () => {
    mocks.firstComment.mockResolvedValue({ createdAt: new Date('2026-11-24T03:00:00Z') })
    mocks.firstLike.mockResolvedValue({ createdAt: new Date('2026-11-24T02:30:00Z') })
    await editOperatorPostTime(ctx, 'p1', '2026-11-24T05:37:00.000Z', NOW)
    expect(savedAt().getTime()).toBeLessThanOrEqual(Date.parse('2026-11-24T02:29:00Z'))
  })

  it('refuses a future or unreadable time, and real users\' posts', async () => {
    await expect(editOperatorPostTime(ctx, 'p1', '2026-11-25T00:00:00Z', NOW)).resolves.toMatchObject({ ok: false, error: 'invalid_time' })
    await expect(editOperatorPostTime(ctx, 'p1', 'nope', NOW)).resolves.toMatchObject({ ok: false, error: 'invalid_time' })
    mocks.findUnique.mockResolvedValue({ id: 'p2', author: { isOperator: false } })
    await expect(editOperatorPostTime(ctx, 'p2', '2026-11-24T05:00:00Z', NOW)).resolves.toMatchObject({ ok: false, error: 'not_found' })
    expect(mocks.update).not.toHaveBeenCalled()
  })
})
