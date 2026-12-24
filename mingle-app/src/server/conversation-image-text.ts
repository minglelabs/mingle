/**
 * Background jobs and read model for the photo text translation overlay.
 *
 * State lives in the DB (ProfileBio claim/deadline pattern) because after()
 * work is lost on a redeploy: every attempt is claimed with a conditional
 * update that sets a fresh attemptId and a deadline, a stale claim (deadline
 * passed) can be reclaimed, and results are written only while the attemptId
 * still matches. OCR and each translation language get at most 3 attempts.
 * A failed attempt becomes retryable after a short cooldown, so one provider
 * outage does not use up all attempts within a few polls.
 */

import { randomUUID } from 'node:crypto'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { chargeCoinUsageSafely } from '@/server/coins/wallet'
import { listConversationTranslationLanguagesBySessionKey } from '@/lib/app-conversations'
import { getSiblingChineseVariant, toChineseVariant } from '@/lib/chinese-variant'
import {
  CONVERSATION_IMAGE_TEXT_POLL_MS,
  CONVERSATION_IMAGE_TEXT_JOB_DEADLINE_MS,
  blockNeedsTranslation,
  languageHasTextToTranslate,
  normalizeImageTextLanguageList,
  parseConversationImageTextResponse,
  type ConversationImageTextBlock,
  type ConversationImageTextResponse,
  type ConversationImageTextStatus,
  type ConversationImageTextTranslation,
} from '@/lib/conversation-image-text'
import { localizeChineseText } from '@/server/chinese-script-conversion'
import { getConversationImage } from '@/server/conversation-image-storage'
import { getPostImage } from '@/server/posts/post-image-storage'
import {
  ConversationImageTextProviderError,
  conversationImageTextProviderForModel,
  extractConversationImageText,
  finalizeConversationImageTextBlocks,
  translateConversationImageTextBlocks,
  type ConversationImageTextUsage,
} from '@/server/conversation-image-text-provider'

export const CONVERSATION_IMAGE_TEXT_MAX_OCR_ATTEMPTS = 3
export const CONVERSATION_IMAGE_TEXT_MAX_TRANSLATION_ATTEMPTS = 3
export { CONVERSATION_IMAGE_TEXT_JOB_DEADLINE_MS }
/** A failed attempt may be retried after this long. */
export const CONVERSATION_IMAGE_TEXT_RETRY_DELAY_MS = 5_000
/** Provider work in flight per process (OCR and translations together). */
export const CONVERSATION_IMAGE_TEXT_CONCURRENCY = 4
// Provider calls stop before the claim goes stale, so a slow attempt is not raced by a reclaim.
const PROVIDER_BUDGET_MS = CONVERSATION_IMAGE_TEXT_JOB_DEADLINE_MS - 5_000

type ImageTextDbStatus = 'queued' | 'running' | 'ready' | 'empty' | 'failed'
type TranslationDbStatus = 'running' | 'ready' | 'failed'

const DISABLED_FLAG_VALUES = new Set(['false', '0', 'off', 'no'])

/**
 * Kill switch: CONVERSATION_IMAGE_TEXT_ENABLED=false stops every job and makes
 * the GET answer `disabled`. Without GEMINI_API_KEY (translation, and the OCR
 * fallback) the feature is disabled too: every attempt would fail and use up
 * the photo's attempts.
 */
export function isConversationImageTextEnabled(): boolean {
  const flag = (process.env.CONVERSATION_IMAGE_TEXT_ENABLED || '').trim().toLowerCase()
  if (DISABLED_FLAG_VALUES.has(flag)) return false
  return Boolean((process.env.GEMINI_API_KEY || '').trim())
}

function createLimiter(limit: number) {
  let active = 0
  const queue: Array<() => void> = []
  const pump = () => {
    while (active < limit && queue.length > 0) {
      const start = queue.shift()
      if (!start) break
      active += 1
      start()
    }
  }
  return function runLimited<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      queue.push(() => {
        Promise.resolve()
          .then(task)
          .then(resolve, reject)
          .finally(() => {
            active -= 1
            pump()
          })
      })
      pump()
    })
  }
}

