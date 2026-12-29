import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ findFirst: vi.fn(), findImage: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: { post: { findFirst: mocks.findFirst }, postImage: { findUnique: mocks.findImage } } }))

import { __resetHandedOutPhotos, findHandedOutPhoto, rememberHandedOutPhoto } from './handed-out-photos'
import { findReadablePostImageKey } from './post-image-access'
import { newPostImageKey, postImageVersion } from './post-image-keys'

const T0 = Date.parse('2026-12-29T14:00:00.000Z')
const first = newPostImageKey('author')
const replaced = newPostImageKey('author')

beforeEach(() => {
  vi.resetAllMocks()
  __resetHandedOutPhotos()
})

describe('photos of the posts a reader was just handed', () => {
  it('are let through for that reader, that post and that photo, for two minutes', () => {
    rememberHandedOutPhoto('reader', 'p1', 0, first, T0)
    const version = postImageVersion(first)
    expect(findHandedOutPhoto('reader', 'p1', 0, version, T0 + 119_000)).toBe(first)
    expect(findHandedOutPhoto('reader', 'p1', 0, version, T0 + 120_000)).toBeNull()
    expect(findHandedOutPhoto('other', 'p1', 0, version, T0)).toBeNull()
    expect(findHandedOutPhoto('reader', 'p2', 0, version, T0)).toBeNull()
    expect(findHandedOutPhoto('reader', 'p1', 1, version, T0)).toBeNull()
  })

  it('are looked up again once the photo was replaced, or without its version', () => {
    rememberHandedOutPhoto('reader', 'p1', 0, first, T0)
    expect(findHandedOutPhoto('reader', 'p1', 0, postImageVersion(replaced), T0)).toBeNull()
    expect(findHandedOutPhoto('reader', 'p1', 0, null, T0)).toBeNull()
  })

  it('need no question to the database; any other photo does', async () => {
    rememberHandedOutPhoto('reader', 'p1', 0, first)
    expect(await findReadablePostImageKey('p1', 'reader', null, postImageVersion(first))).toBe(first)
    expect(mocks.findFirst).not.toHaveBeenCalled()

    mocks.findFirst.mockResolvedValue({ authorId: 'author', imageObjectKey: replaced })
    expect(await findReadablePostImageKey('p1', 'reader', null, postImageVersion(replaced))).toBe(replaced)
    mocks.findFirst.mockResolvedValue(null)
    expect(await findReadablePostImageKey('p1', 'blocked-reader', null, postImageVersion(first))).toBeNull()
    expect(mocks.findFirst).toHaveBeenCalledTimes(2)
  })
})
