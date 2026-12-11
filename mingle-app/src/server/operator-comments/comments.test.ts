import { describe, expect, it, vi } from 'vitest'

vi.mock('@/server/llm/generate-json', () => ({ OPERATOR_TEXT_OPUS_UNTIL: new Date('2027-01-10T00:00:00+09:00'), operatorTextModel: (now: Date = new Date()) => (now.getTime() < new Date('2027-01-10T00:00:00+09:00').getTime() ? 'claude-opus-5-5' : 'claude-haiku-5-5'), OPERATOR_POST_TEXT_MODEL: 'claude-opus-5-5', OPERATOR_TEXT_MODEL: 'claude-haiku-5-5', resolveJsonProvider: () => 'gemini', extractJsonText: (t: string) => t, generateJson: vi.fn() }))

import { threadBlocksAutoReply } from './comment'
import { buildCommentInstructions, cleanGeneratedComment, commentLanguageFor, generateOperatorComment, operatorCommentDefaultModel, pickCommentKind, resolveRealUserReplyModel, mixesScripts, AUTHOR_REPLY_KINDS, COMMENT_KINDS, OTHER_REPLY_KINDS } from './generate'

const commenter = { id: 'op_1', name: '민지', bio: null, age: 30, city: 'Gwangju', country: 'South Korea', language: 'ko' }

describe('generated comments', () => {
  it('picks every kind and only known kinds', () => {
    const keys = new Set(COMMENT_KINDS.map((kind) => kind.key))
    expect(keys.has(pickCommentKind(() => 0).key)).toBe(true)
    expect(keys.has(pickCommentKind(() => 0.999).key)).toBe(true)
  })

  it('writes in the commenter\'s own language when the post is in it or in a language they do not study', () => {
    expect(commentLanguageFor(commenter, 'ko')).toEqual({ language: 'ko', asLearner: false })
    expect(commentLanguageFor(commenter, null)).toEqual({ language: 'ko', asLearner: false })
    expect(commentLanguageFor(commenter, 'tr')).toEqual({ language: 'ko', asLearner: false })
  })

  it('writes in Korean as a learner when a foreign account comments on a Korean post', () => {
    expect(commentLanguageFor({ id: 'op_2', language: 'ja' }, 'ko')).toEqual({ language: 'ko', asLearner: true })
  })

  it('rejects empty, long, tagged and contact-bearing comments', () => {
    expect(cleanGeneratedComment('  맛있겠다 ㅋㅋ ')).toBe('맛있겠다 ㅋㅋ')
    expect(cleanGeneratedComment('')).toBeNull()
    expect(cleanGeneratedComment('가'.repeat(201))).toBeNull()
    expect(cleanGeneratedComment('좋아요 #일상')).toBeNull()
    expect(cleanGeneratedComment('여기로 https://a.example')).toBeNull()
    expect(cleanGeneratedComment(3)).toBeNull()
  })

  it('returns the cleaned comment with its language and kind', async () => {
    const generate = vi.fn(async (request: { validate: (value: unknown) => unknown }) => request.validate({ text: ' 상추튀김 진짜 맛있죠 ' }))
    const result = await generateOperatorComment({
      commenter, post: { text: '상추튀김 먹음', language: 'ko' }, existingComments: [], generate: generate as never, random: () => 0,
    })
    expect(result).toMatchObject({ text: '상추튀김 진짜 맛있죠', language: 'ko' })
    expect(generate.mock.calls[0][0]).toMatchObject({ model: operatorCommentDefaultModel(), provider: 'direct' })
  })

  it('writes on Claude Opus 5.5 through 2027-01-09 KST, then Claude Haiku 5.5', () => {
    expect(operatorCommentDefaultModel(new Date('2026-11-23T10:00:00+09:00'))).toBe('claude-opus-5-5')
    expect(operatorCommentDefaultModel(new Date('2027-01-09T23:59:00+09:00'))).toBe('claude-opus-5-5')
    expect(operatorCommentDefaultModel(new Date('2027-01-10T00:00:00+09:00'))).toBe('claude-haiku-5-5')
    expect(resolveRealUserReplyModel({ OPERATOR_REAL_REPLY_MODEL: 'claude-sonnet-5-5' } as unknown as NodeJS.ProcessEnv)).toBe('claude-sonnet-5-5')
  })

  it('tells the model never to read as AI and never to invent what it cannot see', () => {
    for (const reply of [false, true]) {
      const instructions = buildCommentInstructions('ko', reply)
      expect(instructions).toContain('never let it read as AI-written')
      expect(instructions).toContain('never invent a confident specific')
    }
  })

  it('answers a real person on the Anthropic API, off the ChatGPT pool', async () => {
    const generate = vi.fn(async (request: { validate: (value: unknown) => unknown }) => request.validate({ text: '고마워요!' }))
    await generateOperatorComment({
      commenter, post: { text: '상추튀김 먹음', language: 'ko' }, existingComments: [], generate: generate as never, random: () => 0,
      replyTo: { text: '맛있겠다', language: 'ko', thread: [], asPostAuthor: true }, toRealUser: true,
    })
    expect(generate.mock.calls[0][0]).toMatchObject({ model: operatorCommentDefaultModel(), provider: 'direct' })
    const request = generate.mock.calls[0][0] as unknown as { instructions: string; input: { asLearner: boolean } }
    expect(request.instructions).toContain('(ko)')
    expect(request.input.asLearner).toBe(false)
  })

  it('never posts a comment written in two languages at once', async () => {
    expect(mixesScripts('치마 예뻐요~ 格子裙很適合')).toBe(true)
    expect(mixesScripts('7층 진짜 no gracias ㅠ')).toBe(true)
    expect(mixesScripts('커피 맛있어요? 夜 寝れる?')).toBe(true)
    expect(mixesScripts('오 커피 ไม่ดื่มกาแฟแต่ลองนี่เก่งอะ')).toBe(true)
    // One language: Japanese with kanji, Korean with a borrowed word, plain English.
    expect(mixesScripts('東京の海より青い気がする')).toBe(false)
    expect(mixesScripts('MBTI 뭐예요 ㅋㅋ 궁금하다 진짜')).toBe(false)
    expect(mixesScripts('ok ㅋㅋ 인정')).toBe(false)
    expect(mixesScripts('that jacket looks so goood')).toBe(false)
    expect(buildCommentInstructions('ko', false)).toContain('One language only')
    expect(buildCommentInstructions('ko', true)).toContain('One language only')
    // Written again once; still mixed: nothing is posted.
    const generate = vi.fn(async () => '튤립 이뻐요! いい友達だね')
    expect(await generateOperatorComment({ commenter, post: { text: 'x', language: 'ko' }, existingComments: [], generate: generate as never })).toBeNull()
    expect(generate).toHaveBeenCalledTimes(2)
  })

  it('makes the shortest reaction the most common kind, and it must fit the post', () => {
    const tiny = COMMENT_KINDS.find((kind) => kind.key === 'tiny')
    expect(tiny?.weight).toBe(Math.max(...COMMENT_KINDS.map((kind) => kind.weight)))
    expect(tiny?.brief).toContain('never a reaction that fits any post')
    expect(AUTHOR_REPLY_KINDS[0].key).toBe('tiny')
    expect(OTHER_REPLY_KINDS[0].key).toBe('tiny')
  })

  it('is null when the model answer is unusable', async () => {
    const generate = vi.fn(async () => '')
    expect(await generateOperatorComment({ commenter, post: { text: 'x', language: 'ko' }, existingComments: [], generate: generate as never })).toBeNull()
  })
})