const runLimited = createLimiter(CONVERSATION_IMAGE_TEXT_CONCURRENCY)
// Jobs already queued or running in this process. The DB claim is the real
// guard; this only stops repeated polls from queueing duplicate no-op tasks.
const inFlight = new Set<string>()

function imageJobKey(messageId: string) {
  return `image:${messageId}`
}

function translationJobKey(messageId: string, language: string) {
  return `translation:${messageId}:${language}`
}

function describeError(error: unknown): string {
  if (error instanceof ConversationImageTextProviderError) return error.status ? `${error.code}_${error.status}` : error.code
  const raw = error instanceof Error ? (error.name && error.name !== 'Error' ? error.name : error.message) : 'unknown'
  return raw.replace(/[^\w.-]+/g, '_').slice(0, 64) || 'unknown'
}

function billedOutputTokens(usage: ConversationImageTextUsage): number {
  return usage.outputTokens + usage.thoughtTokens
}

/** Stored blocks, re-validated with the client's own parser so a response always parses. */
function readStoredBlocks(value: Prisma.JsonValue | null | undefined): ConversationImageTextBlock[] {
  const parsed = parseConversationImageTextResponse({ status: 'ready', blocks: Array.isArray(value) ? value : [], translations: [] })
  return parsed?.blocks ?? []
}

function readStoredTexts(value: Prisma.JsonValue | null | undefined): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const texts: Record<string, string> = {}
  for (const [id, text] of Object.entries(value)) {
    if (typeof text === 'string' && text.trim()) texts[id] = text
  }
  return texts
}

/** The language with the most characters among the blocks, for analytics. */
export function dominantSourceLanguage(blocks: readonly ConversationImageTextBlock[]): string | null {
  const totals = new Map<string, number>()
  for (const block of blocks) {
    if (!block.sourceLanguage) continue
    totals.set(block.sourceLanguage, (totals.get(block.sourceLanguage) ?? 0) + Array.from(block.text).length)
  }
  let best: string | null = null
  let bestCount = 0
  for (const [language, count] of totals) {
    if (count > bestCount) {
      best = language
      bestCount = count
    }
  }
  return best
}

// ---------------------------------------------------------------------------
// Where the state is kept
// ---------------------------------------------------------------------------

type JobRowWhere = { attemptId?: string; status?: string }

/**
 * The rows of one kind of photo. The id is the message id for a chat photo and
 * the stored object key for a post photo; everything else about a job is the same.
 */
export type ImageTextStore = {
  ensureImage: (id: string) => Promise<void>
  claimImage: (id: string, claim: { attemptId: string; now: Date; deadlineAt: Date }) => Promise<boolean>
  /** Writes only while the claim still holds; false when it was lost. */
  updateImage: (id: string, where: JobRowWhere, data: Prisma.AppMessageImageTextUpdateManyMutationInput) => Promise<boolean>
  findImage: (id: string) => Promise<{ status: string; blocks: Prisma.JsonValue | null } | null>
  claimTranslation: (id: string, language: string, claim: { attemptId: string; now: Date; deadlineAt: Date }) => Promise<boolean>
  updateTranslation: (id: string, language: string, where: JobRowWhere, data: Prisma.AppMessageImageTextTranslationUpdateManyMutationInput) => Promise<boolean>
  findTranslation: (id: string, language: string) => Promise<{ status: string; texts: Prisma.JsonValue | null; derivedFrom: string | null } | null>
  read: (id: string, languages: readonly string[]) => Promise<StoredConversationImageText | null>
}

const IMAGE_SELECT = { status: true, blocks: true } as const
const TRANSLATION_SELECT = { status: true, texts: true, derivedFrom: true } as const

/** A queued job, or a failed/stale one under the attempt limit. */
function claimableImage(now: Date) {
  return {
    attemptCount: { lt: CONVERSATION_IMAGE_TEXT_MAX_OCR_ATTEMPTS },
    OR: [
      { status: 'queued' },
      { status: { in: ['running', 'failed'] }, deadlineAt: { lt: now } },
    ],
  }
}

