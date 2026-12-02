import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { canonicalizeTranslationLanguageCode } from '@/lib/translation-languages'
import { writeAdminAudit } from '@/server/admin/audit'
import type { AdminContext } from '@/server/admin/guard'
import { USER_IDENTITY_SELECT, identityBadgeFlags, type UserIdentityRecord } from '@/server/identity/user-identity-select'
import type { InboxPerson } from '@/server/operator-inbox/inbox'
import { STAFF_TRANSLATION_LANGUAGE, translateForStaff } from '@/server/operator-inbox/staff-translate'
import {
  USER_ACTIVITY_FILTER,
  countUserActivityUnread,
  listUserActivity,
  markUserActivityRead,
  type UserActivityType,
} from './user-activity'

/**
 * The unified operator activity feed: every in-app notification (follow,
 * like, comment, reply, comment like) addressed to an operator account, in
 * one list for staff. Operator accounts cannot sign in, so their
 * notification center is only ever read here.
 *
 * Unread for staff = rows with no `readAt` whose actor is a REAL user.
 * Activity between two operator accounts is staff's own doing and is left
 * out of the feed entirely, like operator replies in the inbox unread count.
 */
export const ACTIVITY_PAGE_SIZE = 30
export const ACTIVITY_MAX_PAGE_SIZE = 100
export const ACTIVITY_EXCERPT_MAX_CHARS = 140

export const OPERATOR_ACTIVITY_TYPES = ['follow', 'post_like', 'comment', 'comment_reply', 'comment_like'] as const
export type OperatorActivityType = (typeof OPERATOR_ACTIVITY_TYPES)[number]

const ID_PATTERN = /^[\w-]{1,128}$/

export type ActivityItem = {
  id: string
  type: OperatorActivityType | UserActivityType
  isRead: boolean
  createdAt: string
  /** The operator account that received the notification; null for real users' own activity (user-activity.ts). */
  operator: InboxPerson | null
  /** The real user who posted / followed / liked / commented. */
  actor: InboxPerson
  /** Real users' activity: whose post / comment / profile it was about. */
  target?: InboxPerson | null
  postId: string | null
  /** Start of the post's text; null when it has none or the post is gone. */
  postExcerpt: string | null
  /** The post has a photo (shown as a small thumbnail). */
  postHasImage?: boolean
  /** The post was deleted, hidden or archived: there is no thread to open. */
  postUnavailable: boolean
  /**
   * Why members no longer see it. Staff still see its text and photo (owner,
   * 2026-12-02: the list only said "deleted or hidden"). 'gone': the row
   * itself no longer exists, so there is nothing to show.
   */
  postGoneReason?: ActivityGoneReason | null
  commentGoneReason?: ActivityGoneReason | null
  /** comment / comment_reply: the actor's new comment. comment_like: the operator's liked comment. */
  commentId: string | null
  commentText: string | null
  /** Korean for staff: a Korean original, a stored `ko` translation, or (when requested) an admin-only translation. */
  commentKoText: string | null
  commentHasImage: boolean
  commentUnavailable: boolean
}

export type ActivityOperatorStat = InboxPerson & {
  isActive: boolean
  itemCount: number
  unreadCount: number
}

export type ActivityListData = {
  items: ActivityItem[]
  nextCursor: string | null
  /** Unread across every operator account and real users' own activity. */
  unreadTotal: number
  /** Unread in real users' own activity (the 일반 유저 chip). */
  userActivityUnread: number
  operators: ActivityOperatorStat[]
  /** Entry snapshot: send it back when marking read so later arrivals stay unread. */
  readBefore: string
  serverNowMs: number
}

export function normalizeActivityId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  return ID_PATTERN.test(trimmed) ? trimmed : null
}

function clampPageSize(limit: number | null | undefined): number {
  if (typeof limit !== 'number' || !Number.isFinite(limit)) return ACTIVITY_PAGE_SIZE
  return Math.min(ACTIVITY_MAX_PAGE_SIZE, Math.max(1, Math.trunc(limit)))
}

export function toActivityPerson(user: UserIdentityRecord): InboxPerson {
  return {
    userId: user.id,
    handle: user.handle ?? null,
    name: user.name ?? null,
    image: user.image ?? null,
    imageCropScale: user.imageCropScale ?? null,
    imageCropX: user.imageCropX ?? null,
    imageCropY: user.imageCropY ?? null,
    ...identityBadgeFlags(user),
  }
}

