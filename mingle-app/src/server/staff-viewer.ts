import { prisma } from '@/lib/prisma'
import { getAdminContext } from '@/server/admin/guard'

/**
 * Whether the reader is HashChat staff: the signed-in app account is on the
 * staff list (an admin notify target, set by 운영진으로 지정), or the web view
 * holds an admin session. The same two checks as `/admin/api/app-viewer`.
 */
export async function isStaffViewer(viewerId: string): Promise<boolean> {
  const [admin, target] = await Promise.all([
    getAdminContext(),
    viewerId
      ? prisma.adminNotifyTarget.findUnique({ where: { userId: viewerId }, select: { userId: true } })
      : Promise.resolve(null),
  ])
  return Boolean(admin || target)
}
