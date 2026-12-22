import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { zipInterestLanguages } from '@/lib/interest-languages'
import { sanitizeSttLanguageSelection } from '@/lib/stt-languages'
import { writeAdminAudit } from '@/server/admin/audit'
import { ageOn } from '@/server/operator-auto-reply/generate'
import { checkOperatorForPosting, personaLanguageOf } from '@/server/operator-posts/operator-check'
import { sqlUtcTimestamp } from '@/server/operator-posts/sql'
import { publishPost } from '@/server/posts/publish-post'
import { reservePhotoGoesOutAlone } from '@/server/operator-post-reserve/photo-alone'
import { reviewTranslationsFor } from './review-translations'
import { drawReservePostImage, referencePostKinds } from './post-image'
import { reserveExtraImages } from './extra-images'
import { generateReservePosts, isKoreaCountry, languageOfPost, pickReserveTopics, reservePosterProfile, rewriteReservePostText, RESERVE_CHUNK_SIZE, type ReservePersona } from './generate'
import { decodePostPhoto, encodePostPhoto } from './post-photo'
import { nextReleaseAt, pickBackdatedPublishAt, withNaturalSeconds } from './schedule'
import { getPostReserveSettings, postsPerDay, type PostReserveSettings } from './settings'
import { operatorTextProvider } from '@/server/translation/translate-texts'

/**
 * Keeps every active operator account posting on its own: a reserve of
 * pre-written posts per account, of which a small share goes out each day.
 *
 * One run does three things, in order:
 * 1. release: publish reserve posts whose `release_at` has come, through the
 *    unchanged `publishPost` (the row id is the client post id, so a retried
 *    publish is a duplicate, never a second post);
 * 2. schedule: give every account that has waiting posts but none scheduled
 *    its next `release_at` (see ./schedule.ts);
 * 3. refill: for a few accounts below the target, write one chunk of new
 *    posts with the model.
 * All of it only while the staff setting is on.
 */
export const RESERVE_MAX_RELEASES_PER_RUN = 40
export const RESERVE_REFILL_ACCOUNTS_PER_RUN = 3
export const RESERVE_MAX_ATTEMPTS = 3
export const RESERVE_STALE_PUBLISHING_MS = 10 * 60_000
const EXISTING_TEXT_SAMPLE = 80
const MAX_ERROR_LENGTH = 300

export type ReserveRunSummary = {
  enabled: boolean
  released: number
  releaseFailed: number
  scheduled: number
  refilledAccounts: number
  generated: number
}

type ClaimedReservePost = {
  id: string
  operatorUserId: string
  /** When the reserve row was written (a review publish is dated between this and now). */
  createdAt?: Date
  /** The time staff set in review for the post to be dated at (review publishes only). */
  chosenAt?: Date | null
  text: string
  /** RESERVE_TOPICS key; null on rows written before topics were kept. */
  topic?: string | null
  attempts: number
  language: string | null
  translations: Prisma.JsonValue | null
  imagePrompt: string | null
  imageObjectKey: string | null
  imageWidth: number | null
  imageHeight: number | null
  extraImages: Prisma.JsonValue | null
}

function describeError(error: unknown): string {
  return (error instanceof Error ? `${error.name}: ${error.message}` : 'unknown_error').slice(0, MAX_ERROR_LENGTH)
}

/** `rs-<id>`: the post's client id, stable across retries. */
/** A post waiting for its photo to be drawn by hand (scripts/draw-pending-photos.mts). */
export const PHOTO_PENDING = 'photo_pending'
/** Staff asked for the photo in review: next in line to be drawn by hand. */
export const PHOTO_REQUESTED = 'photo_requested'

export function reserveClientPostId(reserveId: string): string {
  return `rs-${reserveId}`
}

