import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  settingFindUnique: vi.fn(),
  queryRaw: vi.fn(),
  reserveUpdateMany: vi.fn(),
  reserveFindMany: vi.fn(),
  reserveCreateMany: vi.fn(),
  userFindFirst: vi.fn(),
  postFindMany: vi.fn(),
  audit: vi.fn(),
  publishPost: vi.fn(),
  checkOperator: vi.fn(),
  generateJson: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: {
    adminSetting: { findUnique: mocks.settingFindUnique },
    operatorPostReserve: { updateMany: mocks.reserveUpdateMany, findMany: mocks.reserveFindMany, createMany: mocks.reserveCreateMany },
    user: { findFirst: mocks.userFindFirst },
    post: { findMany: mocks.postFindMany },
    $queryRaw: mocks.queryRaw,
  },
}))
vi.mock('./post-image', () => ({ drawReservePostImage: vi.fn(), referencePostKinds: vi.fn(async () => ({ kinds: ['scene'], photos: 5 })) }))
vi.mock('@/server/admin/audit', () => ({ writeAdminAudit: mocks.audit }))
vi.mock('@/server/posts/publish-post', () => ({ publishPost: mocks.publishPost }))
vi.mock('@/server/operator-posts/operator-check', () => ({
  checkOperatorForPosting: mocks.checkOperator,
  personaLanguageOf: () => 'ko',
}))
vi.mock('@/server/llm/generate-json', () => ({ OPERATOR_TEXT_OPUS_UNTIL: new Date('2027-01-10T00:00:00+09:00'), operatorTextModel: (now: Date = new Date()) => (now.getTime() < new Date('2027-01-10T00:00:00+09:00').getTime() ? 'claude-opus-5-6' : 'claude-haiku-5-5'), OPERATOR_POST_TEXT_MODEL: 'claude-opus-5-6', OPERATOR_TEXT_MODEL: 'claude-haiku-5-5', resolveJsonProvider: () => 'gemini', extractJsonText: (t: string) => t, generateJson: mocks.generateJson }))

import { DEFAULT_SEED_PLAN, defaultSeedRows, parseSeedCount, seedPlanTotal } from '@/app/admin/operators/seed/seed-plan'
import { cleanReservePost, generateReservePosts, pickReserveTopics, RESERVE_TOPICS, reservePostKey, resolveReserveModel } from './generate'
import { avoidLocalNight, nextReleaseAt, utcOffsetHoursOf } from './schedule'
import { normalizePostReserveSettings, parsePostReserveDailyPercent, parsePostReserveTarget, postsPerDay } from './settings'
import { reserveClientPostId, runOperatorPostReserve } from './worker'

const NOW = new Date('2026-10-03T03:00:00.000Z') // 12:00 in Korea
const HOUR = 60 * 60_000
const persona = { name: '민아', bio: '커피랑 산책', age: 26, city: 'Seoul', country: 'South Korea', language: 'ko' }

function answer(posts: Array<{ slot: number; text: string; photo?: string }>) {
  mocks.generateJson.mockImplementation(async (request: { validate: (value: unknown) => unknown }) => request.validate({ posts }))
}

describe('post reserve settings', () => {
  it('defaults to off, 200 posts and 1% a day (2 posts per account per day)', () => {
    const settings = normalizePostReserveSettings(null)
    expect(settings).toEqual({ enabled: false, targetPerOperator: 200, dailyPercent: 1 })
    expect(postsPerDay(settings)).toBe(2)
  })

  it('validates the target and the percentage', () => {
    expect(parsePostReserveTarget('200')).toBe(200)
    expect(parsePostReserveTarget(9)).toBeNull()
    expect(parsePostReserveTarget(501)).toBeNull()
    expect(parsePostReserveDailyPercent('0.5')).toBe(0.5)
    expect(parsePostReserveDailyPercent(0)).toBeNull()
    expect(parsePostReserveDailyPercent(11)).toBeNull()
  })
})

