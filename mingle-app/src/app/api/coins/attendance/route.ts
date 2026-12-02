import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { getAuthOptions } from '@/lib/auth-options'
import { claimAttendance, readAttendanceStatus } from '@/server/coins/attendance'
import { settleDmOpenCharges } from '@/server/dm-open-charge'

export const runtime = 'nodejs'

async function sessionUserId(): Promise<string> {
  const session = await getServerSession(getAuthOptions()) as { user?: { id?: unknown } } | null
  return typeof session?.user?.id === 'string' ? session.user.id.trim() : ''
}

const NO_STORE = { headers: { 'Cache-Control': 'private, no-store' } }

/** GET: the week's stamp card for my page (see @/server/coins/attendance). Pays nothing. */
export async function GET() {
  const userId = await sessionUserId()
  if (!userId) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  return NextResponse.json({ attendance: await readAttendanceStatus(userId) }, NO_STORE)
}

/**
 * POST `{ stamp: true }`: the member stamps today on the card (a repeat pays
 * nothing). POST without it is what the app sends once a day when it opens:
 * it only gives back the Hash of rooms that went unanswered (see
 * @/server/dm-open-charge) and pays no attendance (owner, 2026-12-02: it is
 * not paid automatically any more).
 */
export async function POST(request: Request) {
  const userId = await sessionUserId()
  if (!userId) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const body = await request.json().catch(() => null) as { stamp?: unknown } | null
  if (body?.stamp === true) {
    return NextResponse.json({ attendance: await claimAttendance(userId) }, NO_STORE)
  }
  const refunded = await settleDmOpenCharges(userId).catch((error) => {
    console.warn('[dm-open-charge] settle_failed', error instanceof Error ? error.name : 'unknown')
    return { refundedCoins: 0, rooms: 0 }
  })
  return NextResponse.json({ refunded }, NO_STORE)
}
