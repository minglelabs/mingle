import { prisma } from '@/lib/prisma'
import { visiblePostWhere } from '@/server/posts/post-visibility'
import { feedPostRowSelect, serializePostsPage } from '@/server/feed/feed-post-loader'
import { encodeTimeCursor, type TimeCursor } from '@/server/feed/post-list-cursor'

/**
 * Other people's posts the viewer liked or commented on (My page menu,
 * owner 2026-12-08). Newest activity first: when the like was given, or the
 * viewer's latest comment on that post. Posts that are no longer viewable
 * (deleted, hidden, blocked, expired) drop out. The cursor is a TimeCursor
 * whose time is the activity time and whose id is the post id.
 */
export type ActivityKind = 'liked' | 'commented'

export const ACTIVITY_KINDS: readonly ActivityKind[] = ['liked', 'commented']

type Candidate = { postId: string; at: Date }

/** Read this many activity rows per visible row wanted (some posts are gone). */
const CANDIDATE_FACTOR = 3

async function likedCandidates(userId: string, cursor: TimeCursor | null, take: number): Promise<Candidate[]> {
  const at = cursor ? new Date(cursor.publishedAt) : null
  const rows = await prisma.postLike.findMany({
    where: {
      userId,
      ...(at ? { OR: [{ createdAt: { lt: at } }, { createdAt: at, postId: { lt: cursor!.id } }] } : {}),
    },
    select: { postId: true, createdAt: true },
    orderBy: [{ createdAt: 'desc' }, { postId: 'desc' }],
    take,
  })
  return rows.map((row) => ({ postId: row.postId, at: row.createdAt }))
}

async function commentedCandidates(userId: string, cursor: TimeCursor | null, take: number): Promise<Candidate[]> {
  const at = cursor ? new Date(cursor.publishedAt) : null
  const afterId = cursor?.id ?? ''
  // One row per post: the viewer's latest live comment there (author_id index).
  const rows = await prisma.$queryRaw<{ post_id: string; at: Date }[]>`
    SELECT post_id, max(created_at) AS at
    FROM app.app_post_comments
    WHERE author_id = ${userId} AND (is_deleted IS NULL OR is_deleted = false)
    GROUP BY post_id
    HAVING ${at}::timestamp IS NULL OR max(created_at) < ${at}::timestamp
      OR (max(created_at) = ${at}::timestamp AND post_id < ${afterId})
    ORDER BY at DESC, post_id DESC
    LIMIT ${take}`
  return rows.map((row) => ({ postId: row.post_id, at: row.at }))
}

export async function loadActivityPosts(input: {
  userId: string
  kind: ActivityKind
  cursor: TimeCursor | null
  limit: number
  displayLanguage: string | null
}): Promise<{ posts: Awaited<ReturnType<typeof serializePostsPage>>; nextCursor: string | null }> {
  const { userId, kind, cursor, limit } = input
  const take = (limit + 1) * CANDIDATE_FACTOR
  const candidates = kind === 'liked'
    ? await likedCandidates(userId, cursor, take)
    : await commentedCandidates(userId, cursor, take)
  if (candidates.length === 0) return { posts: [], nextCursor: null }

  const rows = await prisma.post.findMany({
    where: {
      ...visiblePostWhere(userId),
      id: { in: candidates.map((c) => c.postId) },
      authorId: { not: userId },
    },
    select: { ...feedPostRowSelect, imageWidth: true, imageHeight: true },
  })
  const byId = new Map(rows.map((row) => [row.id, row]))
  const kept = candidates.filter((c) => byId.has(c.postId))
  const page = kept.slice(0, limit)
  // More may follow if a visible row was left over, or the activity read was full.
  const hasMore = kept.length > limit || candidates.length === take
  // Without a page row, continue from the last activity row read.
  const last = page.length > 0 && kept.length > limit ? page[page.length - 1] : candidates[candidates.length - 1]
  const posts = await serializePostsPage(page.map((c) => byId.get(c.postId)!), {
    viewerId: userId,
    rawDisplayLanguage: input.displayLanguage,
  })
  return {
    posts,
    nextCursor: hasMore && last ? encodeTimeCursor({ publishedAt: last.at.toISOString(), id: last.postId }) : null,
  }
}
