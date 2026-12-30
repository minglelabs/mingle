import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  settingFindUnique: vi.fn(),
  settingUpsert: vi.fn(),
  userFindFirst: vi.fn(),
  postFindMany: vi.fn(),
  commentFindMany: vi.fn(),
  messageFindMany: vi.fn(),
  messageFindFirst: vi.fn(),
  queryRaw: vi.fn(),
  audit: vi.fn(),
  send: vi.fn(),
  generateJson: vi.fn(),
  plan: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: {
    adminSetting: { findUnique: mocks.settingFindUnique, upsert: mocks.settingUpsert },
    user: { findFirst: mocks.userFindFirst },
    post: { findMany: mocks.postFindMany },
    postComment: { findMany: mocks.commentFindMany },
    appMessage: { findMany: mocks.messageFindMany, findFirst: mocks.messageFindFirst },
    $queryRaw: mocks.queryRaw,
  },
}))
vi.mock('@/server/llm/cli-writer', async (original) => ({ ...(await original<object>()), planCliReply: mocks.plan }))
vi.mock('@/server/admin/audit', () => ({ writeAdminAudit: mocks.audit }))
vi.mock('@/server/operator-inbox/send', () => ({ sendOperatorMessage: mocks.send }))
vi.mock('@/server/llm/generate-json', () => ({ OPERATOR_TEXT_MODEL: 'gpt-6-luna', resolveJsonProvider: () => 'gemini', extractJsonText: (t: string) => t, generateJson: mocks.generateJson }))

import {
  ageOn,
  buildAutoReplyInstructions,
  loadAutoReplyContext,
  resolveAutoReplyModel,
  shapeAutoReply,
  validateAutoReply,
  generateAutoReply,
  pickReplyShape,
  replyHabits,
  replyWidth,
  AUTO_REPLY_MAX_WIDTH,
  type AutoReplyContext,
} from './generate'
import { CliReplyMissed } from '@/server/llm/cli-writer'
import { describeLocalTime } from './sleep'
import { normalizeAutoReplySettings, parseAutoReplyDelayMinutes, updateAutoReplySettings } from './settings'
import {
  __resetAutoReplyAttemptsForTests,
  autoReplyDelayMs,
  autoReplyFastPath,
  autoReplySkipChance,
  autoReplySkips,
  popularityFactor,
  replyDelayFactor,
  autoReplyRequestId,
  autoReplyRescues,
  autoReplyToCandidate,
  findAutoReplyCandidates,
  runOperatorAutoReplies,
} from './worker'

const NOW = new Date('2026-10-02T12:00:00.000Z')
const ctx = { sessionId: 'sess_1', ip: null, userAgent: null }
const candidate = {
  // Waited past the 12 h ceiling, so it is due whatever the drawn delay.
  conversationId: 'conv_1', sessionKey: 'sess_key', operatorUserId: 'op_1', messageId: 'msg9', createdAt: new Date('2026-10-01T23:30:00.000Z'), followers: 0, activeRooms: 0,
}

function message(id: string, userId: string, text: string, minute: number, metadata: unknown = null) {
  return {
    id, userId, createdAt: new Date(Date.UTC(2026, 9, 2, 11, minute)), sourceLanguage: 'pt', metadata,
    user: { name: userId === 'op_1' ? 'Mina' : 'João', handle: userId },
    contents: [{ language: 'pt', text }],
  }
}

