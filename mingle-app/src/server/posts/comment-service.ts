/**
 * Comment service — business logic for comments, replies, and soft-delete.
 *
 * All counter updates (Post.commentCount, PostComment.likeCount, Post.likeCount)
 * happen inside Prisma transactions so they are atomic.
 */

import type { Prisma } from '@prisma/client'

import { prisma } from '@/lib/prisma'

import { visibleCommentsWhere } from './comment-visibility'

// ─── Types ───────────────────────────────────────────────────────────────────

export type CreateCommentArgs = {
  postId: string
  authorId: string
  sourceText: string
  sourceLanguage: string | null
  /** The body mixes languages (detection verdict): translated into its own language too. */
  sourceLanguagesMixed?: boolean
  /** The comment being replied to (a root, or a reply that is hoisted to its root). */
  parentId?: string | null
  /**
   * Client-suggested `@mention` for a reply to a root. Untrusted: kept only
   * when it names the root's author or a live reply author in the same thread.
   */
  replyToUserId?: string | null
  /**
   * Settled default-language translations to persist atomically with the
   * comment (settle-then-commit). The comment and its translations become
   * visible together. Omit for an untranslated comment.
   */
  translationRows?: Array<{ language: string; status: string; text: string | null }>
  /** Optional photo: a post-image key already verified as the author's own. */
  image?: { objectKey: string; width: number | null; height: number | null } | null
}

export type UpdateCommentArgs = {
  commentId: string
  actorId: string
  sourceText: string
  sourceLanguage: string | null
  /** The new body mixes languages (detection verdict). */
  sourceLanguagesMixed?: boolean
  /**
   * Settled translations for the NEW body version, written atomically with the
   * body swap. The previous body + translations stay visible until commit.
   */
  translationRows?: Array<{ language: string; status: string; text: string | null }>
  /**
   * bodyVersion the edit was based on (from `authorizeCommentEdit`). The swap
   * only applies while the comment is still at this version; otherwise
   * `conflict`. Omitted → read the current version (no cross-request lock).
   */
  expectedBodyVersion?: number
}

export type DeleteCommentResult = {
  deleted: true
  commentId: string
  hadReplies: boolean
}

// ─── Create ──────────────────────────────────────────────────────────────────

const LIVE_COMMENT: Prisma.PostCommentWhereInput = { OR: [{ isDeleted: null }, { isDeleted: false }] }

type ResolvedReplyTarget = {
  /** Root comment the reply attaches to (one-level rule). */
  parentId: string
  /** `@name` mention, derived server-side; null for a plain reply to the root. */
  replyToUserId: string | null
  /** Who gets the `comment_reply` notification. */
  recipientId: string
}

/**
 * Resolve where a reply attaches and whom it addresses, from server state only.
 *
 * - `parentId` must be a comment on THIS post that the author can see
 *   (same visibility rule as the comment list: not operator-hidden, author not
 *   hidden, no block either way). Anything else is `parent_not_found`.
 * - Reply to a reply: attach to its root and mention the replied-to reply's
 *   author. The replied-to reply must be live and its root visible, otherwise
 *   it is not on screen and cannot be replied to.
 * - Reply to a root: the client may name a mention (`replyToUserId`, the
 *   current client shape sends the root id + the tapped comment's author). It
 *   is accepted only when that user authored the root or a live, visible reply
 *   in the SAME thread; any other id is dropped, never trusted.
 * - A soft-deleted root is only a placeholder kept for its live replies, so a
 *   reply to it must address one of those replies.
 */