async function claimDueReservePosts(now: Date, limit: number, from: 'queued' | 'scheduled' = 'queued'): Promise<ClaimedReservePost[]> {
  return prisma.$queryRaw<ClaimedReservePost[]>`
    UPDATE app.app_operator_post_reserve
    SET state = 'publishing', attempts = attempts + 1, updated_at = ${sqlUtcTimestamp(now)}
    WHERE id IN (
      SELECT id FROM app.app_operator_post_reserve
      WHERE state = ${from} AND release_at IS NOT NULL AND release_at <= ${sqlUtcTimestamp(now)}
      ORDER BY release_at ASC, id ASC
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id, operator_user_id AS "operatorUserId", text, topic, attempts, language, translations, image_prompt AS "imagePrompt",
      image_object_key AS "imageObjectKey", image_width AS "imageWidth", image_height AS "imageHeight",
      extra_images AS "extraImages"
  `
}

/**
 * Publish one claimed reserve post and record the result. Never throws. A post
 * taken from staff review goes back to review when publishing fails, never
 * into the automatic queue.
 */
async function backdateReviewPost(postId: string, row: ClaimedReservePost, now: Date): Promise<void> {
  try {
    const chosen = row.chosenAt ? new Date(row.chosenAt) : null
    const at = chosen && !Number.isNaN(chosen.getTime())
      // Staff set the minute in review; it gets ordinary seconds, and is never later than now.
      ? withNaturalSeconds(new Date(Math.min(chosen.getTime(), now.getTime())), now)
      : pickBackdatedPublishAt({
          createdAt: new Date(row.createdAt as Date),
          now,
          personaCountry: (await prisma.operatorAccount.findUnique({ where: { userId: row.operatorUserId }, select: { personaCountry: true } }))?.personaCountry,
        })
    await prisma.post.updateMany({ where: { id: postId }, data: { publishedAt: at, createdAt: at } })
  } catch (error) {
    // The post is out either way; it just keeps the publish minute.
    console.warn('[operator-post-reserve] backdate_failed', { postId, error: error instanceof Error ? error.name : 'unknown' })
  }
}

/**
 * `scheduled`: staff scheduled it in review; it goes out at its time (no
 * backdating) and returns to review, unscheduled, when publishing fails.
 */
async function releaseOne(row: ClaimedReservePost, now: Date, origin: 'queued' | 'review' | 'scheduled' = 'queued'): Promise<boolean> {
  const settle = (data: Prisma.OperatorPostReserveUpdateManyMutationInput) =>
    prisma.operatorPostReserve.updateMany({ where: { id: row.id, state: 'publishing', attempts: row.attempts }, data })
  try {
    // Acting as the operator: re-check the account at publish time.
    const check = await checkOperatorForPosting(row.operatorUserId)
    if (!check.ok) {
      await settle({ state: 'failed', error: check.reason, releaseAt: null })
      return false
    }
    // A photo drawn before review goes out as is. One not drawn yet is drawn
    // here only where a hand-off route exists (never a paid API); otherwise
    // the post goes back to review until staff draw it by hand.
    const image = row.imageObjectKey
      ? { objectKey: row.imageObjectKey, width: row.imageWidth ?? 0, height: row.imageHeight ?? 0 }
      : row.imagePrompt ? await drawReservePostImage(row.operatorUserId, row.imagePrompt) : null
    if (row.imagePrompt && !image) {
      await settle({ state: 'review', error: PHOTO_PENDING, releaseAt: origin === 'scheduled' ? null : row.chosenAt ?? null })
      return false
    }
    // A photo drawn just now from a reference photo: the text is rewritten to go with it.
    const written = (!row.imageObjectKey && image && 'photoDescription' in image && image.photoDescription
      ? await fitReserveTextToPhoto(row.id, image.photoDescription, now)
      : null) ?? row.text
    // Many real photo posts carry no text at all (owner 2026-12-08: 22 %).
    const text = image && reservePhotoGoesOutAlone(row.id, row.topic ?? null) ? '' : written
    const result = await publishPost({
      authorId: row.operatorUserId,
      text,
      imageObjectKey: image?.objectKey ?? null,
      imageDimensions: image && image.width > 0 && image.height > 0 ? { imageWidth: image.width, imageHeight: image.height } : null,
      // Only alongside the reviewed first photo they were picked with.
      extraImages: row.imageObjectKey
        ? reserveExtraImages(row.extraImages).map((extra) => ({
            objectKey: extra.objectKey,
            dimensions: extra.width && extra.height ? { imageWidth: extra.width, imageHeight: extra.height } : null,
          }))
        : undefined,
      clientHint: row.language ?? personaLanguageOf(check.account),
      clientPostId: reserveClientPostId(row.id),
      knownTranslations: reviewTranslationsFor(row.translations, text),
      translationProvider: operatorTextProvider(),
    })
    if (result.kind === 'conflict') {
      await settle({ state: 'failed', error: 'client_post_id_conflict', releaseAt: null })
      return false
    }
    // Published from review: dated between when it was written and now, not all at this minute.
    if (origin === 'review' && result.kind === 'created' && row.createdAt) await backdateReviewPost(result.post.id, row, now)
    await settle({ state: 'published', postId: result.post.id, error: null })
    await writeAdminAudit(null, {
      action: 'operator_post.reserve_published',
      operatorUserId: row.operatorUserId,
      targetType: 'post',
      targetId: result.post.id,
      metadata: { reserveId: row.id, result: result.kind, language: row.language, photo: row.imageObjectKey ? 'reviewed' : row.imagePrompt ? (image ? 'drawn' : 'failed') : 'none' },
    })
    return true
  } catch (error) {
    try {
      await settle(origin === 'review' || origin === 'scheduled'
        ? { state: 'review', error: describeError(error), releaseAt: origin === 'scheduled' ? null : row.chosenAt ?? null }
        : row.attempts >= RESERVE_MAX_ATTEMPTS
        ? { state: 'failed', error: describeError(error), releaseAt: null }
        // Back in line; retried a few minutes later.
        : { state: 'queued', error: describeError(error), releaseAt: new Date(now.getTime() + row.attempts * 5 * 60_000) })
    } catch {
      // Stays `publishing`; requeued as stale by a later run.
    }
    return false
  }
}