/** A failed/stale translation under the attempt limit. */
function claimableTranslation(now: Date) {
  return {
    attemptCount: { lt: CONVERSATION_IMAGE_TEXT_MAX_TRANSLATION_ATTEMPTS },
    status: { in: ['running', 'failed'] },
    deadlineAt: { lt: now },
  }
}

function claimData({ attemptId, deadlineAt }: { attemptId: string; deadlineAt: Date }) {
  return { status: 'running', attemptId, attemptCount: { increment: 1 }, deadlineAt, errorCode: null }
}

function readSelect(languages: readonly string[]) {
  return {
    status: true,
    attemptCount: true,
    deadlineAt: true,
    blocks: true,
    translations: {
      where: { language: { in: [...languages] } },
      select: { language: true, status: true, attemptCount: true, deadlineAt: true, texts: true },
    },
  } satisfies Prisma.AppMessageImageTextSelect & Prisma.PostImageTextSelect
}

/** Chat photos. `imageSha256` is needed only by the job that may create the row. */
function messageImageStore(imageSha256 = ''): ImageTextStore {
  const image = prisma.appMessageImageText
  const translation = prisma.appMessageImageTextTranslation
  return {
    ensureImage: async messageId => {
      await image.createMany({ data: [{ messageId, imageSha256, status: 'queued', deadlineAt: new Date() }], skipDuplicates: true })
    },
    claimImage: async (messageId, claim) => (await image.updateMany({ where: { messageId, ...claimableImage(claim.now) }, data: claimData(claim) })).count > 0,
    updateImage: async (messageId, where, data) => (await image.updateMany({ where: { messageId, ...where }, data })).count > 0,
    findImage: messageId => image.findUnique({ where: { messageId }, select: IMAGE_SELECT }),
    claimTranslation: async (messageId, language, claim) => {
      const created = await translation.createMany({
        data: [{ messageId, language, status: 'running', attemptId: claim.attemptId, attemptCount: 1, deadlineAt: claim.deadlineAt }],
        skipDuplicates: true,
      })
      if (created.count) return true
      return (await translation.updateMany({ where: { messageId, language, ...claimableTranslation(claim.now) }, data: claimData(claim) })).count > 0
    },
    updateTranslation: async (messageId, language, where, data) => (await translation.updateMany({ where: { messageId, language, ...where }, data })).count > 0,
    findTranslation: (messageId, language) => translation.findUnique({ where: { messageId_language: { messageId, language } }, select: TRANSLATION_SELECT }),
    read: (messageId, languages) => image.findUnique({ where: { messageId }, select: readSelect(languages) }),
  }
}

/** Post photos. `postId` is needed only by the job that may create the row. */
function postImageStore(postId = ''): ImageTextStore {
  const image = prisma.postImageText
  const translation = prisma.postImageTextTranslation
  return {
    ensureImage: async imageKey => {
      await image.createMany({ data: [{ imageKey, postId, status: 'queued', deadlineAt: new Date() }], skipDuplicates: true })
    },
    claimImage: async (imageKey, claim) => (await image.updateMany({ where: { imageKey, ...claimableImage(claim.now) }, data: claimData(claim) })).count > 0,
    updateImage: async (imageKey, where, data) => (await image.updateMany({ where: { imageKey, ...where }, data })).count > 0,
    findImage: imageKey => image.findUnique({ where: { imageKey }, select: IMAGE_SELECT }),
    claimTranslation: async (imageKey, language, claim) => {
      const created = await translation.createMany({
        data: [{ imageKey, language, status: 'running', attemptId: claim.attemptId, attemptCount: 1, deadlineAt: claim.deadlineAt }],
        skipDuplicates: true,
      })
      if (created.count) return true
      return (await translation.updateMany({ where: { imageKey, language, ...claimableTranslation(claim.now) }, data: claimData(claim) })).count > 0
    },
    updateTranslation: async (imageKey, language, where, data) => (await translation.updateMany({ where: { imageKey, language, ...where }, data })).count > 0,
    findTranslation: (imageKey, language) => translation.findUnique({ where: { imageKey_language: { imageKey, language } }, select: TRANSLATION_SELECT }),
    read: (imageKey, languages) => image.findUnique({ where: { imageKey }, select: readSelect(languages) }),
  }
}