describe('auto-reply settings', () => {
  beforeEach(() => vi.clearAllMocks())

  it('accepts whole minutes from 1 to 1440 only', () => {
    expect(parseAutoReplyDelayMinutes(5)).toBe(5)
    expect(parseAutoReplyDelayMinutes('30')).toBe(30)
    expect(parseAutoReplyDelayMinutes(0)).toBeNull()
    expect(parseAutoReplyDelayMinutes(1441)).toBeNull()
    expect(parseAutoReplyDelayMinutes(2.5)).toBeNull()
    expect(parseAutoReplyDelayMinutes('abc')).toBeNull()
  })

  it('is off by default and when the stored value is malformed', () => {
    expect(normalizeAutoReplySettings(null)).toEqual({ enabled: false, delayMinutes: 5, enabledAt: null })
    expect(normalizeAutoReplySettings({ enabled: true, delayMinutes: 10 })).toMatchObject({ enabled: false, delayMinutes: 10 })
    expect(normalizeAutoReplySettings({ enabled: true, delayMinutes: 10, enabledAt: NOW.toISOString() }))
      .toEqual({ enabled: true, delayMinutes: 10, enabledAt: NOW.toISOString() })
  })

  it('stamps the start time when turned on and keeps it on a delay change', async () => {
    mocks.settingFindUnique.mockResolvedValue(null)
    const first = await updateAutoReplySettings(ctx, { enabled: true, delayMinutes: 3 }, NOW)
    expect(first).toEqual({ enabled: true, delayMinutes: 3, enabledAt: NOW.toISOString() })
    expect(mocks.audit).toHaveBeenCalledWith(ctx, expect.objectContaining({ action: 'settings.auto_reply' }))

    mocks.settingFindUnique.mockResolvedValue({ value: first })
    const later = await updateAutoReplySettings(ctx, { enabled: true, delayMinutes: 9 }, new Date(NOW.getTime() + 60_000))
    expect(later).toEqual({ enabled: true, delayMinutes: 9, enabledAt: NOW.toISOString() })
  })
})

