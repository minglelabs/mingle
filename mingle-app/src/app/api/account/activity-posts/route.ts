import { type NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { getAuthOptions } from '@/lib/auth-options'
import { ACTIVITY_KINDS, loadActivityPosts, type ActivityKind } from '@/server/posts/activity-posts'
import { decodeTimeCursor, parseListLimit } from '@/server/feed/post-list-cursor'

export const runtime = 'nodejs'

function json(payload: object, init?: ResponseInit): NextResponse {
  return NextResponse.json(payload, {
    ...init,
    headers: { 'Cache-Control': 'private, no-store', ...init?.headers },
  })
}

/**
 * Posts the viewer liked (`kind=liked`) or commented on (`kind=commented`),
 * newest activity first. Returns FeedPostListResponse. Signed-in only.
 */
export async function GET(request: NextRequest) {
  const session = await getServerSession(getAuthOptions())
  const userId = typeof session?.user?.id === 'string' ? session.user.id.trim() : ''
  if (!userId) return json({ error: 'unauthorized' }, { status: 401 })

  const { searchParams } = request.nextUrl
  const kind = searchParams.get('kind') as ActivityKind
  if (!ACTIVITY_KINDS.includes(kind)) return json({ error: 'invalid_kind' }, { status: 400 })

  const result = await loadActivityPosts({
    userId,
    kind,
    cursor: decodeTimeCursor(searchParams.get('cursor')),
    limit: parseListLimit(searchParams.get('limit')),
    displayLanguage: searchParams.get('displayLanguage') || null,
  })
  return json(result)
}