describe('release schedule', () => {
  it('knows the persona countries and falls back to UTC', () => {
    expect(utcOffsetHoursOf('kr')).toBe(9)
    expect(utcOffsetHoursOf(null)).toBe(0)
  })

  it('moves a night-time release to the local morning', () => {
    const night = new Date('2026-10-03T18:30:00.000Z') // 03:30 in Korea
    const moved = avoidLocalNight(night, 9, () => 0.5)
    expect(moved.toISOString()).toBe('2026-10-04T00:30:00.000Z') // 09:30 in Korea
    const day = new Date('2026-10-03T05:00:00.000Z')
    expect(avoidLocalNight(day, 9, () => 0.5)).toBe(day)
  })

  it('spaces an account\'s posts by a jittered share of the day', () => {
    const lastAt = new Date(NOW.getTime() - HOUR)
    const soonest = nextReleaseAt({ now: NOW, lastAt, postsPerDay: 2, personaCountry: 'KR', random: () => 0 })
    const latest = nextReleaseAt({ now: NOW, lastAt, postsPerDay: 2, personaCountry: 'KR', random: () => 0.999 })
    expect(soonest.getTime() - lastAt.getTime()).toBeCloseTo(12 * HOUR * 0.6, -4)
    expect(latest.getTime() - lastAt.getTime()).toBeGreaterThan(12 * HOUR)
    expect(latest.getTime() - lastAt.getTime()).toBeLessThan(12 * HOUR * 1.4 + 11 * HOUR)
  })

  it('starts a new account inside its first gap and an overdue one soon', () => {
    const first = nextReleaseAt({ now: NOW, lastAt: null, postsPerDay: 2, personaCountry: 'KR', random: () => 0.25 })
    expect(first.getTime() - NOW.getTime()).toBe(3 * HOUR)
    const overdue = nextReleaseAt({ now: NOW, lastAt: new Date(NOW.getTime() - 72 * HOUR), postsPerDay: 2, personaCountry: 'KR', random: () => 0.5 })
    expect(overdue.getTime() - NOW.getTime()).toBeLessThanOrEqual(5 * 60_000)
  })
})