async function resolveReplyTarget(
  tx: Prisma.TransactionClient,
  args: { postId: string; authorId: string; parentId: string; replyToUserId: string | null },
): Promise<ResolvedReplyTarget> {
  const select = { id: true, parentId: true, authorId: true, isDeleted: true } as const
  const visibleOnPost = (id: string): Prisma.PostCommentWhereInput => ({
    ...visibleCommentsWhere(args.postId, args.authorId),
    id,
  })

  const target = await tx.postComment.findFirst({ where: visibleOnPost(args.parentId), select })
  if (!target) throw new Error('parent_not_found')

  if (target.parentId) {
    // Reply to a reply: the reply itself must be live, its root visible.
    if (target.isDeleted === true) throw new Error('parent_not_found')
    const root = await tx.postComment.findFirst({ where: visibleOnPost(target.parentId), select })
    if (!root || root.parentId) throw new Error('parent_not_found')
    return { parentId: root.id, replyToUserId: target.authorId, recipientId: target.authorId }
  }

  const root = target
  const rootIsLive = root.isDeleted !== true
  let mention: string | null = null
  if (args.replyToUserId) {
    if (rootIsLive && args.replyToUserId === root.authorId) {
      mention = root.authorId
    } else {
      const reply = await tx.postComment.findFirst({
        where: {
          ...visibleCommentsWhere(args.postId, args.authorId),
          parentId: root.id,
          authorId: args.replyToUserId,
          AND: [LIVE_COMMENT],
        },
        select: { authorId: true },
      })
      mention = reply?.authorId ?? null
    }
  }

  if (!rootIsLive && !mention) throw new Error('parent_not_found')
  return { parentId: root.id, replyToUserId: mention, recipientId: mention ?? root.authorId }
}

/**
 * Create a comment or reply. The returned row carries `replyRecipientId`: the
 * user a reply notifies (null for a top-level comment, which notifies the post
 * author).
 */
export async function createComment(args: CreateCommentArgs) {
  return prisma.$transaction(async (tx) => {
    let resolvedParentId: string | null = null
    let resolvedReplyToUserId: string | null = null
    let replyRecipientId: string | null = null

    if (args.parentId) {
      const resolved = await resolveReplyTarget(tx, {
        postId: args.postId,
        authorId: args.authorId,
        parentId: args.parentId,
        replyToUserId: args.replyToUserId ?? null,
      })
      resolvedParentId = resolved.parentId
      resolvedReplyToUserId = resolved.replyToUserId
      replyRecipientId = resolved.recipientId
    }

    const comment = await tx.postComment.create({
      data: {
        postId: args.postId,
        authorId: args.authorId,
        sourceText: args.sourceText,
        sourceLanguage: args.sourceLanguage,
        sourceLanguagesMixed: args.sourceLanguagesMixed ?? false,
        parentId: resolvedParentId,
        replyToUserId: resolvedReplyToUserId,
        bodyVersion: 1,
        imageObjectKey: args.image?.objectKey ?? null,
        imageWidth: args.image?.width ?? null,
        imageHeight: args.image?.height ?? null,
      },
    })

    // Persist settled translations atomically with the comment (settle-then-commit).
    if (args.translationRows && args.translationRows.length > 0) {
      await tx.postCommentTranslation.createMany({
        data: args.translationRows.map((r) => ({
          commentId: comment.id,
          bodyVersion: 1,
          language: r.language,
          status: r.status,
          text: r.text,
        })),
      })
    }

    // Increment commentCount on the post
    await tx.post.update({
      where: { id: args.postId },
      data: { commentCount: { increment: 1 } },
    })

    return { ...comment, replyRecipientId }
  })
}

/**
 * Language + translations of a just-created comment, settled after the
 * comment was already committed (the author does not wait on the LLM). Written
 * only while the body is still the first version: an edit in the meantime
 * detects and translates its own body, so this late result is dropped.
 * Returns false when nothing was written.
 */
export async function settleNewCommentTranslations(args: {
  commentId: string
  sourceLanguage: string
  sourceLanguagesMixed: boolean
  translationRows: Array<{ language: string; status: string; text: string | null }>
}): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const updated = await tx.postComment.updateMany({
      where: { id: args.commentId, bodyVersion: 1, deletedAt: null },
      data: { sourceLanguage: args.sourceLanguage, sourceLanguagesMixed: args.sourceLanguagesMixed },
    })
    if (updated.count === 0) return false
    if (args.translationRows.length > 0) {
      await tx.postCommentTranslation.createMany({
        data: args.translationRows.map((r) => ({
          commentId: args.commentId,
          bodyVersion: 1,
          language: r.language,
          status: r.status,
          text: r.text,
        })),
        skipDuplicates: true,
      })
    }
    return true
  })
}

// ─── Update ──────────────────────────────────────────────────────────────────

/**
 * Permission check for a comment edit, run BEFORE any language detection or
 * translation so a non-author cannot spend LLM calls on someone else's
 * comment. Returns the body version the edit is based on; pass it back to
 * `updateComment` as `expectedBodyVersion`.
 */
