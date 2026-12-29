import { deleteOperatorAccount } from './deleted'
import type { OperatorPostStats } from '@/lib/operator-post-stats'
import { loadOperatorPostStats } from '@/server/operator-post-stats/load'
import { listReferencePhotos, releaseReferenceForImage, releaseReferencePhoto, releaseReferencesOfUser } from '@/server/reference-library/library'
import { avatarReferencesByUser, claimAvatarReference, releaseOtherAvatarReferences, type AvatarLibraryReference } from '@/server/reference-library/avatar-reference'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { zipInterestLanguages, type InterestLanguage } from '@/lib/interest-languages'
import { canonicalizeSttLanguageCode } from '@/lib/stt-languages'
import { writeAdminAudit } from '@/server/admin/audit'
import type { AdminContext } from '@/server/admin/guard'
import { ageOn } from '@/server/operator-auto-reply/generate'
import { canDrawImagesHere, generateOperatorAvatar, planOperatorAvatar, type AvatarReference } from '@/server/operator-avatars/generate'
import { generateReservePosts, isKoreaCountry, pickReserveTopics, reservePosterProfile, rewriteReservePostText } from '@/server/operator-post-reserve/generate'
import { POST_PHOTO_KINDS } from '@/server/operator-post-reserve/post-photo'
import { listPhotoSources, markPhotoSource } from '@/server/operator-post-reserve/photo-sources'
import { getPostImage } from '@/server/posts/post-image-storage'
import { drawReservePostImage, libraryPhotoForPost, referencePostKinds, PHOTO_NO_REFERENCE, type RedrawContext } from '@/server/operator-post-reserve/post-image'
import { MAX_RESERVE_EXTRA_IMAGES, reserveExtraImages, type ReserveExtraImage } from '@/server/operator-post-reserve/extra-images'
import { decodePostPhoto } from '@/server/operator-post-reserve/post-photo'
import { pickScheduledPublishAt } from '@/server/operator-post-reserve/schedule'
import { fitReserveTextToPhoto, loadExistingReserveTexts, loadReservePersona, loadReserveTextProfile, PHOTO_REQUESTED, publishReservePostNow } from '@/server/operator-post-reserve/worker'
import { applyAvatarCandidate, candidateDrawing, discardAvatarCandidate } from '@/server/operators/avatar-candidate'
import { seedreamConfigured, type ImageEngine } from '@/server/seedream/client'
import { showAccountHiddenByTakedown } from '@/server/operators/account-takedown'

/**
 * Staff review of operator profiles and their pre-written posts. A profile
 * waiting for review is an inactive user (hidden from search, profiles and
 * every automation); its posts wait in the `review` state, which the reserve
 * worker never releases. Each item gets one of three answers: 게시 (publish),
 * 삭제 (delete) or 재제작 (redo, optionally with written feedback).
 */

export const REVIEW_ITEMS_PER_PAGE = 20
/** The pool could not draw the photo just now; the draw button stays, to try again. */
const PHOTO_DRAW_FAILED = 'photo_draw_failed'
/** The pool is drawing the photo in the background (the row is `regenerating`). */
const PHOTO_DRAWING = 'photo_drawing'
/** 재제작 is rewriting the text (the row is `regenerating`); the photo is drawn after. */
const TEXT_REWRITING = 'text_rewriting'

/**
 * The 재제작 / drawing jobs this process is running right now. A row marked
 * `regenerating` / `drawing` with no job here was cut off (a restart, a crash)
 * and nothing will ever finish it, so it is put back instead of answering
 * "busy": busy means a job is really running.
 */
// On globalThis: every route and page module of this process sees the same jobs,
// so a page or poll served by another bundle never mistakes a running job for a cut-off one.
const runningHere: Set<string> = ((globalThis as { __operatorReviewJobs?: Set<string> }).__operatorReviewJobs ??= new Set<string>())
const postJob = (reserveId: string) => `post:${reserveId}`
const profileJob = (userId: string) => `profile:${userId}`

/** Puts a post whose job is not running here back in review; true when it was cut off. */
async function releaseIfCutOff(reserveId: string): Promise<boolean> {
  if (runningHere.has(postJob(reserveId))) return false
  const drawing = await prisma.operatorPostReserve.updateMany({
    where: { id: reserveId, state: 'regenerating', error: PHOTO_DRAWING },
    data: { state: 'review', error: PHOTO_DRAW_FAILED },
  })
  const rewriting = await prisma.operatorPostReserve.updateMany({
    where: { id: reserveId, state: 'regenerating' },
    data: { state: 'review', error: null },
  })
  return drawing.count + rewriting.count > 0
}

/** Same for an account whose new photo is drawn by the pool: back to pending when no job runs here. */
async function releaseProfileIfCutOff(userId: string): Promise<boolean> {
  if (!canDrawImagesHere() || runningHere.has(profileJob(userId))) return false
  const released = await prisma.operatorAccount.updateMany({ where: { userId, reviewState: 'drawing' }, data: { reviewState: 'pending' } })
  return released.count > 0
}

/**
 * Draws a post's photo through the pool after the request has answered, and
 * puts the row back in review with the photo, or marked failed so the draw
 * button stays. Never throws.
 */
async function drawPostPhotoInBackground(reserveId: string, operatorUserId: string, description: string, onDrawn: () => Promise<unknown>, onFailed: () => Promise<unknown>, staffReference?: AvatarReference, context?: RedrawContext, drawOptions?: { fromLibrary?: boolean; current?: AvatarReference; feedback?: string | null; engine?: ImageEngine }): Promise<void> {
  try {
    let noReference = false
    const image = await drawReservePostImage(operatorUserId, description, staffReference, context, { ...drawOptions, onNoReference: () => { noReference = true } })
    // Drawn from a reference photo: the text is rewritten to go with it, before the card shows it.
    if (image?.photoDescription) await fitReserveTextToPhoto(reserveId, image.photoDescription)
    // The photo this one replaces stays within reach (이전 사진으로).
    const before = image
      ? await prisma.operatorPostReserve.findUnique({ where: { id: reserveId }, select: { imageObjectKey: true, imageWidth: true, imageHeight: true, previousImages: true } })
      : null
    // Drawn from the photo it replaces: that one shows as the middle reference, next to the library's original.
    if (image && drawOptions?.current && before?.imageObjectKey) {
      const from = before.imageObjectKey
      const { reference } = await reviewPostOrigin(from)
      await markPhotoSource({ key: image.objectKey, from, referenceId: reference?.id ?? null }).catch(() => {})
    }
    const replaced = before?.imageObjectKey ? [{ objectKey: before.imageObjectKey, width: before.imageWidth, height: before.imageHeight }] : []
    await prisma.operatorPostReserve.updateMany({
      where: { id: reserveId, state: 'regenerating' },
      data: image
        ? {
          state: 'review', imageObjectKey: image.objectKey, imageWidth: image.width, imageHeight: image.height, error: null,
          ...(replaced.length ? { previousImages: reserveExtraImages([...replaced, ...reserveExtraImages(before?.previousImages)]) } : {}),
        }
        : { state: 'review', error: noReference ? PHOTO_NO_REFERENCE : PHOTO_DRAW_FAILED },
    })
    await (image ? onDrawn() : onFailed())
  } catch (error) {
    console.warn('[operator-review] background_draw_failed', { reserveId, error: error instanceof Error ? error.name : 'unknown' })
    await prisma.operatorPostReserve.updateMany({ where: { id: reserveId, state: 'regenerating' }, data: { state: 'review', error: PHOTO_DRAW_FAILED } }).catch(() => {})
  } finally {
    runningHere.delete(postJob(reserveId))
  }
}

/**
 * At server start: a background drawing lives only in the process that
 * started it, so after a deploy or restart nothing will finish the rows it
 * left `regenerating`. Put them back in review as failed, so the card stops
 * waiting and the draw button returns. Never throws.
 */
