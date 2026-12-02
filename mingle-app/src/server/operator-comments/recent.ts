import { prisma } from '@/lib/prisma'
import { writeAdminAudit } from '@/server/admin/audit'
import type { AdminContext } from '@/server/admin/guard'
import { deleteComment } from '@/server/posts/comment-service'

/**
 * The newest comments and replies written by operator accounts, for staff to
 * read through after the fact and delete the odd ones (owner, 2026-12-02:
 * comments go up without review, so they are checked here instead).
 */
export const RECENT_OPERATOR_COMMENTS_LIMIT = 100

export type RecentOperatorComment = {
  id: string
  text: string
  language: string | null
  createdAt: string
  author: { id: string; handle: string | null; name: string | null }
  /** The comment this one answers, when it is a reply. */
  replyTo: { text: string; byOperator: boolean } | null
  post: { id: string; text: string; authorHandle: string | null; byOperator: boolean }
}

export async function listRecentOperatorComments(limit: number = RECENT_OPERATOR_COMMENTS_LIMIT): Promise<RecentOperatorComment[]> {
  const rows = await prisma.postComment.findMany({
    where: { author: { isOperator: true }, OR: [{ isDeleted: null }, { isDeleted: false }] },
    orderBy: { createdAt: 'desc' },
    take: Math.max(1, Math.min(limit, 200)),
    select: {
      id: true, sourceText: true, sourceLanguage: true, createdAt: true,
      author: { select: { id: true, handle: true, name: true } },
      parent: { select: { sourceText: true, author: { select: { isOperator: true } } } },
      post: { select: { id: true, sourceText: true, author: { select: { handle: true, isOperator: true } } } },
    },
  })
  return rows.map((row) => ({
    id: row.id,
    text: row.sourceText ?? '',
    language: row.sourceLanguage,
    createdAt: row.createdAt.toISOString(),
    author: { id: row.author.id, handle: row.author.handle, name: row.author.name },
    replyTo: row.parent ? { text: row.parent.sourceText ?? '', byOperator: row.parent.author?.isOperator === true } : null,
    post: { id: row.post.id, text: row.post.sourceText ?? '', authorHandle: row.post.author.handle, byOperator: row.post.author.isOperator === true },
  }))
}

export type StaffDeleteCommentResult = { ok: true } | { ok: false; error: 'not_found' | 'already_deleted' }

/** Staff delete a comment from the operator tool: the app's own soft delete, with an audit row. */
export async function deleteCommentAsStaff(ctx: AdminContext | null, commentId: string): Promise<StaffDeleteCommentResult> {
  try {
    const result = await deleteComment(commentId, '', async () => true)
    await writeAdminAudit(ctx, { action: 'comment.deleted_by_staff', targetType: 'comment', targetId: commentId, metadata: { hadReplies: result.hadReplies } })
    return { ok: true }
  } catch (error) {
    if (error instanceof Error && (error.message === 'not_found' || error.message === 'already_deleted')) return { ok: false, error: error.message }
    throw error
  }
}
