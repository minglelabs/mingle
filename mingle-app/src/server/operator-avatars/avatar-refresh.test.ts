import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))
vi.mock('@/server/admin/audit', () => ({ writeAdminAudit: vi.fn() }))
vi.mock('@/server/operators/avatar-candidate', () => ({ candidateDrawing: () => false }))
vi.mock('@/server/operator-post-reserve/post-image', () => ({ neutralizeReferenceLook: vi.fn() }))
vi.mock('./generate', () => ({ canDrawImagesHere: () => true, generateOperatorAvatar: vi.fn() }))

import { isFaceAvatarSpec, pickAvatarRefreshAccounts } from './avatar-refresh'

const day = (n: number) => new Date(Date.UTC(2026, 10, n))

describe('profile photo refresh', () => {
  it('redraws only photos that show the face', () => {
    expect(isFaceAvatarSpec({ category: 'face', subtype: 'cafe_selfie' })).toBe(true)
    expect(isFaceAvatarSpec({ category: 'partial', subtype: 'half_face' })).toBe(true)
    expect(isFaceAvatarSpec({ category: 'face', subtype: 'anime_icon' })).toBe(false)
    expect(isFaceAvatarSpec({ category: 'object', subtype: 'coffee' })).toBe(false)
    expect(isFaceAvatarSpec({ category: 'body', subtype: 'back_view' })).toBe(false)
    expect(isFaceAvatarSpec(null)).toBe(false)
  })

  it('draws a face photo of the same person, never copying the old shot', async () => {
    const { SAME_FACE_LINE } = await vi.importActual<typeof import('./generate')>('./generate')
    expect(SAME_FACE_LINE).toContain('Keep exactly the same face')
    expect(SAME_FACE_LINE).toContain('a different outfit, a different place, a different pose')
    expect(SAME_FACE_LINE).toContain('Do not copy')
  })

  it('picks a few among the oldest photos, never the same account twice', () => {
    const accounts = Array.from({ length: 40 }, (_, index) => ({ id: `op_${index}`, createdAt: day(1), avatarGeneratedAt: day(index + 1) }))
    const picked = pickAvatarRefreshAccounts(accounts, 2, () => 0.5)
    expect(picked).toHaveLength(2)
    expect(new Set(picked).size).toBe(2)
    // Only from the 10 oldest photos.
    for (const id of picked) expect(Number(id.split('_')[1])).toBeLessThan(10)
    expect(pickAvatarRefreshAccounts(accounts.slice(0, 1), 3, Math.random)).toEqual(['op_0'])
    expect(pickAvatarRefreshAccounts([], 2)).toEqual([])
  })
})