/** `publishing` rows left behind by a process that died mid-publish go back in line. */
async function requeueStale(now: Date): Promise<void> {
  await prisma.operatorPostReserve.updateMany({
    where: { state: 'publishing', updatedAt: { lt: new Date(now.getTime() - RESERVE_STALE_PUBLISHING_MS) } },
    data: { state: 'queued', error: 'publish_interrupted', releaseAt: now },
  })
}

type UnscheduledOperator = { operatorUserId: string; personaCountry: string | null; lastAt: Date | null; headId: string }

/**
 * Active operator accounts with waiting reserve posts but no scheduled one,
 * each with its oldest waiting post and the time of its latest post.
 */
async function findUnscheduledOperators(): Promise<UnscheduledOperator[]> {
  return prisma.$queryRaw<UnscheduledOperator[]>`
    SELECT
      waiting.operator_user_id AS "operatorUserId",
      account.persona_country AS "personaCountry",
      (SELECT MAX(post.published_at) FROM app.app_posts AS post WHERE post.author_id = waiting.operator_user_id) AS "lastAt",
      (
        SELECT head.id FROM app.app_operator_post_reserve AS head
        WHERE head.operator_user_id = waiting.operator_user_id AND head.state = 'queued'
        ORDER BY head.created_at ASC, head.id ASC
        LIMIT 1
      ) AS "headId"
    FROM (
      SELECT operator_user_id
      FROM app.app_operator_post_reserve
      WHERE state IN ('queued', 'publishing')
      GROUP BY operator_user_id
      HAVING COUNT(*) FILTER (WHERE release_at IS NOT NULL) = 0
    ) AS waiting
    JOIN app.app_users AS operator_user
      ON operator_user.id = waiting.operator_user_id
      AND operator_user.is_operator = true
      AND operator_user.is_deleted = false
      AND operator_user.is_active = true
    LEFT JOIN app.app_operator_accounts AS account ON account.user_id = waiting.operator_user_id
  `
}