// ---------------------------------------------------------------------------
// OCR job
// ---------------------------------------------------------------------------

export type ConversationImageTextJobInput = {
  messageId: string
  sessionKey: string
  /** metadata.image.sha256 of the message. */
  imageSha256: string
  /** metadata.image.objectKey, used when `jpeg` is not in memory (old photos, retries). */
  objectKey: string
  /** The stored JPEG when the caller still has it (the upload request). */
  jpeg?: Uint8Array | null
  /** Who pays coins for this work: the uploader, or the viewer who asked for the text. */
  billedUserId?: string | null
}

/** One charge per photo (OCR) and per photo+language (translation), whoever triggered it first. */
async function chargeImageTextUsage(input: {
  billedUserId?: string | null
  messageId: string
  sessionKey?: string | null
  step: string
  provider: string
  model: string | null
  usage: ConversationImageTextUsage | null
  image?: boolean
}) {
  if (!input.billedUserId || !input.usage) return
  await chargeCoinUsageSafely({
    userId: input.billedUserId,
    kind: 'image_text',
    units: {
      input_token: input.usage.inputTokens,
      output_token: billedOutputTokens(input.usage),
      ...(input.image ? { image: 1 } : {}),
    },
    model: input.model,
    provider: input.provider,
    messageId: input.messageId,
    sessionKey: input.sessionKey ?? null,
    idempotencyKey: `image_text:${input.step}:${input.messageId}`,
  })
}

function newClaim() {
  const now = new Date()
  return { attemptId: randomUUID(), now, deadlineAt: new Date(now.getTime() + CONVERSATION_IMAGE_TEXT_JOB_DEADLINE_MS) }
}

type OcrTask = {
  /** Message id or stored object key: see ImageTextStore. */
  id: string
  store: ImageTextStore
  loadImage: () => Promise<Uint8Array>
  billing: ImageTextBilling
}

/** Creates the job row if needed, claims it and reads the photo. Null when another attempt has it or it failed. */
async function runOcrTask(task: OcrTask): Promise<ConversationImageTextBlock[] | null> {
  const key = imageJobKey(task.id)
  if (inFlight.has(key)) return null
  inFlight.add(key)
  try {
    return await runLimited(async () => {
      await task.store.ensureImage(task.id)
      const claim = newClaim()
      return await task.store.claimImage(task.id, claim) ? performImageTextAttempt(task, claim.attemptId) : null
    })
  } catch (error) {
    console.error('[conversation-image-text] ocr job failed', describeError(error))
    return null
  } finally {
    inFlight.delete(key)
  }
}

/** Runs one claimed OCR attempt. Returns the stored blocks when this attempt's result was written. */
async function performImageTextAttempt({ id, store, loadImage, billing }: OcrTask, attemptId: string): Promise<ConversationImageTextBlock[] | null> {
  const where = { attemptId, status: 'running' satisfies ImageTextDbStatus }
  try {
    const result = await extractConversationImageText(await loadImage(), { signal: AbortSignal.timeout(PROVIDER_BUDGET_MS) })
    const blocks = finalizeConversationImageTextBlocks(result.blocks)
    const status: ImageTextDbStatus = blocks.length ? 'ready' : 'empty'
    const written = await store.updateImage(id, where, {
      status,
      blocks: blocks as unknown as Prisma.InputJsonValue,
      sourceLanguage: dominantSourceLanguage(blocks),
      provider: conversationImageTextProviderForModel(result.model),
      model: result.model,
      promptTokens: result.usage.inputTokens,
      completionTokens: billedOutputTokens(result.usage),
      errorCode: null,
    })
    if (!written) return null
    await chargeImageTextUsage({
      ...billing,
      messageId: id,
      step: 'ocr',
      provider: conversationImageTextProviderForModel(result.model),
      model: result.model,
      usage: result.usage,
      image: true,
    })
    return blocks
  } catch (error) {
    const code = describeError(error)
    console.warn('[conversation-image-text] ocr attempt failed', { code })
    await store.updateImage(id, where, {
      status: 'failed' satisfies ImageTextDbStatus, errorCode: code, deadlineAt: new Date(Date.now() + CONVERSATION_IMAGE_TEXT_RETRY_DELAY_MS),
    }).catch(() => {})
    return null
  }
}

