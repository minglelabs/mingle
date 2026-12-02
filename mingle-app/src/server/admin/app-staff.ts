import { getServerSession } from 'next-auth'
import { getAuthOptions } from '@/lib/auth-options'
import { prisma } from '@/lib/prisma'
import { getAdminContext, readAdminRequestMeta, type AdminContext } from '@/server/admin/guard'

/**
 * Who may press a staff button on the app's profile screen (owner,
 * 2026-12-01): an admin session (the web view shares the operator tool's
 * cookie) or a signed-in staff app account (an admin notify target), the same
 * people who see the staff notes there. A staff app account has no admin
 * session, so the audit row names it instead.
 */
export async function resolveAppStaff(): Promise<{ ctx: AdminContext; staffUserId: string | null } | null> {
  const [admin, session] = await Promise.all([getAdminContext(), getServerSession(getAuthOptions())])
  if (admin) return { ctx: admin, staffUserId: null }
  const userId = typeof session?.user?.id === 'string' ? session.user.id.trim() : ''
  if (!userId) return null
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { isDeleted: true, adminNotifyTarget: { select: { userId: true } } },
  })
  if (!user || user.isDeleted || !user.adminNotifyTarget) return null
  return { ctx: { sessionId: null, ...(await readAdminRequestMeta()) }, staffUserId: userId }
}