async function scheduleHeads(now: Date, settings: PostReserveSettings, random: () => number): Promise<number> {
  const operators = await findUnscheduledOperators()
  let scheduled = 0
  for (const operator of operators) {
    if (!operator.headId) continue
    const releaseAt = nextReleaseAt({
      now,
      lastAt: operator.lastAt ? new Date(operator.lastAt) : null,
      postsPerDay: postsPerDay(settings),
      personaCountry: operator.personaCountry,
      random,
    })
    const result = await prisma.operatorPostReserve.updateMany({
      where: { id: operator.headId, state: 'queued', releaseAt: null },
      data: { releaseAt },
    })
    scheduled += result.count
  }
  return scheduled
}

type RefillOperator = { operatorUserId: string; waiting: number | bigint }

/** Active operator accounts with room for a whole chunk below the target, emptiest first. */
async function findOperatorsToRefill(target: number, limit: number): Promise<RefillOperator[]> {
  return prisma.$queryRaw<RefillOperator[]>`
    SELECT operator_user.id AS "operatorUserId", COUNT(reserve.id)::int AS waiting
    FROM app.app_users AS operator_user
    LEFT JOIN app.app_operator_post_reserve AS reserve
      ON reserve.operator_user_id = operator_user.id AND reserve.state IN ('review', 'regenerating', 'queued', 'publishing')
    WHERE operator_user.is_operator = true
      AND operator_user.is_deleted = false
      AND operator_user.is_active = true
      AND operator_user.moderation_restricted_at IS NULL
      AND cardinality(operator_user.primary_languages) > 0
      -- A staff account (no persona country, e.g. @admin) is never written for.
      AND EXISTS (SELECT 1 FROM app.app_operator_accounts AS account WHERE account.user_id = operator_user.id AND account.persona_country IS NOT NULL)
    GROUP BY operator_user.id
    HAVING COUNT(reserve.id) <= ${Math.max(0, target - RESERVE_CHUNK_SIZE)}
    ORDER BY COUNT(reserve.id) ASC, operator_user.id ASC
    LIMIT ${limit}
  `
}

/** Who the model writes as, or null for an account that cannot have reserve posts. */
export async function loadReservePersona(operatorUserId: string, now: Date, options: { includeInactive?: boolean } = {}): Promise<ReservePersona | null> {
  const operator = await prisma.user.findFirst({
    where: { id: operatorUserId, isOperator: true, isDeleted: false, ...(options.includeInactive ? {} : { isActive: true }) },
    select: { name: true, bio: true, birthDate: true, locationCity: true, locationCountry: true, primaryLanguages: true, interestLanguages: true, interestLanguageLevels: true, operatorAccount: { select: { personaGender: true } } },
  })
  const language = operator ? sanitizeSttLanguageSelection(operator.primaryLanguages)[0] : null
  if (!operator || !language) return null
  return {
    name: operator.name?.trim() || null,
    bio: operator.bio?.trim() || null,
    age: ageOn(operator.birthDate, now),
    city: operator.locationCity ?? null,
    country: operator.locationCountry ?? null,
    language,
    learning: zipInterestLanguages(operator.interestLanguages, operator.interestLanguageLevels).map((item) => ({ language: item.code, level: item.level })),
    gender: operator.operatorAccount?.personaGender ?? null,
  }
}

/** The account's posts and reserve texts, oldest first, so the model steers away from repeats. */
export async function loadExistingReserveTexts(operatorUserId: string): Promise<string[]> {
  const [reserve, posts] = await Promise.all([
    prisma.operatorPostReserve.findMany({
      where: { operatorUserId, state: { in: ['review', 'regenerating', 'queued', 'publishing', 'published'] } },
      orderBy: { createdAt: 'desc' },
      take: EXISTING_TEXT_SAMPLE,
      select: { text: true },
    }),
    prisma.post.findMany({
      where: { authorId: operatorUserId, OR: [{ isDeleted: null }, { isDeleted: false }] },
      orderBy: { publishedAt: 'desc' },
      take: 20,
      select: { sourceText: true },
    }),
  ])
  return [
    ...posts.map((post) => post.sourceText ?? '').filter(Boolean),
    ...reserve.map((row) => row.text),
  ].reverse()
}

