import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  user: { findUnique: vi.fn() },
  postLike: { findMany: vi.fn() },
  userFollow: { findMany: vi.fn() },
  postTranslation: { findMany: vi.fn() },
}))
vi.mock('@/lib/prisma', () => ({ prisma: db }))

import { feedPostRowSelect, serializePostsPage, startSerializerReads } from './feed-post-loader'
import { __resetHandedOutPhotos, findHandedOutPhoto } from '@/server/posts/handed-out-photos'
import { newPostImageKey, postImageVersion } from '@/server/posts/post-image-keys'
import type { SerializerPostRow } from '@/server/posts/feed-post-serializer'

describe('feedPostRowSelect', () => {
  it('reads author.isOfficial for every list that shares it (profile grid, search, archive, hidden)', () => {
    expect(feedPostRowSelect.author.select.isOfficial).toBe(true)
  })

  it('reads author.isOperator for the same lists and the single-post read', () => {
    expect(feedPostRowSelect.author.select.isOperator).toBe(true)
  })
})

const post = (over: Partial<SerializerPostRow> = {}): SerializerPostRow => ({
  id: 'p1',
  authorId: 'author',
  bodyVersion: 1,
  sourceText: 'hallo',
  sourceLanguage: 'de',
  backgroundKey: 'warm-cream',
  imageObjectKey: null,
  visibility: 'public',
  deletedAt: null,
  likeCount: 0,
  commentCount: 0,
  publishedAt: new Date('2026-12-29T00:00:00.000Z'),
  author: { id: 'author', handle: 'a', name: 'A', image: null, imageObjectKey: null },
  ...over,
} as SerializerPostRow)

/** The text of the translation says which language was asked for. */
const translationsAsked = () => db.postTranslation.findMany.mock.calls
  .map(([args]) => (args as { where: { language?: string } }).where.language)
  .filter(Boolean)

describe('serializePostsPage', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    __resetHandedOutPhotos()
    db.user.findUnique.mockResolvedValue({ defaultDisplayLanguage: null, primaryLanguages: [] })
    db.postLike.findMany.mockResolvedValue([])
    db.userFollow.findMany.mockResolvedValue([])
    db.postTranslation.findMany.mockImplementation(async ({ where }: { where: { language?: string } }) => (
      where.language ? [{ postId: 'p1', bodyVersion: 1, language: where.language, status: 'ready', text: `in ${where.language}` }] : []
    ))
  })

  it('shows the posts in the language the reader saved, whatever language the app is in', async () => {
    db.user.findUnique.mockResolvedValue({ defaultDisplayLanguage: 'ko', primaryLanguages: ['en'] })
    const [shown] = await serializePostsPage([post()], { viewerId: 'me', rawDisplayLanguage: 'en' })
    expect(shown).toMatchObject({ displayText: 'in ko', displayLanguage: 'ko' })
    expect(translationsAsked()).toEqual(['ko'])
  })

  it('takes their own language without a saved one, and the language of the app without either', async () => {
    db.user.findUnique.mockResolvedValue({ defaultDisplayLanguage: null, primaryLanguages: ['ja', 'en'] })
    expect(await serializePostsPage([post()], { viewerId: 'me', rawDisplayLanguage: 'en' })).toMatchObject([{ displayLanguage: 'ja' }])
    db.user.findUnique.mockResolvedValue({ defaultDisplayLanguage: null, primaryLanguages: [] })
    expect(await serializePostsPage([post()], { viewerId: 'me', rawDisplayLanguage: 'en' })).toMatchObject([{ displayLanguage: 'en' }])
    expect(await serializePostsPage([post()], { viewerId: null, rawDisplayLanguage: 'fr' })).toMatchObject([{ displayLanguage: 'fr' }])
  })

  it('does not ask for the language again when it is on its way already', async () => {
    const [shown] = await serializePostsPage([post()], {
      viewerId: 'me', rawDisplayLanguage: 'en', viewerLanguage: Promise.resolve('ko'),
    })
    expect(shown.displayLanguage).toBe('ko')
    expect(db.user.findUnique).not.toHaveBeenCalled()
  })

  it('uses what was read ahead when it covers the page, and reads anew when it does not', async () => {
    const options = { viewerId: 'me', rawDisplayLanguage: 'en' }
    db.postLike.findMany.mockResolvedValue([{ postId: 'p1' }])
    const started = startSerializerReads(['p1', 'gone'], ['author'], options)
    expect(db.postLike.findMany).toHaveBeenCalledTimes(1)
    expect(await serializePostsPage([post()], options, started)).toMatchObject([{ id: 'p1', likedByMe: true }])
    expect(db.postLike.findMany).toHaveBeenCalledTimes(1)

    await serializePostsPage([post(), post({ id: 'p2' })], options, started)
    expect(db.postLike.findMany).toHaveBeenCalledTimes(2)
  })

  it('lets the reader fetch the photos of these posts without another check, and nobody else', async () => {
    const first = newPostImageKey('author')
    const second = newPostImageKey('author')
    const foreign = newPostImageKey('somebody-else')
    const [shown] = await serializePostsPage([
      post({ imageObjectKey: first, extraImages: [{ position: 1, imageObjectKey: second, imageWidth: 10, imageHeight: 10 }] }),
      post({ id: 'p2', imageObjectKey: foreign }),
    ], { viewerId: 'me', rawDisplayLanguage: 'en' })
    expect(findHandedOutPhoto('me', 'p1', 0, postImageVersion(first))).toBe(first)
    expect(findHandedOutPhoto('me', 'p1', 1, postImageVersion(second))).toBe(second)
    expect(findHandedOutPhoto('someone', 'p1', 0, postImageVersion(first))).toBeNull()
    // A key that was not issued to the author is never let through.
    expect(findHandedOutPhoto('me', 'p2', 0, postImageVersion(foreign))).toBeNull()
    // The app gets the address, never the key itself.
    expect(JSON.stringify(shown)).not.toContain('post-images/')
    expect(JSON.stringify(shown)).toContain(`/api/posts/p1/image?index=1&v=${postImageVersion(second)}`)
  })
})