/**
 * OCR for one photo message, then eager translations into the room's
 * languages at that moment. Idempotent across callers and processes (DB
 * claim). Never throws: a missing table or a provider failure only logs.
 */
export async function runConversationImageTextJob(job: ConversationImageTextJobInput): Promise<void> {
  if (!isConversationImageTextEnabled()) return
  const ready = await runOcrTask({
    id: job.messageId,
    store: messageImageStore(job.imageSha256),
    loadImage: async () => job.jpeg ?? await getConversationImage(job.objectKey),
    billing: { billedUserId: job.billedUserId, sessionKey: job.sessionKey },
  })
  if (!ready?.length) return
  try {
    const room = await listConversationTranslationLanguagesBySessionKey(job.sessionKey)
    const languages = normalizeImageTextLanguageList(room.languages).filter(language => languageHasTextToTranslate(ready, language))
    if (languages.length) {
      await runConversationImageTextTranslations({
        messageId: job.messageId,
        languages,
        billedUserId: job.billedUserId,
        sessionKey: job.sessionKey,
      })
    }
  } catch (error) {
    console.error('[conversation-image-text] eager translation failed', describeError(error))
  }
}

// ---------------------------------------------------------------------------
// Translations
// ---------------------------------------------------------------------------

type TranslationOutcome = {
  texts: Record<string, string>
  derivedFrom: string | null
  provider: string
  model: string | null
  usage: ConversationImageTextUsage | null
}

/**
 * zh-CN and zh-TW are one script conversion apart, never a translation: a
 * block written in the other variant is converted, and the rest is converted
 * from the other variant's finished translation when there is one.
 */
async function translateBlocksInto(store: ImageTextStore, id: string, language: string, blocks: ConversationImageTextBlock[], signal: AbortSignal): Promise<TranslationOutcome> {
  const variant = toChineseVariant(language)
  if (!variant) {
    const result = await translateConversationImageTextBlocks(blocks, language, { signal })
    return { texts: result.texts, derivedFrom: null, provider: 'gemini', model: result.model, usage: result.usage }
  }
  const sibling = getSiblingChineseVariant(variant)
  const texts: Record<string, string> = {}
  const rest: ConversationImageTextBlock[] = []
  for (const block of blocks) {
    if (block.sourceLanguage === sibling) texts[block.id] = localizeChineseText(block.text, variant)
    else rest.push(block)
  }
  if (!rest.length) return { texts, derivedFrom: null, provider: 'opencc', model: null, usage: null }
  const siblingRow = await store.findTranslation(id, sibling)
  if (siblingRow?.status === 'ready' && !siblingRow.derivedFrom) {
    const siblingTexts = readStoredTexts(siblingRow.texts)
    for (const block of rest) {
      const source = siblingTexts[block.id]
      if (source) texts[block.id] = localizeChineseText(source, variant)
    }
    return { texts, derivedFrom: sibling, provider: 'opencc', model: null, usage: null }
  }
  const result = await translateConversationImageTextBlocks(rest, language, { signal })
  return { texts: { ...texts, ...result.texts }, derivedFrom: null, provider: 'gemini', model: result.model, usage: result.usage }
}

async function performTranslationAttempt(
  store: ImageTextStore,
  id: string,
  language: string,
  blocks: ConversationImageTextBlock[],
  attemptId: string,
  billing: ImageTextBilling,
) {
  const where = { attemptId, status: 'running' satisfies TranslationDbStatus }
  try {
    const outcome = await translateBlocksInto(store, id, language, blocks, AbortSignal.timeout(PROVIDER_BUDGET_MS))
    const written = await store.updateTranslation(id, language, where, {
      status: 'ready' satisfies TranslationDbStatus,
      texts: outcome.texts,
      derivedFrom: outcome.derivedFrom,
      provider: outcome.provider,
      model: outcome.model,
      promptTokens: outcome.usage?.inputTokens ?? null,
      completionTokens: outcome.usage ? billedOutputTokens(outcome.usage) : null,
      errorCode: null,
    })
    if (written) {
      await chargeImageTextUsage({
        ...billing,
        messageId: id,
        step: `translation:${language}`,
        provider: outcome.provider,
        model: outcome.model,
        usage: outcome.usage,
      })
    }
  } catch (error) {
    const code = describeError(error)
    console.warn('[conversation-image-text] translation attempt failed', { code, language })
    await store.updateTranslation(id, language, where, {
      status: 'failed' satisfies TranslationDbStatus, errorCode: code, deadlineAt: new Date(Date.now() + CONVERSATION_IMAGE_TEXT_RETRY_DELAY_MS),
    }).catch(() => {})
  }
}