describe('reserve post generation', () => {
  it('writes post text with Claude Opus 5.6 unless overridden', () => {
    expect(resolveReserveModel({} as NodeJS.ProcessEnv)).toBe('claude-opus-5-6')
  })

  beforeEach(() => vi.clearAllMocks())

  it('picks varied topics from the catalog', () => {
    const topics = pickReserveTopics(20)
    expect(topics).toHaveLength(20)
    const keys = new Set(RESERVE_TOPICS.map((topic) => topic.key))
    expect(topics.every((topic) => keys.has(topic))).toBe(true)
    for (const key of keys) expect(topics.filter((topic) => topic === key).length).toBeLessThanOrEqual(2)
  })

  it('rejects contact details, hashtags, the app name and over-long text', () => {
    expect(cleanReservePost('  오늘 커피 맛있다  ')).toBe('오늘 커피 맛있다')
    expect(cleanReservePost('카톡 주세요 https://example.com')).toBeNull()
    expect(cleanReservePost('맛집 #서울')).toBeNull()
    expect(cleanReservePost('HashChat 재밌네')).toBeNull()
    expect(cleanReservePost('가'.repeat(401))).toBeNull()
    expect(cleanReservePost(3)).toBeNull()
  })

  it('drops posts past two short lines, a hello or intro past three (owner, 2026-12-15)', () => {
    expect(cleanReservePost('tteokbokki 4000 won lol')).toBe('tteokbokki 4000 won lol')
    expect(cleanReservePost('one\ntwo\nthree')).toBeNull()
    expect(cleanReservePost('Larissa\n24\nSão Paulo', 'photo_intro')).toBe('Larissa\n24\nSão Paulo')
    expect(cleanReservePost('a\nb\nc\nd', 'greeting')).toBeNull()
    // Hangul counts double: 25 characters fit, 26 do not.
    expect(cleanReservePost('가'.repeat(25))).not.toBeNull()
    expect(cleanReservePost('가'.repeat(26))).toBeNull()
    expect(cleanReservePost('oi oi, Larissa, paulistana perdida em Seul / procurando amigo pra trocar português por coreano', 'greeting')).toBeNull()
    expect(cleanReservePost('x'.repeat(60), 'greeting')).not.toBeNull()
    expect(cleanReservePost('x'.repeat(60))).toBeNull()
  })

  it('compares posts ignoring case, spacing and punctuation', () => {
    expect(reservePostKey('Hello,  World!')).toBe(reservePostKey('hello world'))
  })

  it('keeps one valid, new post per slot', async () => {
    answer([
      { slot: 1, text: '김치찌개 끓였는데 생각보다 잘 됐다' },
      { slot: 1, text: '같은 슬롯 두 번째' },
      { slot: 2, text: '이미 있는 글!' },
      { slot: 3, text: '링크 https://a.example' },
      { slot: 9, text: '없는 슬롯' },
    ])
    const posts = await generateReservePosts({ persona, topics: ['food', 'thought', 'hobby'], existingTexts: ['이미 있는 글'], random: () => 0.99 })
    expect(posts).toEqual([{ topic: 'food', text: '김치찌개 끓였는데 생각보다 잘 됐다', language: 'ko', imagePrompt: null }])
    const request = mocks.generateJson.mock.calls[0][0]
    expect(request.input.slots).toHaveLength(3)
    expect(request.instructions).toContain('(ko)')
    expect(request.instructions).toContain('Never mention a date')
  })

  it('attaches a photo description and writes learner posts in the language being learned', async () => {
    answer([{ slot: 1, text: '오늘 라멘 먹었어요', photo: '  a bowl of ramen on a   counter ' }])
    const posts = await generateReservePosts({
      persona: { ...persona, language: 'ja' }, topics: ['food'], existingTexts: [], random: () => 0, seed: 'op_ja',
    })
    // random() = 0 picks the first photo kind, a photo of the poster, and tags the description with it.
    expect(posts).toEqual([{ topic: 'food', text: '오늘 라멘 먹었어요', language: 'ko', imagePrompt: '[self] a bowl of ramen on a counter' }])
    const request = mocks.generateJson.mock.calls[0][0]
    expect(request.input.slots[0]).toMatchObject({ language: 'ko', photo: 'self' })
    expect(request.input.slots[0].setup).toEqual(expect.any(String))
    expect(request.input.learner.language).toBe('ko')
  })

  it('gives a photo intro a flattering photo of the poster, half of them the profile photo itself', async () => {
    answer([{ slot: 1, text: '24, Korea 🇰🇷 and you?', photo: 'a clear smiling photo of them at a café' }])
    const withProfile = await generateReservePosts({ persona, topics: ['photo_intro'], existingTexts: [], random: () => 0 })
    expect(withProfile[0].imagePrompt).toBe('[self] (the profile photo) a clear smiling photo of them at a café')
    expect(mocks.generateJson.mock.calls.at(-1)![0].input.slots[0]).toMatchObject({ photo: 'self', setup: expect.stringContaining('best, most flattering') })
    answer([{ slot: 1, text: '24, Korea 🇰🇷 and you?', photo: 'a clear smiling photo of them at a café' }])
    const drawn = await generateReservePosts({ persona, topics: ['photo_intro'], existingTexts: [], random: () => 0.99 })
    expect(drawn[0].imagePrompt).toBe('[self] a clear smiling photo of them at a café')
  })

  it('makes some posts of Asian accounts photo-booth prints, never of others', async () => {
    answer([{ slot: 1, text: '인생네컷 찍음', photo: 'a pink backdrop and a white frame' }])
    const booth = await generateReservePosts({ persona: { ...persona, language: 'ko', gender: 'female' }, topics: ['food'], existingTexts: [], random: () => 0 })
    expect(booth[0].imagePrompt).toBe('[self] (photo booth) a pink backdrop and a white frame')
    expect(mocks.generateJson.mock.calls.at(-1)![0].input.slots[0].setup).toContain('photo-booth print')
    answer([{ slot: 1, text: 'photo', photo: 'a pink backdrop and a white frame' }])
    const other = await generateReservePosts({ persona: { ...persona, language: 'es', gender: 'female' }, topics: ['food'], existingTexts: [], random: () => 0 })
    expect(other[0].imagePrompt ?? '').not.toContain('(photo booth)')
  })

  it('gives every post a photo of a kind the reference library can serve', async () => {
    answer([1, 2, 3, 4].map((slot) => ({ slot, text: `글 ${slot}`, photo: 'something' })))
    const posts = await generateReservePosts({ persona, topics: ['thought', 'photo_intro', 'daily', 'korea_trip'], existingTexts: [], random: () => 0.2, photoKinds: ['self_back'] })
    expect(posts).toHaveLength(4)
    for (const post of posts) expect(post.imagePrompt).toMatch(/^\[self_back\]/)
    // Never the profile photo itself, which is not drawn from a reference photo.
    const intro = await generateReservePosts({ persona, topics: ['photo_intro'], existingTexts: [], random: () => 0.01, photoKinds: ['self'] })
    expect(intro[0].imagePrompt).not.toContain('(the profile photo)')
  })

  it('drops a photo description the slot did not ask for', async () => {
    answer([{ slot: 1, text: '그냥 글', photo: 'a cat' }])
    const posts = await generateReservePosts({ persona, topics: ['thought'], existingTexts: [], random: () => 0.99 })
    expect(posts[0].imagePrompt).toBeNull()
  })
})

