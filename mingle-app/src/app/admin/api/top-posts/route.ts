import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { writeAdminAudit } from '@/server/admin/audit'
import { resolveAppStaff } from '@/server/admin/app-staff'
import { loadStarterFeed, STARTER_SEGMENTS, updateTopPosts, type StarterFeed, type StarterSegment } from '@/server/feed/starter-feed'
import { visiblePostWhere } from '@/server/posts/post-visibility'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** The most posts one change may hold (one long sweep over a grid). */
const MAX_POSTS_PER_CHANGE = 200
const POST_ID_PATTERN = /^[\w-]{1,128}$/

function json(payload: object, status = 200): NextResponse {
  return NextResponse.json(payload, { status, headers: { 'cache-control': 'private, no-store' } })
}

function pools(feed: StarterFeed | null) {
  return { ko: feed?.ko ?? [], foreign: feed?.foreign ?? [] }
}

/** GET: the posts staff chose to be seen first, `{ ko, foreign }`; 403 for everyone but staff. */
export async function GET() {
  if (!(await resolveAppStaff())) return json({ error: 'forbidden' }, 403)
  return json(pools(await loadStarterFeed()))
}

/**
 * POST `{ postIds, segments: ('ko' | 'foreign')[], action: 'add' | 'remove' }`:
 * puts posts into, or takes them out of, the pools shown first. Only posts
 * everyone can see are added; `skipped` counts the others and `minors` the
 * added posts whose author is under 18, so staff know.
 */
export async function POST(request: Request) {
  const staff = await resolveAppStaff()
  if (!staff) return json({ error: 'forbidden' }, 403)

  const body = await request.json().catch(() => null) as { postIds?: unknown; segments?: unknown; action?: unknown } | null
  const rawIds = Array.isArray(body?.postIds) ? body.postIds : []
  const postIds = [...new Set(rawIds.filter((id): id is string => typeof id === 'string' && POST_ID_PATTERN.test(id)))]
  const rawSegments: unknown[] = Array.isArray(body?.segments) ? body.segments : []
  const segments: StarterSegment[] = STARTER_SEGMENTS.filter((segment) => rawSegments.includes(segment))
  const action = body?.action
  if (postIds.length === 0 || postIds.length > MAX_POSTS_PER_CHANGE) return json({ error: 'invalid_post_ids' }, 400)
  if (segments.length === 0) return json({ error: 'invalid_segments' }, 400)
  if (action !== 'add' && action !== 'remove') return json({ error: 'invalid_action' }, 400)

  let ids = postIds
  let minors = 0
  if (action === 'add') {
    const adultBornBy = new Date()
    adultBornBy.setUTCFullYear(adultBornBy.getUTCFullYear() - 18)
    const visible = await prisma.post.findMany({
      where: { ...visiblePostWhere(null), id: { in: postIds } },
      select: { id: true, author: { select: { birthDate: true } } },
    })
    const found = new Map(visible.map((post) => [post.id, post]))
    ids = postIds.filter((id) => found.has(id))
    minors = visible.filter((post) => post.author.birthDate && post.author.birthDate > adultBornBy).length
  }
  const feed = ids.length > 0 ? await updateTopPosts({ postIds: ids, segments, action }) : await loadStarterFeed()
  if (ids.length > 0) {
    await writeAdminAudit(staff.ctx, {
      action: 'feed.top_posts',
      targetType: 'post',
      targetId: ids.length === 1 ? ids[0] : null,
      metadata: { action, segments, postIds: ids, staffUserId: staff.staffUserId },
    })
  }
  return json({ ...pools(feed), skipped: postIds.length - ids.length, minors })
}
