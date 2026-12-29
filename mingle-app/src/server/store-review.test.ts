import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ eventFind: vi.fn(), queryRaw: vi.fn() }))
vi.mock('@/lib/prisma', () => ({
  prisma: { appEventLog: { findFirst: mocks.eventFind }, $queryRaw: mocks.queryRaw },
}))

import { storeReviewState } from './store-review'

const now = new Date('2026-12-29T00:00:00Z')

// Owner, 2026-12-29: ask once the other person has answered, not days later at a launch.
describe('store review moment', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.eventFind.mockResolvedValue(null)
    mocks.queryRaw.mockResolvedValue([{ replied: true }])
  })

  it('is due from the first reply in the room just left', async () => {
    await expect(storeReviewState('u', 'c', now)).resolves.toEqual({ due: true, asked: false })
    mocks.queryRaw.mockResolvedValue([{ replied: false }])
    await expect(storeReviewState('u', 'c', now)).resolves.toEqual({ due: false, asked: false })
  })

  it('is not due again for 90 days, without reading the room', async () => {
    mocks.eventFind.mockResolvedValue({ id: 'e' })
    await expect(storeReviewState('u', 'c', now)).resolves.toEqual({ due: false, asked: true })
    expect(mocks.eventFind.mock.calls[0][0].where.createdAt.gt).toEqual(new Date('2026-09-30T00:00:00Z'))
    expect(mocks.queryRaw).not.toHaveBeenCalled()
  })

  // 2026-12-24: 6 s per check, a read of every message in the service.
  it('reads the messages of that one room only', async () => {
    await storeReviewState('u', 'c', now)
    const sql = (mocks.queryRaw.mock.calls[0][0] as readonly string[]).join('?')
    expect(sql.match(/FROM app\.app_messages/g)).toHaveLength(2)
    expect(sql.match(/session_key = channel\.session_key/g)).toHaveLength(2)
    expect(sql).toContain('WHERE channel.id = ?')
  })
})