export async function releaseOrphanedDrawings(): Promise<number> {
  try {
    const drawings = await prisma.operatorPostReserve.updateMany({
      where: { state: 'regenerating', error: PHOTO_DRAWING },
      data: { state: 'review', error: PHOTO_DRAW_FAILED },
    })
    // A rewrite cut off mid-way keeps its old text; it only goes back to review.
    const rewrites = await prisma.operatorPostReserve.updateMany({ where: { state: 'regenerating' }, data: { state: 'review', error: null } })
    // 게시 runs in the background too (publishReservePostNow); one cut off by a
    // restart goes back to review. Queued posts always carry a releaseAt, so
    // only posts taken from review match. A post that did go out is matched by
    // its clientPostId on the next 게시 and settles as published.
    const publishes = await prisma.operatorPostReserve.updateMany({
      where: { state: 'publishing', releaseAt: null },
      data: { state: 'review', error: 'publish_interrupted' },
    })
    const released = { count: drawings.count + rewrites.count + publishes.count }
    if (released.count) console.warn('[operator-review] released_orphaned_drawings', { count: released.count })
    return released.count
  } catch (error) {
    console.warn('[operator-review] release_orphaned_failed', { error: error instanceof Error ? error.name : 'unknown' })
    return 0
  }
}

/** One post of the review queue as its card shows it, for the card to poll while its photo is drawn. */
export async function getReviewPost(reserveId: string): Promise<ReviewPost | null> {
  let row = await prisma.operatorPostReserve.findUnique({ where: { id: reserveId }, select: POST_SELECT })
  if (row?.state === 'regenerating' && (await releaseIfCutOff(reserveId))) {
    row = await prisma.operatorPostReserve.findUnique({ where: { id: reserveId }, select: POST_SELECT })
  }
  return row ? toReviewPost(row) : null
}

/** Where a post photo came from, for its card to show after a redraw. */
export async function reviewPostOrigin(imageObjectKey: string | null | undefined): Promise<PostPhotoOrigin> {
  return (imageObjectKey ? (await postPhotoOrigins()).get(imageObjectKey) : null) ?? { reference: null, middlePhoto: null }
}

/** A profile's review state and photo, for its card to poll while a new photo is drawn. */
export async function getReviewProfileState(userId: string): Promise<{ profileState: string; image: string | null; reference: ReviewReference | null } | null> {
  const state = await readReviewProfileState(userId)
  if (!state) return null
  const reference = (await avatarReferencesByUser([userId])).get(userId)
  return { ...state, reference: reference ? { id: reference.id, objectKey: reference.objectKey } : null }
}

async function readReviewProfileState(userId: string): Promise<{ profileState: string; image: string | null } | null> {
  const account = await prisma.operatorAccount.findUnique({ where: { userId }, select: { reviewState: true, pendingImage: true, pendingDrawingAt: true, user: { select: { image: true } } } })
  if (!account) return null
  // A live account's new photo: the card shows the photo waiting for review.
  if (account.reviewState === 'approved') {
    if (account.pendingDrawingAt && !candidateDrawing(account.pendingDrawingAt)) {
      await prisma.operatorAccount.updateMany({ where: { userId, pendingDrawingAt: account.pendingDrawingAt }, data: { pendingDrawingAt: null } })
    }
    return { profileState: candidateDrawing(account.pendingDrawingAt) ? 'drawing' : 'pending', image: account.pendingImage }
  }
  const cutOff = account.reviewState === 'drawing' && (await releaseProfileIfCutOff(userId))
  return { profileState: cutOff ? 'pending' : account.reviewState, image: account.user.image }
}
const MAX_FEEDBACK_LENGTH = 1000

/** `draw`: have the post's photo drawn by hand (in ChatGPT) without changing the text. */
/** `redraw_photo`: draw the photo again (text untouched), with the text, persona and the photo it replaces. */
/** `redraw_reference`: the same, drawn from an unused reference-library photo that fits the post. */
/** `redraw_current`: drawn from the photo the post has now, changed as the feedback says. */
/** `restore_photo`: back to the photo a redraw replaced; pressed again, the one before that, and round to the newest. */
export type ReviewAction = 'publish' | 'delete' | 'regenerate' | 'draw' | 'redraw_photo' | 'redraw_reference' | 'redraw_current' | 'restore_photo'

export function parseReviewAction(value: unknown): ReviewAction | null {
  return value === 'publish' || value === 'delete' || value === 'regenerate' || value === 'draw' || value === 'redraw_photo' || value === 'redraw_reference' || value === 'redraw_current' || value === 'restore_photo' ? value : null
}

export function normalizeReviewFeedback(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? Array.from(trimmed).slice(0, MAX_FEEDBACK_LENGTH).join('') : null
}

export type ReviewPost = {
  id: string
  text: string
  language: string | null
  topic: string | null
  state: string
  photoKind: string | null
  photoDescription: string | null
  imageObjectKey: string | null
  imageWidth: number | null
  imageHeight: number | null
  /** The 2nd to 10th photo, after `imageObjectKey`. */
  extraImages: ReserveExtraImage[]
  /** How many earlier photos 이전 사진으로 can go back to. */
  previousPhotos: number
  reviewFeedback: string | null
  error: string | null
  /** The photo is queued to be drawn by hand. */
  photoRequested: boolean
  /** The pool is drawing the photo right now (the card polls). */
  photoDrawing: boolean
  /** Scheduled by staff: the post goes out by itself at this time. */
  scheduledAt: string | null
  /** 재제작 is rewriting the text right now (the card polls; the photo follows). */
  rewriting: boolean
  /** The pool's last try at the photo failed; drawing it again is allowed. */
  photoDrawFailed: boolean
  /** The automatic photo waits for a fitting reference-library photo (none was left to draw it from). */
  photoNoReference: boolean
  /** The time staff set for the post to be dated at when published (ISO); null: a random time between writing and 게시. */
  publishAt: string | null
}

export type ReviewProfile = {
  userId: string
  name: string | null
  handle: string
  image: string | null
  bio: string | null
  age: number | null
  city: string | null
  country: string | null
  primaryLanguages: string[]
  interestLanguages: InterestLanguage[]
  personaGender: string | null
  profileState: string
  profileFeedback: string | null
  /** A live account's new profile photo waiting for review (`image` = the current one); null for a new account. */
  candidate: { image: string | null; drawing: boolean } | null
  /** The reference-library photo the profile photo (or the new one under review) was drawn from. */
  reference: ReviewReference | null
}

export type ReviewAuthor = {
  userId: string; name: string | null; handle: string; image: string | null; primaryLanguages: string[]
  interestLanguages: InterestLanguage[]; profileState: string
}

/** One card of the review timeline: a new account (at sign-up) or a post (at creation). `pinned`: staff moved it up. */
export type ReviewItem =
  | { kind: 'profile'; key: string; at: string; pinned: boolean; profile: ReviewProfile }
  | { kind: 'post'; key: string; at: string; pinned: boolean; fromReference: boolean; reference: ReviewReference | null; middlePhoto: string | null; pastStats: OperatorPostStats | null; post: ReviewPost; author: ReviewAuthor }

/** The reference-library photo a post photo was drawn from, for staff to compare. */
export type ReviewReference = { id: string; objectKey: string }

/**
 * Where a post photo came from: the library photo (the original reference) and,
 * when it was drawn again from an earlier photo of the post, that one's object
 * key (the middle reference).
 */
export type PostPhotoOrigin = { reference: ReviewReference | null; middlePhoto: string | null }

/** Where each reference-drawn post photo came from, by its object key (published posts keep theirs). */
export async function postPhotoOrigins(): Promise<Map<string, PostPhotoOrigin>> {
  const origins = new Map<string, PostPhotoOrigin>()
  const [photos, sources] = await Promise.all([listReferencePhotos().catch(() => []), listPhotoSources().catch(() => [])])
  const byId = new Map(photos.map((photo) => [photo.id, { id: photo.id, objectKey: photo.objectKey }]))
  for (const photo of photos) {
    if (photo.usedBy?.kind === 'post' && photo.usedBy.imageKey) origins.set(photo.usedBy.imageKey, { reference: byId.get(photo.id)!, middlePhoto: null })
  }
  for (const source of sources) {
    origins.set(source.key, { reference: (source.referenceId ? byId.get(source.referenceId) : null) ?? null, middlePhoto: source.from })
  }
  return origins
}

export type ReviewQueue = {
  items: ReviewItem[]
  totalProfiles: number
  totalPosts: number
  /** Cursor for the next page (the last item's key), or null at the end. */
  nextCursor: string | null
}

