import { beginFinalize, type FinalizeResult } from '@/server/translation/finalize-outcomes'
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import {
  ensureTrackingContext,
  sanitizeNonNegativeInt,
} from '@/lib/app-analytics'
import { getAuthOptions } from '@/lib/auth-options'
import { requestAllowsLegacyAnonymousUser } from '@/lib/request-user-identity'
import { EXPECTED_ACCOUNT_HEADER, matchesExpectedAccount } from '@/lib/request-account-guard'
import { prisma } from '@/lib/prisma'
import { classifyChineseLanguage } from '@/lib/chinese-variant'
import { normalizeChineseContent } from '@/server/chinese-script-conversion'
import { synthesizeSpeech } from '@/server/api/shared/tts-provider'
import {
  buildFallbackTranslationsFromCurrentTurnPreviousState,
  normalizeLang,
  normalizeSelectedLanguages,
  normalizeTargetLanguages,
  parseCurrentTurnPreviousState,
  parseConversationContext,
  parseImmediatePreviousTurn,
  type CurrentTurnPreviousState,
  type RecentTurnContext,
} from '@/app/api/translate/finalize/utils'
import { shouldRedetectFinalizeSourceLanguage } from '@/lib/api-contract'
import {
  findOwnSelectedLanguage,
  isLikelyMixedUtterance,
  parseSttLanguageLabels,
  resolveSingleLabelTargetLanguages,
  singleLabelResultDisagrees,
} from '@/lib/stt-language-labels'
import {
  buildInterimTailPartialTranslations,
  extendFixedSource,
  isSafeInterimCut,
  joinTailDisplay,
  joinTailTranslations,
  matchTailCutAfter,
  parseBubbleTail,
  planBubbleTail,
  settleInterimCut,
  type BubbleTailPlan,
} from '@/lib/bubble-tail'
import {
  normalizeSelectableTranslationModel,
  resolveDefaultSelectableTranslationModel,
  type UserSelectableTranslationModel,
} from '@/lib/translation-models'
import {
  type TranslationProvider,
  type TranslationUsage,
  type TranslationEngineResult,
  type TranslationProviderConfig,
  type TranslateContext,
  resolveTranslationProviderConfig,
  resolveActiveProviderRateLimitCooldownMs,
  rememberProviderRateLimitCooldown,
  requestTranslationFromProvider,
  normalizeTranslationProvider,
  TAIL_CUT_AFTER_KEY,
} from '@/server/translation/translate-texts'
import { readPartialJsonStrings } from '@/lib/partial-json-strings'

import { COIN_INSUFFICIENT_ERROR } from '@/lib/coin-units'
import { coinKeyDigest, estimateTtsAudioSeconds, resolveCoinBillingUserId } from '@/server/coins/request-billing'
import { isCoinUsageFree } from '@/server/coins/pricing'
import { canSpendCoins, chargeCoinUsageSafely } from '@/server/coins/wallet'

export const runtime = 'nodejs'

const ENABLE_VERBOSE_TRANSLATE_LOGS = process.env.MINGLE_VERBOSE_TRANSLATE_LOGS === '1'

type FinalizeTestFaultMode = 'provider_empty' | 'target_miss' | 'provider_error'

type TranslateRequestMeta = {
  requestPathname: string
  requestMethod: string
  clientBundleRev: string | null
  sessionKeyHint: string | null
}

/** Handler-local TranslateContext with HTTP-specific fields */
type HandlerTranslateContext = TranslateContext & {
  currentTurnPreviousState: CurrentTurnPreviousState | null
  requestMeta: TranslateRequestMeta
}

type SessionUserIdentity = {
  id: string
  email: string
  externalUserId: string
  sessionKey: string
}

// ─── Tracking helpers ────────────────────────────────────────────────────────

function sanitizeTrackingValue(rawValue: string | null): string {
  return (rawValue || '').trim().slice(0, 128)
}

function resolveTrackingSessionKey(request: NextRequest, sessionKeyHint?: string | null): string {
  const cookieStore = (
    typeof (request as { cookies?: { get?: (name: string) => { value?: string } | undefined } }).cookies === 'object'
      ? (request as { cookies?: { get?: (name: string) => { value?: string } | undefined } }).cookies
      : undefined
  )

  return sanitizeTrackingValue(
    sessionKeyHint
    || request.headers.get('x-mingle-session-key')
    || cookieStore?.get?.('mingle_sid')?.value
    || readCookieValueFromHeader(request.headers.get('cookie'), 'mingle_sid')
    || null,
  )
}

function readCookieValueFromHeader(cookieHeader: string | null, cookieName: string): string {
  const rawHeader = cookieHeader || ''
  for (const segment of rawHeader.split(';')) {
    const trimmed = segment.trim()
    if (!trimmed) continue
    const separatorIndex = trimmed.indexOf('=')
    if (separatorIndex <= 0) continue
    const name = trimmed.slice(0, separatorIndex).trim()
    if (name !== cookieName) continue
    const value = trimmed.slice(separatorIndex + 1).trim()
    try {
      return decodeURIComponent(value)
    } catch {
      return value
    }
  }
  return ''
}

function resolveTrackingExternalUserId(request: NextRequest): string {
  const cookieStore = (
    typeof (request as { cookies?: { get?: (name: string) => { value?: string } | undefined } }).cookies === 'object'
      ? (request as { cookies?: { get?: (name: string) => { value?: string } | undefined } }).cookies
      : undefined
  )

  return sanitizeTrackingValue(
    request.headers.get('x-mingle-user-id')
    || cookieStore?.get?.('mingle_uid')?.value
    || readCookieValueFromHeader(request.headers.get('cookie'), 'mingle_uid')
    || null,
  )
}

// ─── Session / user identity ─────────────────────────────────────────────────

function normalizeSessionUserIdentity(
  session: { user?: { id?: unknown, email?: unknown } } | null,
  externalUserId = '',
  sessionKey = '',
): SessionUserIdentity {
  return {
    id: typeof session?.user?.id === 'string' ? session.user.id.trim() : '',
    email: typeof session?.user?.email === 'string' ? session.user.email.trim().toLowerCase() : '',
    externalUserId,
    sessionKey,
  }
}

async function findUserIdBySessionKey(sessionKey: string): Promise<string | null> {
  if (!sessionKey) return null

  const recentEvent = await prisma.appEventLog.findFirst({
    where: {
      sessionKey,
      userId: { not: null },
    },
    orderBy: { createdAt: 'desc' },
    select: { userId: true },
  })
  if (recentEvent?.userId) return recentEvent.userId

  const recentMessage = await prisma.appMessage.findFirst({
    where: {
      sessionKey,
      userId: { not: null },
    },
    orderBy: { createdAt: 'desc' },
    select: { userId: true },
  })
  return recentMessage?.userId || null
}