type ImageTextBilling = { billedUserId?: string | null; sessionKey?: string | null }

async function runTranslationTask(store: ImageTextStore, id: string, language: string, billing: ImageTextBilling) {
  const image = await store.findImage(id)
  if (image?.status !== 'ready') return
  // Only blocks not already in the target language are sent (same-language skip).
  const blocks = readStoredBlocks(image.blocks).filter(block => blockNeedsTranslation(block, language))
  if (!blocks.length) return
  const claim = newClaim()
  if (await store.claimTranslation(id, language, claim)) await performTranslationAttempt(store, id, language, blocks, claim.attemptId, billing)
}

/** Both Chinese variants share one lane, so the second waits for the first and is converted from it. */
function buildTranslationLanes(languages: readonly string[]): string[][] {
  const lanes: string[][] = []
  let chineseLane: string[] | null = null
  for (const language of languages) {
    if (!toChineseVariant(language)) {
      lanes.push([language])
    } else if (chineseLane) {
      chineseLane.push(language)
    } else {
      chineseLane = [language]
      lanes.push(chineseLane)
    }
  }
  return lanes
}

/**
 * Translates a ready photo's text into each language that has text to
 * translate and no finished (or running) translation yet. Never throws.
 */
export async function runConversationImageTextTranslations(
  input: { messageId: string; languages: readonly string[] } & ImageTextBilling,
): Promise<void> {
  await runTranslations(messageImageStore(), input.messageId, input.languages, {
    billedUserId: input.billedUserId,
    sessionKey: input.sessionKey,
  })
}

async function runTranslations(store: ImageTextStore, id: string, requested: readonly string[], billing: ImageTextBilling): Promise<void> {
  if (!isConversationImageTextEnabled()) return
  const languages = normalizeImageTextLanguageList(requested)
    .filter(language => !inFlight.has(translationJobKey(id, language)))
  for (const language of languages) inFlight.add(translationJobKey(id, language))
  await Promise.all(buildTranslationLanes(languages).map(async lane => {
    for (const language of lane) {
      try {
        await runLimited(() => runTranslationTask(store, id, language, billing))
      } catch (error) {
        console.error('[conversation-image-text] translation job failed', describeError(error))
      } finally {
        inFlight.delete(translationJobKey(id, language))
      }
    }
  }))
}

// ---------------------------------------------------------------------------
// Photos of posts
// ---------------------------------------------------------------------------

/**
 * Reads a post photo's text, then translates it into the languages the viewer
 * asked for. The result is shared by everyone who opens the photo, and nobody
 * pays for it (like "See translation" under a post). Never throws.
 */
export async function runPostImageTextJob(job: { imageKey: string; postId: string; languages: readonly string[] }): Promise<void> {
  if (!isConversationImageTextEnabled()) return
  const store = postImageStore(job.postId)
  const ready = await runOcrTask({ id: job.imageKey, store, loadImage: () => getPostImage(job.imageKey), billing: {} })
  if (!ready?.length) return
  const languages = normalizeImageTextLanguageList(job.languages).filter(language => languageHasTextToTranslate(ready, language))
  if (languages.length) await runTranslations(store, job.imageKey, languages, {})
}

export async function runPostImageTextTranslations(input: { imageKey: string; languages: readonly string[] }): Promise<void> {
  await runTranslations(postImageStore(), input.imageKey, input.languages, {})
}

/** As readConversationImageTextState, for a post photo. */
export async function readPostImageTextState(imageKey: string, languages: readonly string[]): Promise<ConversationImageTextReadResult> {
  return mapConversationImageTextState(await postImageStore().read(imageKey, languages), languages)
}

