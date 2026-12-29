/**
 * Batched loader for the post serializer.
 *
 * Given a page of post rows already fetched by an endpoint (feed ranking,
 * profile grid, search, archive/trash, hidden list), this gathers everything
 * the pure `serializeFeedPosts` converter needs — the viewer's likes and
 * follows over exactly this page, the current-body-version translations for the
 * resolved display language, and the display language itself — in a fixed
 * number of queries regardless of page size (no N+1).
 */

import { prisma } from '@/lib/prisma'
import {
  AUTHOR_LANGUAGE_SELECT,
  resolveDisplayLanguage,
  serializeFeedPosts,
  type SerializerContext,
  type SerializerPostRow,
  type SerializerTranslationRow,
} from '@/server/posts/feed-post-serializer'
import type { FeedPostDto } from '@/lib/feed-post-dto'
import { USER_IDENTITY_SELECT } from '@/server/identity/user-identity-select'
import { rememberHandedOutPhoto } from '@/server/posts/handed-out-photos'
import { isOwnedPostImageKey } from '@/server/posts/post-image-keys'

/**
 * Prisma `select` producing exactly a `SerializerPostRow`. Every list endpoint
 * uses this so the loaded shape and the serializer input never drift.
 */
export const feedPostRowSelect = {
  id: true,
  authorId: true,
  bodyVersion: true,
  sourceText: true,
  sourceLanguage: true,
  sourceLanguagesMixed: true,
  category: true,
  expiresAt: true,
  intro: true,
  backgroundKey: true,
  imageObjectKey: true,
  imageWidth: true,
  imageHeight: true,
  // The key is for rememberPhotos below; the serializer never sends it.
  extraImages: { select: { position: true, imageObjectKey: true, imageWidth: true, imageHeight: true }, orderBy: { position: 'asc' as const } },
  visibility: true,
  deletedAt: true,
  likeCount: true,
  commentCount: true,
  publishedAt: true,
  // Identity + badge flags (official / operator), so every post list labels
  // an operator author the same way.
  author: { select: { ...USER_IDENTITY_SELECT, ...AUTHOR_LANGUAGE_SELECT } },
} as const

export type LoadContextOptions = {
  viewerId: string | null
  rawDisplayLanguage: string | null
  /** Surface `deletedAt` (trash list and the single-post read). */
  includeDeletedAt?: boolean
  /** The reader's own language (readViewerDisplayLanguage) when it is on its way already. */
  viewerLanguage?: Promise<string | null>
}

/** The viewer's saved display language, or their own one (편한 언어) without one (owner, 2026-11-25). */
export async function readViewerDisplayLanguage(viewerId: string | null): Promise<string | null> {
  if (!viewerId) return null
  const viewer = await prisma.user.findUnique({
    where: { id: viewerId },
    select: { defaultDisplayLanguage: true, primaryLanguages: true },
  })
  return viewer?.defaultDisplayLanguage ?? viewer?.primaryLanguages?.[0] ?? null
}

function readContextRows(postIds: string[], authorIds: string[], options: LoadContextOptions) {
  const { viewerId, rawDisplayLanguage } = options
  // Always the reader's own language first: the request only names the app's language.
  const displayLanguage = (options.viewerLanguage ?? readViewerDisplayLanguage(viewerId))
    .then((own) => resolveDisplayLanguage(rawDisplayLanguage, own))
  const signedInWithPosts = Boolean(viewerId) && postIds.length > 0
  return Promise.all([
    displayLanguage,
    signedInWithPosts
      ? prisma.postLike.findMany({
          where: { userId: viewerId!, postId: { in: postIds } },
          select: { postId: true },
        })
      : [],
    signedInWithPosts && authorIds.length > 0
      ? prisma.userFollow.findMany({
          where: { followerId: viewerId!, followingId: { in: authorIds } },
          select: { followingId: true },
        })
      : [],
    // Translations for the resolved language.
    displayLanguage.then((language): Promise<SerializerTranslationRow[]> | SerializerTranslationRow[] => (
      language && postIds.length > 0
        ? prisma.postTranslation.findMany({
            where: { postId: { in: postIds }, language },
            select: { postId: true, bodyVersion: true, language: true, status: true, text: true },
          })
        : []
    )),
    // Every language each post is already translated into (no text: the card
    // fetches a translation only when the reader picks its language).
    postIds.length > 0
      ? prisma.postTranslation.findMany({
          where: { postId: { in: postIds }, status: 'ready', text: { not: null } },
          select: { postId: true, bodyVersion: true, language: true },
          orderBy: { language: 'asc' },
        })
      : [],
  ])
}