async function findUserSelectedTranslationModel(identity: SessionUserIdentity): Promise<UserSelectableTranslationModel | null> {
  const select = {
    translationModel: true,
  } as const

  if (identity.id) {
    const record = await prisma.user.findUnique({
      where: { id: identity.id },
      select,
    })
    const normalizedModel = normalizeSelectableTranslationModel(record?.translationModel)
    if (normalizedModel) return normalizedModel
  }

  if (identity.email) {
    const record = await prisma.user.findUnique({
      where: { email: identity.email },
      select,
    })
    const normalizedModel = normalizeSelectableTranslationModel(record?.translationModel)
    if (normalizedModel) return normalizedModel
  }

  if (identity.externalUserId) {
    const record = await prisma.user.findUnique({
      where: { externalUserId: identity.externalUserId },
      select,
    })
    const normalizedModel = normalizeSelectableTranslationModel(record?.translationModel)
    if (normalizedModel) return normalizedModel
  }

  if (identity.sessionKey) {
    const userId = await findUserIdBySessionKey(identity.sessionKey)
    if (userId) {
      const record = await prisma.user.findUnique({
        where: { id: userId },
        select,
      })
      const normalizedModel = normalizeSelectableTranslationModel(record?.translationModel)
      if (normalizedModel) return normalizedModel
    }
  }

  return null
}

/** The model stored on the requesting account, or null when there is no account or no stored model. */
async function resolveStoredTranslationModel(
  request: NextRequest,
  sessionKeyHint?: string | null,
): Promise<UserSelectableTranslationModel | null> {
  const externalUserId = resolveTrackingExternalUserId(request)
  const sessionKey = resolveTrackingSessionKey(request, sessionKeyHint)
  try {
    const session = await getServerSession(getAuthOptions())
    const sessionIdentity = normalizeSessionUserIdentity(session)
    const hasAuthenticatedIdentity = Boolean(sessionIdentity.id || sessionIdentity.email)
    const selectedModel = await findUserSelectedTranslationModel(hasAuthenticatedIdentity
      ? sessionIdentity
      : requestAllowsLegacyAnonymousUser(request)
        ? normalizeSessionUserIdentity(null, externalUserId, sessionKey)
        : sessionIdentity)
    if (selectedModel) return selectedModel
  } catch {
    if (requestAllowsLegacyAnonymousUser(request) && (externalUserId || sessionKey)) {
      const selectedModel = await findUserSelectedTranslationModel({
        id: '',
        email: '',
        externalUserId,
        sessionKey,
      })
      if (selectedModel) return selectedModel
    }
  }

  return null
}

/** True when the text has no letter or digit in any script: only marks and spaces. */
export function isPunctuationOnlyText(text: string): boolean {
  return Boolean(text.trim()) && !/[\p{L}\p{N}]/u.test(text)
}

// When the selected model errors or answers nothing usable, the request moves on to the
// next of these (skipping the selected one and any whose API key is missing).
const TRANSLATION_FALLBACK_MODELS: UserSelectableTranslationModel[] = [
  'gpt-6-luna',
  'claude-haiku-5-5',
]

function resolveFallbackProviderConfigs(selectedModel: UserSelectableTranslationModel): TranslationProviderConfig[] {
  return TRANSLATION_FALLBACK_MODELS
    .filter((model) => model !== selectedModel)
    .map((model) => resolveTranslationProviderConfig(model))
    .flatMap((resolution) => resolution.ok ? [resolution.config] : [])
}

function sumTranslationUsage(first: TranslationUsage, second: TranslationUsage | undefined): TranslationUsage {
  const add = (a?: number, b?: number) => (a === undefined && b === undefined ? undefined : (a || 0) + (b || 0))
  const summed: TranslationUsage = {}
  for (const key of ['promptTokens', 'completionTokens', 'reasoningTokens', 'totalTokens'] as const) {
    const value = add(first[key], second?.[key])
    if (value !== undefined) summed[key] = value
  }
  return summed
}

function hasUsableTranslationResult(result: TranslationEngineResult | null, isFinal: boolean): boolean {
  if (!result) return false
  if (Object.keys(result.translations).length > 0) return true
  // A blank interim answer is the model saying there is nothing to translate yet, not a failure.
  return result.emptyReason === 'blank_translations' && !isFinal
}

// ─── Test fault mode ─────────────────────────────────────────────────────────

function parseFinalizeTestFaultMode(value: unknown): FinalizeTestFaultMode | null {
  if (typeof value !== 'string') return null
  const normalized = value.trim().toLowerCase()
  if (!normalized) return null
  if (normalized === 'provider_empty') return normalized
  if (normalized === 'target_miss') return normalized
  if (normalized === 'provider_error') return normalized
  return null
}

// ─── Logging ─────────────────────────────────────────────────────────────────

function isGeminiTranslationLog(_event: string, payload: Record<string, unknown>): boolean {
  return payload.provider === 'gemini'
}

function logTranslateFinalizeInfo(event: string, payload: Record<string, unknown>) {
  if (!ENABLE_VERBOSE_TRANSLATE_LOGS || isGeminiTranslationLog(event, payload)) return
  console.info(`[translate/finalize] ${event}`, payload)
}

function stringifyTranslateFinalizePayload(payload: Record<string, unknown>): string {
  try {
    return JSON.stringify(payload)
  } catch (error) {
    return JSON.stringify({
      serializationError: error instanceof Error ? error.message : String(error),
    })
  }
}

function logTranslateFinalizeError(event: string, payload: Record<string, unknown>) {
  if (isGeminiTranslationLog(event, payload)) return
  console.error(`[translate/finalize] ${event} ${stringifyTranslateFinalizePayload(payload)}`)
}

function logTranslateFinalizeWarning(event: string, payload: Record<string, unknown>) {
  if (isGeminiTranslationLog(event, payload)) return
  console.warn(`[translate/finalize] ${event}`, payload)
}

function summarizeUnknownError(error: unknown): Record<string, unknown> {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack,
    }
  }
  return { raw: String(error) }
}

function resolveRequestPathname(request: NextRequest): string {
  const nextUrlPathname = request.nextUrl?.pathname
  if (typeof nextUrlPathname === 'string' && nextUrlPathname.trim()) {
    return nextUrlPathname
  }
  try {
    return new URL(request.url).pathname
  } catch {
    return ''
  }
}

