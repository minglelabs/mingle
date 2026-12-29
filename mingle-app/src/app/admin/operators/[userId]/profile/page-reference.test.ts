import { writeFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ user: vi.fn(), posts: vi.fn(), byImage: vi.fn(), byUser: vi.fn() }))

vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findFirst: mocks.user },
    post: { count: async () => 2, findMany: mocks.posts },
    operatorPostReserve: { count: async () => 0 },
    adminNotifyTarget: { findUnique: async () => null },
  },
}))
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('not_found') }, useRouter: () => ({ refresh() {}, push() {}, back() {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/server/admin/guard', () => ({ requireAdmin: async () => undefined }))
vi.mock('@/server/operator-review/review', () => ({ listReviewQueue: async () => null, postPhotoOrigins: mocks.byImage }))
vi.mock('@/server/reference-library/avatar-reference', () => ({ avatarReferencesByUser: mocks.byUser }))
vi.mock('@/server/operator-post-stats/load', () => ({ loadOperatorPostStats: async () => new Map() }))
vi.mock('@/server/operator-auto-reply/generate', () => ({ ageOn: () => 20 }))
vi.mock('@/server/referral', () => ({ ensureReferralCode: async () => 'CODE' }))
vi.mock('../../review/actions', () => ({ loadMoreReview: vi.fn(), loadNewestReview: vi.fn() }))
vi.mock('../../actions', () => ({}))

import OperatorProfilePage from './page'

const post = (id: string) => ({
  id, sourceText: `글 ${id}`, sourceLanguage: 'ja', publishedAt: new Date('2026-12-29T00:00:00Z'), likeCount: 0, commentCount: 0, bodyVersion: 1,
  imageObjectKey: `post-images/u/${id}.jpg`, imageWidth: 1024, imageHeight: 1365, moderationHiddenAt: null, extraImages: [], likes: [], translations: [],
})
const account = (over: object = {}) => ({
  id: 'op', name: 'misaki', handle: 'misaki', image: 'https://cdn.example/a.jpg', bio: null, birthDate: null, locationCity: null, locationCountry: null, gender: 'female', isOperator: true,
  primaryLanguages: ['ja'], interestLanguages: ['ko'], interestLanguageLevels: [1], isDeleted: false, isActive: true, referralCode: 'CODE',
  operatorAccount: { personaGender: 'female', reviewState: 'approved', pendingImage: null }, _count: { followerRelations: 1, followingRelations: 1 }, ...over,
})
const page = async (view: string) => renderToStaticMarkup(await OperatorProfilePage({ params: Promise.resolve({ userId: 'op' }), searchParams: Promise.resolve({ view }) }))

describe('reference originals on an operator account page', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.user.mockResolvedValue(account())
    mocks.posts.mockResolvedValue([post('with'), post('without')])
    mocks.byImage.mockResolvedValue(new Map([['post-images/u/with.jpg', { reference: { id: 'ref-post', objectKey: 'reference-library/p.jpg' }, middlePhoto: null }]]))
    mocks.byUser.mockResolvedValue(new Map([['op', { id: 'ref-face', objectKey: 'reference-library/f.jpg', at: '' }]]))
  })

  it('shows the library photo beside a published photo drawn from one, and only there', async () => {
    const html = await page('list')
    if (process.env.PAGE_HTML) writeFileSync(process.env.PAGE_HTML, html)
    expect(html.match(/photo=ref-post/g)).toHaveLength(1)
    const [first, second] = html.split('id="post-without"')
    expect(first).toContain('레퍼런스 원본 ›')
    expect(second).not.toContain('레퍼런스 원본')
    expect(html).toContain('photo=ref-face')
  })

  it('does not name the library photo of a new profile photo still in review', async () => {
    mocks.user.mockResolvedValue(account({ operatorAccount: { personaGender: 'female', reviewState: 'approved', pendingImage: 'https://cdn.example/new.jpg' } }))
    expect(await page('list')).not.toContain('프사 레퍼런스 원본')
  })

  it('reads no library for a real person', async () => {
    mocks.user.mockResolvedValue(account({ isOperator: false, operatorAccount: null }))
    await page('list')
    expect(mocks.byImage).not.toHaveBeenCalled()
    expect(mocks.byUser).not.toHaveBeenCalled()
  })
})