/** Everything on the account's profile, so a rewritten text sounds like this exact person. */
export async function loadReserveTextProfile(operatorUserId: string, persona: ReservePersona) {
  const account = await prisma.user.findUnique({
    where: { id: operatorUserId },
    select: { primaryLanguages: true, interestLanguages: true, interestLanguageLevels: true, operatorAccount: { select: { personaGender: true } } },
  })
  return {
    gender: account?.operatorAccount?.personaGender ?? null,
    age: persona.age,
    city: persona.city,
    country: persona.country,
    bio: persona.bio,
    speaks: account?.primaryLanguages ?? [persona.language],
    learning: account ? zipInterestLanguages(account.interestLanguages, account.interestLanguageLevels).map((item) => ({ language: item.code, level: item.level })) : [],
  }
}

/** The staff-style feedback that makes the model rewrite a post for the photo it really got. */
export const FIT_PHOTO_FEEDBACK = 'The photo was drawn from a reference photo and differs from the one this text was written for: "fixedPhoto" is what it really shows. Write a new text that clearly goes with that photo, as this person would post it with it. Keep the old subject only where it fits the photo; the photo wins. Never claim the photo shows something it does not. When the photo shows writing or study material in the language this person grew up with, do not make it about learning that language.'

/**
 * After a post photo was drawn from a reference-library photo: rewrites the
 * post text to go with what the photo really shows, and stores that photo's
 * description, so a later rewrite keeps fitting it (staff 2026-11-29: many
 * posts did not go with their reference photo). Only while the text is still
 * the one the photo was drawn for. Returns the new text, or null when it was
 * kept. Never throws.
 */
export async function fitReserveTextToPhoto(reserveId: string, photoDescription: string, now: Date = new Date()): Promise<string | null> {
  try {
    const row = await prisma.operatorPostReserve.findUnique({
      where: { id: reserveId },
      select: { text: true, topic: true, language: true, imagePrompt: true, operatorUserId: true },
    })
    if (!row) return null
    const persona = await loadReservePersona(row.operatorUserId, now, { includeInactive: true })
    if (!persona) return null
    const brief = row.imagePrompt ? decodePostPhoto(row.imagePrompt) : null
    const description = photoDescription.replace(/\s+/g, ' ').trim().slice(0, 1200)
    const text = await rewriteReservePostText({
      persona,
      previousText: row.text,
      language: row.language ?? persona.language,
      photo: { kind: brief?.kind ?? 'scene', description },
      feedback: FIT_PHOTO_FEEDBACK,
      existingTexts: await loadExistingReserveTexts(row.operatorUserId),
      seed: row.operatorUserId,
      topic: row.topic,
      profile: await loadReserveTextProfile(row.operatorUserId, persona),
    })
    if (!text) return null
    // The model may answer in the person's own language instead (stored as such, so the card shows the right original).
    const language = languageOfPost(text, row.language ?? persona.language, persona.language)
    const saved = await prisma.operatorPostReserve.updateMany({
      where: { id: reserveId, text: row.text },
      data: {
        text,
        language: language === persona.language ? null : language,
        translations: Prisma.DbNull,
        ...(brief ? { imagePrompt: encodePostPhoto(brief.kind, description, brief.place) } : {}),
      },
    })
    return saved.count > 0 ? text : null
  } catch (error) {
    console.warn('[operator-post-reserve] fit_text_failed', { reserveId, error: error instanceof Error ? error.name : 'unknown' })
    return null
  }
}

