import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  users: vi.fn(), posts: vi.fn(), comments: vi.fn(), accounts: vi.fn(), notifications: vi.fn(),
  postLike: vi.fn(), commentLike: vi.fn(), postUpdate: vi.fn(), commentUpdate: vi.fn(),
  comment: vi.fn(), reply: vi.fn(), follows: vi.fn(async () => 0), hostile: vi.fn(async () => false),
}))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findMany: m.users }, post: { findMany: m.posts, update: m.postUpdate }, postComment: { findMany: m.comments, update: m.commentUpdate },
    operatorAccount: { findMany: m.accounts }, userNotification: { findMany: m.notifications },
    postLike: { createMany: m.postLike }, postCommentLike: { createMany: m.commentLike },
  },
}))
vi.mock('@/server/notifications/create-post-notification', () => ({ createPostNotification: vi.fn() }))
vi.mock('@/server/feed/post-view', () => ({ markPostViewed: vi.fn() }))
vi.mock('@/server/operator-comments/comment', () => ({ commentOnPostAsOperator: m.comment, replyToCommentAsOperator: m.reply }))
vi.mock('@/server/operators/team-follows', () => ({ ensureOperatorTeamFollows: m.follows }))
vi.mock('./hostile-comment', () => ({ isHostileComment: m.hostile }))

import { planRealPostEngagement, runOperatorEngagement } from './engagement'

const START = new Date('2026-12-28T00:00:00Z')
/** Real members' posts whose plan has a comment, and when that first one is due. */
const planned = Array.from({ length: 60 }, (_, index) => `post-${index}`)
  .map((id) => ({ id, at: planRealPostEngagement(id, { photo: true }).comments[0] }))
  .filter((post) => post.at !== undefined)
  .slice(0, 3)
const last = Math.max(...planned.map((post) => post.at))
const at = (delay: number) => new Date(START.getTime() + delay)

beforeEach(() => {
  vi.clearAllMocks()
  m.users.mockResolvedValue([{ id: 'op1', primaryLanguages: ['ko'] }, { id: 'op2', primaryLanguages: ['ja'] }])
  m.posts.mockImplementation(async (args: { where: { author?: { isOperator?: unknown } } }) => args.where.author?.isOperator === true ? [] : planned.map(({ id }) => ({
    id, authorId: 'real', sourceLanguage: 'ko', publishedAt: START, imageObjectKey: 'photo', likes: [], comments: [],
  })))
  m.comments.mockResolvedValue([])
  m.notifications.mockResolvedValue([])
  m.postLike.mockResolvedValue({ count: 1 })
  m.comment.mockResolvedValue({ ok: true })
})

describe('one engagement run', () => {
  it('by the server: likes, and one comment on a real post', async () => {
    const result = await runOperatorEngagement(at(last + 1))
    expect(result.realPostComments).toBe(1)
    expect(result.realPostLikes).toBeGreaterThan(0)
  })

  it('leaves a comment to the Claude Code task until it is long overdue', async () => {
    const first = Math.min(...planned.map((post) => post.at))
    expect((await runOperatorEngagement(at(first + 1), { textGraceMs: 60_000 })).realPostComments).toBe(0)
    expect((await runOperatorEngagement(at(first + 60_001), { textGraceMs: 60_000 })).realPostComments).toBe(1)
  })

  it('by the task: every due text at once, and no likes', async () => {
    let writing = 0
    let most = 0
    m.comment.mockImplementation(async () => {
      writing += 1
      most = Math.max(most, writing)
      await new Promise((resolve) => setTimeout(resolve, 5))
      writing -= 1
      return { ok: true }
    })
    const result = await runOperatorEngagement(at(last + 1), { textsOnly: true, together: true, maxWritten: 8 })
    expect(result).toMatchObject({ realPostComments: 3, realPostLikes: 0, likes: 0, teamFollows: 0 })
    expect(most).toBe(3)
    expect(m.postLike).not.toHaveBeenCalled()
    expect(m.follows).not.toHaveBeenCalled()
  })
})
