import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import type { AdminContext } from '@/server/admin/guard'

/** Every action written to app_admin_audit_logs (contract §2). */
export type AdminAuditAction =
  | 'admin.login'
  | 'admin.login_failed'
  | 'admin.logout'
  | 'operator.create'
  | 'operator.update'
  | 'operator.avatar'
  | 'operator.review'
  | 'operator.review_order'
  | 'operator_post.batch_create'
  | 'operator_post.cancel'
  | 'operator_post.published'
  | 'inbox.open'
  | 'inbox.reply'
  | 'inbox.mark_read'
  | 'inbox.delete_message'
  | 'inbox.reaction'
  | 'inbox.block'
  | 'inbox.unblock'
  | 'inbox.report'
  | 'activity.mark_read'
  | 'activity.comment'
  | 'activity.comment_like'
  | 'activity.comment_unlike'
  | 'activity.comment_generated'
  | 'activity.reply_generated'
  | 'comment.deleted_by_staff'
  | 'user.dormant_by_staff'
  | 'user.woken_by_staff'
  | 'user.photo_change_requested'
  | 'user.photo_change_cancelled'
  | 'inbox.auto_reply'
  | 'inbox.follow_up'
  | 'inbox.opener'
  | 'settings.auto_reply'
  | 'settings.post_reserve'
  | 'settings.automation'
  | 'operator_post.reserve_published'
  | 'operator_post.edit_photo'
  | 'operator_post.redraw_photo'
  | 'operator_post.takedown'
  | 'operator_post.delete'
  | 'reference.add'
  | 'reference.remove'
  | 'operator_post.app_post_queued'
  | 'operator_post.restore'
  | 'post.takedown'
  | 'post.restore'
  | 'operator_post.edit_text'
  | 'operator_post.edit_time'
  | 'operator_post.review'
  | 'operator_post.review_order'
  | 'operator_post.review_photos'
  | 'feed.top_posts'
  | 'notify_target.add'
  | 'notify_target.remove'
  | 'coins.adjust'
  | 'coins.product'
  | 'coins.polar_products'
  | 'coins.pricing_rate'

export type AdminAuditEntry = {
  action: AdminAuditAction
  /** The operator account acted as or on, if any. */
  operatorUserId?: string | null
  /** What was touched, e.g. 'conversation' / 'post' / 'message' / 'batch'. */
  targetType?: string | null
  targetId?: string | null
  metadata?: Prisma.InputJsonValue | null
}

/**
 * Appends one row to the admin audit log. Never throws: a failed write is
 * logged as `[admin-audit] write_failed` (action and error name only, never
 * the metadata, which can hold users' message text) and the admin action
 * carries on. Pass the context from `requireAdmin` / `requireAdminApi`; null
 * (no session, e.g. a failed login) records neither session nor ip.
 */
export async function writeAdminAudit(ctx: AdminContext | null, entry: AdminAuditEntry): Promise<void> {
  try {
    await prisma.adminAuditLog.create({
      data: {
        sessionId: ctx?.sessionId ?? null,
        ip: ctx?.ip ?? null,
        action: entry.action,
        operatorUserId: entry.operatorUserId ?? null,
        targetType: entry.targetType ?? null,
        targetId: entry.targetId ?? null,
        ...(entry.metadata === undefined || entry.metadata === null ? {} : { metadata: entry.metadata }),
      },
    })
  } catch (error) {
    console.error('[admin-audit] write_failed', {
      action: entry?.action ?? null,
      error: error instanceof Error ? error.name : 'unknown',
    })
  }
}