describe('threadBlocksAutoReply', () => {
  const staff = { authorId: 'op_other', author: { isOperator: true } }
  const person = { authorId: 'user_2', author: { isOperator: false } }

  it('stops an automatic reply under a real comment once any operator answered it', () => {
    expect(threadBlocksAutoReply([staff], 'op_1', true)).toBe(true)
    expect(threadBlocksAutoReply([{ authorId: 'op_1', author: { isOperator: true } }], 'op_1', true)).toBe(true)
    expect(threadBlocksAutoReply([person], 'op_1', true)).toBe(false)
    expect(threadBlocksAutoReply([], 'op_1', true)).toBe(false)
  })

  it('lets another operator join an operator comment thread, but never twice', () => {
    expect(threadBlocksAutoReply([staff], 'op_1', false)).toBe(false)
    expect(threadBlocksAutoReply([{ authorId: 'op_1' }], 'op_1', false)).toBe(true)
  })
})

describe('replies to rude comments', () => {
  it('answer rudeness with sarcasm or a brush-off, never a lecture and never personal attacks', () => {
    const reply = buildCommentInstructions('ja', true)
    expect(reply).toMatch(/rude, mocking/)
    expect(reply).toMatch(/sarcastic comeback/)
    expect(reply).toMatch(/Never moralize, lecture/)
    expect(reply).toMatch(/no swearing or slurs, and never go after their looks, nationality, race, gender/)
    expect(buildCommentInstructions('ja', false)).not.toMatch(/sarcastic comeback/)
  })
})
