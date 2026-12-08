import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  likeFindMany: vi.fn(),
  queryRaw: vi.fn(),
  postFindMany: vi.fn(),
  serialize: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: {
    postLike: { findMany: mocks.likeFindMany },
    post: { findMany: mocks.postFindMany },
    $queryRaw: mocks.queryRaw,
  },
}))
vi.mock('@/server/feed/feed-post-loader', () => ({
  feedPostRowSelect: { id: true },
  serializePostsPage: mocks.serialize,
}))

import { loadActivityPosts } from './activity-posts'
import { ACTIVITY_POSTS_COPY_LOCALES } from '@/i18n/activity-posts-copy'
import { decodeTimeCursor } from '@/server/feed/post-list-cursor'

const at = (minute: number) => new Date(Date.UTC(2026, 11, 8, 0, minute))

// Owner, 2026-12-08: My page lists the posts I liked and the posts I commented on.
describe('activity posts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.serialize.mockImplementation(async (rows: { id: string }[]) => rows.map((row) => ({ id: row.id })))
  })

  it('lists liked posts in like order, dropping posts no longer shown', async () => {
    mocks.likeFindMany.mockResolvedValue([
      { postId: 'p3', createdAt: at(30) },
      { postId: 'gone', createdAt: at(20) },
      { postId: 'p1', createdAt: at(10) },
    ])
    mocks.postFindMany.mockResolvedValue([{ id: 'p1' }, { id: 'p3' }])
    const result = await loadActivityPosts({ userId: 'me', kind: 'liked', cursor: null, limit: 10, displayLanguage: null })
    expect(result.posts.map((p) => p.id)).toEqual(['p3', 'p1'])
    expect(result.nextCursor).toBeNull()
    expect(mocks.postFindMany.mock.calls[0][0].where).toMatchObject({ authorId: { not: 'me' }, visibility: 'public' })
  })

  it('pages commented posts by the latest comment', async () => {
    mocks.queryRaw.mockResolvedValue([
      { post_id: 'a', at: at(50) },
      { post_id: 'b', at: at(40) },
      { post_id: 'c', at: at(30) },
    ])
    mocks.postFindMany.mockResolvedValue([{ id: 'a' }, { id: 'b' }, { id: 'c' }])
    const result = await loadActivityPosts({ userId: 'me', kind: 'commented', cursor: null, limit: 2, displayLanguage: null })
    expect(result.posts.map((p) => p.id)).toEqual(['a', 'b'])
    expect(decodeTimeCursor(result.nextCursor)).toEqual({ publishedAt: at(40).toISOString(), id: 'b' })
  })

  it('has copy for all 15 app languages', () => {
    expect(ACTIVITY_POSTS_COPY_LOCALES).toHaveLength(15)
  })
})
