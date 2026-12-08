import { NextResponse } from 'next/server'
import { requireAdminApi } from '@/server/admin/guard'
import { startAvatarRefresh } from '@/server/operator-avatars/avatar-refresh'
import { OperatorAccountRequiredError, requireOperatorAccount } from '@/server/operators/operator-guard'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const STATUS = { not_found: 404, not_live: 409, no_face_photo: 409, busy: 409, cannot_draw: 503, no_reference: 409 } as const

/**
 * POST /admin/operators/api/[userId]/avatar/refresh — draws a new photo of the
 * same person from the current one, in the background; it waits on the review
 * board ("새 프사로"). → `{ state: 'drawing' }`.
 */
export async function POST(_request: Request, context: { params: Promise<{ userId: string }> }) {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response
  const { userId: rawUserId } = await context.params
  let operatorId: string
  try {
    operatorId = (await requireOperatorAccount(rawUserId.trim())).id
  } catch (error) {
    if (error instanceof OperatorAccountRequiredError) return NextResponse.json({ error: 'operator_not_found' }, { status: 404 })
    throw error
  }
  const started = await startAvatarRefresh(auth.ctx, operatorId, { byStaff: true })
  if (!started.ok) return NextResponse.json({ error: started.error, ...('need' in started ? { need: started.need } : {}) }, { status: STATUS[started.error], headers: { 'cache-control': 'no-store' } })
  return NextResponse.json({ state: started.state }, { headers: { 'cache-control': 'no-store' } })
}