/** Collapses whitespace and clips to `max` characters (code-point safe). */
export function clipActivityText(raw: string | null | undefined, max = ACTIVITY_EXCERPT_MAX_CHARS): string | null {
  const normalized = (raw ?? '').replace(/\s+/g, ' ').trim()
  if (!normalized) return null
  const characters = Array.from(normalized)
  return characters.length > max ? `${characters.slice(0, max).join('')}…` : normalized
}

/** Rows staff see: addressed to a live operator account, from a real user. */
export function operatorActivityWhere(operatorUserId?: string | null): Prisma.UserNotificationWhereInput {
  return {
    type: { in: [...OPERATOR_ACTIVITY_TYPES] },
    recipient: { isOperator: true, isDeleted: false },
    actor: { isOperator: false },
    ...(operatorUserId ? { recipientId: operatorUserId } : {}),
  }
}

const ACTIVITY_ROW_SELECT = {
  id: true,
  type: true,
  readAt: true,
  createdAt: true,
  postId: true,
  commentId: true,
  recipient: { select: USER_IDENTITY_SELECT },
  actor: { select: USER_IDENTITY_SELECT },
  post: {
    select: {
      sourceText: true,
      imageObjectKey: true,
      isDeleted: true,
      moderationHiddenAt: true,
      archivedAt: true,
      visibility: true,
    },
  },
  comment: {
    select: {
      sourceText: true,
      sourceLanguage: true,
      bodyVersion: true,
      imageObjectKey: true,
      isDeleted: true,
      moderationHiddenAt: true,
      translations: {
        where: { status: 'ready', language: STAFF_TRANSLATION_LANGUAGE },
        select: { bodyVersion: true, text: true },
      },
    },
  },
} satisfies Prisma.UserNotificationSelect

type ActivityRow = Prisma.UserNotificationGetPayload<{ select: typeof ACTIVITY_ROW_SELECT }>

function isKorean(language: string | null | undefined): boolean {
  return (canonicalizeTranslationLanguageCode(language || '') || '') === STAFF_TRANSLATION_LANGUAGE
}

/** Stored Korean for a comment: a Korean original or a ready `ko` translation of the current body. */
export function storedCommentKorean(comment: {
  sourceText: string
  sourceLanguage: string | null
  bodyVersion: number
  translations: Array<{ bodyVersion: number; text: string | null }>
}): string | null {
  if (isKorean(comment.sourceLanguage)) return comment.sourceText.trim() || null
  const ready = comment.translations.find((row) => row.bodyVersion === comment.bodyVersion && row.text?.trim())
  return ready?.text?.trim() ?? null
}

export type ActivityGoneReason = 'deleted' | 'hidden' | 'archived' | 'private' | 'gone'

export function postGoneReason(post: { isDeleted: boolean | null; moderationHiddenAt: Date | null; archivedAt: Date | null; visibility: string } | null): ActivityGoneReason | null {
  if (!post) return 'gone'
  if (post.isDeleted === true) return 'deleted'
  if (post.moderationHiddenAt !== null) return 'hidden'
  if (post.archivedAt !== null) return 'archived'
  return post.visibility !== 'public' ? 'private' : null
}

export function commentGoneReason(comment: { isDeleted: boolean | null; moderationHiddenAt: Date | null } | null): ActivityGoneReason | null {
  if (!comment) return 'gone'
  if (comment.isDeleted === true) return 'deleted'
  return comment.moderationHiddenAt !== null ? 'hidden' : null
}

function toActivityItem(row: ActivityRow): ActivityItem {
  const post = row.post
  const postUnavailable = Boolean(row.postId) && (
    !post || post.isDeleted === true || post.moderationHiddenAt !== null || post.archivedAt !== null || post.visibility !== 'public'
  )
  const comment = row.comment
  const commentUnavailable = Boolean(row.commentId) && (!comment || comment.isDeleted === true || comment.moderationHiddenAt !== null)
  // Staff read it whether or not members still can.
  const commentVisible = comment ?? null
  return {
    id: row.id,
    type: row.type as OperatorActivityType,
    isRead: row.readAt !== null,
    createdAt: row.createdAt.toISOString(),
    operator: toActivityPerson(row.recipient),
    // operatorActivityWhere only matches rows with a (non-operator) actor.
    actor: toActivityPerson(row.actor!),
    postId: row.postId,
    postExcerpt: post ? clipActivityText(post.sourceText) : null,
    postHasImage: Boolean(post?.imageObjectKey),
    postUnavailable,
    postGoneReason: row.postId ? postGoneReason(post) : null,
    commentGoneReason: row.commentId ? commentGoneReason(comment) : null,
    commentId: row.commentId,
    commentText: commentVisible ? commentVisible.sourceText.trim() || null : null,
    commentKoText: commentVisible ? storedCommentKorean(commentVisible) : null,
    commentHasImage: Boolean(commentVisible?.imageObjectKey),
    commentUnavailable,
  }
}

