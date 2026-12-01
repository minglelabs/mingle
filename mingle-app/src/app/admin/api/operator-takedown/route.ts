import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { getAuthOptions } from '@/lib/auth-options'
import { prisma } from '@/lib/prisma'
import { getAdminContext, readAdminRequestMeta, type AdminContext } from '@/server/admin/guard'
import { restoreAccountFromReview, sendAccountBackToReview } from '@/server/operators/account-takedown'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const USER_ID_PATTERN = /^[\w-]{1,128}$/

function json(payload: object, status = 200): NextResponse {
  return NextResponse.json(payload, { status, headers: { 'cache-control': 'private, no-store' } })
}

/**
 * Who may press 내리고 검토로 / 다시 올리기 on an operator account from the
 * app's profile screen (owner, 2026-12-01): an admin session (the web view
 * shares the operator tool's cookie) or a signed-in staff app account (an
 * admin notify target), the same people who see the staff notes there. A
 * staff app account has no admin session, so the audit row names it instead.
 */
async function resolveStaff(): Promise<{ ctx: AdminContext; staffUserId: string | null } | null> {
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

/** Live (approved and active), back in review, or not an operator account. */
async function readState(userId: string): Promise<'live' | 'review' | null> {
  const account = await prisma.operatorAccount.findFirst({
    where: { userId, user: { isOperator: true, isDeleted: false } },
    select: { reviewState: true, user: { select: { isActive: true } } },
  })
  if (!account) return null
  return account.reviewState === 'approved' && account.user.isActive ? 'live' : 'review'
}

/** GET ?userId= — `{ state }` for staff; 403 for everyone else. */
export async function GET(request: Request) {
  if (!(await resolveStaff())) return json({ error: 'forbidden' }, 403)
  const userId = new URL(request.url).searchParams.get('userId')?.trim() ?? ''
  if (!USER_ID_PATTERN.test(userId)) return json({ error: 'invalid_user_id' }, 400)
  return json({ state: await readState(userId) })
}

/** POST `{ userId, action: 'takedown' | 'restore' }` — the operator tool's card button, from the app. */
export async function POST(request: Request) {
  const staff = await resolveStaff()
  if (!staff) return json({ error: 'forbidden' }, 403)
  const body = await request.json().catch(() => null) as { userId?: unknown; action?: unknown } | null
  const userId = typeof body?.userId === 'string' ? body.userId.trim() : ''
  const action = body?.action
  if (!USER_ID_PATTERN.test(userId)) return json({ error: 'invalid_user_id' }, 400)
  if (action !== 'takedown' && action !== 'restore') return json({ error: 'invalid_action' }, 400)
  const result = action === 'takedown'
    ? await sendAccountBackToReview(staff.ctx, userId, { staffUserId: staff.staffUserId })
    : await restoreAccountFromReview(staff.ctx, userId, { staffUserId: staff.staffUserId })
  if (!result.ok) return json({ error: result.error }, 404)
  return json({ state: await readState(userId) })
}