describe('auto-reply prompt', () => {
  beforeEach(() => vi.clearAllMocks())

  it('uses GPT-6 Luna unless overridden', () => {
    expect(resolveAutoReplyModel({} as NodeJS.ProcessEnv)).toBe('gpt-6-luna')
    expect(resolveAutoReplyModel({ OPERATOR_AUTO_REPLY_MODEL: 'x' } as unknown as NodeJS.ProcessEnv)).toBe('x')
  })

  it('computes the age from the birth date', () => {
    expect(ageOn(new Date('2000-10-03'), NOW)).toBe(25)
    expect(ageOn(new Date('2000-10-02'), NOW)).toBe(26)
    expect(ageOn(null, NOW)).toBeNull()
  })

  it('gives the model the profile, the posts and the last 30 messages, oldest first', async () => {
    mocks.userFindFirst.mockResolvedValueOnce({
      name: 'Mina', handle: 'mina', bio: 'Café e praia', birthDate: new Date('2000-01-01'), nationality: 'BR',
      locationCity: 'Rio', locationCountry: 'Brazil', primaryLanguages: ['pt'], createdAt: NOW,
    }).mockResolvedValueOnce({
      name: 'João', bio: 'Aprendendo coreano', birthDate: new Date('1998-05-05'), gender: 'male', nationalityCountry: 'BR',
      locationCity: null, locationCountry: null, primaryLanguages: ['pt'], interestLanguages: ['ko'], interestLanguageLevels: [1],
      usagePurpose: null, createdAt: NOW,
    })
    mocks.postFindMany
      .mockResolvedValueOnce([{ sourceText: 'Dia de praia!', publishedAt: NOW }, { sourceText: '  ', publishedAt: NOW }])
      .mockResolvedValueOnce([{ sourceText: 'Meu primeiro kimchi', publishedAt: NOW }])
    mocks.commentFindMany.mockResolvedValue([{ sourceText: 'Que lindo!', createdAt: NOW, post: { sourceText: 'Pôr do sol em Lisboa' } }])
    mocks.messageFindMany.mockResolvedValue([
      message('m3', 'user_1', '📷 Photo', 3, { image: { key: 'k' } }),
      message('m2', 'op_1', 'Oi! Tudo bem?', 2),
      message('m1', 'user_1', 'Olá', 1),
    ])
    const context = await loadAutoReplyContext({ operatorUserId: 'op_1', sessionKey: 'sess_key', now: NOW })
    expect(mocks.messageFindMany.mock.calls[0][0]).toMatchObject({ take: 30, orderBy: { createdAt: 'desc' } })
    expect(context).toMatchObject({
      profile: { name: 'Mina', bio: 'Café e praia', age: 26, city: 'Rio', language: 'pt' },
      posts: [{ text: 'Dia de praia!' }],
      comments: [{ text: 'Que lindo!', onPost: 'Pôr do sol em Lisboa' }],
      counterpartName: 'João',
      counterpart: {
        name: 'João', bio: 'Aprendendo coreano', age: 28, nationalityCountry: 'BR',
        learningLanguages: [{ language: 'ko', level: 1 }], posts: [{ text: 'Meu primeiro kimchi' }],
      },
    })
    expect(mocks.userFindFirst.mock.calls[1][0]).toMatchObject({ where: { id: 'user_1', isDeleted: false } })
    expect(mocks.postFindMany.mock.calls[1][0]).toMatchObject({ where: { authorId: 'user_1', visibility: 'public' }, take: 10 })
    expect(buildAutoReplyInstructions(context!)).toContain('Never bring up anything from it')
    expect(context?.transcript.map((turn) => [turn.from, turn.text])).toEqual([
      ['them', 'Olá'], ['me', 'Oi! Tudo bem?'], ['them', '[photo]'],
    ])
    expect(context?.voice.habits.length).toBeGreaterThan(0)
    expect(buildAutoReplyInstructions(context!)).toContain('(pt)')
  })

  it('has nothing to write for an account without a language', async () => {
    mocks.userFindFirst.mockResolvedValue({ name: 'Mina', handle: 'mina', bio: null, birthDate: null, nationality: null, locationCity: null, locationCountry: null, primaryLanguages: [] })
    expect(await loadAutoReplyContext({ operatorUserId: 'op_1', sessionKey: 'sess_key' })).toBeNull()
  })

  it('validates the model answer', () => {
    expect(validateAutoReply({ reply: '  Oi!  ' })).toBe('Oi!')
    expect(validateAutoReply({ reply: '' })).toBe('')
    expect(() => validateAutoReply({ reply: 'x'.repeat(601) })).toThrow()
    expect(() => validateAutoReply({})).toThrow()
  })

  it('tells the date, so a holiday at noon is not over yet (owner, 2026-12-25)', () => {
    const noon = new Date('2026-12-25T03:25:00.000Z')
    expect(describeLocalTime(noon, 'Asia/Seoul')).toBe('Friday, 25 December 2026, 12:25 (midday)')
    expect(describeLocalTime(noon, 'America/Asuncion')).toMatch(/^Friday, 25 December 2026, 00:25 \(night\)$/)
    expect(describeLocalTime(noon, null)).toBeNull()
    expect(describeLocalTime(noon, 'Not/AZone')).toBeNull()
  })

  it('gives one habit to a quarter of the replies, none to a man, always the register', () => {
    const habits = ['polite', 'laughs', 'tilde', 'hungry']
    const lists = Array.from({ length: 400 }, (_, i) => replyHabits(habits, `m${i}`, 'female'))
    expect(lists.every((list) => list[0] === 'polite' && list.length <= 2)).toBe(true)
    const withHabit = lists.filter((list) => list.length === 2).length
    expect(withHabit).toBeGreaterThan(60)
    expect(withHabit).toBeLessThan(140)
    expect(replyHabits(habits, 'm1', 'male')).toEqual(['polite'])
    expect(replyHabits([], 'm1', 'female')).toEqual([])
  })

  it('does not build every reply the same way', () => {
    const shapes = Array.from({ length: 400 }, (_, i) => pickReplyShape(`m${i}`))
    for (const shape of ['plain', 'question', 'answer_question']) expect(shapes.filter((item) => item === shape).length).toBeGreaterThan(80)
    expect(pickReplyShape('m1')).toBe(pickReplyShape('m1'))
  })

  it('writes a long reply once more, shorter', async () => {
    const context = {
      profile: { language: 'ko', languageName: 'Korean', gender: 'male' }, shape: 'plain', sleepPhase: 'awake', baseTone: 0,
      transcript: [{ from: 'me', at: 'x', text: '안녕하세요' }, { from: 'them', at: 'y', text: '카페 왔어요' }],
    } as unknown as AutoReplyContext
    const long = '오 카페 좋죠ㅋㅋ 저도 커피 진짜 좋아하는데 요즘은 바빠서 못 갔어요ㅠ 뭐 마셔요~?'
    const generate = vi.fn().mockResolvedValueOnce('ordinary').mockResolvedValueOnce(long).mockResolvedValueOnce('뭐 마셔요')
    expect(await generateAutoReply(context, { generate, model: 'm' })).toBe('뭐 마셔요')
    expect(generate).toHaveBeenCalledTimes(3)
    expect(generate.mock.calls[1][0].instructions).toContain('No question.')
    expect(generate.mock.calls[1][0].instructions).toContain('Tone: flat')
    expect(generate.mock.calls[1][0].input).not.toHaveProperty('shape')
    expect(generate.mock.calls[1][0].input).not.toHaveProperty('baseTone')
    const short = vi.fn().mockResolvedValueOnce('ordinary').mockResolvedValue('ㅇㅇ')
    expect(await generateAutoReply(context, { generate: short, model: 'm' })).toBe('ㅇㅇ')
    expect(short).toHaveBeenCalledTimes(2)
    expect(replyWidth(long)).toBeGreaterThan(AUTO_REPLY_MAX_WIDTH)
  })

  it('writes a reply in the wrong language once more', async () => {
    const context = {
      profile: { language: 'ja', languageName: 'Japanese', gender: 'female' }, shape: 'plain', sleepPhase: 'awake', baseTone: 1,
      transcript: [{ from: 'me', at: 'x', text: 'こんにちは' }, { from: 'them', at: 'y', text: '오사카 다녀왔어요' }],
    } as unknown as AutoReplyContext
    const generate = vi.fn().mockResolvedValueOnce('ordinary').mockResolvedValueOnce('그랬구나').mockResolvedValueOnce('そうなんだ')
    expect(await generateAutoReply(context, { generate, model: 'm' })).toBe('そうなんだ')
    expect(generate.mock.calls[2][0].instructions).toContain('that is not Japanese')
  })

  it('keeps only a one-line hello as the first reply in a room', () => {
    const them = [{ from: 'them' as const, at: '2026-12-15T02:00:00Z', text: 'hi' }]
    expect(shapeAutoReply('こんにちはー\nはじめまして (^^)\nどちらの国の方ですか？', them)).toBe('こんにちはー')
    expect(shapeAutoReply('\n안녕하세요!\n', them)).toBe('안녕하세요!')
    const later = [...them, { from: 'me' as const, at: '2026-12-15T02:01:00Z', text: 'hi' }, ...them]
    expect(shapeAutoReply('いいね\n東京だよ', later)).toBe('いいね\n東京だよ')
    expect(shapeAutoReply('', them)).toBe('')
  })
})