const POST_SELECT = {
  id: true, text: true, language: true, topic: true, state: true, imagePrompt: true,
  imageObjectKey: true, imageWidth: true, imageHeight: true, extraImages: true, previousImages: true, reviewFeedback: true, error: true, releaseAt: true,
} as const

function toReviewPost(row: {
  id: string; text: string; language: string | null; topic: string | null; state: string; imagePrompt: string | null
  imageObjectKey: string | null; imageWidth: number | null; imageHeight: number | null; extraImages: unknown; previousImages?: unknown
  reviewFeedback: string | null; error: string | null; releaseAt?: Date | null
}): ReviewPost {
  const photo = row.imagePrompt ? decodePostPhoto(row.imagePrompt) : null
  return {
    id: row.id,
    text: row.text,
    language: row.language,
    topic: row.topic,
    state: row.state,
    photoKind: photo?.kind ?? null,
    photoDescription: photo?.description ?? null,
    imageObjectKey: row.imageObjectKey,
    imageWidth: row.imageWidth,
    imageHeight: row.imageHeight,
    extraImages: row.imageObjectKey ? reserveExtraImages(row.extraImages) : [],
    previousPhotos: reserveExtraImages(row.previousImages).length,
    reviewFeedback: row.reviewFeedback,
    error: row.error,
    photoRequested: !row.imageObjectKey && row.error === PHOTO_REQUESTED,
    photoDrawing: row.state === 'regenerating' && row.error === PHOTO_DRAWING,
    rewriting: row.state === 'regenerating' && row.error !== PHOTO_DRAWING,
    photoDrawFailed: !row.imageObjectKey && row.error === PHOTO_DRAW_FAILED,
    photoNoReference: !row.imageObjectKey && row.error === PHOTO_NO_REFERENCE,
    // In review, release_at only holds the (past) time staff set; once scheduled, it is when the post goes out.
    publishAt: row.state !== 'scheduled' && row.releaseAt ? row.releaseAt.toISOString() : null,
    scheduledAt: row.state === 'scheduled' && row.releaseAt ? row.releaseAt.toISOString() : null,
  }
}

/** For tests: how a row shows on its card. */
export const toReviewPostForTest = toReviewPost

const REVIEW_POST_STATES = ['review', 'regenerating']

/**
 * `rank`: the place staff gave the item (lower first); unranked items, the
 * default order, follow every ranked one.
 * `late`: a post without a photo, shown after every account and photo post.
 * `round`: 0 for an account, else the post's place among its author's posts
 * of the same group, so the queue deals one post per account in turn.
 * `authorAt`: the author's sign-up time, the order within a round.
 */
type TimelineRow = { rank: number; ref: number; late: boolean; round: number; authorAt: Date; kindOrder: number; kind: 'profile' | 'post'; id: string; at: Date; userId: string; updatedAt: Date }

/** Rank of an item staff did not move: after every ranked one. */
const UNRANKED = 2147483647

// A post's round counts every reserve row of its author (any state), so it
// does not shift when staff answer other posts and paging stays stable.
/** Post photos drawn from the reference library (library.ts, markReferenceImage). */
const REFERENCE_IMAGE_KEYS_SQL = `SELECT e->'usedBy'->>'imageKey' FROM app.app_admin_settings s, jsonb_array_elements(s.value->'items') e WHERE s.key = 'reference_library' AND e->'usedBy'->>'imageKey' IS NOT NULL`

const TIMELINE_SQL = `
  SELECT rank, ref, late, round, "authorAt", "kindOrder", kind, id, at, "userId", "updatedAt" FROM (
    SELECT COALESCE(o.review_rank, ${UNRANKED})::bigint AS rank, 1 AS ref, false AS late, 1::bigint AS round, u.created_at AS "authorAt", 0 AS "kindOrder", 'profile' AS kind, u.id, u.created_at AS at, u.id AS "userId",
      date_trunc('milliseconds', o.updated_at) AS "updatedAt"
    FROM app.app_users u JOIN app.app_operator_accounts o ON o.user_id = u.id
    WHERE u.is_operator AND NOT u.is_deleted AND (o.review_state <> 'approved' OR o.pending_image IS NOT NULL OR o.pending_drawing_at IS NOT NULL)
    UNION ALL
    SELECT rank, ref, late, round, "authorAt", 1 AS "kindOrder", 'post' AS kind, id, at, "userId", "updatedAt" FROM (
      SELECT COALESCE(r.review_rank, ${UNRANKED})::bigint AS rank,
        CASE WHEN r.image_object_key IN (${REFERENCE_IMAGE_KEYS_SQL}) THEN 0 ELSE 1 END AS ref,
        r.image_object_key IS NULL AS late,
        ROW_NUMBER() OVER (PARTITION BY r.operator_user_id, r.image_object_key IS NULL ORDER BY r.created_at, r.id) AS round,
        u.created_at AS "authorAt", r.id, r.created_at AS at, r.state, u.is_deleted, r.operator_user_id AS "userId",
        date_trunc('milliseconds', r.updated_at) AS "updatedAt"
      FROM app.app_operator_post_reserve r JOIN app.app_users u ON u.id = r.operator_user_id
    ) p
    WHERE state IN ('review', 'regenerating', 'scheduled') AND NOT is_deleted
  ) t`

/** Cursor = `<rank>|<updated iso time>|<id>|<late 0/1>` of the last item shown (an older 3-part cursor reads as not late). */
export function encodeReviewCursor(row: Pick<TimelineRow, 'rank' | 'updatedAt' | 'id' | 'late'>): string {
  return `${row.rank}|${row.updatedAt.toISOString()}|${row.id}|${row.late ? 1 : 0}`
}

export function decodeReviewCursor(value: string | undefined): Pick<TimelineRow, 'rank' | 'updatedAt' | 'id' | 'late'> | null {
  const [rank, iso, id, late, extra] = (value ?? '').split('|')
  const updatedAt = new Date(iso ?? '')
  const rankNumber = Number(rank)
  if (!id || extra !== undefined || (late !== undefined && late !== '0' && late !== '1')) return null
  if (!Number.isInteger(rankNumber) || Number.isNaN(updatedAt.getTime())) return null
  return { rank: rankNumber, updatedAt, id, late: late === '1' }
}

/**
 * Every account and post waiting for review. Items staff moved up come first,
 * in their order; then the most recently updated on top (a new profile photo
 * or a redrawn post photo lands first). Paged by cursor.
 */