export async function authorizeCommentEdit(
  commentId: string,
  actorId: string,
): Promise<{ bodyVersion: number }> {
  const comment = await prisma.postComment.findUnique({
    where: { id: commentId },
    select: { id: true, authorId: true, isDeleted: true, bodyVersion: true },
  })
  if (!comment) throw new Error('not_found')
  if (comment.authorId !== actorId) throw new Error('forbidden')
  if (comment.isDeleted) throw new Error('already_deleted')
  return { bodyVersion: comment.bodyVersion }
}

export async function updateComment(args: UpdateCommentArgs) {
  const baseVersion =
    args.expectedBodyVersion ?? (await authorizeCommentEdit(args.commentId, args.actorId)).bodyVersion
  const newBodyVersion = baseVersion + 1

  // Atomic swap: bump the body to a new version and replace that version's
  // translations together, so the previous body + translations remain visible
  // until commit. The update is conditional on the base bodyVersion (optimistic
  // lock): when two edits race, the one that commits second matches no row and
  // fails with `conflict` instead of overwriting the newer body with its own.
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.postComment.updateMany({
      where: {
        id: args.commentId,
        authorId: args.actorId,
        bodyVersion: baseVersion,
        OR: [{ isDeleted: null }, { isDeleted: false }],
      },
      data: {
        sourceText: args.sourceText,
        sourceLanguage: args.sourceLanguage,
        sourceLanguagesMixed: args.sourceLanguagesMixed ?? false,
        bodyVersion: newBodyVersion,
      },
    })
    if (count === 0) {
      const now = await tx.postComment.findUnique({
        where: { id: args.commentId },
        select: { authorId: true, isDeleted: true },
      })
      if (!now) throw new Error('not_found')
      if (now.authorId !== args.actorId) throw new Error('forbidden')
      if (now.isDeleted) throw new Error('already_deleted')
      throw new Error('conflict')
    }

    await tx.postCommentTranslation.deleteMany({
      where: { commentId: args.commentId, bodyVersion: newBodyVersion },
    })
    if (args.translationRows && args.translationRows.length > 0) {
      await tx.postCommentTranslation.createMany({
        data: args.translationRows.map((r) => ({
          commentId: args.commentId,
          bodyVersion: newBodyVersion,
          language: r.language,
          status: r.status,
          text: r.text,
        })),
      })
    }

    const updated = await tx.postComment.findUnique({ where: { id: args.commentId } })
    if (!updated) throw new Error('not_found')
    return updated
  })
}

// ─── Delete (soft) ───────────────────────────────────────────────────────────

/**
 * Soft-delete a comment. The actor must be either the comment author or the
 * post author.
 *
 * Policy:
 * - If the comment has live replies → mark isDeleted=true, keep the row
 *   (UI shows "deleted comment" placeholder).
 * - If the comment has no live replies → mark isDeleted=true (hidden entirely).
 * - In both cases, decrement post.commentCount by 1 (only for this comment,
 *   not its replies).
 */
export async function deleteComment(
  commentId: string,
  actorId: string,
  /** Asked only when the actor is neither author: staff may delete any comment (owner, 2026-12-02). */
  isStaff: () => Promise<boolean> = async () => false,
): Promise<DeleteCommentResult> {
  return prisma.$transaction(async (tx) => {
    const comment = await tx.postComment.findUnique({
      where: { id: commentId },
      select: {
        id: true,
        postId: true,
        authorId: true,
        parentId: true,
        isDeleted: true,
      },
    })

    if (!comment) throw new Error('not_found')
    if (comment.isDeleted) throw new Error('already_deleted')

    // Check permission: author, post author, or staff
    if (comment.authorId !== actorId) {
      const post = await tx.post.findUnique({
        where: { id: comment.postId },
        select: { authorId: true },
      })
      if ((!post || post.authorId !== actorId) && !(await isStaff())) {
        throw new Error('forbidden')
      }
    }

    // Count live replies
    const liveReplyCount = await tx.postComment.count({
      where: {
        parentId: commentId,
        OR: [{ isDeleted: null }, { isDeleted: false }],
      },
    })

    const hadReplies = liveReplyCount > 0

    // Soft-delete
    await tx.postComment.update({
      where: { id: commentId },
      data: {
        isDeleted: true,
        deletedAt: new Date(),
      },
    })

    // Decrement commentCount on the post (only this comment, not replies)
    await tx.post.update({
      where: { id: comment.postId },
      data: { commentCount: { decrement: 1 } },
    })

    return { deleted: true, commentId, hadReplies }
  })
}