describe('reserve worker', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.reserveUpdateMany.mockResolvedValue({ count: 1 })
    mocks.checkOperator.mockResolvedValue({ ok: true, account: { id: 'op_1', primaryLanguages: ['ko'] } })
    mocks.publishPost.mockResolvedValue({ kind: 'created', post: { id: 'post_1' } })
  })

  it('does nothing while the reserve is off', async () => {
    mocks.settingFindUnique.mockResolvedValue(null)
    mocks.queryRaw.mockResolvedValueOnce([]) // posts staff scheduled still go out
    expect(await runOperatorPostReserve({ now: () => NOW })).toMatchObject({ enabled: false, released: 0, generated: 0 })
    expect(mocks.queryRaw).toHaveBeenCalledTimes(1)
  })

  it('releases due posts, schedules the next one and refills an account', async () => {
    mocks.settingFindUnique.mockResolvedValue({ value: { enabled: true, targetPerOperator: 200, dailyPercent: 1 } })
    mocks.queryRaw
      .mockResolvedValueOnce([]) // scheduled by staff
      .mockResolvedValueOnce([{ id: 'r1', operatorUserId: 'op_1', text: '산책 다녀옴', attempts: 1 }]) // claim
      .mockResolvedValueOnce([{ operatorUserId: 'op_1', personaCountry: 'KR', lastAt: NOW, headId: 'r2' }]) // unscheduled
      .mockResolvedValueOnce([{ operatorUserId: 'op_1', waiting: 40 }]) // refill
    mocks.userFindFirst.mockResolvedValue({ name: '민아', bio: null, birthDate: null, locationCity: 'Seoul', locationCountry: 'South Korea', primaryLanguages: ['ko'] })
    mocks.reserveFindMany.mockResolvedValue([])
    mocks.postFindMany.mockResolvedValue([])
    answer([{ slot: 1, text: '요즘 일본어 공부가 재밌다', photo: 'a street' }, { slot: 2, text: '다들 아침에 뭐 먹어?', photo: 'toast' }, { slot: 3, text: '사진 없는 글' }])
    mocks.reserveCreateMany.mockResolvedValue({ count: 2 })

    const summary = await runOperatorPostReserve({ now: () => NOW, random: () => 0.5 })
    expect(summary).toEqual({ enabled: true, released: 1, releaseFailed: 0, scheduled: 1, refilledAccounts: 1, generated: 2 })
    expect(mocks.publishPost).toHaveBeenCalledWith(expect.objectContaining({
      authorId: 'op_1', text: '산책 다녀옴', imageObjectKey: null, clientPostId: reserveClientPostId('r1'),
    }))
    expect(mocks.audit).toHaveBeenCalledWith(null, expect.objectContaining({ action: 'operator_post.reserve_published', targetId: 'post_1' }))
    const scheduleCall = mocks.reserveUpdateMany.mock.calls.find(([args]) => args.where.id === 'r2')
    expect(scheduleCall?.[0].data.releaseAt.getTime()).toBeGreaterThan(NOW.getTime())
    expect(mocks.reserveCreateMany.mock.calls[0][0].data).toHaveLength(2)
  })

  it('publishes a post staff scheduled in review at its time, even while the reserve is off', async () => {
    mocks.settingFindUnique.mockResolvedValue(null)
    mocks.queryRaw.mockResolvedValueOnce([{ id: 's1', operatorUserId: 'op_1', text: '예약한 글', attempts: 1, createdAt: NOW }])
    const summary = await runOperatorPostReserve({ now: () => NOW })
    expect(summary).toMatchObject({ enabled: false, released: 1 })
    expect(mocks.publishPost).toHaveBeenCalledWith(expect.objectContaining({ authorId: 'op_1', clientPostId: reserveClientPostId('s1') }))
    expect(mocks.reserveUpdateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ state: 'published' }) }))
  })

  it('fails a post of a retired account instead of publishing it', async () => {
    mocks.settingFindUnique.mockResolvedValue({ value: { enabled: true } })
    mocks.checkOperator.mockResolvedValue({ ok: false, reason: 'operator_inactive' })
    mocks.queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 'r1', operatorUserId: 'op_1', text: 'x', attempts: 1 }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
    const summary = await runOperatorPostReserve({ now: () => NOW })
    expect(summary).toMatchObject({ released: 0, releaseFailed: 1 })
    expect(mocks.publishPost).not.toHaveBeenCalled()
  })
})

