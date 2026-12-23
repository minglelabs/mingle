import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ userFind: vi.fn(), eventFind: vi.fn(), queryRaw: vi.fn() }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: mocks.userFind },
    appEventLog: { findFirst: mocks.eventFind },
    $queryRaw: mocks.queryRaw,
  },
}))

import { isStoreReviewDue } from './store-review'
import { shellSupportsStoreReview } from '@/components/store-review-prompt'

const now = new Date('2026-12-08T00:00:00Z')
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000)

// Owner, 2026-12-08: ask for store ratings, but only people who really used the app.
describe('store review prompt', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.userFind.mockResolvedValue({ createdAt: daysAgo(5) })
    mocks.eventFind.mockResolvedValue(null)
    mocks.queryRaw.mockResolvedValue([{ sent: BigInt(10), replied: true }])
  })

  it('is due for a 2-day-old account that chatted and got a reply', async () => {
    await expect(isStoreReviewDue('u', now)).resolves.toBe(true)
  })

  it('waits for new accounts, light users, no reply, and 90 days after asking', async () => {
    mocks.userFind.mockResolvedValueOnce({ createdAt: daysAgo(1) })
    await expect(isStoreReviewDue('u', now)).resolves.toBe(false)
    mocks.queryRaw.mockResolvedValueOnce([{ sent: BigInt(9), replied: true }])
    await expect(isStoreReviewDue('u', now)).resolves.toBe(false)
    mocks.queryRaw.mockResolvedValueOnce([{ sent: BigInt(10), replied: false }])
    await expect(isStoreReviewDue('u', now)).resolves.toBe(false)
    mocks.eventFind.mockResolvedValueOnce({ id: 'e' })
    await expect(isStoreReviewDue('u', now)).resolves.toBe(false)
  })

  // 2026-12-24: 6 s per check, a read of every message in the service.
  it('looks for a reply room by room', async () => {
    await isStoreReviewDue('u', now)
    const sql = (mocks.queryRaw.mock.calls[0][0] as readonly string[]).join('?')
    expect(sql).toContain('CROSS JOIN LATERAL')
    expect(sql).not.toMatch(/session_key\s+IN/i)
  })

  it('only asks app builds that can show the sheet', () => {
    expect(shellSupportsStoreReview({ type: 'capabilities', storeReview: true })).toBe(true)
    expect(shellSupportsStoreReview({ type: 'capabilities' })).toBe(false)
  })
})
