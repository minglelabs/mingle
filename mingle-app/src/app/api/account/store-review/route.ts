import { type NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { getAuthOptions } from '@/lib/auth-options'
import { isStoreReviewDue, recordStoreReviewPrompt } from '@/server/store-review'

export const runtime = 'nodejs'

function json(payload: object, init?: ResponseInit): NextResponse {
  return NextResponse.json(payload, { ...init, headers: { 'Cache-Control': 'private, no-store', ...init?.headers } })
}

async function signedInUserId(): Promise<string> {
  const session = await getServerSession(getAuthOptions())
  return typeof session?.user?.id === 'string' ? session.user.id.trim() : ''
}

/** Is it a good moment to ask this account for a store rating? (src/server/store-review.ts) */
export async function GET() {
  const userId = await signedInUserId()
  if (!userId) return json({ error: 'unauthorized' }, { status: 401 })
  return json({ due: await isStoreReviewDue(userId) })
}

/** The app asked the store for its rating sheet: not again for 90 days. */
export async function POST(request: NextRequest) {
  const userId = await signedInUserId()
  if (!userId) return json({ error: 'unauthorized' }, { status: 401 })
  const body = (await request.json().catch(() => ({}))) as { platform?: unknown }
  const platform = body.platform === 'ios' || body.platform === 'android' ? body.platform : null
  await recordStoreReviewPrompt(userId, platform)
  return json({ ok: true })
}