// ---------------------------------------------------------------------------
// Read model
// ---------------------------------------------------------------------------

type AttemptRow = { status: string; attemptCount: number; deadlineAt: Date }

export type StoredConversationImageText = AttemptRow & {
  blocks: Prisma.JsonValue | null
  translations: Array<AttemptRow & { language: string; texts: Prisma.JsonValue | null }>
}

export type ConversationImageTextReadResult = {
  response: ConversationImageTextResponse
  /** Schedule runConversationImageTextJob: no job yet, an unclaimed one, or a retryable attempt. */
  runImageJob: boolean
  /** Languages to hand to runConversationImageTextTranslations. */
  translateLanguages: string[]
}

/** 'wait' = in progress or cooling down, 'retry' = claimable now, 'failed' = attempts used up. */
function attemptState(row: AttemptRow, maxAttempts: number, now: Date): 'wait' | 'retry' | 'failed' {
  if (row.status === 'queued') return 'retry'
  if (row.status !== 'running' && row.status !== 'failed') return 'failed'
  const expired = row.deadlineAt.getTime() < now.getTime()
  if (row.status === 'running' && !expired) return 'wait'
  if (row.attemptCount >= maxAttempts) return 'failed'
  return expired ? 'retry' : 'wait'
}

function statusResponse(status: ConversationImageTextStatus): ConversationImageTextResponse {
  return status === 'pending'
    ? { status, blocks: [], translations: [], retryAfterMs: CONVERSATION_IMAGE_TEXT_POLL_MS }
    : { status, blocks: [], translations: [] }
}

/** Pure mapping from DB rows to the contract response plus the side effects the GET should schedule. */
export function mapConversationImageTextState(
  row: StoredConversationImageText | null,
  languages: readonly string[],
  now: Date = new Date(),
): ConversationImageTextReadResult {
  if (!row) return { response: statusResponse('pending'), runImageJob: true, translateLanguages: [] }
  if (row.status === 'empty') return { response: statusResponse('empty'), runImageJob: false, translateLanguages: [] }
  if (row.status !== 'ready') {
    const state = attemptState(row, CONVERSATION_IMAGE_TEXT_MAX_OCR_ATTEMPTS, now)
    return state === 'failed'
      ? { response: statusResponse('failed'), runImageJob: false, translateLanguages: [] }
      : { response: statusResponse('pending'), runImageJob: state === 'retry', translateLanguages: [] }
  }
  const blocks = readStoredBlocks(row.blocks)
  if (!blocks.length) return { response: statusResponse('empty'), runImageJob: false, translateLanguages: [] }

  const translations: ConversationImageTextTranslation[] = []
  const translateLanguages: string[] = []
  for (const language of languages) {
    if (!languageHasTextToTranslate(blocks, language)) continue
    const stored = row.translations.find(entry => entry.language === language)
    if (stored?.status === 'ready') {
      const storedTexts = readStoredTexts(stored.texts)
      const texts: Record<string, string> = {}
      for (const block of blocks) {
        if (blockNeedsTranslation(block, language) && storedTexts[block.id]) texts[block.id] = storedTexts[block.id]
      }
      translations.push({ language, status: 'ready', texts })
      continue
    }
    const state = stored ? attemptState(stored, CONVERSATION_IMAGE_TEXT_MAX_TRANSLATION_ATTEMPTS, now) : 'retry'
    if (state === 'retry') translateLanguages.push(language)
    translations.push({ language, status: state === 'failed' ? 'failed' : 'pending', texts: {} })
  }
  const pending = translations.some(entry => entry.status === 'pending')
  return {
    response: { status: 'ready', blocks, translations, ...(pending ? { retryAfterMs: CONVERSATION_IMAGE_TEXT_POLL_MS } : {}) },
    runImageJob: false,
    translateLanguages,
  }
}

/** Reads the job and the requested languages' translations; `languages` must already be normalized. */
export async function readConversationImageTextState(messageId: string, languages: readonly string[]): Promise<ConversationImageTextReadResult> {
  return mapConversationImageTextState(await messageImageStore().read(messageId, languages), languages)
}