/** Staff-only cache id of a comment's Korean translation (never collides with a message id). */
export function staffCommentTranslationId(commentId: string, bodyVersion: number): string {
  return `comment-${commentId}-v${bodyVersion}`
}

async function fillKorean(items: ActivityItem[], rows: ActivityRow[]): Promise<void> {
  const requests = new Map<string, { commentId: string; text: string; sourceLanguage: string }>()
  rows.forEach((row, index) => {
    const item = items[index]
    if (!row.comment || !row.commentId || !item.commentText || item.commentKoText) return
    requests.set(staffCommentTranslationId(row.commentId, row.comment.bodyVersion), {
      commentId: row.commentId,
      text: item.commentText,
      sourceLanguage: row.comment.sourceLanguage ?? '',
    })
  })
  if (requests.size === 0) return
  const translated = await translateForStaff(
    [...requests].map(([messageId, request]) => ({ messageId, text: request.text, sourceLanguage: request.sourceLanguage })),
  )
  const koByCommentId = new Map<string, string>()
  for (const [messageId, request] of requests) {
    const text = translated[messageId]
    if (text) koByCommentId.set(request.commentId, text)
  }
  for (const item of items) {
    if (item.commentId && !item.commentKoText) item.commentKoText = koByCommentId.get(item.commentId) ?? null
  }
}

export async function listOperatorActivity(args: {
  operatorUserId?: string | null
  cursor?: string | null
  limit?: number | null
  includeKorean?: boolean
  /** First page only: rows that had arrived by this instant. */
  before?: Date
  /** Time cursor (merged feed): only rows created before this instant. */
  olderThan?: Date
} = {}): Promise<{ items: ActivityItem[]; nextCursor: string | null }> {
  const limit = clampPageSize(args.limit)
  const createdAt = {
    ...(!args.cursor && args.before ? { lte: args.before } : {}),
    ...(args.olderThan ? { lt: args.olderThan } : {}),
  }
  const rows = await prisma.userNotification.findMany({
    where: {
      ...operatorActivityWhere(args.operatorUserId),
      ...(Object.keys(createdAt).length > 0 ? { createdAt } : {}),
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    ...(args.cursor ? { cursor: { id: args.cursor }, skip: 1 } : {}),
    take: limit + 1,
    select: ACTIVITY_ROW_SELECT,
  })
  const pageRows = rows.length > limit ? rows.slice(0, limit) : rows
  const items = pageRows.map(toActivityItem)
  if (args.includeKorean) await fillKorean(items, pageRows)
  return {
    items,
    nextCursor: rows.length > limit ? pageRows[pageRows.length - 1]?.id ?? null : null,
  }
}

/** Unread activity across every operator account (the 알림 tab badge). */
export async function countOperatorActivityUnread(): Promise<number> {
  const [operatorUnread, userUnread] = await Promise.all([
    prisma.userNotification.count({ where: { ...operatorActivityWhere(), readAt: null } }),
    countUserActivityUnread(),
  ])
  return operatorUnread + userUnread
}

/** One chip per operator account that has activity, most unread first. */
export async function getOperatorActivitySummary(): Promise<{ unreadTotal: number; userActivityUnread: number; operators: ActivityOperatorStat[] }> {
  const [totals, unread, userActivityUnread] = await Promise.all([
    prisma.userNotification.groupBy({ by: ['recipientId'], where: operatorActivityWhere(), _count: { _all: true } }),
    prisma.userNotification.groupBy({
      by: ['recipientId'],
      where: { ...operatorActivityWhere(), readAt: null },
      _count: { _all: true },
    }),
    countUserActivityUnread(),
  ])
  if (totals.length === 0) return { unreadTotal: userActivityUnread, userActivityUnread, operators: [] }
  const unreadByOperator = new Map(unread.map((row) => [row.recipientId, row._count._all]))
  const users = await prisma.user.findMany({
    where: { id: { in: totals.map((row) => row.recipientId) } },
    select: { ...USER_IDENTITY_SELECT, isActive: true },
  })
  const userById = new Map(users.map((user) => [user.id, user]))
  const operators: ActivityOperatorStat[] = []
  for (const row of totals) {
    const user = userById.get(row.recipientId)
    if (!user) continue
    operators.push({
      ...toActivityPerson(user),
      isActive: user.isActive !== false,
      itemCount: row._count._all,
      unreadCount: unreadByOperator.get(row.recipientId) ?? 0,
    })
  }
  operators.sort((a, b) => (
    b.unreadCount - a.unreadCount
    || b.itemCount - a.itemCount
    || (a.name ?? a.handle ?? '').localeCompare(b.name ?? b.handle ?? '')
  ))
  return {
    unreadTotal: operators.reduce((total, operator) => total + operator.unreadCount, 0) + userActivityUnread,
    userActivityUnread,
    operators,
  }
}

/** First page of the feed plus the operator chips and the unread total, for the list page and its API. */
export async function loadActivityList(args: {
  operatorUserId?: string | null
  cursor?: string | null
  limit?: number | null
  includeKorean?: boolean
} = {}): Promise<ActivityListData> {
  const readBefore = new Date()
  const [list, summary] = await Promise.all([
    args.operatorUserId && args.operatorUserId !== USER_ACTIVITY_FILTER
      ? listOperatorActivity({ ...args, before: readBefore })
      : listMergedActivity({ ...args, before: readBefore }),
    getOperatorActivitySummary(),
  ])
  return { ...list, ...summary, readBefore: readBefore.toISOString(), serverNowMs: Date.now() }
}

const TIME_CURSOR_PATTERN = /^t(\d{1,15})$/

/** The 전체 feed (operator notifications + real users' own activity) or 일반 유저 alone, paged by time. */
async function listMergedActivity(args: {
  operatorUserId?: string | null
  cursor?: string | null
  limit?: number | null
  includeKorean?: boolean
  before: Date
}): Promise<{ items: ActivityItem[]; nextCursor: string | null }> {
  const limit = clampPageSize(args.limit)
  const cursorMs = args.cursor ? Number(TIME_CURSOR_PATTERN.exec(args.cursor)?.[1] ?? Number.NaN) : Number.NaN
  const window = Number.isFinite(cursorMs) ? { olderThan: new Date(cursorMs) } : { upTo: args.before }
  const usersOnly = args.operatorUserId === USER_ACTIVITY_FILTER
  const [operatorPage, userPage] = await Promise.all([
    usersOnly
      ? Promise.resolve({ items: [] as ActivityItem[], nextCursor: null })
      : listOperatorActivity({
        limit,
        includeKorean: args.includeKorean,
        ...(window.olderThan ? { olderThan: window.olderThan } : { before: window.upTo }),
      }),
    listUserActivity({ limit, ...window }),
  ])
  const merged = [...operatorPage.items, ...userPage.items]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))
  const items = merged.slice(0, limit)
  const hasMore = merged.length > limit || operatorPage.nextCursor !== null || userPage.hasMore
  const last = items[items.length - 1]
  return { items, nextCursor: hasMore && last ? `t${Date.parse(last.createdAt)}` : null }
}

