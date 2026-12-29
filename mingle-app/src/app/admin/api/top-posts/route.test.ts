import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ staff: vi.fn(), findMany: vi.fn(), update: vi.fn(), load: vi.fn(), audit: vi.fn() }))

vi.mock('@/server/admin/app-staff', () => ({ resolveAppStaff: mocks.staff }))
vi.mock('@/lib/prisma', () => ({ prisma: { post: { findMany: mocks.findMany } } }))
vi.mock('@/server/admin/audit', () => ({ writeAdminAudit: mocks.audit }))
vi.mock('@/server/posts/post-visibility', () => ({ visiblePostWhere: () => ({}) }))
vi.mock('@/server/feed/starter-feed', () => ({ STARTER_SEGMENTS: ['ko', 'foreign'], loadStarterFeed: mocks.load, updateTopPosts: mocks.update }))

import { GET, POST } from './route'

const post = (body: unknown) => POST(new Request('https://example.com/admin/api/top-posts', { method: 'POST', body: JSON.stringify(body) }))

describe('/admin/api/top-posts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.staff.mockResolvedValue({ ctx: { sessionId: null }, staffUserId: 'royce' })
    mocks.load.mockResolvedValue({ ko: ['a'], foreign: [], addedAt: { a: 'x' } })
    mocks.update.mockResolvedValue({ ko: ['a', 'b'], foreign: [] })
    mocks.findMany.mockResolvedValue([])
  })

  it('refuses everyone but staff, for reading and for changing', async () => {
    mocks.staff.mockResolvedValue(null)
    expect((await GET()).status).toBe(403)
    expect((await post({ postIds: ['a'], segments: ['ko'], action: 'add' })).status).toBe(403)
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('gives staff the two pools', async () => {
    expect(await (await GET()).json()).toEqual({ ko: ['a'], foreign: [] })
  })

  it('adds only posts everyone can see, and says how many were left out and how many authors are minors', async () => {
    mocks.findMany.mockResolvedValue([{ id: 'b', author: { birthDate: new Date() } }, { id: 'a', author: { birthDate: new Date('1990-01-01') } }])
    const response = await post({ postIds: ['a', 'b', 'hidden', 'a'], segments: ['ko'], action: 'add' })
    expect(await response.json()).toEqual({ ko: ['a', 'b'], foreign: [], skipped: 1, minors: 1 })
    expect(mocks.update).toHaveBeenCalledWith({ postIds: ['a', 'b'], segments: ['ko'], action: 'add' })
    expect(mocks.audit).toHaveBeenCalledTimes(1)
  })

  it('takes a post out even when it is no longer visible', async () => {
    await post({ postIds: ['gone'], segments: ['ko', 'foreign'], action: 'remove' })
    expect(mocks.update).toHaveBeenCalledWith({ postIds: ['gone'], segments: ['ko', 'foreign'], action: 'remove' })
  })

  it.each([
    [{ postIds: [], segments: ['ko'], action: 'add' }],
    [{ postIds: ['a'], segments: ['everyone'], action: 'add' }],
    [{ postIds: ['a'], segments: ['ko'], action: 'pin' }],
    [{ postIds: Array.from({ length: 201 }, (_, i) => `p${i}`), segments: ['ko'], action: 'add' }],
  ])('refuses a malformed change', async (body) => {
    expect((await post(body)).status).toBe(400)
    expect(mocks.update).not.toHaveBeenCalled()
  })
})
