import { type NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { getAuthOptions } from '@/lib/auth-options'
import { prisma } from '@/lib/prisma'
import { ownPostWhere } from '@/server/posts/post-visibility'
import { findReadablePostImageKey } from '@/server/posts/post-image-access'
import { deletePostImage, getPostImage } from '@/server/posts/post-image-storage'
import { isOwnedPostImageKey, postImageVersion } from '@/server/posts/post-image-keys'
import { getPostImageThumbnail } from '@/server/posts/post-image-thumbnail'
import { POST_IMAGE_THUMBNAIL_PARAM, POST_IMAGE_THUMBNAIL_VALUE } from '@/lib/post-image-thumbnail'
import { contentLengthTooLarge, storeUploadedPostImage } from '@/server/posts/post-image-upload'
import { accountRestrictionGuard } from '@/server/reports/account-restriction'
import { rateLimitGuard } from '@/server/rate-limit/rate-limit'

export const runtime = 'nodejs'

function json(payload: object, init?: ResponseInit): NextResponse {
  return NextResponse.json(payload, {
    ...init,
    headers: { 'Cache-Control': 'private, no-store', ...init?.headers },
  })
}

type RouteContext = { params: Promise<{ postId: string }> }

/**
 * Delete a replaced image only when it is this author's own post-image key and
 * nothing else (another post, a draft) still points at it.
 */
async function deleteReplacedImage(key: string, authorId: string, postId: string) {
  if (!isOwnedPostImageKey(key, authorId)) return
  const [posts, drafts] = await Promise.all([
    prisma.post.count({ where: { imageObjectKey: key, NOT: { id: postId } } }),
    prisma.postDraft.count({ where: { imageObjectKey: key } }),
  ])
  if (posts > 0 || drafts > 0) return
  await deletePostImage(key)
}

export async function POST(request: NextRequest, context: RouteContext) {
  const { postId } = await context.params
  const session = await getServerSession(getAuthOptions())
  const userId = typeof session?.user?.id === 'string' ? session.user.id.trim() : ''
  if (!userId) return json({ error: 'unauthorized' }, { status: 401 })
  const restricted = await accountRestrictionGuard(userId)
  if (restricted) return restricted
  // Same ceiling as POST /posts/images: each upload runs the image pipeline.
  const limited = rateLimitGuard('upload_post_image', userId)
  if (limited) return limited

  if (contentLengthTooLarge(request.headers)) {
    return json({ error: 'image_too_large' }, { status: 413 })
  }

  const post = await prisma.post.findFirst({ where: ownPostWhere(postId, userId) })
  if (!post) return json({ error: 'not_found' }, { status: 404 })

  let form: FormData
  try { form = await request.formData() } catch { return json({ error: 'invalid_form_data' }, { status: 400 }) }

  const stored = await storeUploadedPostImage(form, userId)
  if (!stored.ok) return json({ error: stored.error }, { status: stored.status })
  const { objectKey, width, height } = stored.image

  const previousKey = post.imageObjectKey
  try {
    await prisma.post.update({
      where: { id: postId },
      // The processed size, so the card keeps the ratio before decoding.
      data: { imageObjectKey: objectKey, imageWidth: width, imageHeight: height },
    })
  } catch (err) {
    await deletePostImage(objectKey).catch(() => {})
    console.error('[post-image] persist failed', err instanceof Error ? err.name : 'unknown')
    return json({ error: 'image_save_failed' }, { status: 500 })
  }

  if (previousKey && previousKey !== objectKey) {
    deleteReplacedImage(previousKey, userId, postId).catch(() => {})
  }

  return json({ imageObjectKey: objectKey, width, height }, { status: 201 })
}

export async function GET(request: NextRequest, context: RouteContext) {
  const { postId } = await context.params
  const session = await getServerSession(getAuthOptions())
  const viewerId = typeof session?.user?.id === 'string' ? session.user.id.trim() : ''

  // The feed is readable signed out, so a public post's image is too; the
  // visibility rule (blocks, hides, archive, trash, moderation) still decides.
  const version = request.nextUrl.searchParams.get('v')
  const key = await findReadablePostImageKey(postId, viewerId || null, request.nextUrl.searchParams.get('index'), version)
  if (!key) return json({ error: 'not_found' }, { status: 404 })

  try {
    // Grid tiles ask for a small copy (`?size=thumb`); anything else gets the stored photo.
    const wantsThumbnail = request.nextUrl.searchParams.get(POST_IMAGE_THUMBNAIL_PARAM) === POST_IMAGE_THUMBNAIL_VALUE
    const bytes = wantsThumbnail
      ? await getPostImageThumbnail(key, () => getPostImage(key))
      : await getPostImage(key)
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        'Content-Type': 'image/jpeg',
        // Kept by this viewer's browser (never by a shared cache), so scrolling
        // back and forth does not fetch the photo again. The address of this
        // very version (`v`) never shows another photo: kept for a day. Past
        // that the kept photo still shows at once while it is asked for again.
        'Cache-Control': version === postImageVersion(key)
          ? 'private, max-age=86400, stale-while-revalidate=604800'
          : 'private, max-age=600, stale-while-revalidate=86400',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch {
    return json({ error: 'image_unavailable' }, { status: 503 })
  }
}