/** Write one chunk of latent posts for an account. Returns how many were stored. Never throws. */
export async function refillOperatorReserve(operatorUserId: string, now: Date, random: () => number = Math.random): Promise<number> {
  try {
    const persona = await loadReservePersona(operatorUserId, now)
    if (!persona) return 0
    // Only as many posts as there are reference photos to draw them from.
    const library = await referencePostKinds(operatorUserId)
    if (!library.kinds.length) return 0
    const language = persona.language
    const existingTexts = await loadExistingReserveTexts(operatorUserId)

    const generated = (await generateReservePosts({
      persona,
      topics: pickReserveTopics(Math.min(RESERVE_CHUNK_SIZE, library.photos), random, reservePosterProfile(operatorUserId).topicFactors, { korea: !isKoreaCountry(persona.country) }),
      existingTexts,
      random,
      seed: operatorUserId,
      photoKinds: library.kinds,
    })).filter((post) => post.imagePrompt)
    if (generated.length === 0) return 0
    const created = await prisma.operatorPostReserve.createMany({
      data: generated.map((post) => ({
        operatorUserId,
        text: post.text,
        topic: post.topic,
        language: post.language === language ? null : post.language,
        imagePrompt: post.imagePrompt,
      })),
    })
    return created.count
  } catch (error) {
    console.warn('[operator-post-reserve] refill_failed', {
      operatorUserId,
      error: error instanceof Error ? (error as { code?: string }).code ?? error.name : 'unknown',
    })
    return 0
  }
}

/** One worker run. Does nothing (one settings read) while the reserve is off. */
export async function runOperatorPostReserve(options: { now?: () => Date; random?: () => number } = {}): Promise<ReserveRunSummary> {
  const now = options.now ?? (() => new Date())
  const random = options.random ?? Math.random
  const settings = await getPostReserveSettings()
  const summary: ReserveRunSummary = { enabled: settings.enabled, released: 0, releaseFailed: 0, scheduled: 0, refilledAccounts: 0, generated: 0 }
  // Posts staff scheduled in review go out at their time, whether or not the automatic queue is on.
  for (const row of await claimDueReservePosts(now(), RESERVE_MAX_RELEASES_PER_RUN, 'scheduled')) {
    if (await releaseOne(row, now(), 'scheduled')) summary.released += 1
    else summary.releaseFailed += 1
  }
  if (!settings.enabled) return summary

  await requeueStale(now())
  const due = await claimDueReservePosts(now(), RESERVE_MAX_RELEASES_PER_RUN)
  for (const row of due) {
    if (await releaseOne(row, now())) summary.released += 1
    else summary.releaseFailed += 1
  }
  summary.scheduled = await scheduleHeads(now(), settings, random)

  const toRefill = await findOperatorsToRefill(settings.targetPerOperator, RESERVE_REFILL_ACCOUNTS_PER_RUN)
  const counts = await Promise.all(toRefill.map((operator) => refillOperatorReserve(operator.operatorUserId, now(), random)))
  summary.refilledAccounts = counts.filter((count) => count > 0).length
  summary.generated = counts.reduce((total, count) => total + count, 0)
  return summary
}

/**
 * Manual refill (the "지금 채우기" button): one chunk for up to `limit` accounts
 * below the target, whether or not the automatic rule is on.
 */
export async function refillReserveNow(limit: number = RESERVE_REFILL_ACCOUNTS_PER_RUN, now: Date = new Date()): Promise<{ accounts: number; generated: number }> {
  const settings = await getPostReserveSettings()
  const toRefill = await findOperatorsToRefill(settings.targetPerOperator, Math.max(1, Math.min(10, limit)))
  const counts = await Promise.all(toRefill.map((operator) => refillOperatorReserve(operator.operatorUserId, now)))
  return { accounts: counts.filter((count) => count > 0).length, generated: counts.reduce((total, count) => total + count, 0) }
}

export type PublishNowResult = { ok: true; postId: string | null } | { ok: false; error: 'reserve_empty' | 'publish_failed' }

/**
 * Manual release (the "지금 1개 올리기" button): publishes the account's oldest
 * waiting reserve post right away, whether or not the automatic rule is on.
 */
export async function publishNextReservePost(operatorUserId: string, now: Date = new Date()): Promise<PublishNowResult> {
  const head = await prisma.operatorPostReserve.findFirst({
    where: { operatorUserId, state: 'queued' },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true },
  })
  if (!head) return { ok: false, error: 'reserve_empty' }
  return publishReservePostNow(head.id, 'queued', now)
}

/**
 * Publishes one reserve post in `fromState` right away (staff review's "게시"
 * takes it from `review`). `reserve_empty` when it is no longer in that state.
 * With `background`, answers as soon as the post is claimed (postId null) and
 * finishes in the background: language detection and translation go through
 * the ChatGPT pool and can take minutes, longer than the HTTP proxy waits.
 * A failure there puts the post back in review with the error.
 */
