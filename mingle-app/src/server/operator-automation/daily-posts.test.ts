import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  userFindMany: vi.fn(),
  reserveCreate: vi.fn(),
  reserveUpdateMany: vi.fn(),
  queryRaw: vi.fn(),
  persona: vi.fn(),
  texts: vi.fn(),
  generate: vi.fn(),
  draw: vi.fn(),
  kinds: vi.fn(),
  fitText: vi.fn(),
  canDraw: vi.fn(() => true),
  full: vi.fn(async () => false),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findMany: m.userFindMany },
    operatorPostReserve: { create: m.reserveCreate, updateMany: m.reserveUpdateMany },
    $queryRaw: m.queryRaw,
  },
}))
vi.mock('@/server/operator-post-reserve/worker', () => ({ loadReservePersona: m.persona, loadExistingReserveTexts: m.texts, fitReserveTextToPhoto: m.fitText }))
vi.mock('@/server/operator-post-reserve/generate', () => ({
  generateReservePosts: m.generate,
  pickReserveTopics: (count: number) => ['food', 'travel'].slice(0, count),
  isKoreaCountry: () => true,
  reservePosterProfile: () => ({ topicFactors: {} }),
}))
vi.mock('@/server/operator-post-reserve/post-image', () => ({ drawReservePostImage: m.draw, referencePostKinds: m.kinds }))
vi.mock('@/server/operator-avatars/generate', () => ({ canDrawImagesHere: m.canDraw, generateOperatorAvatar: vi.fn() }))
vi.mock('@/server/operators/create-operator', () => ({ createOperatorAccount: vi.fn() }))
vi.mock('@/server/operators/persona-draft', () => ({ generatePersonaDrafts: vi.fn() }))
vi.mock('@/server/operators/seed-plan', () => ({ mostUnderrepresentedCountry: () => 'KR' }))

vi.mock('@/server/operator-review/review-queue-limit', () => ({ isReviewQueueFull: m.full }))

import { koreanDay, writeDailyOperatorPosts } from './worker'
import { normalizeAutomationSettings, parseAutomationSettings } from './settings'

beforeEach(() => {
  vi.clearAllMocks()
  m.queryRaw.mockResolvedValue([{ low: -10 }])
  m.persona.mockResolvedValue({ language: 'ko' })
  m.texts.mockResolvedValue([])
  m.reserveCreate.mockResolvedValue({ id: 'r1' })
  m.kinds.mockResolvedValue({ kinds: ['self', 'scene'], photos: 5 })
  m.canDraw.mockReturnValue(true)
  m.full.mockResolvedValue(false)
  // Leaves the accounts in their order (they are shuffled with it).
  vi.spyOn(Math, 'random').mockReturnValue(0.999)
  m.draw.mockResolvedValue({ objectKey: 'post-images/a/1.jpg', width: 1280, height: 960 })
})

