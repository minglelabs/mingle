/**
 * Every page route and list endpoint of the posting feature, in one place.
 *
 * Screens link to each other only through these builders (never a hand-written
 * path string), so a route renamed here is renamed everywhere and two screens
 * built in parallel cannot disagree about where the other one lives.
 */

/** Where a full-screen vertical post list takes its posts from. */
export type FeedSource =
  | { kind: 'home' }
  // Explore's post grid: the home feed's posts, opened in the viewer (a pushed
  // page with a way back) instead of the Feed tab.
  | { kind: 'explore' }
  | { kind: 'author'; authorId: string }
  | { kind: 'search'; query: string }
  // One of the viewer's own lists from the My page menu (liked, archive, ...).
  | { kind: 'mine'; section: MyPostsSection }
  // Only the post it is opened at: what a notification is about.
  | { kind: 'post' }

function withQuery(path: string, params: Record<string, string | null | undefined>): string {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value) query.set(key, value)
  }
  const serialized = query.toString()
  return serialized ? `${path}?${serialized}` : path
}

// ---------------------------------------------------------------------------
// Page routes (pass the result to router.push / <Link href>)
// ---------------------------------------------------------------------------

/** Home feed. With `postId`, that post opens first; with `commentId`, its comment sheet opens on that comment. */
export function feedHref(locale: string, target?: { postId?: string | null; commentId?: string | null }): string {
  return withQuery(`/${locale}/feed`, { postId: target?.postId, commentId: target?.commentId })
}

/**
 * Full-screen viewer over one list (an author's posts, a search's results, one
 * of the viewer's own lists), starting at `startPostId`. Going back returns to
 * the screen it was opened from.
 */
export function postViewerHref(
  locale: string,
  source: Exclude<FeedSource, { kind: 'home' }>,
  startPostId: string,
): string {
  switch (source.kind) {
    case 'author':
      return withQuery(`/${locale}/posts/viewer`, { kind: 'author', authorId: source.authorId, postId: startPostId })
    case 'search':
      return withQuery(`/${locale}/posts/viewer`, { kind: 'search', q: source.query, postId: startPostId })
    case 'explore':
      return withQuery(`/${locale}/posts/viewer`, { kind: 'explore', postId: startPostId })
    case 'mine':
      return withQuery(`/${locale}/posts/viewer`, { kind: 'mine', section: source.section, postId: startPostId })
    case 'post':
      return withQuery(`/${locale}/posts/viewer`, { kind: 'post', postId: startPostId })
  }
}

/**
 * The post a notification is about, in the viewer, so that going back returns
 * to the notifications. With `commentId` its comments open on that comment.
 */
export function notifiedPostHref(locale: string, postId: string, commentId: string | null): string {
  const href = postViewerHref(locale, { kind: 'post' }, postId)
  return commentId ? `${href}&${new URLSearchParams({ commentId })}` : href
}

/** Compose entry: "new post" + the account's drafts. With `draftId`, that draft opens in the editor. */
export function composeHref(locale: string, options?: { draftId?: string | null }): string {
  return withQuery(`/${locale}/compose`, { draftId: options?.draftId })
}

/**
 * A post was tapped on a profile. A post viewer that stayed mounted under the
 * profile closes what it had open (owner, 2026-12-31: the first post's comment
 * sheet lay over the post just opened).
 */
export const PROFILE_POST_OPEN_EVENT = 'mingle:profile-post-open'

/** Query key `userProfileHref` puts the source post id under. */
export const PROFILE_FROM_POST_QUERY_KEY = 'fromPost'

/**
 * Another user's profile. `fromPostId`: that user's post the profile is opened
 * from (feed card, post viewer); the profile records it with the visit, for
 * the staff-only operator post stats.
 */
export function userProfileHref(locale: string, userId: string, options?: { fromPostId?: string | null }): string {
  return withQuery(`/${locale}/users/${encodeURIComponent(userId)}`, { [PROFILE_FROM_POST_QUERY_KEY]: options?.fromPostId })
}

export function editPostHref(locale: string, postId: string): string {
  return `/${locale}/posts/${encodeURIComponent(postId)}/edit`
}

/** liked / commented: other people's posts the viewer liked or commented on. */
const MY_POSTS_SECTIONS = ['archived', 'trash', 'hidden', 'liked', 'commented'] as const
export type MyPostsSection = (typeof MY_POSTS_SECTIONS)[number]

export function isMyPostsSection(value: unknown): value is MyPostsSection {
  return MY_POSTS_SECTIONS.includes(value as MyPostsSection)
}

/** Unified notification center (follows, likes, comments, replies, report results). */
export function notificationsHref(locale: string): string {
  return `/${locale}/notifications`
}

/** Full people list for a search ("See all"). */
export function searchPeopleHref(locale: string, query: string): string {
  return withQuery(`/${locale}/connect/search/people`, { q: query })
}

// ---------------------------------------------------------------------------
// List endpoints (pass the result to buildClientApiPath from @/lib/api-contract)
// Each returns FeedPostListResponse from @/lib/feed-post-dto.
// ---------------------------------------------------------------------------

export function feedSourceEndpoint(
  source: Exclude<FeedSource, { kind: 'post' }>,
  page: { cursor?: string | null; limit?: number | null; displayLanguage?: string | null },
): `/${string}` {
  const shared = {
    cursor: page.cursor,
    limit: page.limit ? String(page.limit) : null,
    displayLanguage: page.displayLanguage,
  }
  switch (source.kind) {
    case 'home':
    case 'explore':
      return withQuery('/feed', shared) as `/${string}`
    case 'author':
      return withQuery(`/users/${encodeURIComponent(source.authorId)}/posts`, shared) as `/${string}`
    case 'search':
      return withQuery('/search/posts', { q: source.query, ...shared }) as `/${string}`
    case 'mine':
      return myPostsEndpoint(source.section, page)
  }
}

/**
 * The author's archive and trash, and the viewer's hidden posts. Returns
 * FeedPostListResponse; in the trash list each post carries `deletedAt`.
 */
export function myPostsEndpoint(
  section: MyPostsSection,
  page: { cursor?: string | null; limit?: number | null; displayLanguage?: string | null },
): `/${string}` {
  const shared = {
    cursor: page.cursor,
    limit: page.limit ? String(page.limit) : null,
    displayLanguage: page.displayLanguage,
  }
  if (section === 'liked' || section === 'commented') {
    return withQuery('/account/activity-posts', { kind: section, ...shared }) as `/${string}`
  }
  return section === 'hidden'
    ? (withQuery('/account/hidden-posts', shared) as `/${string}`)
    : (withQuery('/posts/mine', { section, ...shared }) as `/${string}`)
}

/** One post. Returns FeedPostResponse from @/lib/feed-post-dto. */
export function postEndpoint(postId: string, options?: { displayLanguage?: string | null }): `/${string}` {
  return withQuery(`/posts/${encodeURIComponent(postId)}`, {
    displayLanguage: options?.displayLanguage,
  }) as `/${string}`
}