export async function publishReservePostNow(
  reserveId: string,
  fromState: 'queued' | 'review',
  now: Date = new Date(),
  options: { background?: boolean } = {},
): Promise<PublishNowResult> {
  // Same atomic claim as the worker, so a tick racing this click cannot publish it twice.
  // From review, release_at holds the time staff set (if any): it is handed to
  // the publish and cleared, since a publish taken from review carries none.
  const claimed = await prisma.$queryRaw<ClaimedReservePost[]>`
    WITH target AS (
      SELECT id, release_at FROM app.app_operator_post_reserve
      WHERE id = ${reserveId} AND state = ${fromState}
      FOR UPDATE
    )
    UPDATE app.app_operator_post_reserve AS reserve
    SET state = 'publishing', attempts = reserve.attempts + 1, updated_at = ${sqlUtcTimestamp(now)},
      release_at = CASE WHEN ${fromState}::text = 'review' THEN NULL ELSE reserve.release_at END
    FROM target
    WHERE reserve.id = target.id AND reserve.state = ${fromState}
    RETURNING reserve.id, reserve.operator_user_id AS "operatorUserId", reserve.text, reserve.topic, reserve.attempts, reserve.language, reserve.translations,
      reserve.image_prompt AS "imagePrompt", reserve.image_object_key AS "imageObjectKey", reserve.image_width AS "imageWidth",
      reserve.image_height AS "imageHeight", reserve.extra_images AS "extraImages", reserve.created_at AS "createdAt",
      CASE WHEN ${fromState}::text = 'review' THEN target.release_at ELSE NULL END AS "chosenAt"
  `
  if (!claimed[0]) return { ok: false, error: 'reserve_empty' }
  if (options.background) {
    void releaseOne(claimed[0], now, fromState).catch(() => {})
    return { ok: true, postId: null }
  }
  if (!(await releaseOne(claimed[0], now, fromState))) return { ok: false, error: 'publish_failed' }
  const row = await prisma.operatorPostReserve.findUnique({ where: { id: reserveId }, select: { postId: true } })
  return { ok: true, postId: row?.postId ?? null }
}

export type PostReserveStats = {
  operators: number
  waiting: number
  published: number
  failed: number
  publishedLast24h: number
  /** Accounts still below the target (being filled). */
  operatorsBelowTarget: number
}

/** Numbers for the settings page. */
export async function getPostReserveStats(target: number, now: Date = new Date()): Promise<PostReserveStats> {
  const [operators, byState, publishedLast24h, full] = await Promise.all([
    prisma.user.count({ where: { isOperator: true, isDeleted: false, isActive: true } }),
    prisma.operatorPostReserve.groupBy({ by: ['state'], _count: { _all: true } }),
    prisma.operatorPostReserve.count({ where: { state: 'published', updatedAt: { gte: new Date(now.getTime() - 24 * 60 * 60_000) } } }),
    prisma.$queryRaw<Array<{ count: number | bigint }>>`
      SELECT COUNT(*)::int AS count FROM (
        SELECT reserve.operator_user_id
        FROM app.app_operator_post_reserve AS reserve
        JOIN app.app_users AS operator_user
          ON operator_user.id = reserve.operator_user_id
          AND operator_user.is_operator = true AND operator_user.is_deleted = false AND operator_user.is_active = true
        WHERE reserve.state IN ('queued', 'publishing')
        GROUP BY reserve.operator_user_id
        HAVING COUNT(*) > ${Math.max(0, target - RESERVE_CHUNK_SIZE)}
      ) AS filled
    `,
  ])
  const count = (state: string) => byState.find((row) => row.state === state)?._count._all ?? 0
  return {
    operators,
    waiting: count('queued') + count('publishing'),
    published: count('published'),
    failed: count('failed'),
    publishedLast24h,
    operatorsBelowTarget: Math.max(0, operators - Number(full[0]?.count ?? 0)),
  }
}
