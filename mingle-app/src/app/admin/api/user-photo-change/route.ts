import { NextResponse } from 'next/server'
import { toPhotoChangeReason } from '@/lib/photo-change-reason'
import { resolveAppStaff } from '@/server/admin/app-staff'
import { readPhotoChangeRequest, setPhotoChangeByStaff } from '@/server/photo-change-request'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const USER_ID_PATTERN = /^[\w-]{1,128}$/

function json(payload: object, status = 200): NextResponse {
  return NextResponse.json(payload, { status, headers: { 'cache-control': 'private, no-store' } })
}

/** GET ?userId= — `{ state: 'none' | 'requested' | null, reason, requestedAt }` for staff; 403 for everyone else. */
export async function GET(request: Request) {
  if (!(await resolveAppStaff())) return json({ error: 'forbidden' }, 403)
  const userId = new URL(request.url).searchParams.get('userId')?.trim() ?? ''
  if (!USER_ID_PATTERN.test(userId)) return json({ error: 'invalid_user_id' }, 400)
  return json(await readPhotoChangeRequest(userId) ?? { state: null })
}

/** POST `{ userId, action: 'request' | 'cancel', reason? }` — staff's 사진 교체 요청 / 요청 취소 on a member's profile. */
export async function POST(request: Request) {
  const staff = await resolveAppStaff()
  if (!staff) return json({ error: 'forbidden' }, 403)
  const body = await request.json().catch(() => null) as { userId?: unknown; action?: unknown; reason?: unknown } | null
  const userId = typeof body?.userId === 'string' ? body.userId.trim() : ''
  const action = body?.action
  if (!USER_ID_PATTERN.test(userId)) return json({ error: 'invalid_user_id' }, 400)
  if (action !== 'request' && action !== 'cancel') return json({ error: 'invalid_action' }, 400)
  const reason = toPhotoChangeReason(body?.reason)
  if (action === 'request' && !reason) return json({ error: 'invalid_reason' }, 400)
  const state = await setPhotoChangeByStaff(staff.ctx, userId, action === 'request', { staffUserId: staff.staffUserId, reason })
  if (!state) return json({ error: 'not_a_member' }, 404)
  return json(await readPhotoChangeRequest(userId) ?? { state })
}
