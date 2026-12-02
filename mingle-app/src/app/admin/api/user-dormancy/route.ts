import { NextResponse } from 'next/server'
import { resolveAppStaff } from '@/server/admin/app-staff'
import { readStaffDormancyState, setDormancyByStaff } from '@/server/staff-dormancy'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const USER_ID_PATTERN = /^[\w-]{1,128}$/

function json(payload: object, status = 200): NextResponse {
  return NextResponse.json(payload, { status, headers: { 'cache-control': 'private, no-store' } })
}

/** GET ?userId= — `{ state: 'awake' | 'dormant' | null }` for staff; 403 for everyone else. */
export async function GET(request: Request) {
  if (!(await resolveAppStaff())) return json({ error: 'forbidden' }, 403)
  const userId = new URL(request.url).searchParams.get('userId')?.trim() ?? ''
  if (!USER_ID_PATTERN.test(userId)) return json({ error: 'invalid_user_id' }, 400)
  return json({ state: await readStaffDormancyState(userId) })
}

/** POST `{ userId, action: 'sleep' | 'wake' }` — staff's 휴면으로 / 휴면 풀기 on a member's profile. */
export async function POST(request: Request) {
  const staff = await resolveAppStaff()
  if (!staff) return json({ error: 'forbidden' }, 403)
  const body = await request.json().catch(() => null) as { userId?: unknown; action?: unknown } | null
  const userId = typeof body?.userId === 'string' ? body.userId.trim() : ''
  const action = body?.action
  if (!USER_ID_PATTERN.test(userId)) return json({ error: 'invalid_user_id' }, 400)
  if (action !== 'sleep' && action !== 'wake') return json({ error: 'invalid_action' }, 400)
  const state = await setDormancyByStaff(staff.ctx, userId, action === 'sleep', { staffUserId: staff.staffUserId })
  if (!state) return json({ error: 'not_a_member' }, 404)
  return json({ state })
}