/**
 * Marks operator activity read: everything (optionally one operator's, or
 * one post's) that had arrived by `before`. Rows from other operators' own
 * actions are marked too, so nothing hidden can stay unread.
 */
export async function markOperatorActivityRead(ctx: AdminContext | null, args: {
  operatorUserId?: string | null
  postId?: string | null
  before?: Date | null
  /** Skip the audit row for an implicit read (e.g. after a reply, which is audited itself). */
  audit?: boolean
} = {}): Promise<number> {
  const now = new Date()
  const before = args.before && args.before.getTime() <= now.getTime() ? args.before : now
  if (!args.postId && (!args.operatorUserId || args.operatorUserId === USER_ACTIVITY_FILTER)) {
    const moved = await markUserActivityRead(before)
    if (moved && args.audit !== false && args.operatorUserId === USER_ACTIVITY_FILTER) {
      await writeAdminAudit(ctx, { action: 'activity.mark_read', operatorUserId: null, targetType: 'user_activity', targetId: null, metadata: {} })
    }
    if (args.operatorUserId === USER_ACTIVITY_FILTER) return moved ? 1 : 0
  }
  const result = await prisma.userNotification.updateMany({
    where: {
      type: { in: [...OPERATOR_ACTIVITY_TYPES] },
      recipient: { isOperator: true },
      ...(args.operatorUserId ? { recipientId: args.operatorUserId } : {}),
      ...(args.postId ? { postId: args.postId } : {}),
      readAt: null,
      createdAt: { lte: before },
    },
    data: { readAt: now },
  })
  if (args.audit !== false && result.count > 0) {
    await writeAdminAudit(ctx, {
      action: 'activity.mark_read',
      operatorUserId: args.operatorUserId ?? null,
      targetType: args.postId ? 'post' : 'notification',
      targetId: args.postId ?? null,
      metadata: { count: result.count },
    })
  }
  return result.count
}
