import { prisma } from '@/lib/prisma'
import { visibleAuthorWhere } from '@/server/posts/block-visibility'
import { isOwnedPostImageKey } from '@/server/posts/post-image-keys'
import { visibleSinglePostWhere } from '@/server/posts/post-visibility'
import { findHandedOutPhoto } from '@/server/posts/handed-out-photos'

/**
 * Who may load a post's image: anyone the visibility rule allows, plus
 * - the author, for their own archived / trashed post (archive + trash tiles,
 *   the author's full-screen view), and
 * - a viewer who hid the post, while it is otherwise still viewable (the
 *   hidden-posts list thumbnail, same rule as GET /account/hidden-posts).
 * Operator-hidden posts stay hidden in every branch.
 */
function imageReadableWhere(postId: string, viewerId: string | null) {
  if (!viewerId) return visibleSinglePostWhere(postId, null)
  return {
    OR: [
      visibleSinglePostWhere(postId, viewerId),
      { id: postId, authorId: viewerId, moderationHiddenAt: null },
      {
        id: postId,
        visibility: 'public',
        AND: [{ OR: [{ isDeleted: null }, { isDeleted: false }] }],
        moderationHiddenAt: null,
        author: visibleAuthorWhere(viewerId),
        hides: { some: { userId: viewerId } },
      },
    ],
  }
}

/** `?index=N` reads the post's N-th photo (0 = the first, on the post row; 1-9 = `PostImage`). */
function photoIndex(raw: string | null): number | null {
  if (raw === null || raw === '' || raw === '0') return 0
  const index = Number(raw)
  return Number.isInteger(index) && index >= 1 && index <= 9 ? index : null
}

/** The stored object of a post's photo, or null when there is none or this viewer may not see it. `version`: the address's `v`. */
export async function findReadablePostImageKey(
  postId: string,
  viewerId: string | null,
  rawIndex: string | null,
  version: string | null = null,
): Promise<string | null> {
  const index = photoIndex(rawIndex)
  if (index === null) return null
  const justHandedOut = findHandedOutPhoto(viewerId, postId, index, version)
  if (justHandedOut) return justHandedOut
  const post = await prisma.post.findFirst({
    where: imageReadableWhere(postId, viewerId),
    select: { authorId: true, imageObjectKey: true },
  })
  if (!post?.imageObjectKey) return null
  const key = index === 0
    ? post.imageObjectKey
    : (await prisma.postImage.findUnique({ where: { postId_position: { postId, position: index } }, select: { imageObjectKey: true } }))?.imageObjectKey
  // Only ever read a key the post's author was issued, never an arbitrary
  // object (e.g. a private conversation image) in the shared bucket.
  return key && isOwnedPostImageKey(key, post.authorId) ? key : null
}
