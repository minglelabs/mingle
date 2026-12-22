import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ list: vi.fn(), claim: vi.fn(), persona: vi.fn(), user: vi.fn(), draw: vi.fn() }))

vi.mock('@/lib/prisma', () => ({ prisma: { user: { findUnique: m.user }, operatorAccount: { findUnique: vi.fn(async () => null) }, operatorPostReserve: { findFirst: vi.fn(async () => null) } } }))
vi.mock('@/server/reference-library/library', async (original) => ({
  ...(await original<typeof import('@/server/reference-library/library')>()),
  listReferencePhotos: m.list,
  claimReferencePhoto: m.claim,
}))
vi.mock('@/server/operator-avatars/generate', () => ({ loadAvatarPersona: m.persona, requestAvatarImage: m.draw, SEEDREAM_IMAGE_MODEL: 'seedream' }))

import { drawReservePostImage, referencePostKinds } from './post-image'

const photo = (id: string, kind: string, extra: object = {}) => ({ id, objectKey: `${id}.jpg`, kind, gender: null, attributes: null, summary: null, note: null, usedBy: null, ...extra })

beforeEach(() => {
  vi.clearAllMocks()
  m.persona.mockResolvedValue({ gender: 'female', age: 25, country: 'KR', city: 'Seoul', languages: ['ko'], bio: null })
  m.user.mockResolvedValue({ image: null, operatorAccount: { avatarSpec: { category: 'face', subtype: 'selfie' } } })
})

describe('referencePostKinds', () => {
  it('lists only the kinds with an unused photo that fits the account', async () => {
    m.list.mockResolvedValue([
      photo('woman', 'face', { gender: 'female' }),
      photo('man', 'person', { gender: 'male' }),
      photo('used', 'thing', { usedBy: { userId: 'x', kind: 'post', at: '2026-12-01T00:00:00Z' } }),
      photo('friends', 'group'),
    ])
    expect(await referencePostKinds('op1')).toEqual({ kinds: ['self', 'friends'], photos: 2 })
  })

  it('counts a photo two kinds of post can use once', async () => {
    m.list.mockResolvedValue([photo('back', 'person')])
    expect(await referencePostKinds('op1')).toEqual({ kinds: ['self_faceless', 'self_back'], photos: 1 })
  })

  it('has none for an anime account', async () => {
    m.list.mockResolvedValue([photo('woman', 'face')])
    m.user.mockResolvedValue({ image: null, operatorAccount: { avatarSpec: { subtype: 'anime_icon' } } })
    expect(await referencePostKinds('op1')).toEqual({ kinds: [], photos: 0 })
  })
})

describe('an automatic post photo', () => {
  it('is never drawn for an anime account or from the profile photo', async () => {
    const onNoReference = vi.fn()
    expect(await drawReservePostImage('op1', '[self] (the profile photo) smiling', undefined, undefined, { onNoReference })).toBeNull()
    m.user.mockResolvedValue({ image: null, operatorAccount: { avatarSpec: { subtype: 'anime_icon' } } })
    expect(await drawReservePostImage('op1', '[self] a selfie', undefined, undefined, { onNoReference })).toBeNull()
    expect(onNoReference).toHaveBeenCalledTimes(2)
    expect(m.draw).not.toHaveBeenCalled()
  })
})