function buildTranslateFinalizeLogContext(ctx: HandlerTranslateContext): Record<string, unknown> {
  return {
    path: ctx.requestMeta.requestPathname,
    method: ctx.requestMeta.requestMethod,
    clientBundleRev: ctx.requestMeta.clientBundleRev,
    sessionKeyHint: ctx.requestMeta.sessionKeyHint,
    provider: ctx.provider,
    sourceLanguage: ctx.sourceLanguage,
    targetLanguages: ctx.targetLanguages,
    shouldRedetectSourceLanguage: ctx.shouldRedetectSourceLanguage,
    isFinal: ctx.isFinal,
    textPreview: ctx.text.slice(0, 120),
  }
}

function shouldRedetectSourceLanguageFromRequest(args: {
  pathname: string
  isFinal: boolean
  sourceLanguage: string
}): boolean {
  if (!args.isFinal) return false
  return shouldRedetectFinalizeSourceLanguage(args.pathname, args.sourceLanguage)
}

function resolveTranslationProviderFromEnv(): TranslationProvider {
  const raw = (process.env.TRANSLATE_PROVIDER || process.env.DEMO_TRANSLATE_PROVIDER || '').trim()
  return normalizeTranslationProvider(raw) || 'gemini'
}

// ─── TTS ─────────────────────────────────────────────────────────────────────

async function synthesizeTtsInline(args: {
  text: string
  language: string
  ttsModel?: unknown
}): Promise<{ audioBase64: string, audioMime: string, voiceId: string, provider: string, modelId: string, audioSeconds: number } | null> {
  if (!args.text.trim() || !args.language.trim()) return null
  const result = await synthesizeSpeech({
    text: args.text,
    language: args.language,
    ttsModel: args.ttsModel,
  })
  if (!result.ok) return null

  return {
    audioBase64: result.audio.toString('base64'),
    audioMime: result.mime,
    voiceId: result.voiceId,
    provider: result.provider,
    modelId: result.modelId,
    audioSeconds: estimateTtsAudioSeconds(result.audio, result.mime),
  }
}

// ─── Main handler ────────────────────────────────────────────────────────────

/** True when the client says this final is a typed message (not a spoken turn). */
export function isTypedFinalizeRequest(body: { typedMessage?: unknown; sttDurationMs?: unknown }): boolean {
  return body.typedMessage === true && !(typeof body.sttDurationMs === 'number' && body.sttDurationMs > 0)
}

export async function handleTranslateFinalizeV1(request: NextRequest) {
  if (request.headers.has(EXPECTED_ACCOUNT_HEADER)
    && !matchesExpectedAccount(request, await getServerSession(getAuthOptions()))) {
    return NextResponse.json({ error: 'account_changed' }, { status: 401 })
  }
  const body = await request.json().catch((): Record<string, unknown> => ({}))
  // Live interim requests can stream: the bubble shows each piece as it is written.
  if (body.stream === true && body.isFinal !== true) return streamTranslateFinalize(request, body)
  return await runTranslateFinalize(request, body)
}

type PartialTranslationsListener = (translations: Record<string, string>) => void

/**
 * NDJSON answer: `{"type":"partial","translations":{...}}` lines while the
 * model writes (display only), then one `{"type":"final","status":N,"body":{...}}`
 * line holding exactly what the plain JSON answer would. Coins and TTS run
 * once, for the finished answer, as they do without streaming.
 */