export async function listReviewQueue(options: { cursor?: string; now?: Date; userId?: string; kind?: ReviewItem['kind'] } = {}): Promise<ReviewQueue> {
  const now = options.now ?? new Date()
  const after = decodeReviewCursor(options.cursor)
  // Always the most recently updated on top (staff, 2026-12-03: a new profile photo waiting
  // for review was buried under the old pinned/round-robin order, where nearly every item had a rank).
  // 맨 앞으로 still works: moving an item writes its row, so it becomes the newest.
  // Posts whose photo is already drawn come before posts still waiting for one
  // (staff, 2026-12-08); newest first within each.
  const order = `ORDER BY late, "updatedAt" DESC, id`
  // `userId`: one account's own items only (its profile page).
  const conditions: string[] = []
  const params: unknown[] = []
  if (after) {
    conditions.push(`(late > $3::boolean OR (late = $3::boolean AND ("updatedAt" < $1::timestamp OR ("updatedAt" = $1::timestamp AND id > $2::text))))`)
    params.push(after.updatedAt, after.id, after.late)
  }
  if (options.userId) {
    params.push(options.userId)
    conditions.push(`"userId" = $${params.length}::text`)
  }
  // `kind`: only accounts or only posts (the review page's two tabs).
  if (options.kind) {
    params.push(options.kind)
    conditions.push(`kind = $${params.length}::text`)
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
  const rows = (await prisma.$queryRawUnsafe<TimelineRow[]>(`${TIMELINE_SQL} ${where} ${order} LIMIT ${REVIEW_ITEMS_PER_PAGE + 1}`, ...params))
    .map((row) => ({ ...row, rank: Number(row.rank), ref: Number(row.ref), round: Number(row.round), kindOrder: Number(row.kindOrder) }))
  const page = rows.slice(0, REVIEW_ITEMS_PER_PAGE)

  const profileIds = page.filter((row) => row.kind === 'profile').map((row) => row.id)
  const postIds = page.filter((row) => row.kind === 'post').map((row) => row.id)
  const [totalProfiles, totalPosts, users, posts] = await Promise.all([
    prisma.operatorAccount.count({ where: { OR: [{ reviewState: { not: 'approved' } }, { pendingImage: { not: null } }, { pendingDrawingAt: { not: null } }], user: { isOperator: true, isDeleted: false } } }),
    prisma.operatorPostReserve.count({ where: { state: { in: [...REVIEW_POST_STATES, 'scheduled'] }, operatorUser: { isDeleted: false } } }),
    prisma.user.findMany({
      where: { id: { in: profileIds } },
      select: {
        id: true, name: true, handle: true, image: true, bio: true, birthDate: true,
        locationCity: true, locationCountry: true, primaryLanguages: true, interestLanguages: true, interestLanguageLevels: true,
        operatorAccount: { select: { personaGender: true, reviewState: true, reviewFeedback: true, pendingImage: true, pendingDrawingAt: true } },
      },
    }),
    prisma.operatorPostReserve.findMany({
      where: { id: { in: postIds } },
      select: {
        ...POST_SELECT,
        postId: true,
        operatorUser: { select: { id: true, name: true, handle: true, image: true, primaryLanguages: true, interestLanguages: true, interestLanguageLevels: true, operatorAccount: { select: { reviewState: true } } } },
      },
    }),
  ])
  const usersById = new Map(users.map((user) => [user.id, user]))
  const postsById = new Map(posts.map((post) => [post.id, post]))
  // A post taken down back into review keeps what it did while it was up (조회, 좋아요 …).
  const publishedIds = posts.flatMap((post) => (post.postId ? [post.postId] : []))
  const pastStats = publishedIds.length
    ? await loadOperatorPostStats({ postIds: publishedIds }).catch(() => new Map<string, OperatorPostStats>())
    : new Map<string, OperatorPostStats>()
  // Where each post photo on this page came from.
  const originByImage = page.some((row) => row.kind === 'post' && !row.late)
    ? await postPhotoOrigins()
    : new Map<string, PostPhotoOrigin>()

  // The library photo behind each profile photo on this page.
  const avatarReferences = profileIds.length ? await avatarReferencesByUser(profileIds) : new Map<string, ReviewReference>()

  const items: ReviewItem[] = []
  for (const row of page) {
    const key = encodeReviewCursor(row)
    const at = row.at.toISOString()
    if (row.kind === 'profile') {
      const user = usersById.get(row.id)
      if (!user) continue
      items.push({
        kind: 'profile', key, at, pinned: row.rank !== UNRANKED,
        profile: {
          userId: user.id,
          name: user.name,
          handle: user.handle,
          image: user.image,
          bio: user.bio,
          age: ageOn(user.birthDate, now),
          city: user.locationCity,
          country: user.locationCountry,
          primaryLanguages: user.primaryLanguages,
          interestLanguages: zipInterestLanguages(user.interestLanguages, user.interestLanguageLevels),
          personaGender: user.operatorAccount?.personaGender ?? null,
          profileState: user.operatorAccount?.reviewState ?? 'approved',
          profileFeedback: user.operatorAccount?.reviewFeedback ?? null,
          candidate: user.operatorAccount?.reviewState === 'approved'
            ? { image: user.operatorAccount.pendingImage, drawing: candidateDrawing(user.operatorAccount.pendingDrawingAt, now) }
            : null,
          reference: (() => {
            const found = avatarReferences.get(user.id)
            return found ? { id: found.id, objectKey: found.objectKey } : null
          })(),
        },
      })
    } else {
      const post = postsById.get(row.id)
      if (!post) continue
      const author = post.operatorUser
      const origin = post.imageObjectKey ? originByImage.get(post.imageObjectKey) : undefined
      items.push({
        kind: 'post', key, at, pinned: row.rank !== UNRANKED, fromReference: row.ref === 0,
        reference: origin?.reference ?? null,
        middlePhoto: origin?.middlePhoto ?? null,
        pastStats: post.postId ? pastStats.get(post.postId) ?? null : null,
        post: toReviewPost(post),
        author: {
          userId: author.id, name: author.name, handle: author.handle, image: author.image, primaryLanguages: author.primaryLanguages,
          interestLanguages: zipInterestLanguages(author.interestLanguages, author.interestLanguageLevels)
            .filter((entry) => !author.primaryLanguages.includes(entry.code)),
          profileState: author.operatorAccount?.reviewState ?? 'approved',
        },
      })
    }
  }

  return {
    items,
    totalProfiles,
    totalPosts,
    nextCursor: rows.length > REVIEW_ITEMS_PER_PAGE && page.length ? encodeReviewCursor(page[page.length - 1]) : null,
  }
}

/**
 * A live account's profile photo: 재제작 draws a new one for review (also how
 * the account page sends one), 게시 takes it, 삭제 passes on it. The account
 * and its current photo are never touched until staff take the new one.
 */
/** A 레퍼런스로 재제작 of a profile photo: the library photo it is drawn from, or what to upload when none fits. */
async function claimProfileReference(userId: string, fromLibrary: boolean): Promise<
  | { ok: true; library: { id: string; libraryReference: AvatarLibraryReference } | null }
  | { ok: false; error: 'no_reference'; detail: string }
> {
  if (!fromLibrary) return { ok: true, library: null }
  const claimed = await claimAvatarReference(userId)
  return claimed.ok ? { ok: true, library: claimed } : { ok: false, error: 'no_reference', detail: claimed.need }
}

async function reviewAvatarCandidate(
  ctx: AdminContext | null,
  userId: string,
  action: ReviewAction,
  feedback: string | null,
  reference?: AvatarReference,
  engine: ImageEngine = 'pool',
): Promise<ProfileReviewResult> {
  const account = await prisma.operatorAccount.findUnique({ where: { userId }, select: { pendingImage: true, pendingDrawingAt: true } })
  const drawing = candidateDrawing(account?.pendingDrawingAt)
  if (action === 'publish') {
    if (drawing) return { ok: false, error: 'busy' }
    const taken = await applyAvatarCandidate(ctx, userId)
    return taken.ok ? { ok: true, state: 'approved', image: taken.image } : { ok: false, error: 'already_approved' }
  }
  if (action === 'delete') {
    const discarded = await discardAvatarCandidate(ctx, userId)
    return discarded.ok ? { ok: true, state: 'deleted' } : { ok: false, error: 'already_approved' }
  }
  if (action !== 'regenerate' && action !== 'redraw_reference') return { ok: false, error: 'already_approved' }
  if (drawing) return { ok: false, error: 'busy' }
  if (engine === 'seedream' ? !seedreamConfigured() : !canDrawImagesHere()) return { ok: false, error: engine === 'seedream' ? 'seedream_unconfigured' : 'regenerate_failed' }
  const claimed = await claimProfileReference(userId, action === 'redraw_reference')
  if (!claimed.ok) return claimed
  const library = claimed.library
  await prisma.operatorAccount.update({ where: { userId }, data: { pendingDrawingAt: new Date(), reviewFeedback: feedback } })
  runningHere.add(profileJob(userId))
  void (async () => {
    let drawnOk = false
    try {
      const drawn = await generateOperatorAvatar(ctx, userId, { feedback, reference, candidate: true, engine, ...(library ? { libraryReference: library.libraryReference } : {}) })
      drawnOk = drawn.ok
      await writeAdminAudit(ctx, { action: 'operator.review', operatorUserId: userId, targetType: 'user', targetId: userId, metadata: { decision: 'candidate_regenerate', feedback, drawn: drawn.ok, fromLibrary: Boolean(library) } })
    } catch (error) {
      console.warn('[operator-review] background_candidate_failed', { userId, error: error instanceof Error ? error.name : 'unknown' })
    } finally {
      if (library && !drawnOk) await releaseReferencePhoto(library.id).catch(() => {})
      await prisma.operatorAccount.updateMany({ where: { userId }, data: { pendingDrawingAt: null } }).catch(() => {})
      runningHere.delete(profileJob(userId))
    }
  })()
  return { ok: true, state: 'drawing' }
}

export type ProfileReviewResult =
  | { ok: true; state: 'approved' | 'deleted' | 'pending' | 'drawing'; image?: string | null }
  | { ok: false; error: 'not_found' | 'already_approved' | 'busy' | 'regenerate_failed' | 'no_reference' | 'seedream_unconfigured'; detail?: string }

/** 게시 / 삭제 / 재제작 for a profile waiting for review. */
export async function reviewOperatorProfile(
  ctx: AdminContext | null,
  userId: string,
  action: ReviewAction,
  feedback: string | null,
  /** `engine`: 'seedream' draws the new photo with Seedream 5.5 (staff's pick on the card). */
  options: { reference?: AvatarReference; engine?: ImageEngine } = {},
): Promise<ProfileReviewResult> {
  const account = await prisma.operatorAccount.findUnique({
    where: { userId },
    select: { reviewState: true, user: { select: { isOperator: true, isDeleted: true } } },
  })
  if (!account || !account.user.isOperator || account.user.isDeleted) return { ok: false, error: 'not_found' }
  // 사진 재제작 on the photo is the card's 재제작: a profile's redo only redraws the photo.
  if (action === 'redraw_photo' || action === 'draw') action = 'regenerate'
  const engine = options.engine ?? 'pool'
  if (engine === 'seedream' && (action === 'regenerate' || action === 'redraw_reference') && !seedreamConfigured()) return { ok: false, error: 'seedream_unconfigured' }
  if (account.reviewState === 'approved') return reviewAvatarCandidate(ctx, userId, action, feedback, options.reference, engine)

  if (action === 'publish') {
    await prisma.$transaction([
      prisma.operatorAccount.update({ where: { userId }, data: { reviewState: 'approved', ...(feedback ? { reviewFeedback: feedback } : {}) } }),
      prisma.user.update({ where: { id: userId }, data: { isActive: true } }),
    ])
    // An account sent back with 내리고 검토로 shows in the app again.
    await showAccountHiddenByTakedown(userId)
    await writeAdminAudit(ctx, { action: 'operator.review', operatorUserId: userId, targetType: 'user', targetId: userId, metadata: { decision: 'publish', feedback } })
    return { ok: true, state: 'approved' }
  }

  if (action === 'delete') {
    // Kept as deleted, never erased (owner, 2026-12-24): the review page's 삭제됨 tab lists it and can put it back.
    await deleteOperatorAccount(ctx, userId, feedback)
    // Its profile photo (and any post photo) from the library is free again.
    await releaseReferencesOfUser(userId).catch(() => {})
    return { ok: true, state: 'deleted' }
  }

  if (account.reviewState === 'drawing' && !(await releaseProfileIfCutOff(userId))) return { ok: false, error: 'busy' }
  // 재제작 where this server can draw (the ChatGPT pool): the new photo is
  // drawn in the background (longer than the hosting proxy keeps a request
  // open) while the account shows as drawing; the card polls. Once drawn the
  // account is back in review; a failed drawing falls back to drawing by hand.
  const fromLibrary = action === 'redraw_reference'
  // Seedream draws from any server; the pool only where it is reachable.
  const drawsHere = engine === 'seedream' || canDrawImagesHere()
  if (fromLibrary && !drawsHere) return { ok: false, error: 'regenerate_failed' }
  if (drawsHere) {
    const claimed = await claimProfileReference(userId, fromLibrary)
    if (!claimed.ok) return claimed
    const library = claimed.library
    runningHere.add(profileJob(userId))
    try {
      await prisma.operatorAccount.update({ where: { userId }, data: { reviewState: 'drawing', reviewFeedback: feedback } })
    } catch (error) {
      runningHere.delete(profileJob(userId))
      if (library) await releaseReferencePhoto(library.id).catch(() => {})
      throw error
    }
    void (async () => {
      try {
        const drawn = await generateOperatorAvatar(ctx, userId, { feedback, reference: options.reference, engine, ...(library ? { libraryReference: library.libraryReference } : {}) })
        // The library photo it was drawn from is now this account's; one that was not drawn goes back.
        if (library) await (drawn.ok ? releaseOtherAvatarReferences(userId, library.id) : releaseReferencePhoto(library.id)).catch(() => {})
        if (drawn.ok) {
          await prisma.operatorAccount.updateMany({ where: { userId, reviewState: 'drawing' }, data: { reviewState: 'pending' } })
          await writeAdminAudit(ctx, { action: 'operator.review', operatorUserId: userId, targetType: 'user', targetId: userId, metadata: { decision: 'regenerate', feedback, drawing: false } })
          return
        }
        const plan = await planOperatorAvatar(userId, { feedback })
        await prisma.operatorAccount.updateMany({ where: { userId, reviewState: 'drawing' }, data: plan ? { avatarSpec: plan } : { reviewState: 'pending' } })
        await writeAdminAudit(ctx, { action: 'operator.review', operatorUserId: userId, targetType: 'user', targetId: userId, metadata: { decision: 'regenerate', feedback, drawing: Boolean(plan) } })
      } catch (error) {
        console.warn('[operator-review] background_avatar_failed', { userId, error: error instanceof Error ? error.name : 'unknown' })
        await prisma.operatorAccount.updateMany({ where: { userId, reviewState: 'drawing' }, data: { reviewState: 'pending' } }).catch(() => {})
      } finally {
        runningHere.delete(profileJob(userId))
      }
    })()
    return { ok: true, state: 'drawing' }
  }
  // 재제작: a new photo spec (with the feedback) waits to be drawn by hand in
  // ChatGPT (scripts/draw-pending-photos.mts); the current photo stays until then.
  const plan = await planOperatorAvatar(userId, { feedback })
  if (!plan) return { ok: false, error: 'regenerate_failed' }
  await prisma.operatorAccount.update({ where: { userId }, data: { reviewState: 'drawing', reviewFeedback: feedback, avatarSpec: plan } })
  await writeAdminAudit(ctx, { action: 'operator.review', operatorUserId: userId, targetType: 'user', targetId: userId, metadata: { decision: 'regenerate', feedback, drawing: true } })
  return { ok: true, state: 'drawing' }
}

export type PostReviewResult =
  | { ok: true; state: 'published' | 'deleted' | 'review'; postId?: string | null; post?: ReviewPost; reference?: ReviewReference | null; middlePhoto?: string | null }
  | { ok: false; error: 'not_found' | 'profile_pending' | 'photo_pending' | 'busy' | 'publish_failed' | 'regenerate_failed' | 'draw_failed' | 'no_reference' | 'seedream_unconfigured'; detail?: string }

/** 게시 / 삭제 / 재제작 for a post waiting for review. */
export async function reviewOperatorPost(
  ctx: AdminContext | null,
  reserveId: string,
  action: ReviewAction,
  feedback: string | null,
  now: Date = new Date(),
  /** `engine`: 'seedream' draws this photo with Seedream 5.5 instead of the pool (staff's pick on the card). */
  options: { reference?: AvatarReference; engine?: ImageEngine } = {},
): Promise<PostReviewResult> {
  const seedream = options.engine === 'seedream'
  if (seedream && (action === 'redraw_photo' || action === 'redraw_reference' || action === 'redraw_current' || action === 'draw') && !seedreamConfigured()) return { ok: false, error: 'seedream_unconfigured' }
  // Seedream draws from any server; the pool only where it is reachable.
  const drawsHere = seedream || canDrawImagesHere()
  const row = await prisma.operatorPostReserve.findUnique({
    where: { id: reserveId },
    select: { ...POST_SELECT, operatorUserId: true, operatorUser: { select: { isActive: true } } },
  })
  if (!row || !REVIEW_POST_STATES.includes(row.state)) return { ok: false, error: 'not_found' }
  // Busy only while a job is really running here; a row left `regenerating` by
  // a cut-off job is put back and answered.
  if (row.state === 'regenerating' && !(await releaseIfCutOff(reserveId))) return { ok: false, error: 'busy' }
  // Feedback on every answer is kept on the row and in the audit log, not only on 재제작.
  const audit = (decision: string, extra: Record<string, string | boolean | null> = {}) => writeAdminAudit(ctx, {
    action: 'operator_post.review', operatorUserId: row.operatorUserId, targetType: 'reserve', targetId: reserveId, metadata: { decision, feedback, ...extra },
  })

  if (action === 'publish') {
    // The author must be public before anything goes out in their name.
    if (!row.operatorUser.isActive) return { ok: false, error: 'profile_pending' }
    if (row.imagePrompt && !row.imageObjectKey) return { ok: false, error: 'photo_pending' }
    if (feedback) await prisma.operatorPostReserve.update({ where: { id: reserveId }, data: { reviewFeedback: feedback } })
    // Answered once claimed; the release finishes in the background (worker.ts).
    const result = await publishReservePostNow(reserveId, 'review', now, { background: true })
    if (!result.ok) return { ok: false, error: result.error === 'reserve_empty' ? 'not_found' : 'publish_failed' }
    await audit('publish', { postId: result.postId })
    return { ok: true, state: 'published', postId: result.postId }
  }

  if (action === 'delete') {
    const cancelled = await prisma.operatorPostReserve.updateMany({ where: { id: reserveId, state: 'review' }, data: { state: 'cancelled', releaseAt: null, ...(feedback ? { reviewFeedback: feedback } : {}) } })
    if (cancelled.count === 0) return { ok: false, error: 'busy' }
    // The reference-library photo it was drawn from goes back to the library.
    await releaseReferenceForImage(row.imageObjectKey).catch(() => {})
    await audit('delete')
    return { ok: true, state: 'deleted' }
  }

  if (action === 'restore_photo') {
    const [previous, ...older] = reserveExtraImages(row.previousImages)
    if (!previous) return { ok: false, error: 'not_found' }
    // The photo shown now goes to the end of the line, so none is lost.
    const line = row.imageObjectKey ? [...older, { objectKey: row.imageObjectKey, width: row.imageWidth, height: row.imageHeight }] : older
    const restored = await prisma.operatorPostReserve.updateMany({
      where: { id: reserveId, state: 'review', imageObjectKey: row.imageObjectKey },
      data: { imageObjectKey: previous.objectKey, imageWidth: previous.width, imageHeight: previous.height, previousImages: line, error: null },
    })
    if (restored.count === 0) return { ok: false, error: 'busy' }
    await audit('restore_photo')
    const post = toReviewPost({ ...row, imageObjectKey: previous.objectKey, imageWidth: previous.width, imageHeight: previous.height, previousImages: line, error: null })
    return { ok: true, state: 'review', post, ...(await reviewPostOrigin(previous.objectKey)) }
  }

  if (action === 'redraw_photo' || action === 'redraw_reference' || action === 'redraw_current') {
    // Only where this server draws (the pool, or Seedream): the old photo stays until the new one is in.
    if (!drawsHere) return { ok: false, error: 'draw_failed' }
    if (!row.imagePrompt && !row.imageObjectKey) return { ok: false, error: 'not_found' }
    const fromLibrary = action === 'redraw_reference'
    const brief = row.imagePrompt ?? '[self] A casual everyday photo of the poster that fits the post.'
    // A redraw from a reference carries the feedback on its own, next to what it says about that photo.
    const description = feedback && action === 'redraw_photo' ? `${brief}\nStaff feedback on the previous photo, to follow: ${feedback}` : brief
    // Said right away when the library has nothing that fits this post (kind, gender, season).
    if (fromLibrary) {
      const library = await libraryPhotoForPost(row.operatorUserId, description)
      if (!library.available) return { ok: false, error: 'no_reference', detail: library.need }
    }
    // The photo being replaced is attached only when staff pick 현재 사진으로 (owner, 2026-12-29): fed back
    // in every redraw, photos broke up and turned strange (staff 2026-11-24).
    let current: AvatarReference | undefined
    if (action === 'redraw_current') {
      if (!row.imageObjectKey) return { ok: false, error: 'not_found' }
      const bytes = await getPostImage(row.imageObjectKey).catch(() => null)
      if (!bytes) return { ok: false, error: 'draw_failed' }
      current = { bytes: Buffer.from(bytes), mimeType: 'image/jpeg' }
    }
    runningHere.add(postJob(reserveId))
    let claimed: { count: number }
    try {
      claimed = await prisma.operatorPostReserve.updateMany({
        where: { id: reserveId, state: 'review' },
        data: { state: 'regenerating', error: PHOTO_DRAWING, ...(feedback ? { reviewFeedback: feedback } : {}) },
      })
    } catch (error) {
      runningHere.delete(postJob(reserveId))
      throw error
    }
    if (claimed.count === 0) {
      runningHere.delete(postJob(reserveId))
      return { ok: false, error: 'busy' }
    }
    void drawPostPhotoInBackground(
      reserveId, row.operatorUserId, description,
      () => audit('redraw_photo', { photo: true, fromLibrary, fromCurrent: Boolean(current), engine: options.engine ?? 'pool' }), () => audit('redraw_photo', { photo: false, fromLibrary, fromCurrent: Boolean(current), engine: options.engine ?? 'pool' }),
      options.reference, { postText: row.text }, { fromLibrary, current, feedback, engine: options.engine },
    )
    const drawing = await prisma.operatorPostReserve.findUnique({ where: { id: reserveId }, select: POST_SELECT })
    return { ok: true, state: 'review', post: toReviewPost(drawing ?? { ...row, state: 'regenerating', error: PHOTO_DRAWING }) }
  }

  if (action === 'draw') {
    if (!row.imagePrompt || row.imageObjectKey) return { ok: false, error: 'not_found' }
    if (drawsHere) {
      // Drawn right here (the ChatGPT pool, or Seedream), the text untouched, in the
      // background: a photo of a person takes over two minutes, longer than
      // the hosting proxy keeps a request open. The card polls until it is in.
      runningHere.add(postJob(reserveId))
      let claimedDraw: { count: number }
      try {
        claimedDraw = await prisma.operatorPostReserve.updateMany({
          where: { id: reserveId, state: 'review' },
          data: { state: 'regenerating', error: PHOTO_DRAWING, ...(feedback ? { reviewFeedback: feedback } : {}) },
        })
      } catch (error) {
        runningHere.delete(postJob(reserveId))
        throw error
      }
      if (claimedDraw.count === 0) {
        runningHere.delete(postJob(reserveId))
        return { ok: false, error: 'busy' }
      }
      const description = feedback ? `${row.imagePrompt}\nStaff feedback on this photo, to follow: ${feedback}` : row.imagePrompt
      void drawPostPhotoInBackground(
        reserveId, row.operatorUserId, description,
        () => audit('draw', { photo: true, engine: options.engine ?? 'pool' }), () => audit('draw', { photo: false, engine: options.engine ?? 'pool' }),
        options.reference, undefined, { engine: options.engine },
      )
      const drawing = await prisma.operatorPostReserve.findUnique({ where: { id: reserveId }, select: POST_SELECT })
      return { ok: true, state: 'review', post: toReviewPost(drawing ?? { ...row, state: 'regenerating', error: PHOTO_DRAWING }) }
    }
    const updated = await prisma.operatorPostReserve.update({
      where: { id: reserveId },
      data: { error: PHOTO_REQUESTED, ...(feedback ? { reviewFeedback: feedback } : {}) },
      select: POST_SELECT,
    })
    await audit('draw')
    return { ok: true, state: 'review', post: toReviewPost(updated) }
  }

  // The new post needs a photo drawn from a reference: the library's, or the one staff attached.
  const photoKinds = options.reference ? POST_PHOTO_KINDS.map((kind) => kind.key) : (await referencePostKinds(row.operatorUserId)).kinds
  if (!photoKinds.length) return { ok: false, error: 'no_reference' }
  runningHere.add(postJob(reserveId))
  let handedToDraw = false
  try {
    const claimed = await prisma.operatorPostReserve.updateMany({
      where: { id: reserveId, state: 'review' },
      data: { state: 'regenerating', error: TEXT_REWRITING, reviewFeedback: feedback },
    })
    if (claimed.count === 0) return { ok: false, error: 'busy' }
    const persona = await loadReservePersona(row.operatorUserId, now, { includeInactive: true })
    if (!persona) throw new Error('persona_unavailable')
    const [generated] = await generateReservePosts({
      persona,
      topics: [row.topic ?? pickReserveTopics(1, Math.random, reservePosterProfile(row.operatorUserId).topicFactors, { korea: !isKoreaCountry(persona.country) })[0]],
      existingTexts: await loadExistingReserveTexts(row.operatorUserId),
      seed: row.operatorUserId,
      revision: { previousText: row.text, feedback },
      photoKinds,
    })
    if (!generated?.imagePrompt) throw new Error('nothing_generated')
    // Drawn before it can go out, so staff judge the photo too. Where the pool
    // draws, the new text shows at once and the photo follows in the background
    // (the card polls); elsewhere it waits to be drawn by hand.
    const drawHere = Boolean(generated.imagePrompt) && canDrawImagesHere()
    const updated = await prisma.operatorPostReserve.update({
      where: { id: reserveId },
      data: {
        state: drawHere ? 'regenerating' : 'review',
        text: generated.text,
        topic: generated.topic,
        language: generated.language === persona.language ? null : generated.language,
        imagePrompt: generated.imagePrompt,
        imageObjectKey: null,
        imageWidth: null,
        imageHeight: null,
        // They went with the old text.
        previousImages: Prisma.DbNull,
        error: drawHere ? PHOTO_DRAWING : generated.imagePrompt ? PHOTO_REQUESTED : null,
      },
      select: POST_SELECT,
    })
    if (drawHere) {
      handedToDraw = true
      void drawPostPhotoInBackground(reserveId, row.operatorUserId, generated.imagePrompt!, () => audit('regenerate', { photo: true }), () => audit('regenerate', { photo: false }), options.reference)
    } else {
      await audit('regenerate', { photo: generated.imagePrompt ? false : null })
    }
    return { ok: true, state: 'review', post: toReviewPost(updated) }
  } catch (error) {
    await prisma.operatorPostReserve.updateMany({
      where: { id: reserveId, state: 'regenerating' },
      data: { state: 'review', error: error instanceof Error ? error.message.slice(0, 300) : 'regenerate_failed' },
    })
    await audit('regenerate', { ok: false })
    return { ok: false, error: 'regenerate_failed' }
  } finally {
    if (!handedToDraw) runningHere.delete(postJob(reserveId))
  }
}

/**
 * Moves one account or post to the front of the review queue (`pinned`), or
 * back into the default order. A pinned item goes ahead of every other one.
 */
export async function setReviewPin(ctx: AdminContext, kind: 'profile' | 'post', id: string, pinned: boolean): Promise<{ ok: true } | { ok: false; error: 'not_found' }> {
  let rank: number | null = null
  if (pinned) {
    const [row] = await prisma.$queryRaw<Array<{ low: number | null }>>`
      SELECT LEAST(
        (SELECT MIN(review_rank) FROM app.app_operator_accounts),
        (SELECT MIN(review_rank) FROM app.app_operator_post_reserve)
      ) AS low`
    rank = (row?.low ?? 1) - 1
  }
  const updated = kind === 'profile'
    ? await prisma.operatorAccount.updateMany({ where: { userId: id }, data: { reviewRank: rank } })
    : await prisma.operatorPostReserve.updateMany({ where: { id }, data: { reviewRank: rank } })
  if (updated.count === 0) return { ok: false, error: 'not_found' }
  await writeAdminAudit(ctx, {
    action: kind === 'profile' ? 'operator.review_order' : 'operator_post.review_order',
    targetType: kind === 'profile' ? 'user' : 'reserve',
    targetId: id,
    metadata: { pinned, rank },
  })
  return { ok: true }
}

/**
 * Staff edited a post's photos in review: `photos` in order (the first is the
 * post's photo, the rest its extra ones), each one already in the post's
 * author's folder. No photos at all makes it a text post.
 */
export async function setReviewPostPhotos(
  ctx: AdminContext,
  id: string,
  photos: ReserveExtraImage[],
): Promise<{ ok: true; post: ReviewPost } | { ok: false; error: 'not_found' | 'invalid_photos' }> {
  const row = await prisma.operatorPostReserve.findFirst({ where: { id, state: { in: REVIEW_POST_STATES } }, select: { operatorUserId: true } })
  if (!row) return { ok: false, error: 'not_found' }
  const kept = reserveExtraImages(photos).slice(0, MAX_RESERVE_EXTRA_IMAGES + 1)
  const folder = `post-images/${row.operatorUserId}/`
  if (kept.length !== photos.length || kept.some((photo) => !photo.objectKey.startsWith(folder))) return { ok: false, error: 'invalid_photos' }
  const [first, ...rest] = kept
  const updated = await prisma.operatorPostReserve.update({
    where: { id },
    data: first
      ? { imageObjectKey: first.objectKey, imageWidth: first.width, imageHeight: first.height, extraImages: rest.length ? rest : Prisma.DbNull, error: null }
      : { imageObjectKey: null, imageWidth: null, imageHeight: null, extraImages: Prisma.DbNull, imagePrompt: null, error: null },
    select: POST_SELECT,
  })
  await writeAdminAudit(ctx, {
    action: 'operator_post.review_photos',
    targetType: 'reserve',
    targetId: id,
    metadata: { count: kept.length },
  })
  return { ok: true, post: toReviewPost(updated) }
}

/** Earliest time staff may date a post at. */
const EARLIEST_PUBLISH_AT = Date.parse('2024-01-01T00:00:00Z')

/**
 * Staff set the time a post in review is dated at when it is published
 * (`value` an ISO time, not in the future), or clear it (null: a random time
 * between writing and 게시). Kept in release_at, which a row in review
 * otherwise never holds.
 */
export async function setReviewPostPublishAt(
  ctx: AdminContext,
  id: string,
  value: unknown,
  now: Date = new Date(),
): Promise<{ ok: true; post: ReviewPost } | { ok: false; error: 'not_found' | 'invalid_time' }> {
  let at: Date | null = null
  if (value !== null) {
    if (typeof value !== 'string') return { ok: false, error: 'invalid_time' }
    at = new Date(value)
    const ms = at.getTime()
    if (Number.isNaN(ms) || ms < EARLIEST_PUBLISH_AT || ms > now.getTime() + 60_000) return { ok: false, error: 'invalid_time' }
    if (ms > now.getTime()) at = now
  }
  const row = await prisma.operatorPostReserve.findUnique({ where: { id }, select: { operatorUserId: true } })
  if (!row) return { ok: false, error: 'not_found' }
  const updated = await prisma.operatorPostReserve.updateMany({ where: { id, state: { in: REVIEW_POST_STATES } }, data: { releaseAt: at } })
  if (updated.count === 0) return { ok: false, error: 'not_found' }
  const saved = await prisma.operatorPostReserve.findUnique({ where: { id }, select: POST_SELECT })
  await writeAdminAudit(ctx, {
    action: 'operator_post.review',
    operatorUserId: row.operatorUserId,
    targetType: 'reserve',
    targetId: id,
    metadata: { decision: 'set_publish_at', publishAt: at?.toISOString() ?? null },
  })
  return saved ? { ok: true, post: toReviewPost(saved) } : { ok: false, error: 'not_found' }
}

/** Longest topic label staff may set. */
const MAX_TOPIC_LENGTH = 60

export type ReviewPostEdit = { text?: unknown; language?: unknown; topic?: unknown; publishAt?: unknown }

/**
 * Staff edit everything of a post in review but its photos, in one save:
 * text, the language it is written in, its topic and the time it is dated at
 * (see setReviewPostPublishAt). Fields left out stay as they are.
 */
export async function editReviewPost(
  ctx: AdminContext,
  id: string,
  edit: ReviewPostEdit,
  now: Date = new Date(),
): Promise<{ ok: true; post: ReviewPost } | { ok: false; error: 'not_found' | 'invalid_text' | 'invalid_language' | 'invalid_time' | 'busy' }> {
  const data: Prisma.OperatorPostReserveUpdateManyMutationInput = {}
  if (edit.text !== undefined) {
    const text = typeof edit.text === 'string' ? edit.text.trim() : ''
    if (!text || text.length > MAX_REVIEW_TEXT_LENGTH) return { ok: false, error: 'invalid_text' }
    data.text = text
  }
  if (edit.language !== undefined) {
    const language = edit.language === null || edit.language === '' ? null : canonicalizeSttLanguageCode(String(edit.language))
    if (edit.language && !language) return { ok: false, error: 'invalid_language' }
    data.language = language
  }
  if (edit.topic !== undefined) {
    const topic = typeof edit.topic === 'string' ? edit.topic.trim().slice(0, MAX_TOPIC_LENGTH) : ''
    data.topic = topic || null
  }
  if (edit.publishAt !== undefined) {
    if (edit.publishAt === null || edit.publishAt === '') data.releaseAt = null
    else {
      const at = typeof edit.publishAt === 'string' ? new Date(edit.publishAt) : null
      const ms = at?.getTime() ?? Number.NaN
      if (!at || Number.isNaN(ms) || ms < EARLIEST_PUBLISH_AT || ms > now.getTime() + 60_000) return { ok: false, error: 'invalid_time' }
      data.releaseAt = ms > now.getTime() ? now : at
    }
  }
  const row = await prisma.operatorPostReserve.findUnique({ where: { id }, select: { state: true, operatorUserId: true } })
  if (!row || !REVIEW_POST_STATES.includes(row.state)) return { ok: false, error: 'not_found' }
  // The text only while no rewrite runs; the rest also during a photo redraw.
  const updated = await prisma.operatorPostReserve.updateMany({ where: { id, state: data.text !== undefined ? 'review' : { in: REVIEW_POST_STATES } }, data })
  if (updated.count === 0) return { ok: false, error: 'busy' }
  const saved = await prisma.operatorPostReserve.findUnique({ where: { id }, select: POST_SELECT })
  await writeAdminAudit(ctx, {
    action: 'operator_post.review',
    operatorUserId: row.operatorUserId,
    targetType: 'reserve',
    targetId: id,
    metadata: { decision: 'edit', fields: Object.keys(data).join(','), length: typeof data.text === 'string' ? data.text.length : null },
  })
  return saved ? { ok: true, post: toReviewPost(saved) } : { ok: false, error: 'not_found' }
}

/** Longest post text staff may write in review (same cap as a published post). */
const MAX_REVIEW_TEXT_LENGTH = 1000

/**
 * Staff rewrote a post's text in review by hand. The photo and its plan stay;
 * translations made from the old text are left behind (they carry their
 * source text and are only reused for the same text).
 */
export async function setReviewPostText(
  ctx: AdminContext,
  id: string,
  text: unknown,
): Promise<{ ok: true; post: ReviewPost } | { ok: false; error: 'not_found' | 'invalid_text' | 'busy' }> {
  if (typeof text !== 'string') return { ok: false, error: 'invalid_text' }
  const trimmed = text.trim()
  if (!trimmed || trimmed.length > MAX_REVIEW_TEXT_LENGTH) return { ok: false, error: 'invalid_text' }
  const row = await prisma.operatorPostReserve.findUnique({ where: { id }, select: { state: true, operatorUserId: true } })
  if (!row || !REVIEW_POST_STATES.includes(row.state)) return { ok: false, error: 'not_found' }
  const updated = await prisma.operatorPostReserve.updateMany({ where: { id, state: 'review' }, data: { text: trimmed } })
  if (updated.count === 0) return { ok: false, error: 'busy' }
  const saved = await prisma.operatorPostReserve.findUnique({ where: { id }, select: POST_SELECT })
  await writeAdminAudit(ctx, {
    action: 'operator_post.review',
    operatorUserId: row.operatorUserId,
    targetType: 'reserve',
    targetId: id,
    metadata: { decision: 'edit_text', length: trimmed.length },
  })
  return saved ? { ok: true, post: toReviewPost(saved) } : { ok: false, error: 'not_found' }
}

/**
 * A new text for a post in review, written by the model (Claude Haiku 5.5,
 * never the ChatGPT pool) for the same person, language and photo,
 * with optional staff feedback. Nothing is saved: staff read it in the editor
 * and save it with setReviewPostText.
 */
export async function draftReviewPostText(
  id: string,
  feedback: unknown,
  now: Date = new Date(),
): Promise<{ ok: true; text: string } | { ok: false; error: 'not_found' | 'regenerate_failed' }> {
  const row = await prisma.operatorPostReserve.findUnique({
    where: { id },
    select: { state: true, text: true, topic: true, language: true, imagePrompt: true, operatorUserId: true },
  })
  if (!row || !REVIEW_POST_STATES.includes(row.state)) return { ok: false, error: 'not_found' }
  try {
    const persona = await loadReservePersona(row.operatorUserId, now, { includeInactive: true })
    if (!persona) return { ok: false, error: 'regenerate_failed' }
    const profile = await loadReserveTextProfile(row.operatorUserId, persona)
    const photo = row.imagePrompt ? decodePostPhoto(row.imagePrompt) : null
    const text = await rewriteReservePostText({
      persona,
      previousText: row.text,
      language: row.language ?? persona.language,
      photo: photo ? { kind: photo.kind, description: photo.description } : null,
      feedback: normalizeReviewFeedback(feedback),
      existingTexts: await loadExistingReserveTexts(row.operatorUserId),
      seed: row.operatorUserId,
      topic: row.topic,
      profile,
    })
    return text ? { ok: true, text } : { ok: false, error: 'regenerate_failed' }
  } catch (error) {
    console.warn('[operator-review] draft_text_failed', { id, error: error instanceof Error ? error.message.slice(0, 60) : 'unknown' })
    return { ok: false, error: 'regenerate_failed' }
  }
}

export type ScheduleResult =
  | { ok: true; post: ReviewPost }
  | { ok: false; error: 'not_found' | 'busy' | 'profile_pending' | 'photo_pending' | 'invalid_time' }

/** A scheduled time must be at least a minute ahead and at most this far. */
export const SCHEDULE_LATEST_MS = 30 * 24 * 60 * 60_000

/**
 * 예약 게시: the post goes out by itself at `at` (the worker publishes it).
 * Without `at`, a time 2-30 hours ahead outside the persona's night. A
 * scheduled post takes a new time the same way.
 */
export async function scheduleReviewPost(ctx: AdminContext | null, id: string, at: Date | null, now: Date = new Date()): Promise<ScheduleResult> {
  const row = await prisma.operatorPostReserve.findUnique({
    where: { id },
    select: { state: true, imagePrompt: true, imageObjectKey: true, operatorUserId: true, operatorUser: { select: { isActive: true, operatorAccount: { select: { personaCountry: true } } } } },
  })
  if (!row) return { ok: false, error: 'not_found' }
  if (row.state === 'regenerating') return { ok: false, error: 'busy' }
  if (row.state !== 'review' && row.state !== 'scheduled') return { ok: false, error: 'not_found' }
  if (!row.operatorUser.isActive) return { ok: false, error: 'profile_pending' }
  if (row.imagePrompt && !row.imageObjectKey) return { ok: false, error: 'photo_pending' }
  const when = at ?? pickScheduledPublishAt({ now, personaCountry: row.operatorUser.operatorAccount?.personaCountry })
  if (Number.isNaN(when.getTime()) || when.getTime() < now.getTime() + 60_000 || when.getTime() > now.getTime() + SCHEDULE_LATEST_MS) return { ok: false, error: 'invalid_time' }
  const updated = await prisma.operatorPostReserve.updateMany({ where: { id, state: { in: ['review', 'scheduled'] } }, data: { state: 'scheduled', releaseAt: when, error: null } })
  if (updated.count === 0) return { ok: false, error: 'busy' }
  await writeAdminAudit(ctx, { action: 'operator.review', operatorUserId: row.operatorUserId, targetType: 'reserve', targetId: id, metadata: { decision: 'schedule', at: when.toISOString() } })
  const post = await getReviewPost(id)
  return post ? { ok: true, post } : { ok: false, error: 'not_found' }
}

/** 예약 취소: back to review, with no time set. */
export async function unscheduleReviewPost(ctx: AdminContext | null, id: string): Promise<ScheduleResult> {
  const row = await prisma.operatorPostReserve.findUnique({ where: { id }, select: { operatorUserId: true } })
  const updated = await prisma.operatorPostReserve.updateMany({ where: { id, state: 'scheduled' }, data: { state: 'review', releaseAt: null } })
  if (!row || updated.count === 0) return { ok: false, error: 'not_found' }
  await writeAdminAudit(ctx, { action: 'operator.review', operatorUserId: row.operatorUserId, targetType: 'reserve', targetId: id, metadata: { decision: 'unschedule' } })
  const post = await getReviewPost(id)
  return post ? { ok: true, post } : { ok: false, error: 'not_found' }
}
