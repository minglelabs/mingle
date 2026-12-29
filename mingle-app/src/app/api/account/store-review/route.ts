import { type NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { getAuthOptions } from '@/lib/auth-options'
import { recordStoreReviewPrompt, storeReviewState } from '@/server/store-review'

export const runtime = 'nodejs'

function json(payload: object, init?: ResponseInit): NextResponse {
  return NextResponse.json(payload, { ...init, headers: { 'Cache-Control': 'private, no-store', ...init?.headers } })
}

async function signedInUserId(): Promise<string> {
  const session = await getServerSession(getAuthOptions())
  return typeof session?.user?.id === 'string' ? session.user.id.trim() : ''
}

/** The account just left this room: a good moment to ask for a store rating? (src/server/store-review.ts) */
export async function GET(request: NextRequest) {
  const userId = await signedInUserId()
  if (!userId) return json({ error: 'unauthorized' }, { status: 401 })
  const conversationId = request.nextUrl.searchParams.get('conversationId')?.trim() ?? ''
  // A page from before 2026-12-29 asks at launch, without a room: not the moment any more.
  if (!conversationId) return json({ due: false, asked: false })
  return json(await storeReviewState(userId, conversationId))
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