function streamTranslateFinalize(request: NextRequest, body: Record<string, unknown>): NextResponse {
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true
      const write = (line: Record<string, unknown>) => {
        if (!open) return
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`))
        } catch {
          open = false
        }
      }
      try {
        const response = await runTranslateFinalize(request, body, (translations) => {
          write({ type: 'partial', translations })
        })
        const payload = await response.json().catch(() => ({}))
        write({ type: 'final', status: response.status, body: payload })
      } catch (error) {
        logTranslateFinalizeError('stream_failed', { error: summarizeUnknownError(error) })
        write({ type: 'final', status: 500, body: { error: 'finalize_translation_failed' } })
      }
      if (open) {
        try { controller.close() } catch { /* The client went away. */ }
      }
    },
  })
  const response = new NextResponse(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    },
  })
  const sessionKeyHint = typeof body.sessionKey === 'string' ? body.sessionKey.trim() : null
  ensureTrackingContext(request, response, { sessionKeyHint })
  return response
}

/** A message's final translation: its outcome is kept for the server's own delivery (finalize-outcomes.ts). */
async function runTranslateFinalize(
  request: NextRequest,
  body: Record<string, unknown>,
  onPartialTranslations?: PartialTranslationsListener,
): Promise<NextResponse> {
  const settle = body.isFinal === true
    ? beginFinalize(
      typeof body.sessionKey === 'string' ? body.sessionKey.trim() : null,
      typeof body.clientMessageId === 'string' ? body.clientMessageId.trim() : null,
    )
    : () => undefined
  try {
    return await translateFinalize(request, body, settle, onPartialTranslations)
  } finally {
    // Refused, failed or empty: nothing was settled above.
    settle(null)
  }
}

async function translateFinalize(
  request: NextRequest,
  body: Record<string, unknown>,
  onTranslated: (result: FinalizeResult) => void,
  onPartialTranslations?: PartialTranslationsListener,
): Promise<NextResponse> {
  const text = typeof body.text === 'string' ? body.text.trim() : ''
  const targetLanguagesRaw: unknown[] = Array.isArray(body.targetLanguages) ? body.targetLanguages : []
  const ttsPayload = (typeof body.tts === 'object' && body.tts !== null) ? body.tts as Record<string, unknown> : null
  const ttsLanguage = normalizeLang(typeof ttsPayload?.language === 'string' ? ttsPayload.language : '')
  // User-selected TTS model; missing/invalid values resolve to the default (gemini-3.8-flash-lite-tts) downstream.
  const ttsModel = ttsPayload?.ttsModel
  const enableTts = ttsPayload?.enabled === true
  const isFinal = body.isFinal === true
  const currentTurnPreviousState = parseCurrentTurnPreviousState(body.currentTurnPreviousState)
  const clientBundleRev = typeof body.clientBundleRev === 'string' ? body.clientBundleRev.trim() : null
  const sessionKeyHint = typeof body.sessionKey === 'string' ? body.sessionKey.trim() : null
  const isLocalLiveTestRequest = request.headers.get('x-mingle-live-test') === '1'
  const allowTestFaults = process.env.NODE_ENV !== 'production' && isLocalLiveTestRequest
  const testFaultMode = allowTestFaults ? parseFinalizeTestFaultMode(body.__testFaultMode) : null
  const requestMeta: TranslateRequestMeta = {
    requestPathname: resolveRequestPathname(request),
    requestMethod: request.method,
    clientBundleRev,
    sessionKeyHint,
  }
  const sourceLanguageRaw = normalizeLang(typeof body.sourceLanguage === 'string' ? body.sourceLanguage : '')
  const sourceLanguage = sourceLanguageRaw || 'unknown'
  const bubbleTailPayload = parseBubbleTail(body.bubbleTail)
  // Tail mode keeps the source language its fixed part was translated from.
  // A final request with nothing fixed yet is an ordinary final translation.
  const bubbleTailRequested = Boolean(bubbleTailPayload && (!isFinal || bubbleTailPayload.translatedSource))
  const shouldRedetectSourceLanguage = !bubbleTailRequested && shouldRedetectSourceLanguageFromRequest({
    pathname: requestMeta.requestPathname,
    isFinal,
    sourceLanguage,
  })
  // The account's stored model wins over the one the app sends: an app keeps the model it
  // loaded at launch, so a model changed on the server would otherwise wait for a relaunch.
  const requestedTranslationModel = normalizeSelectableTranslationModel(body.translationModel)
  const selectedTranslationModel = await resolveStoredTranslationModel(request, sessionKeyHint)
    ?? requestedTranslationModel
    ?? resolveDefaultSelectableTranslationModel()
  const providerResolution = resolveTranslationProviderConfig(selectedTranslationModel)

  if (!providerResolution.ok) {
    logTranslateFinalizeError('provider_config_error', {
      path: requestMeta.requestPathname,
      method: requestMeta.requestMethod,
      clientBundleRev,
      sessionKeyHint,
      provider: resolveTranslationProviderFromEnv(),
      error: providerResolution.details,
    })
    const response = NextResponse.json({
      error: providerResolution.error === 'missing_api_key'
        ? 'No translation API key configured'
        : providerResolution.error === 'unsupported_model'
          ? 'unsupported_translation_model'
          : 'translation_provider_misconfigured',
    }, { status: providerResolution.error === 'unsupported_model' ? 400 : 500 })
    ensureTrackingContext(request, response, { sessionKeyHint })
    return response
  }
  let providerConfig = providerResolution.config
  // Test faults exercise the previous-state fallback, so they stay on the selected provider.
  const providerConfigs = [
    providerConfig,
    ...(testFaultMode ? [] : resolveFallbackProviderConfigs(selectedTranslationModel)),
  ]
  const billedTranslationConfig = providerConfigs[0]

  const targetLanguages = shouldRedetectSourceLanguage
    ? normalizeSelectedLanguages(targetLanguagesRaw)
    : normalizeTargetLanguages(targetLanguagesRaw, sourceLanguage)

  // Speech recognizer labels of this utterance: one label that matches the
  // source language means the model need not write the utterance again in its
  // own language. It still checks the language, and a disagreement reruns the
  // request with every language (see lib/stt-language-labels).
  const sttLanguages = parseSttLanguageLabels(body.sttLanguages)
  const singleLabelTargetLanguages = shouldRedetectSourceLanguage
    ? resolveSingleLabelTargetLanguages({ sttLanguages, sourceLanguage, targetLanguages, text })
    : null
  const singleLabelSourceTargets = singleLabelTargetLanguages
    ? targetLanguages.filter((language) => !singleLabelTargetLanguages.includes(language))
    : []
  let singleLabelOutcome: 'skipped_own_language' | 'recheck_disagreed' | 'recheck_empty' | null = null

  if (!text) {
    const response = NextResponse.json({ error: 'text is required' }, { status: 400 })
    ensureTrackingContext(request, response, { sessionKeyHint })
    return response
  }

  if (targetLanguages.length === 0) {
    const response = NextResponse.json({ translations: {} })
    ensureTrackingContext(request, response, { sessionKeyHint })
    return response
  }

  // Coins (docs/coin-iap-spec.md 3.5, 4.3): the sender pays for translation, and
  // a sender with no coins gets no translation (the message still goes out untranslated).
  const coinBillingUserId = await resolveCoinBillingUserId()
  // Only a message the client marks as typed is billed per message. A spoken
  // final often arrives without an STT duration (the turn-start mark is one
  // shared ref, cleared by the previous final), so "no duration" must not mean
  // "typed": that billed spoken turns 0.3 Hash each on top of the voice minute.
  const isTypedMessage = isFinal && isTypedFinalizeRequest(body)
  // While typed-message translation is free (a zero rate), an empty wallet does not stop it.
  const typedTranslationIsFree = Boolean(coinBillingUserId) && isTypedMessage
    && await isCoinUsageFree({ kind: 'translation', units: { message: 1 } })
  if (coinBillingUserId && !typedTranslationIsFree && !(await canSpendCoins(coinBillingUserId))) {
    const response = NextResponse.json({ error: COIN_INSUFFICIENT_ERROR, translations: {} }, { status: 402 })
    ensureTrackingContext(request, response, { sessionKeyHint })
    return response
  }
  const coinClientMessageId = typeof body.clientMessageId === 'string' ? body.clientMessageId.trim().slice(0, 128) : ''
  const coinRequestDigest = coinKeyDigest(sessionKeyHint, text, targetLanguages.join(','), isFinal)

  const immediatePreviousTurn = parseImmediatePreviousTurn(body.immediatePreviousTurn)
  const conversationContext = parseConversationContext(body.conversationContext)
  const bubbleTailPlan: BubbleTailPlan | null = bubbleTailPayload && bubbleTailRequested
    ? planBubbleTail(bubbleTailPayload, text, targetLanguages)
    : null
  const ctx: HandlerTranslateContext = {
    text: bubbleTailPlan ? bubbleTailPlan.remainingSource : text,
    sourceLanguage,
    targetLanguages,
    provider: providerConfig.provider,
    shouldRedetectSourceLanguage,
    immediatePreviousTurn,
    ...(conversationContext.length ? { conversationContext } : {}),
    currentTurnPreviousState,
    isFinal,
    // Live conversation translation: always on the fast tier.
    fast: true,
    requestMeta,
    ...(bubbleTailPlan ? {
      bubbleTail: {
        fixedSource: bubbleTailPlan.contextSource,
        fixedTranslations: bubbleTailPlan.contextTranslations,
        ...(bubbleTailPlan.previousSource ? {
          previousSource: bubbleTailPlan.previousSource,
          previousTranslations: bubbleTailPlan.previousTranslations,
        } : {}),
      },
    } : {}),
  }
  if (onPartialTranslations && bubbleTailPlan && !isFinal) {
    const plan = bubbleTailPlan
    let lastSent = ''
    ctx.onPartialContent = (content) => {
      const joined = buildInterimTailPartialTranslations(
        plan, readPartialJsonStrings(content), targetLanguages, TAIL_CUT_AFTER_KEY,
      )
      if (!joined) return
      const translations = normalizeChineseContent({
        sourceLanguage,
        sourceText: ctx.text,
        translations: joined,
        targetLanguages,
        candidates: targetLanguages,
      }).translations
      const signature = JSON.stringify(translations)
      if (signature === lastSent) return
      lastSent = signature
      onPartialTranslations(translations)
    }
  }
  logTranslateFinalizeInfo('request', {
    provider: providerConfig.provider,
    sourceLanguage,
    targetLanguages,
    shouldRedetectSourceLanguage,
    isFinal,
    text,
    clientBundleRev,
    hasImmediatePreviousTurn: Boolean(immediatePreviousTurn),
    hasCurrentTurnPreviousState: Boolean(currentTurnPreviousState),
    currentTurnPreviousLanguages: Object.keys(currentTurnPreviousState?.translations || {}),
    ...(bubbleTailPlan ? {
      bubbleTailFixedChars: bubbleTailPlan.fixedSource.length,
      bubbleTailRemainingChars: bubbleTailPlan.remainingSource.length,
    } : {}),
  })

  try {
    // Tail mode falls back to the fixed translations: they never change.
    const fallbackTranslations = bubbleTailPlan
      ? { ...bubbleTailPlan.fixedTranslations }
      : buildFallbackTranslationsFromCurrentTurnPreviousState(
        currentTurnPreviousState,
        targetLanguages,
      )
    // The model the user chose failed (error or rate-limit cooldown) and another
    // one answered. The response names it so the app can say that model is down.
    let selectedModelUnavailable = false
    const buildResponseWithOptionalTts = async (
      rawTranslations: Record<string, string>,
      meta: {
        provider: string
        infrastructureProvider: string
        model: string
        usage?: TranslationUsage
        sourceLanguage?: string
        sourceDisplayText?: string | null
        sourceLanguagesMixed?: boolean
        sourceTextHasForeignScript?: boolean
        usedFallbackFromPreviousState?: boolean
        tailCutAfter?: string
        tailRests?: Record<string, string>
      },
    ): Promise<NextResponse> => {
      // Tail mode: the provider filled only the blank. An interim answer covers
      // the complete sentences it names; the final answer covers the whole tail.
      let translations = rawTranslations
      let tailFill: {
        translatedSource: string
        translations: Record<string, string>
        contextSource: string
        contextTranslations: Record<string, string>
      } | null = null
      // The provisional rest may follow what is shown (see below).
      let showTailRests = Boolean(bubbleTailPlan && !isFinal && meta.tailRests)
        && (!meta.usedFallbackFromPreviousState || !meta.tailCutAfter)
      if (bubbleTailPlan && !meta.usedFallbackFromPreviousState) {
        // An interim cut is fixed only where a sentence ends; a clause cut is shown, not fixed.
        const settledCut = isFinal
          ? { length: bubbleTailPlan.remainingSource.length, sentenceEnd: true }
          : settleInterimCut(bubbleTailPlan.remainingSource, matchTailCutAfter(bubbleTailPlan.remainingSource, meta.tailCutAfter || ''))
        const coveredLength = settledCut.length
        const safeCut = isFinal || (settledCut.sentenceEnd && isSafeInterimCut(bubbleTailPlan.remainingSource, coveredLength))
        const hasFill = safeCut && coveredLength > 0 && Object.keys(rawTranslations).length > 0
        translations = hasFill
          ? joinTailTranslations(bubbleTailPlan, rawTranslations, targetLanguages)
          : { ...bubbleTailPlan.fixedTranslations }
        if (!isFinal && hasFill) {
          tailFill = {
            translatedSource: extendFixedSource(bubbleTailPlan, coveredLength),
            translations,
            // The piece just translated is the next request's only context.
            contextSource: bubbleTailPlan.remainingSource.slice(0, coveredLength).trim(),
            contextTranslations: Object.fromEntries(targetLanguages
              .filter((language) => Boolean(rawTranslations[language]))
              .map((language) => [language, rawTranslations[language] as string])),
          }
        }
        if (!isFinal && !hasFill && Object.keys(rawTranslations).length > 0) {
          if (coveredLength > 0) {
            // A cut at words just heard: shown for now, not fixed.
            translations = joinTailTranslations(bubbleTailPlan, rawTranslations, targetLanguages)
          } else {
            // The named cut is not in the blank: the fill may be anything, and
            // the rest after it cannot be placed either.
            showTailRests = false
            logTranslateFinalizeWarning('bubble_tail_unmatched_source', {
              ...buildTranslateFinalizeLogContext(ctx),
              tailCutAfter: meta.tailCutAfter || '',
            })
          }
        }
      }
      // Interim tail: the provisional rest of the blank follows what is shown.
      // Display only: tailFill keeps just the fixed part. After a fallback it is
      // added only when it covers the whole blank (no cut), so no words go missing.
      if (bubbleTailPlan && showTailRests && meta.tailRests) {
        const rests = normalizeChineseContent({
          sourceLanguage,
          sourceText: ctx.text,
          translations: meta.tailRests,
          targetLanguages,
          candidates: targetLanguages,
        }).translations
        translations = joinTailDisplay(translations, rests, targetLanguages)
      }
      if (isFinal && bubbleTailPlan) {
        const own = await addOwnLanguageRow(translations)
        translations = own.translations
        if (own.mixed) meta = { ...meta, sourceLanguagesMixed: true }
        if (own.usage) meta = { ...meta, usage: meta.usage ? sumTranslationUsage(meta.usage, own.usage) : own.usage }
      }
      if (isFinal) {
        onTranslated({
          sourceText: text, translations, sourceLanguage: meta.sourceLanguage ?? null,
          provider: meta.provider, model: meta.model,
        })
      }
      const responsePayload: Record<string, unknown> = {
        translations,
        ...(tailFill ? { tailFill } : {}),
        ...(selectedModelUnavailable ? { unavailableModel: selectedTranslationModel } : {}),
        provider: meta.provider,
        infrastructureProvider: meta.infrastructureProvider,
        model: meta.model,
      }
      if (meta.sourceLanguage) {
        responsePayload.sourceLanguage = meta.sourceLanguage
      }
      if (meta.sourceDisplayText) {
        responsePayload.sourceDisplayText = meta.sourceDisplayText
      }
      if (typeof meta.sourceLanguagesMixed === 'boolean') {
        responsePayload.sourceLanguagesMixed = meta.sourceLanguagesMixed
      }
      if (typeof meta.sourceTextHasForeignScript === 'boolean') {
        responsePayload.sourceTextHasForeignScript = meta.sourceTextHasForeignScript
      }
      if (meta.usedFallbackFromPreviousState) {
        responsePayload.usedFallbackFromPreviousState = true
      }
      if (meta.usage?.promptTokens !== undefined) {
        responsePayload.translationPromptTokens = meta.usage.promptTokens
      }
      if (meta.usage?.completionTokens !== undefined) {
        responsePayload.translationCompletionTokens = meta.usage.completionTokens
      }
      if (meta.usage?.totalTokens !== undefined) {
        responsePayload.translationTotalTokens = meta.usage.totalTokens
      }

      // Voice is billed per minute by the STT session (a flat rate that covers
      // its translation), so interim and spoken final translations are free
      // here. A typed message is a flat per-message price (spec 4.2, revision 2),
      // charged when the provider answered (callers pass a `usage` key exactly then).
      let coinsExhausted = false
      if (coinBillingUserId && isTypedMessage && Object.prototype.hasOwnProperty.call(meta, 'usage')) {
        const charge = await chargeCoinUsageSafely({
          userId: coinBillingUserId,
          kind: 'translation',
          units: { message: 1 },
          // The rate is flat; the chosen and the answering model are kept for cost review (spec 4.6).
          model: billedTranslationConfig.model,
          provider: billedTranslationConfig.infrastructureProvider,
          servedModel: meta.model,
          sessionKey: sessionKeyHint,
          idempotencyKey: `translation:${coinBillingUserId}:${coinClientMessageId || '-'}:${coinRequestDigest}`,
        })
        coinsExhausted = charge?.balanceExhausted === true
        if (charge?.wallet) responsePayload.coinBalance = charge.wallet.balance
      }

      // Free translation let an empty wallet through the gate above; read-aloud is still paid.
      const ttsBlockedByEmptyWallet = Boolean(enableTts && typedTranslationIsFree && coinBillingUserId)
        && !(await canSpendCoins(coinBillingUserId))
      if (enableTts && ttsLanguage && targetLanguages.includes(ttsLanguage) && !coinsExhausted && !ttsBlockedByEmptyWallet) {
        const ttsText = (translations[ttsLanguage] || '').trim()
        if (ttsText) {
          const ttsResult = await synthesizeTtsInline({
            text: ttsText,
            language: ttsLanguage,
            ttsModel,
          })

          if (ttsResult) {
            responsePayload.ttsLanguage = ttsLanguage
            responsePayload.ttsAudioBase64 = ttsResult.audioBase64
            responsePayload.ttsAudioMime = ttsResult.audioMime
            responsePayload.ttsVoiceId = ttsResult.voiceId
            if (coinBillingUserId) {
              const charge = await chargeCoinUsageSafely({
                userId: coinBillingUserId,
                kind: 'tts',
                units: { char: ttsText.length, second: ttsResult.audioSeconds },
                model: ttsResult.modelId,
                provider: ttsResult.provider,
                sessionKey: sessionKeyHint,
                idempotencyKey: `tts:${coinBillingUserId}:${coinClientMessageId || '-'}:${coinKeyDigest(sessionKeyHint, ttsLanguage, ttsText)}`,
              })
              coinsExhausted = charge?.balanceExhausted === true
              if (charge?.wallet) responsePayload.coinBalance = charge.wallet.balance
            }
          }
        }
      }

      if (coinsExhausted) responsePayload.coinExhausted = true
      const response = NextResponse.json(responsePayload)
      ensureTrackingContext(request, response, { sessionKeyHint })
      return response
    }

    // A bubble translated piece by piece skips language redetection, so its
    // own-language row (the foreign parts rendered in the bubble's language)
    // is never asked for. When the finished bubble likely mixes languages, ask
    // for that row alone, alongside the rest; it is kept only when the model
    // confirms the mix.
    const ownSelectedLanguage = isFinal && bubbleTailPlan && !testFaultMode
      ? findOwnSelectedLanguage(normalizeSelectedLanguages(targetLanguagesRaw), sourceLanguage)
      : null
    const ownLanguageRowRequest = ownSelectedLanguage
      && isLikelyMixedUtterance({ sttLanguages, sourceLanguage, text })
      ? (() => {
        const { bubbleTail: _bubbleTail, ...plainCtx } = ctx
        return requestTranslationFromProvider({
          ...plainCtx,
          text,
          targetLanguages: [ownSelectedLanguage],
          shouldRedetectSourceLanguage: true,
        }, providerConfig).catch((error: unknown) => {
          logTranslateFinalizeWarning('bubble_tail_own_language_failed', {
            ...buildTranslateFinalizeLogContext(ctx),
            error: summarizeUnknownError(error),
          })
          return null
        })
      })()
      : null
    const addOwnLanguageRow = async (
      translations: Record<string, string>,
    ): Promise<{ translations: Record<string, string>, mixed: boolean, usage?: TranslationUsage }> => {
      if (!ownLanguageRowRequest || !ownSelectedLanguage) return { translations, mixed: false }
      const result = await ownLanguageRowRequest
      const ownText = result?.translations[ownSelectedLanguage]?.trim()
      const confirmed = Boolean(ownText)
        && (result?.sourceLanguagesMixed === true || result?.sourceTextHasForeignScript === true)
      logTranslateFinalizeInfo('bubble_tail_own_language', {
        ...buildTranslateFinalizeLogContext(ctx),
        sttLanguages,
        confirmed,
        sourceLanguagesMixed: result?.sourceLanguagesMixed ?? null,
        sourceTextHasForeignScript: result?.sourceTextHasForeignScript ?? null,
      })
      if (!confirmed || !ownText) return { translations, mixed: false, usage: result?.usage }
      return { translations: { ...translations, [ownSelectedLanguage]: ownText }, mixed: true, usage: result?.usage }
    }

    if (bubbleTailPlan && !bubbleTailPlan.remainingSource) {
      // Nothing after the fixed part: nothing to ask the model.
      return await buildResponseWithOptionalTts({ ...bubbleTailPlan.fixedTranslations }, {
        provider: 'bubble-tail',
        infrastructureProvider: 'none',
        model: 'none',
      })
    }

    if (isPunctuationOnlyText(ctx.text)) {
      // Only marks (a lone "。"): nothing to translate, and the model answers it
      // with unparseable JSON. A bubble keeps its fixed part (an empty fill leaves
      // it as it is); otherwise the marks stand for themselves in every language.
      const passthrough = bubbleTailPlan
        ? {}
        : Object.fromEntries(targetLanguages.map((language) => [language, ctx.text.trim()]))
      return await buildResponseWithOptionalTts(passthrough, {
        provider: 'punctuation-only',
        infrastructureProvider: 'none',
        model: 'none',
      })
    }

    let selectedResult: TranslationEngineResult | null = null
    let providerRequestFailureReason: 'provider_error' | 'provider_rate_limit_cooldown' | null = null
    for (const [attemptIndex, attemptConfig] of providerConfigs.entries()) {
      if (attemptIndex > 0) {
        logTranslateFinalizeWarning('provider_fallback', {
          ...buildTranslateFinalizeLogContext(ctx),
          fromProvider: providerConfig.provider,
          fromModel: providerConfig.model,
          toProvider: attemptConfig.provider,
          toModel: attemptConfig.model,
          reason: providerRequestFailureReason || 'provider_empty_or_unparseable',
        })
      }
      providerConfig = attemptConfig
      ctx.provider = attemptConfig.provider
      selectedResult = null
      providerRequestFailureReason = null

      const activeProviderRateLimitCooldownMs = resolveActiveProviderRateLimitCooldownMs(providerConfig)
      if (activeProviderRateLimitCooldownMs !== null) {
        providerRequestFailureReason = 'provider_rate_limit_cooldown'
        if (attemptIndex === 0) selectedModelUnavailable = true
        logTranslateFinalizeWarning('provider_rate_limit_cooldown_active', {
          ...buildTranslateFinalizeLogContext(ctx),
          provider: providerConfig.provider,
          model: providerConfig.model,
          retryInMs: activeProviderRateLimitCooldownMs,
        })
        continue
      }

      try {
        if (testFaultMode === 'provider_empty') {
          selectedResult = null
        } else if (testFaultMode === 'target_miss') {
          selectedResult = {
            provider: providerConfig.provider,
            infrastructureProvider: providerConfig.infrastructureProvider,
            model: providerConfig.model,
            translations: {
              zz: 'forced_target_miss',
            },
          }
        } else if (testFaultMode === 'provider_error') {
          throw new Error('forced_provider_error_for_e2e')
        } else {
          const leanResult = singleLabelTargetLanguages
            ? await requestTranslationFromProvider({
              ...ctx,
              targetLanguages: singleLabelTargetLanguages,
              languageHints: targetLanguages,
            }, providerConfig)
            : null
          if (leanResult
            && hasUsableTranslationResult(leanResult, ctx.isFinal)
            && !singleLabelResultDisagrees(leanResult, sourceLanguage)) {
            // One language, as labelled: the utterance is its own rendering.
            singleLabelOutcome = 'skipped_own_language'
            selectedResult = {
              ...leanResult,
              translations: {
                ...leanResult.translations,
                ...Object.fromEntries(singleLabelSourceTargets.map((language) => [language, ctx.text])),
              },
            }
          } else {
            if (singleLabelTargetLanguages) {
              singleLabelOutcome = leanResult ? 'recheck_disagreed' : 'recheck_empty'
              logTranslateFinalizeInfo('single_label_recheck', {
                ...buildTranslateFinalizeLogContext(ctx),
                sttLanguages,
                reason: singleLabelOutcome,
                detectedSourceLanguage: leanResult?.sourceLanguage || null,
                sourceLanguagesMixed: leanResult?.sourceLanguagesMixed ?? null,
                sourceTextHasForeignScript: leanResult?.sourceTextHasForeignScript ?? null,
              })
            }
            const fullResult = await requestTranslationFromProvider(ctx, providerConfig)
            selectedResult = fullResult && leanResult?.usage
              ? { ...fullResult, usage: sumTranslationUsage(leanResult.usage, fullResult.usage) }
              : fullResult
          }
        }
      } catch (error) {
        providerRequestFailureReason = 'provider_error'
        if (attemptIndex === 0) selectedModelUnavailable = true
        const retryInMs = rememberProviderRateLimitCooldown(providerConfig, error)
        if (retryInMs !== null) {
          logTranslateFinalizeWarning('provider_rate_limit_cooldown_started', {
            ...buildTranslateFinalizeLogContext(ctx),
            provider: providerConfig.provider,
            model: providerConfig.model,
            retryInMs,
          })
        }
        logTranslateFinalizeError('provider_error', {
          ...buildTranslateFinalizeLogContext(ctx),
          provider: providerConfig.provider,
          error: summarizeUnknownError(error),
        })
        continue
      }

      if (hasUsableTranslationResult(selectedResult, ctx.isFinal)) break
    }

    if (
      selectedResult?.emptyReason === 'blank_translations'
      && !ctx.isFinal
      && !providerRequestFailureReason
    ) {
      if (Object.keys(fallbackTranslations).length > 0) {
        logTranslateFinalizeWarning('fallback_from_current_turn_previous_state', {
          ...buildTranslateFinalizeLogContext(ctx),
          fallbackLanguages: Object.keys(fallbackTranslations),
          reason: 'blank_translations',
        })
        return await buildResponseWithOptionalTts(fallbackTranslations, {
          provider: selectedResult.provider,
          infrastructureProvider: selectedResult.infrastructureProvider,
          model: selectedResult.model,
          usage: selectedResult.usage,
          usedFallbackFromPreviousState: true,
          tailRests: selectedResult.tailRests,
        })
      }
      return await buildResponseWithOptionalTts({}, {
        provider: selectedResult.provider,
        infrastructureProvider: selectedResult.infrastructureProvider,
        model: selectedResult.model,
        usage: selectedResult.usage,
        tailRests: selectedResult.tailRests,
      })
    }

    if (!selectedResult || Object.keys(selectedResult.translations).length === 0) {
      logTranslateFinalizeError('provider_empty_response', {
        ...buildTranslateFinalizeLogContext(ctx),
        provider: providerConfig.provider,
        reason: providerRequestFailureReason || 'provider_empty_or_unparseable',
        responseStatus: 502,
      })
      if (
        !ctx.isFinal
        && Object.keys(fallbackTranslations).length > 0
      ) {
        logTranslateFinalizeWarning('fallback_from_current_turn_previous_state', {
          ...buildTranslateFinalizeLogContext(ctx),
          fallbackLanguages: Object.keys(fallbackTranslations),
          reason: providerRequestFailureReason || 'provider_empty_response',
        })
        return await buildResponseWithOptionalTts(fallbackTranslations, {
          provider: providerConfig.provider,
          infrastructureProvider: providerConfig.infrastructureProvider,
          model: providerConfig.model,
          usedFallbackFromPreviousState: true,
        })
      }
      const response = NextResponse.json({ error: 'empty_translation_response' }, { status: 502 })
      ensureTrackingContext(request, response, { sessionKeyHint })
      return response
    }

    logTranslateFinalizeInfo('response_usage', {
      provider: selectedResult.provider,
      model: selectedResult.model,
      sourceLanguage,
      detectedSourceLanguage: selectedResult.sourceLanguage || null,
      sourceLanguagesMixed: selectedResult.sourceLanguagesMixed ?? null,
      sourceTextHasForeignScript: selectedResult.sourceTextHasForeignScript ?? null,
      targetLanguages,
      isFinal,
      ...(sttLanguages.length ? { sttLanguages, singleLabel: singleLabelOutcome } : {}),
      inputTokens: selectedResult.usage?.promptTokens ?? 'unknown',
      outputTokens: selectedResult.usage?.completionTokens ?? 'unknown',
      totalTokens: selectedResult.usage?.totalTokens ?? 'unknown',
    })

    // Chinese variants: resolve a generic model `zh`, put every zh-CN/zh-TW
    // value in its script, and fill the sibling variant by conversion, before
    // deciding which targets are missing.
    const modelSourceLanguage = selectedResult.sourceLanguage || ''
    const modelDetectedChinese = classifyChineseLanguage(modelSourceLanguage) !== ''
    const normalizedContent = normalizeChineseContent({
      sourceLanguage: modelSourceLanguage
        ? (modelDetectedChinese ? 'zh' : modelSourceLanguage)
        : sourceLanguage,
      // Tail mode translated only the tail, so a sibling Chinese variant is converted from it.
      sourceText: ctx.text,
      translations: selectedResult.translations,
      targetLanguages,
      candidates: targetLanguages,
      ...(modelDetectedChinese
        ? { sourceHint: sourceLanguage, sourceFallback: modelSourceLanguage }
        : {}),
    })
    const normalizedSourceLanguage = normalizedContent.sourceLanguage
    const sourceDisplayText = bubbleTailPlan
      ? normalizeChineseContent({
        sourceLanguage: modelSourceLanguage
          ? (modelDetectedChinese ? 'zh' : modelSourceLanguage)
          : sourceLanguage,
        sourceText: text,
        translations: {},
        targetLanguages,
        candidates: targetLanguages,
        ...(modelDetectedChinese
          ? { sourceHint: sourceLanguage, sourceFallback: modelSourceLanguage }
          : {}),
      }).sourceDisplayText
      : normalizedContent.sourceDisplayText

    const translations: Record<string, string> = {}
    for (const lang of targetLanguages) {
      if (normalizedContent.translations[lang]) {
        translations[lang] = normalizedContent.translations[lang]
      }
    }

    const missingTargetLanguages = targetLanguages.filter((lang) => !translations[lang])
    if (missingTargetLanguages.length > 0) {
      logTranslateFinalizeError('missing_target_languages', {
        ...buildTranslateFinalizeLogContext(ctx),
        provider: selectedResult.provider,
        missingTargetLanguages,
        returnedLanguages: Object.keys(selectedResult.translations),
      })

      if (!ctx.isFinal && bubbleTailPlan) {
        // A tail fill must cover every language at once, or the fixed parts drift apart.
        return await buildResponseWithOptionalTts(fallbackTranslations, {
          provider: selectedResult.provider,
          infrastructureProvider: selectedResult.infrastructureProvider,
          model: selectedResult.model,
          usage: selectedResult.usage,
          sourceDisplayText,
          usedFallbackFromPreviousState: true,
        })
      }
      if (!ctx.isFinal) {
        const fallbackTranslationsForMissingTargets: Record<string, string> = {}
        for (const language of missingTargetLanguages) {
          const fallbackTranslation = fallbackTranslations[language]
          if (fallbackTranslation) {
            fallbackTranslationsForMissingTargets[language] = fallbackTranslation
          }
        }

        if (Object.keys(fallbackTranslationsForMissingTargets).length > 0) {
          const mergedTranslations = {
            ...fallbackTranslationsForMissingTargets,
            ...translations,
          }
          logTranslateFinalizeInfo('fallback_from_current_turn_previous_state', {
            ...buildTranslateFinalizeLogContext(ctx),
            fallbackLanguages: Object.keys(fallbackTranslationsForMissingTargets),
            reason: 'missing_target_languages',
            missingTargetLanguages,
            returnedLanguages: Object.keys(selectedResult.translations),
          })
          return await buildResponseWithOptionalTts(mergedTranslations, {
            provider: selectedResult.provider,
            infrastructureProvider: selectedResult.infrastructureProvider,
            model: selectedResult.model,
            usage: selectedResult.usage,
            sourceDisplayText,
            usedFallbackFromPreviousState: true,
          })
        }
      }
    }

    if (Object.keys(translations).length === 0) {
      logTranslateFinalizeError('target_language_miss', {
        ...buildTranslateFinalizeLogContext(ctx),
        provider: selectedResult.provider,
        returnedLanguages: Object.keys(selectedResult.translations),
        rawTranslations: selectedResult.translations,
        responseStatus: 502,
      })
      if (
        !ctx.isFinal
        && Object.keys(fallbackTranslations).length > 0
      ) {
        logTranslateFinalizeWarning('fallback_from_current_turn_previous_state', {
          ...buildTranslateFinalizeLogContext(ctx),
          fallbackLanguages: Object.keys(fallbackTranslations),
          reason: 'target_language_miss',
        })
        return await buildResponseWithOptionalTts(fallbackTranslations, {
          provider: selectedResult.provider,
          infrastructureProvider: selectedResult.infrastructureProvider,
          model: selectedResult.model,
          usage: selectedResult.usage,
          usedFallbackFromPreviousState: true,
        })
      }
      const response = NextResponse.json({ error: 'empty_translation_response' }, { status: 502 })
      ensureTrackingContext(request, response, { sessionKeyHint })
      return response
    }

    return await buildResponseWithOptionalTts(translations, {
      provider: selectedResult.provider,
      infrastructureProvider: selectedResult.infrastructureProvider,
      model: selectedResult.model,
      usage: selectedResult.usage,
      sourceLanguage: selectedResult.sourceLanguage ? normalizedSourceLanguage : undefined,
      sourceDisplayText,
      sourceLanguagesMixed: selectedResult.sourceLanguagesMixed,
      sourceTextHasForeignScript: selectedResult.sourceTextHasForeignScript,
      tailCutAfter: selectedResult.tailCutAfter,
      tailRests: selectedResult.tailRests,
    })
  } catch (error) {
    logTranslateFinalizeError('unexpected_handler_error', {
      ...buildTranslateFinalizeLogContext(ctx),
      error: summarizeUnknownError(error),
      responseStatus: 500,
    })
    const response = NextResponse.json({ error: 'finalize_translation_failed' }, { status: 500 })
    ensureTrackingContext(request, response, { sessionKeyHint })
    return response
  }
}