describe('auto-reply worker', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    __resetAutoReplyAttemptsForTests()
    mocks.plan.mockResolvedValue('api')
    mocks.userFindFirst.mockResolvedValue({
      name: 'Mina', handle: 'mina', bio: null, birthDate: null, nationality: null, locationCity: null, locationCountry: null, primaryLanguages: ['pt'], createdAt: NOW,
    })
    mocks.postFindMany.mockResolvedValue([])
    mocks.commentFindMany.mockResolvedValue([])
    mocks.messageFindMany.mockResolvedValue([message('msg9', 'user_1', 'Olá', 50)])
    mocks.messageFindFirst.mockResolvedValue({ id: 'msg9' })
    mocks.generateJson.mockImplementation(async (request: { validate: (value: unknown) => string }) => request.validate({ reply: 'Oi!' }))
    mocks.send.mockResolvedValue({ duplicate: false, messageId: 'reply_1' })
  })

  it('derives a stable request id from the answered message', () => {
    expect(autoReplyRequestId('msg_9')).toBe('auto-msg9')
    expect(autoReplyRequestId('x'.repeat(80))).toHaveLength(64)
  })

  it('waits longer for popular accounts, answers about one in five almost at once, with a long tail, within 20 s-12 h', () => {
    expect(popularityFactor(0, 0)).toBe(1)
    expect(popularityFactor(100, 0)).toBeCloseTo(1 + Math.log(21), 5)
    expect(popularityFactor(0, 10)).toBeGreaterThan(popularityFactor(10, 0))
    const draws = Array.from({ length: 4000 }, (_, i) => replyDelayFactor(() => (i + 0.5) / 4000)).sort((a, b) => a - b)
    expect(draws[799]).toBeLessThan(0.2)
    expect(draws[800]).toBeGreaterThanOrEqual(1)
    expect(draws[2400]).toBeCloseTo(1.62, 1)
    expect(draws[3680]).toBeCloseTo(5, 0)
    expect(draws[3999]).toBe(12)
    const delays = (followers: number) => Array.from({ length: 500 }, (_, i) => autoReplyDelayMs({ messageId: `m${i}`, followers, activeRooms: 0 }, 5))
    const median = (values: number[]) => [...values].sort((a, b) => a - b)[250]
    expect(median(delays(500))).toBeGreaterThan(3 * median(delays(0)))
    expect(delays(0).filter((delay) => delay < 60_000).length / 500).toBeGreaterThan(0.12)
    for (const delay of [...delays(0), ...delays(5000)]) {
      expect(delay).toBeGreaterThanOrEqual(20_000)
      expect(delay).toBeLessThanOrEqual(12 * 3_600_000)
    }
    expect(autoReplyDelayMs({ messageId: 'same', followers: 3, activeRooms: 1 }, 5)).toBe(autoReplyDelayMs({ messageId: 'same', followers: 3, activeRooms: 1 }, 5))
  })

  it('leaves 30-65% of the messages unanswered, more on popular accounts, the same way on every run (owner, 2026-12-16)', async () => {
    expect(autoReplySkipChance(0, 0)).toBe(0.3)
    expect(autoReplySkipChance(100, 0)).toBeCloseTo(0.3 + 0.1 * Math.log(11), 5)
    expect(autoReplySkipChance(100_000, 0)).toBe(0.65)
    expect(autoReplySkipChance(0, 30)).toBeGreaterThan(autoReplySkipChance(30, 0))
    const share = (followers: number) => Array.from({ length: 2000 }, (_, i) => autoReplySkips({ messageId: `s${i}`, followers, activeRooms: 0 })).filter(Boolean).length / 2000
    expect(share(0)).toBeCloseTo(0.3, 1)
    expect(share(100)).toBeCloseTo(0.54, 1)
    expect(autoReplySkips({ messageId: 'x1', followers: 300, activeRooms: 5 })).toBe(autoReplySkips({ messageId: 'x1', followers: 300, activeRooms: 5 }))

    mocks.settingFindUnique.mockResolvedValue({ value: { enabled: true, delayMinutes: 5, enabledAt: '2026-10-02T09:00:00.000Z' } })
    const skipped = Array.from({ length: 50 }, (_, i) => `m${i}`).find((id) => autoReplySkips({ messageId: id, followers: 100_000, activeRooms: 0 }))!
    mocks.queryRaw.mockResolvedValue([{ ...candidate, messageId: skipped, followers: 100_000 }])
    expect(await runOperatorAutoReplies({ now: () => NOW })).toMatchObject({ candidates: 0, ignored: 1 })
    expect(mocks.generateJson).not.toHaveBeenCalled()
  })

  it('answers a first message in a room, or a member of under a day, in 1-3 minutes when it answers', async () => {
    const at = new Date('2026-10-02T11:00:00.000Z')
    expect(autoReplyFastPath({ createdAt: at, unanswered: true, senderJoinedAt: new Date('2026-01-01') })).toBe(true)
    expect(autoReplyFastPath({ createdAt: at, unanswered: false, senderJoinedAt: new Date(at.getTime() - 23 * 3_600_000) })).toBe(true)
    expect(autoReplyFastPath({ createdAt: at, unanswered: false, senderJoinedAt: new Date(at.getTime() - 25 * 3_600_000) })).toBe(false)
    expect(autoReplyFastPath({ createdAt: at })).toBe(false)
    for (let i = 0; i < 300; i += 1) {
      const fast = { messageId: `f${i}`, followers: 100_000, activeRooms: 50, createdAt: at, unanswered: true }
      const delay = autoReplyDelayMs(fast, 60)
      expect(delay).toBeGreaterThanOrEqual(60_000)
      expect(delay).toBeLessThanOrEqual(180_000)
    }
    // The fast path is not exempt from leaving messages unanswered.
    const fastShare = Array.from({ length: 2000 }, (_, i) => autoReplySkips({ messageId: `fs${i}`, followers: 0, activeRooms: 0 })).filter(Boolean).length / 2000
    expect(fastShare).toBeGreaterThan(0.2)

    mocks.settingFindUnique.mockResolvedValue({ value: { enabled: true, delayMinutes: 5, enabledAt: '2026-10-02T09:00:00.000Z' } })
    // 4 minutes old: due only because it is a first message (an id the account does answer).
    const firstOne = Array.from({ length: 50 }, (_, i) => `first${i}`).find((id) => !autoReplySkips({ messageId: id, followers: 0, activeRooms: 0 }))!
    mocks.queryRaw.mockResolvedValue([{ ...candidate, messageId: firstOne, createdAt: new Date(NOW.getTime() - 4 * 60_000), unanswered: true, senderJoinedAt: new Date('2026-01-01') }])
    mocks.messageFindFirst.mockResolvedValue({ id: firstOne })
    expect(await runOperatorAutoReplies({ now: () => NOW })).toMatchObject({ candidates: 1, sent: 1, ignored: 0 })
    expect(mocks.audit).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ metadata: expect.objectContaining({ fast: true }) }))
  })

  it('answers one of the rooms of someone every account it wrote to would leave unanswered', async () => {
    const skips = Array.from({ length: 200 }, (_, i) => `r${i}`).filter((id) => autoReplySkips({ messageId: id, followers: 100_000, activeRooms: 0 }))
    // Both past the 12 h ceiling, so both are due whatever the drawn delay.
    const older = { ...candidate, conversationId: 'conv_a', sessionKey: 'key_a', messageId: skips[0], createdAt: new Date('2026-10-01T23:30:00.000Z'), followers: 100_000, senderId: 'user_1', lastOperatorReplyAt: null }
    const newer = { ...candidate, conversationId: 'conv_b', sessionKey: 'key_b', operatorUserId: 'op_2', messageId: skips[1], createdAt: new Date('2026-10-01T23:40:00.000Z'), followers: 100_000, senderId: 'user_1', lastOperatorReplyAt: null }
    expect(autoReplyRescues([newer, older], NOW, 5)).toEqual([older])
    // One room only: the usual skip stands.
    expect(autoReplyRescues([older], NOW, 5)).toEqual([])
    // ...unless they joined in the last 14 days and the message waited 2 hours.
    const newcomer = { ...older, senderJoinedAt: new Date('2026-09-25T00:00:00.000Z') }
    expect(autoReplyRescues([newcomer], NOW, 5)).toEqual([newcomer])
    expect(autoReplyRescues([{ ...newcomer, createdAt: new Date(NOW.getTime() - 60 * 60_000) }], NOW, 5)).toEqual([])
    expect(autoReplyRescues([{ ...newcomer, senderJoinedAt: new Date('2026-09-01T00:00:00.000Z') }], NOW, 5)).toEqual([])
    expect(autoReplyRescues([{ ...newcomer, lastOperatorReplyAt: new Date('2026-10-02T01:00:00.000Z') }], NOW, 5)).toEqual([])
    // An account wrote to them after their first waiting message: they heard back.
    const answeredSince = new Date('2026-10-02T01:00:00.000Z')
    expect(autoReplyRescues([{ ...older, lastOperatorReplyAt: answeredSince }, { ...newer, lastOperatorReplyAt: answeredSince }], NOW, 5)).toEqual([])
    // A reply before the first waiting message does not count.
    const before = new Date('2026-10-01T23:00:00.000Z')
    expect(autoReplyRescues([{ ...older, lastOperatorReplyAt: before }, { ...newer, lastOperatorReplyAt: before }], NOW, 5)).toEqual([{ ...older, lastOperatorReplyAt: before }])
    // One room still waiting for its own delay: it may answer by itself.
    expect(autoReplyRescues([older, { ...newer, createdAt: new Date(NOW.getTime() - 25_000) }], NOW, 5)).toEqual([])
    // A room that answers by itself: nothing to rescue.
    const answers = Array.from({ length: 200 }, (_, i) => `a${i}`).find((id) => !autoReplySkips({ messageId: id, followers: 100_000, activeRooms: 0 }))!
    expect(autoReplyRescues([older, { ...newer, messageId: answers }], NOW, 5)).toEqual([])
    // Different people are counted apart.
    expect(autoReplyRescues([older, { ...newer, senderId: 'user_2' }], NOW, 5)).toEqual([])

    mocks.settingFindUnique.mockResolvedValue({ value: { enabled: true, delayMinutes: 5, enabledAt: '2026-10-01T09:00:00.000Z' } })
    mocks.queryRaw.mockResolvedValue([older, newer])
    mocks.messageFindFirst.mockResolvedValue({ id: older.messageId })
    expect(await runOperatorAutoReplies({ now: () => NOW })).toMatchObject({ candidates: 1, rescued: 1, ignored: 1, sent: 1 })
    expect(mocks.send).toHaveBeenCalledTimes(1)
    expect(mocks.send).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ conversationId: 'conv_a' }))
    expect(mocks.audit).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ metadata: expect.objectContaining({ rescue: true }) }))
  })

  it('asks for one reply to a burst of messages, not one per message', () => {
    expect(buildAutoReplyInstructions({ profile: { language: 'pt', languageName: 'Portuguese' } } as never)).toContain('Do not answer each message one by one')
  })

  it('leaves a waiting message alone until its own delay has passed', async () => {
    mocks.settingFindUnique.mockResolvedValue({ value: { enabled: true, delayMinutes: 5, enabledAt: '2026-10-02T09:00:00.000Z' } })
    // Message 25 s old: only an instant draw on an account nobody follows could be due.
    mocks.queryRaw.mockResolvedValue([{ ...candidate, messageId: 'slow-one', createdAt: new Date(NOW.getTime() - 25_000), followers: 400, activeRooms: 30 }])
    expect(await runOperatorAutoReplies({ now: () => NOW })).toMatchObject({ enabled: true, candidates: 0 })
    expect(mocks.generateJson).not.toHaveBeenCalled()
  })

  it('does nothing while auto-reply is off', async () => {
    mocks.settingFindUnique.mockResolvedValue(null)
    expect(await runOperatorAutoReplies({ now: () => NOW })).toMatchObject({ enabled: false, candidates: 0 })
    expect(mocks.queryRaw).not.toHaveBeenCalled()
  })

  it('skips the query when nothing can have waited long enough since it was turned on', async () => {
    expect(await findAutoReplyCandidates({ now: NOW, enabledAt: new Date(NOW.getTime() - 10_000) })).toEqual([])
    expect(mocks.queryRaw).not.toHaveBeenCalled()
  })

  it('answers a waiting room as the operator and audits it', async () => {
    mocks.settingFindUnique.mockResolvedValue({ value: { enabled: true, delayMinutes: 5, enabledAt: '2026-10-02T09:00:00.000Z' } })
    mocks.queryRaw.mockResolvedValue([candidate])
    const summary = await runOperatorAutoReplies({ now: () => NOW })
    expect(summary).toMatchObject({ enabled: true, candidates: 1, sent: 1 })
    expect(mocks.generateJson.mock.calls[0][0]).toMatchObject({ model: resolveAutoReplyModel(), provider: 'direct' })
    expect(mocks.send).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: null }),
      { operatorUserId: 'op_1', conversationId: 'conv_1', text: 'Oi!', clientRequestId: 'auto-msg9' },
    )
    expect(mocks.audit).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      action: 'inbox.auto_reply', operatorUserId: 'op_1', targetId: 'reply_1',
    }))
  })

  it('does not send when someone wrote while the model was thinking', async () => {
    mocks.messageFindFirst.mockResolvedValue({ id: 'msg10' })
    expect(await autoReplyToCandidate(candidate, NOW)).toBe('skipped')
    expect(mocks.send).not.toHaveBeenCalled()
  })

  it('leaves a message the model declines to staff, without asking again', async () => {
    mocks.generateJson.mockImplementation(async (request: { validate: (value: unknown) => string }) => request.validate({ reply: '' }))
    expect(await autoReplyToCandidate(candidate, NOW)).toBe('declined')
    expect(await autoReplyToCandidate(candidate, NOW)).toBe('skipped')
    expect(mocks.generateJson).toHaveBeenCalledTimes(1)
    expect(mocks.send).not.toHaveBeenCalled()
  })

  // Owner, 2026-12-29: "맥이 꺼지거나 잠들면 대답을 켜질때까지 늦게 하는거로 하자".
  it('waits for the staff Mac without using up an attempt, then has the CLI write it', async () => {
    mocks.settingFindUnique.mockResolvedValue({ value: { enabled: true, delayMinutes: 5, enabledAt: '2026-10-02T09:00:00.000Z' } })
    mocks.queryRaw.mockResolvedValue([candidate])
    mocks.plan.mockResolvedValue('later')
    // It was due long ago: staff are told of those.
    for (let i = 0; i < 5; i += 1) expect(await runOperatorAutoReplies({ now: () => NOW })).toMatchObject({ candidates: 1, waiting: 1, late: 1, failed: 0 })
    expect(mocks.generateJson).not.toHaveBeenCalled()
    // How long past its due time it is goes along, so one reply never waits for ever.
    expect(mocks.plan.mock.calls[0]).toEqual(['msg9', expect.any(Number), NOW])
    expect(mocks.plan.mock.calls[0][1]).toBeGreaterThan(0)

    mocks.plan.mockResolvedValue('cli')
    mocks.generateJson.mockRejectedValueOnce(new CliReplyMissed('failed'))
    expect(await autoReplyToCandidate(candidate, NOW)).toBe('waiting')
    expect(await runOperatorAutoReplies({ now: () => NOW })).toMatchObject({ sent: 1, waiting: 0, late: 0 })
    expect(mocks.generateJson.mock.calls.at(-1)![0]).toMatchObject({ writer: 'claude-cli' })
  })

  it('gives up on a message after three failures', async () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    mocks.generateJson.mockRejectedValue(new Error('llm_request_failed'))
    for (let attempt = 0; attempt < 3; attempt += 1) expect(await autoReplyToCandidate(candidate, NOW)).toBe('failed')
    expect(await autoReplyToCandidate(candidate, NOW)).toBe('skipped')
    expect(mocks.generateJson).toHaveBeenCalledTimes(3)
    spy.mockRestore()
  })
})