describe('daily operator posts', () => {
  it('uses the Korean calendar day', () => {
    expect(koreanDay(new Date('2026-10-31T14:59:00Z'))).toBe('2026-10-31')
    expect(koreanDay(new Date('2026-10-31T15:00:00Z'))).toBe('2026-11-01')
  })

  it('writes one post for each account that wins the roll, at the front of review, and draws its photo', async () => {
    m.userFindMany.mockResolvedValue([{ id: 'a' }, { id: 'b' }, { id: 'c' }])
    m.generate.mockResolvedValue([{ topic: 'food', text: '라면', language: 'ko', imagePrompt: '[scene] ramen' }])
    m.draw.mockResolvedValue({ objectKey: 'post-images/a/1.jpg', width: 1280, height: 960 })
    const rolls = [0.1, 0.5, 0.15] // 20%: a and c win
    const result = await writeDailyOperatorPosts(20, new Date('2026-11-01T00:00:00Z'), () => rolls.shift() ?? 0.99)
    expect(result).toEqual({ accounts: 2, written: 2, failed: 0, noReference: 0 })
    // A staff account (no persona country, e.g. @admin) is never picked.
    expect(m.userFindMany.mock.calls[0][0].where.operatorAccount).toEqual({ reviewState: 'approved', personaCountry: { not: null } })
    expect(m.reserveCreate).toHaveBeenCalledTimes(2)
    expect(m.reserveCreate.mock.calls[0][0].data).toMatchObject({ operatorUserId: 'a', state: 'review', reviewRank: -11, imagePrompt: '[scene] ramen', language: null })
    expect(m.draw).toHaveBeenCalledWith('a', '[scene] ramen', undefined, undefined, expect.objectContaining({ onNoReference: expect.any(Function) }))
    // The row is made with its photo already in.
    expect(m.reserveCreate.mock.calls[0][0].data).toMatchObject({ imageObjectKey: 'post-images/a/1.jpg', imageWidth: 1280 })
    expect(m.generate.mock.calls[0][0].photoKinds).toEqual(['self', 'scene'])
  })

  it('stops as soon as enough waits for staff', async () => {
    m.userFindMany.mockResolvedValue([{ id: 'a' }, { id: 'b' }, { id: 'c' }])
    m.generate.mockResolvedValue([{ topic: 'food', text: '라면', language: 'ko', imagePrompt: '[scene] ramen' }])
    // Full once the first post is in.
    m.full.mockImplementation(async () => m.reserveCreate.mock.calls.length >= 1)
    expect(await writeDailyOperatorPosts(100, new Date('2026-11-01T00:00:00Z'), () => 0.5)).toEqual({ accounts: 3, written: 1, failed: 0, noReference: 0 })
    expect(m.draw).toHaveBeenCalledTimes(1)
  })

  it('writes a second post for an account that also wins the second roll', async () => {
    m.userFindMany.mockResolvedValue([{ id: 'a' }, { id: 'b' }])
    m.generate.mockImplementation(async ({ topics }: { topics: string[] }) => topics.map((topic, index) => ({ topic, text: `글${index}`, language: 'ko', imagePrompt: '[scene] ramen' })))
    // a: wins both (2 posts); b: loses the first, wins the second (1 post).
    const rolls = [0.1, 0.1, 0.9, 0.1]
    const result = await writeDailyOperatorPosts(40, new Date('2026-11-01T00:00:00Z'), () => rolls.shift() ?? 0.99, 20)
    expect(result).toEqual({ accounts: 2, written: 3, failed: 0, noReference: 0 })
    expect(m.generate.mock.calls[0][0].topics).toHaveLength(2)
    expect(m.reserveCreate.mock.calls.map((call) => call[0].data.operatorUserId)).toEqual(['a', 'a', 'b'])
  })

  it('never puts a post in review without a photo drawn from a reference', async () => {
    m.userFindMany.mockResolvedValue([{ id: 'none' }, { id: 'raced' }, { id: 'text' }, { id: 'broken' }])
    m.kinds.mockResolvedValueOnce({ kinds: [], photos: 0 })
    m.generate
      .mockResolvedValueOnce([{ topic: 'food', text: '하나', language: 'ko', imagePrompt: '[self] a selfie' }])
      .mockResolvedValueOnce([{ topic: 'food', text: '둘', language: 'ko', imagePrompt: null }])
      .mockResolvedValueOnce([{ topic: 'food', text: '셋', language: 'ko', imagePrompt: '[self] a selfie' }])
    m.draw
      .mockImplementationOnce(async (...args: unknown[]) => { (args[4] as { onNoReference: () => void }).onNoReference(); return null })
      .mockResolvedValueOnce(null)
    const result = await writeDailyOperatorPosts(100, new Date('2026-11-01T00:00:00Z'), () => 0.5)
    expect(result).toEqual({ accounts: 4, written: 0, failed: 2, noReference: 2 })
    expect(m.reserveCreate).not.toHaveBeenCalled()
    expect(m.generate).toHaveBeenCalledTimes(3)

    m.canDraw.mockReturnValue(false)
    expect(await writeDailyOperatorPosts(100, new Date('2026-11-01T00:00:00Z'), () => 0.5)).toMatchObject({ written: 0 })
    expect(m.generate).toHaveBeenCalledTimes(3)
  })

  it('stops at the number of posts a Claude Code run asked for', async () => {
    m.userFindMany.mockResolvedValue([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }])
    m.generate.mockResolvedValue([{ topic: 'food', text: '라면', language: 'ko', imagePrompt: '[scene] ramen' }])
    const result = await writeDailyOperatorPosts(100, new Date('2026-11-01T00:00:00Z'), () => 0.5, 0, { max: 2 })
    expect(result).toMatchObject({ written: 2, failed: 0 })
    expect(m.generate).toHaveBeenCalledTimes(2)
  })

  it('keeps the second roll optional in settings', () => {
    const body = { avatars: { enabled: false, intervalMinutes: 10 }, accounts: { enabled: true, perWeek: 10, totalTarget: 100 }, posts: { enabled: true, chancePercent: 40 } }
    expect(parseAutomationSettings(body)).toMatchObject({ ok: true, settings: { posts: { chancePercent: 40, secondChancePercent: 0 } } })
    expect(parseAutomationSettings({ ...body, posts: { enabled: true, chancePercent: 40, secondChancePercent: 20 } })).toMatchObject({ ok: true, settings: { posts: { secondChancePercent: 20 } } })
    expect(parseAutomationSettings({ ...body, posts: { enabled: true, chancePercent: 40, secondChancePercent: 101 } })).toEqual({ ok: false, error: 'invalid_chance' })
  })

  it('reads and requires the posts rule in settings', () => {
    expect(normalizeAutomationSettings(null).posts).toEqual({ enabled: false, chancePercent: 20, secondChancePercent: 0 })
    const body = { avatars: { enabled: false, intervalMinutes: 10 }, accounts: { enabled: true, perWeek: 10, totalTarget: 100 }, posts: { enabled: true, chancePercent: 20 } }
    expect(parseAutomationSettings(body)).toMatchObject({ ok: true, settings: { posts: { enabled: true, chancePercent: 20 } } })
    expect(parseAutomationSettings({ ...body, posts: { enabled: true, chancePercent: 0 } })).toEqual({ ok: false, error: 'invalid_chance' })
  })
})