describe('seed plan', () => {
  it('defaults to 109 accounts, about seven tenths from Korea, Japan, China and Taiwan (Korea most), with a few from every region', () => {
    const rows = defaultSeedRows()
    expect(seedPlanTotal(rows)).toBe(109)
    for (const code of ['TR', 'RU', 'BR', 'SA', 'AE', 'KZ', 'UZ']) expect(DEFAULT_SEED_PLAN[code]).toBeGreaterThan(0)
    expect(DEFAULT_SEED_PLAN.KR + DEFAULT_SEED_PLAN.JP + DEFAULT_SEED_PLAN.CN + DEFAULT_SEED_PLAN.TW).toBe(76)
    expect(DEFAULT_SEED_PLAN.KR).toBeGreaterThan(DEFAULT_SEED_PLAN.JP)
    expect(DEFAULT_SEED_PLAN.TW).toBeLessThan(DEFAULT_SEED_PLAN.CN)
    expect(Object.keys(DEFAULT_SEED_PLAN).every((code) => rows.some((row) => row.code === code))).toBe(true)
  })

  it('reads typed counts defensively', () => {
    expect(parseSeedCount('12')).toBe(12)
    expect(parseSeedCount('-3')).toBe(0)
    expect(parseSeedCount('999')).toBe(200)
    expect(parseSeedCount('abc')).toBe(0)
  })
})