export type SerializerReads = {
  postIds: ReadonlySet<string>
  rows: ReturnType<typeof readContextRows>
}

/**
 * Starts reading what the serializer needs besides the posts themselves, all of
 * it at once. It needs only their ids, so a caller that knows them before it
 * has the posts (the feed) need not wait for the posts first.
 */
export function startSerializerReads(
  postIds: readonly string[],
  authorIds: readonly string[],
  options: LoadContextOptions,
): SerializerReads {
  const ids = [...new Set(postIds)]
  const rows = readContextRows(ids, [...new Set(authorIds)], options)
  // Nobody waits for it when the posts themselves cannot be read.
  rows.catch(() => undefined)
  return { postIds: new Set(ids), rows }
}

/**
 * Build a `SerializerContext` for a page of posts with batched queries.
 * `posts` carries the same rows that will be serialized, in any order.
 * `started`: reads already on their way; used when they cover every post.
 */
export async function loadSerializerContext(
  posts: readonly SerializerPostRow[],
  options: LoadContextOptions,
  started?: SerializerReads,
): Promise<SerializerContext> {
  const reads = started && posts.every((p) => started.postIds.has(p.id))
    ? started
    : startSerializerReads(posts.map((p) => p.id), posts.map((p) => p.authorId), options)
  const [displayLanguage, likes, follows, translations, readyTranslations] = await reads.rows

  // Only the current body version counts; earlier versions are stale.
  const currentVersionByPost = new Map(posts.map((p) => [p.id, p.bodyVersion]))
  const translationByPostId = new Map<string, SerializerTranslationRow>()
  for (const row of translations) {
    if (currentVersionByPost.get(row.postId) !== row.bodyVersion) continue
    translationByPostId.set(row.postId, row)
  }
  const translationLanguagesByPostId = new Map<string, string[]>()
  for (const row of readyTranslations) {
    if (currentVersionByPost.get(row.postId) !== row.bodyVersion) continue
    const languages = translationLanguagesByPostId.get(row.postId)
    if (languages) languages.push(row.language)
    else translationLanguagesByPostId.set(row.postId, [row.language])
  }

  return {
    viewerId: options.viewerId,
    displayLanguage,
    likedPostIds: new Set(likes.map((l) => l.postId)),
    followedAuthorIds: new Set(follows.map((f) => f.followingId)),
    translationByPostId,
    translationLanguagesByPostId,
    includeDeletedAt: options.includeDeletedAt ?? false,
  }
}

/** This reader may see these posts: the photos they are about to ask for need no second check. */
function rememberPhotos(posts: readonly SerializerPostRow[], viewerId: string | null): void {
  for (const post of posts) {
    if (!post.imageObjectKey) continue
    const photos = [
      { index: 0, objectKey: post.imageObjectKey },
      ...(post.extraImages ?? []).map((image) => ({ index: image.position, objectKey: image.imageObjectKey })),
    ]
    for (const { index, objectKey } of photos) {
      // The same rule as findReadablePostImageKey: only a key issued to the author.
      if (objectKey && isOwnedPostImageKey(objectKey, post.authorId)) rememberHandedOutPhoto(viewerId, post.id, index, objectKey)
    }
  }
}

/** Convenience: load the context for a page and serialize it in one call. */
export async function serializePostsPage(
  posts: readonly SerializerPostRow[],
  options: LoadContextOptions,
  started?: SerializerReads,
): Promise<FeedPostDto[]> {
  const ctx = await loadSerializerContext(posts, options, started)
  rememberPhotos(posts, options.viewerId)
  return serializeFeedPosts(posts, ctx)
}
