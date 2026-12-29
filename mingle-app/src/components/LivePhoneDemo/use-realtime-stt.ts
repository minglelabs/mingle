'use client'

import { requestPushPromptAfterSend } from '@/lib/push-prompt'
import { isTranslateStreamResponse, readTranslateStream, TRANSLATE_STREAM_CONTENT_TYPE } from './translate-stream.client'
import { notifyTranslationModelUnavailable } from '@/lib/translation-model-notice'
import { COIN_INSUFFICIENT_ERROR } from '@/lib/coin-errors'
import {
  appendCoinBillingToWsUrl,
  applyCoinBalance,
  applyCoinBalanceFromHeaders,
  ensureCoinBillingIdentity,
  ensureCoinsForPaidFeature,
  notifyCoinsExhausted,
} from '@/lib/coin-wallet-client'
import { normalizeConversationMessageImage } from '@/lib/conversation-image'
import { MESSAGE_REACTIONS_REFRESH_EVENT } from '@/lib/message-reactions'
import { MESSAGE_READ_RECEIPTS_REFRESH_EVENT } from '@/lib/message-read-receipts'
import { publishRoomPresence } from '@/lib/room-presence'
import { normalizeVoiceCallMessage } from '@/lib/voice-call-message'
import { mergeVoiceTalkNotices, normalizeVoiceTalkNotices, type VoiceTalkNotice } from '@/lib/voice-talk-notice'
import { isWordlessVoiceMessage, normalizeVoiceMessage } from '@/lib/voice-message'
import { normalizeHashRushMessage } from '@/lib/hash-rush-message'
import { normalizeMessageReplyReference, type MessageReplyReference } from '@/lib/message-reply'
import { isSameDeletedMessageContent, normalizeDeletedMessageContent } from '@/lib/deleted-message-content'
import { MESSAGE_RECALLED_EVENT, normalizeRecalledMessageIds, type MessageRecalledEventDetail } from '@/lib/message-recall'
import { MESSAGE_RETRANSLATED_EVENT, applyRetranslationToUtterance, type MessageRetranslatedEventDetail } from '@/lib/message-retranslate'
import { parseSttServerError } from '@/lib/stt-server-error'
import { isMicrophoneRefusedSttEvent, showMicrophoneRefused } from '@/lib/microphone-refused'

import { compareUtteranceOrder } from './utterance-order'
import { reserveVoiceOrder, rememberLiveVoiceOrder, getVoiceOrderReceipt } from './voice-order-reservation'
import { nativeStopIntent } from './native-stop-intent'
import { createSttAutoReconnect } from './stt-auto-reconnect'
import { timeoutSignal } from '@/lib/timeout-signal'
import {
  canonicalizeUtteranceLanguages,
  LivePreviewSender,
  RemotePreviews,
  type LanguageCandidates,
  type PreviewEvent,
} from './conversation-live'
import { readAccountBadgeFlags, readAccountBadgeKind } from './chat-account-badge.logic'
import type { AccountBadgeKind } from '@/lib/account-badge'

import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import type { Utterance } from './ChatBubble'
import { buildClientApiPath, clientApiNamespace, shouldRedetectFinalizeSourceLanguage } from '@/lib/api-contract'
import type { ConversationHydrationCursor, ConversationHydrationUtterance } from '@/lib/app-conversations'
import { dropHalfCharacters } from '@/lib/half-characters'
import { canonicalizeTranslationLanguageCode } from '@/lib/translation-languages'
import { classifyChineseLanguage, resolveChineseVariant } from '@/lib/chinese-variant'
import { pickSourceLanguageBubbleFlags } from '@/lib/source-language-bubble-flags'
import { parseSttLanguageLabels } from '@/lib/stt-language-labels'
import { canonicalizeSonioxLanguageHintCode } from '@/lib/stt-languages'
import {
  resolveDefaultMingleClientReleaseVariant,
  resolveDefaultMingleBehaviorProfile,
  resolveMingleClientReleaseVariant,
  resolveMingleBehaviorProfile,
  type MingleClientReleaseVariant,
  type MingleBehaviorProfile,
} from '@/lib/client-behavior-profile'
import { assignSpeakerAvatarIndex, getSpeakerAvatar } from './speaker-avatar'
import {
  DEFAULT_SONIOX_ENDPOINT_MAX_DELAY_MS,
  DEFAULT_SONIOX_ENDPOINT_TUNING_STEP,
  DEFAULT_SONIOX_SILENCE_MS,
} from './live-phone-demo.preferences'
import {
  readRequestedApiNamespaceFromSearch,
  resolveNativeAppTrackingContext,
} from './live-phone-demo.app-update.logic'
import {
  buildStorageKey,
  getOrCreateSessionKey,
  getOrCreateTrackingUserId,
} from './realtime-storage'
import type { UserSelectableTranslationModel } from '@/lib/translation-models'
import type { UserSelectableTtsModel } from '@/lib/tts-models'
import type { SttCaptureSource } from '@/lib/native-device-audio'
import { shouldRequestInterimFill } from '@/lib/bubble-tail'
import { isTopLevelTabSwitchPending } from '@/lib/tab-navigation'
import {
  REALTIME_FALLBACK_POLL_INTERVAL_MS,
  shouldRunRealtimeFallbackRefresh,
} from '@/lib/realtime-fallback-poll'
import {
  isNativeSttMessageForConversation,
  filterNativeSttMessagesForSession,
  readNativeSttMessageQueue,
  removeNativeSttQueuedMessage,
  splitNativeSttMessagesForConversation,
  type NativeSttQueuedMessage,
} from '@/lib/native-stt-event-queue'
import {
  adoptClientMessageOutboxRecords,
  buildClientMessageOutboxId,
  buildClientMessageOutboxOwnerIdentity,
  enqueueClientMessageOutboxRecord,
  flushClientMessageOutbox,
} from './client-message-outbox'
import {
  adoptDurableFinalizations,
  retainDurableFinalizationOwner,
  deliverDurableFinalization,
  discardDurableFinalizations,
  enqueueDurableFinalization,
  flushDurableFinalizations,
  isTypedDurableFinalization,
  readDurableFinalizations,
  resolveDurableFinalizationSelectedLanguages,
  restoreDurableFinalizationCache,
  subscribeDurableFinalizations,
} from './durable-message-finalization'

export {
  buildStorageKey,
  getOrCreateSessionKey,
  getOrCreateTrackingUserId,
} from './realtime-storage'

const WS_PORT = process.env.NEXT_PUBLIC_WS_PORT || '3001'
export const getWsUrl = (): string => {
  if (process.env.NEXT_PUBLIC_WS_URL) return process.env.NEXT_PUBLIC_WS_URL
  const wsPath = process.env.NEXT_PUBLIC_WS_PATH?.trim()
  const host = typeof window !== 'undefined' ? window.location.hostname : 'localhost'
  const isSecure = typeof window !== 'undefined' && window.location.protocol === 'https:'
  const protocol = isSecure ? 'wss' : 'ws'
  if (wsPath) {
    const normalizedPath = wsPath.startsWith('/') ? wsPath : `/${wsPath}`
    const locationPort = typeof window !== 'undefined' ? window.location.port : ''
    const hostWithPort = locationPort ? `${host}:${locationPort}` : host
    return `${protocol}://${hostWithPort}${normalizedPath}`
  }
  return `${protocol}://${host}:${WS_PORT}`
}
// Conversation push normally has its own messaging URL. Railway can leave it
// unset because the public proxy routes this path to mingle-messaging on the
// same host; devbox/mobile profiles set it to the messaging tunnel explicitly.
export const getConversationEventsWsUrl = (): string => {
  const configured = process.env.NEXT_PUBLIC_MESSAGING_WS_URL?.trim()
  if (configured) {
    try {
      const url = new URL(configured)
      if (url.pathname === '/' || url.pathname === '') {
        url.pathname = '/conversation-events'
      }
      return url.toString()
    } catch {
      return ''
    }
  }

  try {
    return `${new URL(getWsUrl()).origin}/conversation-events`
  } catch {
    return ''
  }
}
const DEFAULT_USAGE_LIMIT_SEC = 60
const CONNECTION_ERROR_RESET_DELAY_MS = 1_000
const NATIVE_STOP_ACK_TIMEOUT_MS = 5_000
// Android may need a few seconds to create AudioRecord, open the WebSocket,
// and receive the server's ready message on a cold start. This is long enough
// to avoid false failures while still recovering a genuinely lost handshake.
const NATIVE_CONNECT_WATCHDOG_MS = 20_000
const NATIVE_CONNECT_RECONCILE_GRACE_MS = 1_500
const LOG_CLIENT_EVENT_MAX_ATTEMPTS = 2
const LOG_CLIENT_EVENT_RETRY_DELAY_MS = 500
const HYDRATION_ORDER_DIAGNOSTIC_DEDUPE_LIMIT = 200

// Only events carrying a clientMessageId are safely deduped server-side, so only those
// are worth retrying; retrying the rest risks duplicate analytics rows.
export function resolveLogClientEventMaxAttempts(clientMessageId: string | undefined | null): number {
  return clientMessageId ? LOG_CLIENT_EVENT_MAX_ATTEMPTS : 1
}

// When a locally finalized turn is later reconciled with the server's final text, prefer
// the avatar already shown to the user over the payload's (freshly assigned) avatar so the
// turn doesn't visually reopen under a different animal.
export function resolveReconciledSpeakerAvatar(input: {
  reusedSpeakerAvatarSeed?: string
  reusedSpeakerAvatarIndex?: number
  fallbackSpeakerAvatarSeed?: string
  fallbackSpeakerAvatarIndex?: number
}): { speakerAvatarSeed?: string; speakerAvatarIndex?: number } {
  return {
    speakerAvatarSeed: input.reusedSpeakerAvatarSeed ?? input.fallbackSpeakerAvatarSeed,
    speakerAvatarIndex: input.reusedSpeakerAvatarIndex ?? input.fallbackSpeakerAvatarIndex,
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

const LS_KEY_UTTERANCES = 'mingle_demo_utterances'
const LS_KEY_USAGE = 'mingle_demo_usage_sec'
const LS_KEY_MESSAGE_COUNT = 'mingle_demo_message_count'
const LS_KEY_STT_DEBUG = 'mingle_stt_debug'
export const LOCAL_UTTERANCE_CACHE_LIMIT = 100
const NATIVE_STT_QUERY_KEY = 'nativeStt'
const NATIVE_STT_EVENT = 'mingle:native-stt'
const RECENT_TURN_CONTEXT_WINDOW_MS = 10_000
// A new bubble gets the previous bubble's last piece as context when that bubble ended this recently.
const PREVIOUS_BUBBLE_PIECE_WINDOW_MS = 10_000
// The room's last bubbles, from everyone, sent with each translation so a reply is read
// against what it answers. Older than this, the talk has moved on.
const CONVERSATION_CONTEXT_WINDOW_MS = 10 * 60_000
const CONVERSATION_CONTEXT_MAX_LINES = 4
const CONVERSATION_CONTEXT_MAX_CHARS = 200

export type ConversationContextLinePayload = { speaker: 'self' | 'other', sourceLanguage: string, text: string }

/**
 * The bubbles shown just before the one being translated, whoever said them.
 * A long bubble keeps its end: that is what the next one answers.
 */
export function buildConversationContextLines(input: {
  utterances: ReadonlyArray<Pick<Utterance, 'id' | 'originalText' | 'originalLang' | 'speakerUserId' | 'image' | 'voiceMessage' | 'createdAtMs'>>
  viewerUserId: string | null
  excludeUtteranceId?: string
  nowMs: number
}): ConversationContextLinePayload[] {
  const lines: ConversationContextLinePayload[] = []
  for (const utterance of input.utterances) {
    if (utterance.image || isWordlessVoiceMessage(utterance) || utterance.id === input.excludeUtteranceId) continue
    const text = (utterance.originalText || '').replace(/\s+/g, ' ').trim()
    if (!text) continue
    const createdAtMs = inferUtteranceCreatedAtMs(utterance)
    if (createdAtMs === null || createdAtMs > input.nowMs || input.nowMs - createdAtMs > CONVERSATION_CONTEXT_WINDOW_MS) continue
    lines.push({
      speaker: isOtherSpeakerUtterance(utterance, input.viewerUserId) ? 'other' : 'self',
      sourceLanguage: (utterance.originalLang || '').trim(),
      // 200 with the mark: the server cuts what is longer at its end, the part that matters.
      text: text.length > CONVERSATION_CONTEXT_MAX_CHARS
        ? `…${dropHalfCharacters(text.slice(1 - CONVERSATION_CONTEXT_MAX_CHARS))}`
        : text,
    })
  }
  return lines.slice(-CONVERSATION_CONTEXT_MAX_LINES)
}

/** Someone else's bubble: it is context for a translation, never a sentence the viewer is still finishing. */
export function isOtherSpeakerUtterance(utterance: Pick<Utterance, 'speakerUserId'>, viewerUserId: string | null): boolean {
  return Boolean(viewerUserId && utterance.speakerUserId && utterance.speakerUserId !== viewerUserId)
}
const LIVE_TRANSLATE_CLIENT_BUNDLE_REV = 'translation-debug-20260320-1'
const DEFAULT_PARTIAL_TRANSLATE_INTERVAL_MS = 2_000
// Listeners see a streamed translation grow in steps this short. Unchanged
// previews still go out once a second (LivePreviewSender).
const LIVE_PREVIEW_FLUSH_INTERVAL_MS = 100
const DEFAULT_PARTIAL_TRANSLATE_STEP = 20
// The ten-second speak trial (owner, 2026-11-25): the translation is the
// moment that sells the app, so it is asked for every 10 characters (any
// language) and at least every second, whatever the usual pace costs less.
export const EAGER_PARTIAL_TRANSLATE_STEP = 10
export const EAGER_PARTIAL_TRANSLATE_INTERVAL_MS = 1_000
const EAGER_PARTIAL_TRANSLATE_MIN_GAP_MS = 600
let activeNativeSttOwnerKey: string | null = null
let activeNativeSttOwnerLeaseId: string | null = null
// A room can remain mounted as a hidden background consumer while the list is
// visible. Keep a separate visible-consumer marker so a newly visible room can
// take over before the hidden room consumes the next native transcript event.
let activeNativeSttVisibleOwnerKey: string | null = null
let activeNativeSttVisibleOwnerLeaseId: string | null = null
let nativeSttSessionSequence = 0
let nativeSttOwnerLeaseSequence = 0

function createNativeSttSessionId(): string {
  nativeSttSessionSequence += 1
  return `web-native-stt-${Date.now()}-${nativeSttSessionSequence}-${Math.random().toString(36).slice(2, 8)}`
}

function createNativeSttOwnerLeaseId(): string {
  nativeSttOwnerLeaseSequence += 1
  return `web-native-stt-owner-${Date.now()}-${nativeSttOwnerLeaseSequence}-${Math.random().toString(36).slice(2, 8)}`
}

function claimNativeSttOwner(ownerKey: string, leaseId: string): void {
  activeNativeSttOwnerKey = ownerKey
  activeNativeSttOwnerLeaseId = leaseId
}

function releaseNativeSttOwner(ownerKey: string, leaseId: string): void {
  if (activeNativeSttOwnerKey !== ownerKey || activeNativeSttOwnerLeaseId !== leaseId) return
  activeNativeSttOwnerKey = null
  activeNativeSttOwnerLeaseId = null
}

function isNativeSttOwner(ownerKey: string, leaseId: string): boolean {
  return activeNativeSttOwnerKey === ownerKey && activeNativeSttOwnerLeaseId === leaseId
}

function claimNativeSttVisibleConsumer(ownerKey: string, leaseId: string): void {
  activeNativeSttVisibleOwnerKey = ownerKey
  activeNativeSttVisibleOwnerLeaseId = leaseId
}

function releaseNativeSttVisibleConsumer(ownerKey: string, leaseId: string): void {
  if (activeNativeSttVisibleOwnerKey !== ownerKey || activeNativeSttVisibleOwnerLeaseId !== leaseId) return
  activeNativeSttVisibleOwnerKey = null
  activeNativeSttVisibleOwnerLeaseId = null
}

function hasAnotherVisibleNativeSttConsumer(ownerKey: string, leaseId: string): boolean {
  return activeNativeSttVisibleOwnerKey === ownerKey
    && activeNativeSttVisibleOwnerLeaseId !== leaseId
}

type NativeAppUpdateWindow = Window & {
  __MINGLE_NATIVE_APP_UPDATE_STATUS?: unknown
  __MINGLE_LAST_NATIVE_STT_STATUS?: unknown
  __MINGLE_LAST_NATIVE_STT_CONVERSATION_ID?: unknown
  __MINGLE_LAST_NATIVE_STT_SESSION_ID?: unknown
  __MINGLE_LAST_NATIVE_MIC_PERMISSION?: unknown
  __MINGLE_NATIVE_STT_MESSAGE_QUEUE?: unknown
}

function readCachedNativeSttConversationId(cachedWindow: NativeAppUpdateWindow): string | null {
  const cached = cachedWindow.__MINGLE_LAST_NATIVE_STT_CONVERSATION_ID
  return typeof cached === 'string' && cached.trim() ? cached.trim() : null
}

function readCachedNativeSttSessionId(cachedWindow: NativeAppUpdateWindow): string | null {
  const cached = cachedWindow.__MINGLE_LAST_NATIVE_STT_SESSION_ID
  return typeof cached === 'string' && cached.trim() ? cached.trim() : null
}

function resolveRuntimeApiNamespace(): string {
  if (typeof window === 'undefined') {
    return clientApiNamespace
  }

  return readRequestedApiNamespaceFromSearch(window.location.search || '') || clientApiNamespace
}

function resolveSttRuntimeBehaviorContext(): {
  apiNamespace: string
  releaseVariant: MingleClientReleaseVariant
  behaviorProfile: MingleBehaviorProfile
} {
  const apiNamespace = resolveRuntimeApiNamespace()
  const releaseVariant = apiNamespace
    ? resolveMingleClientReleaseVariant(apiNamespace)
    : resolveDefaultMingleClientReleaseVariant()
  return {
    apiNamespace,
    releaseVariant,
    behaviorProfile: apiNamespace
      ? resolveMingleBehaviorProfile(apiNamespace)
      : resolveDefaultMingleBehaviorProfile(),
  }
}

export function buildPersistedUtteranceCache<T>(
  utterances: T[],
  maxItems?: number | null,
): T[] {
  if (typeof maxItems !== 'number' || !Number.isFinite(maxItems) || maxItems <= 0) {
    return utterances
  }

  const normalizedMaxItems = Math.floor(maxItems)
  if (utterances.length <= normalizedMaxItems) return utterances
  return utterances.slice(-normalizedMaxItems)
}

export function persistUtterancesSnapshot(
  utterances: Utterance[],
  storageNamespace?: string,
  options?: { maxItems?: number | null },
): void {
  if (typeof window === 'undefined') return

  try {
    const storageKey = buildStorageKey(LS_KEY_UTTERANCES, storageNamespace)
    const persistedUtterances = buildPersistedUtteranceCache(utterances, options?.maxItems)
    if (persistedUtterances.length === 0) {
      window.localStorage.removeItem(storageKey)
      return
    }

    window.localStorage.setItem(storageKey, JSON.stringify(persistedUtterances))
  } catch {
    // Ignore local persistence failures.
  }
}

export function normalizePersistedMessageCount(value: number): number {
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0
}

export function countPersistedUtterances(utterances: Utterance[]): number {
  const seenIds = new Set<string>()
  let count = 0
  for (const utterance of utterances) {
    const id = typeof utterance.id === 'string' ? utterance.id.trim() : ''
    const originalText = typeof utterance.originalText === 'string' ? utterance.originalText.trim() : ''
    if (!id || !originalText || seenIds.has(id)) continue
    seenIds.add(id)
    count += 1
  }
  return count
}

export function persistMessageCountSnapshot(
  messageCount: number,
  storageNamespace?: string,
): void {
  if (typeof window === 'undefined') return

  try {
    window.localStorage.setItem(
      buildStorageKey(LS_KEY_MESSAGE_COUNT, storageNamespace),
      String(normalizePersistedMessageCount(messageCount)),
    )
  } catch {
    // Ignore local persistence failures.
  }
}

function isNativeAppRuntime(): boolean {
  return typeof window !== 'undefined'
    && typeof window.ReactNativeWebView?.postMessage === 'function'
}

export type PartialTranslateMode = 'time' | 'char' | 'both' | 'clause'

export function parsePartialTranslateMode(rawMode: string | undefined): PartialTranslateMode {
  const normalized = (rawMode || '').trim().toLowerCase()
  if (normalized === 'time') return 'time'
  if (normalized === 'both') return 'both'
  if (normalized === 'char') return 'char'
  // Default: a new request every few new characters (each answer fixes the
  // finished sentences and shows the rest provisionally). See shouldRequestInterimFill.
  return 'clause'
}

export function parsePositiveIntWithFallback(rawValue: string | undefined, fallback: number): number {
  const parsed = Number.parseInt((rawValue || '').trim(), 10)
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback
  return parsed
}

export function shouldTriggerPartialTranslate(input: {
  mode: PartialTranslateMode
  isInitialRequest: boolean
  targetLanguagesChanged: boolean
  textLength: number
  currentText: string
  lastRequestedText: string
  lastTranslateLen: number
  charStep: number
  elapsedSinceLastRequestMs: number
  intervalMs: number
}): { shouldRequest: boolean, nextLastTranslateLen: number } {
  if (input.textLength <= 0) {
    return { shouldRequest: false, nextLastTranslateLen: input.lastTranslateLen }
  }

  const normalizedLastRequestedText = input.lastRequestedText.trim()
  const normalizedCurrentText = input.currentText.trim()
  const nextLastTranslateLen = Math.floor(input.textLength / input.charStep) * input.charStep

  if (input.isInitialRequest || input.targetLanguagesChanged) {
    return { shouldRequest: true, nextLastTranslateLen }
  }

  const charTriggered = (
    (input.mode === 'char' || input.mode === 'both')
    && input.textLength >= (input.lastTranslateLen + input.charStep)
  )
  const timeTriggered = (
    (input.mode === 'time' || input.mode === 'both')
    && normalizedCurrentText !== normalizedLastRequestedText
    && input.elapsedSinceLastRequestMs >= input.intervalMs
  )

  const clauseTriggered = input.mode === 'clause'
    && shouldRequestInterimFill(normalizedCurrentText, normalizedLastRequestedText)
  const triggered = charTriggered || timeTriggered || clauseTriggered

  return {
    shouldRequest: triggered,
    nextLastTranslateLen: triggered ? nextLastTranslateLen : input.lastTranslateLen,
  }
}

/** An interim request older than this no longer holds back the next one. */
export const PARTIAL_TRANSLATE_IN_FLIGHT_TIMEOUT_MS = 8_000

export function shouldWaitForInFlightPartialTranslate(input: {
  hasActiveRequest: boolean
  targetLanguagesChanged: boolean
  elapsedSinceLastRequestMs: number
}): boolean {
  if (!input.hasActiveRequest || input.targetLanguagesChanged) return false
  return input.elapsedSinceLastRequestMs < PARTIAL_TRANSLATE_IN_FLIGHT_TIMEOUT_MS
}

const PARTIAL_TRANSLATE_MODE = parsePartialTranslateMode(
  process.env.NEXT_PUBLIC_LIVE_PARTIAL_TRANSLATE_MODE,
)
const PARTIAL_TRANSLATE_INTERVAL_MS = parsePositiveIntWithFallback(
  process.env.NEXT_PUBLIC_LIVE_PARTIAL_TRANSLATE_INTERVAL_MS,
  DEFAULT_PARTIAL_TRANSLATE_INTERVAL_MS,
)
const PARTIAL_TRANSLATE_STEP = parsePositiveIntWithFallback(
  process.env.NEXT_PUBLIC_LIVE_PARTIAL_TRANSLATE_CHAR_STEP,
  DEFAULT_PARTIAL_TRANSLATE_STEP,
)

type ConnectionStatus = 'idle' | 'connecting' | 'ready' | 'error'

export function buildLanguageSelectionSignature(languages: string[]): string {
  return languages
    .map((language) => language.trim())
    .filter(Boolean)
    .join('\u001f')
}

export function buildSonioxLanguageHints(languages: string[]): string[] {
  const hints: string[] = []
  const seen = new Set<string>()
  for (const languageRaw of languages) {
    const language = canonicalizeSonioxLanguageHintCode(languageRaw)
    if (!language) continue
    const key = language.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    hints.push(language)
  }
  return hints
}

type NativeSttStartCommand = {
  type: 'native_stt_start'
  payload: {
    conversationId: string
    sessionId: string
    wsUrl: string
    sttModel: string
    aecEnabled: boolean
    // Sent only for device audio; shells without it capture the microphone.
    captureSource?: SttCaptureSource
    // iOS: record from the earphones' microphone instead of the phone's.
    earphoneMicrophone?: boolean
    apiNamespace: string
    releaseVariant: MingleClientReleaseVariant
    behaviorProfile: MingleBehaviorProfile
    sonioxManualFinalizeSilenceMs: number
    sttSegmentationMode?: string
    sonioxEndpointMaxDelayMs: number
    sonioxEndpointTuningStep: number
  }
}

type NativeSttStopCommand = {
  type: 'native_stt_stop'
  payload: {
    conversationId?: string
    sessionId?: string
    pendingText: string
    pendingLanguage: string
    force?: boolean
  }
}

type NativeSttStatusRequestCommand = {
  type: 'native_stt_status_request'
  payload: {
    conversationId: string
  }
}

type NativeSttSetAecCommand = {
  type: 'native_stt_set_aec'
  payload: { enabled: boolean }
}

type NativeSttSetEarphoneMicrophoneCommand = {
  type: 'native_stt_set_earphone_microphone'
  payload: { enabled: boolean }
}

// A piece of the translated sentence our TTS is reading aloud (Soniox
// stt-rt-v6 agent text input); the native STT socket relays it to the server.
type NativeSttAgentTextCommand = {
  type: 'native_stt_agent_text'
  payload: { text: string; endOfSegment: boolean }
}

type NativeOpenAppSettingsCommand = {
  type: 'native_open_app_settings'
  payload: {
    reason: string
  }
}

type NativeSttBridgeCommand =
  | NativeSttStartCommand
  | NativeSttStopCommand
  | NativeSttStatusRequestCommand
  | NativeSttSetAecCommand
  | NativeSttSetEarphoneMicrophoneCommand
  | NativeSttAgentTextCommand
  | NativeOpenAppSettingsCommand

export type NativeMicPermissionRecoveryAction = 'none' | 'open_ios_settings'

type NativeSttBridgeEvent =
  | {
      type: 'status'
      status: string
      conversationId?: string
      sessionId?: string
      replay?: boolean
      running?: boolean
      serverReady?: boolean
      stopping?: boolean
      eventSequence?: number
    }
  | { type: 'message', raw: string, conversationId?: string, sessionId?: string, queueId?: string }
  | { type: 'error', message: string, code?: string, platform?: string, conversationId?: string, sessionId?: string }
  | { type: 'permission', permission: string, platform?: string }
  | { type: 'capabilities', openAppSettings: boolean }
  | { type: 'close', reason: string, conversationId?: string, sessionId?: string }

type NativeSttBridgeMessageEvent = Extract<NativeSttBridgeEvent, { type: 'message' }>

export function resolveNativeMicPermissionRecoveryAction(input: {
  message?: string
  code?: string
  platform?: string
  permission?: string
}): NativeMicPermissionRecoveryAction {
  const platform = (input.platform || '').trim().toLowerCase()
  if (platform !== 'ios') return 'none'

  const permission = (input.permission || '').trim().toLowerCase()
  if (permission === 'denied') {
    return 'open_ios_settings'
  }

  const code = (input.code || '').trim().toLowerCase()
  if (code === 'mic_permission') {
    return 'open_ios_settings'
  }

  const message = (input.message || '').trim().toLowerCase()
  if (message === 'mic_permission_denied' || message === 'mic_permission_denied_after_prompt') {
    return 'open_ios_settings'
  }

  return 'none'
}

export function resolveCachedNativeMicPermissionRecoveryAction(input: {
  apiNamespace?: string
  permission?: string
}): NativeMicPermissionRecoveryAction {
  const normalizedNamespace = (input.apiNamespace || '').trim().toLowerCase()
  const platform = normalizedNamespace.startsWith('ios/')
    ? 'ios'
    : normalizedNamespace.startsWith('android/')
      ? 'android'
      : undefined

  return resolveNativeMicPermissionRecoveryAction({
    platform,
    permission: input.permission,
  })
}

export function shouldOpenNativeMicSettingsOnRetry(input: {
  useNativeStt: boolean
  connectionStatus: ConnectionStatus
  recoveryAction: NativeMicPermissionRecoveryAction
  supportsNativeOpenAppSettingsCommand: boolean
}): boolean {
  if (!input.useNativeStt) return false
  if (input.connectionStatus !== 'idle') return false
  return input.recoveryAction === 'open_ios_settings'
}

// The user closed the system screen-capture prompt of a device-audio start:
// a cancel, so the room goes back to idle instead of showing an error.
export function isNativeDeviceAudioConsentDeclined(input: {
  code?: string
  message?: string
}): boolean {
  const code = (input.code || '').trim().toLowerCase()
  if (code === 'device_audio_permission') return true
  return (input.message || '').trim().toLowerCase() === 'device_audio_permission_denied'
}

export function shouldResetConnectionToIdleForNativeMicRecovery(input: {
  platform?: string
  code?: string
  message?: string
  permission?: string
}): boolean {
  // A refusal is not a failed connection, on either phone: the notice says where
  // to allow it (microphone-refused.ts). Android asks again at the next tap.
  return resolveNativeMicPermissionRecoveryAction(input) === 'open_ios_settings'
    || isMicrophoneRefusedSttEvent({ ...input, type: 'error' })
}

export function resolveConnectionStatusFromNativeBridgeStatus(input: {
  nativeStatus?: string | null
  previousConnectionStatus: ConnectionStatus
}): ConnectionStatus | null {
  const nativeStatus = (input.nativeStatus || '').trim().toLowerCase()
  if (!nativeStatus) return null

  if (nativeStatus === 'ready') {
    return 'ready'
  }

  if (
    nativeStatus === 'connecting'
    || nativeStatus === 'starting'
    || nativeStatus === 'recovering'
  ) {
    return 'connecting'
  }

  if (nativeStatus === 'running' || nativeStatus === 'silenced') {
    return input.previousConnectionStatus === 'ready' ? 'ready' : 'connecting'
  }

  if (nativeStatus === 'stopping') {
    return 'idle'
  }

  if (nativeStatus === 'idle' || nativeStatus === 'stopped' || nativeStatus === 'closed') {
    return 'idle'
  }

  if (nativeStatus === 'error' || nativeStatus === 'failed') {
    return 'error'
  }

  return null
}

function isLiveNativeBridgeStatus(status: unknown): boolean {
  if (typeof status !== 'string') return false
  const normalized = status.trim().toLowerCase()
  return normalized === 'running'
    || normalized === 'ready'
    || normalized === 'silenced'
    || normalized === 'starting'
    || normalized === 'connecting'
    || normalized === 'recovering'
}

function isTerminalNativeBridgeStatus(status: unknown): boolean {
  if (typeof status !== 'string') return false
  const normalized = status.trim().toLowerCase()
  return normalized === 'idle'
    || normalized === 'stopped'
    || normalized === 'closed'
}

export function shouldBlockNativeSttSessionEvent(input: {
  eventSessionId?: string | null
  activeSessionId?: string | null
  activeSessionIsAuthoritative?: boolean
}): boolean {
  const eventSessionId = (input.eventSessionId || '').trim()
  const activeSessionId = (input.activeSessionId || '').trim()
  if (!eventSessionId || !activeSessionId || input.activeSessionIsAuthoritative === false) return false
  return eventSessionId !== activeSessionId
}

export function shouldDeferNativeSttSessionEvent(input: {
  eventSessionId?: string | null
  provisionalSessionId?: string | null
  activeSessionIsAuthoritative?: boolean
}): boolean {
  const eventSessionId = (input.eventSessionId || '').trim()
  const provisionalSessionId = (input.provisionalSessionId || '').trim()
  if (input.activeSessionIsAuthoritative !== false) return false
  if (!eventSessionId || !provisionalSessionId) return false
  return eventSessionId !== provisionalSessionId
}

export function shouldApplyNativeBridgeConnectionStatus(input: {
  nextConnectionStatus: ConnectionStatus | null
  isStopping?: boolean
  nativeStopRequested?: boolean
  stopIntent?: boolean
}): boolean {
  if (!input.nextConnectionStatus) return false
  if (input.isStopping || input.nativeStopRequested || input.stopIntent) {
    return input.nextConnectionStatus === 'idle'
  }
  return true
}

export function shouldCompleteNativeStopFromStatus(input: {
  status: string; stopping?: boolean; stopRequested: boolean
}): boolean {
  // Older iOS shells synthesize stopped as soon as stop() is accepted.
  // Only the actual close lifecycle (or server ACK/close handler) completes it.
  return input.stopRequested && !input.stopping && input.status.trim().toLowerCase() === 'closed'
}

export function shouldPromoteConnectionStatusFromNativeActivity(input: {
  previousConnectionStatus: ConnectionStatus
  isStopping?: boolean
  nativeStopRequested?: boolean
  stopIntent?: boolean
  message?: Record<string, unknown>
}): boolean {
  if (input.isStopping || input.nativeStopRequested || input.stopIntent) return false
  if (input.message && input.message.status !== 'ready' && !parseSttTranscriptMessage(input.message)) return false
  return input.previousConnectionStatus !== 'ready'
}

export function shouldHandleNativeBridgeServerMessage(input: {
  message: Record<string, unknown>
  isStopping?: boolean
  nativeStopRequested?: boolean
  stopIntent?: boolean
}): boolean {
  if (!(input.isStopping || input.nativeStopRequested || input.stopIntent)) return true
  return input.message.status !== 'ready'
}

export function shouldTakeOverNativeSttOwnerForMessage(input: {
  hasActiveOwner: boolean
  isCurrentOwner: boolean
  messageConversationId?: string | null
  currentConversationId?: string | null
  isVisible?: boolean
}): boolean {
  if (!input.hasActiveOwner || input.isCurrentOwner || input.isVisible === false) return false
  const messageConversationId = (input.messageConversationId || '').trim()
  const currentConversationId = (input.currentConversationId || '').trim()
  return Boolean(messageConversationId && currentConversationId && messageConversationId === currentConversationId)
}

export function shouldRunNativeConnectingWatchdog(input: {
  connectionStatus: ConnectionStatus
  useNativeStt: boolean
  isCurrentOwner: boolean
  isVisible?: boolean
  isStopping?: boolean
  nativeStopRequested?: boolean
}): boolean {
  return input.connectionStatus === 'connecting'
    && input.useNativeStt
    && (input.isCurrentOwner || input.isVisible === true)
    && !input.isStopping
    && !input.nativeStopRequested
}

export function shouldTrackUsageForConnectionStatus(connectionStatus: ConnectionStatus): boolean {
  return connectionStatus === 'ready'
}

declare global {
  interface Window {
    ReactNativeWebView?: {
      postMessage: (message: string) => void
    }
  }
}

function shouldUseNativeSttBridge(): boolean {
  if (typeof window === 'undefined') return false
  if (typeof window.ReactNativeWebView?.postMessage !== 'function') return false
  try {
    const params = new URLSearchParams(window.location.search || '')
    const value = (params.get(NATIVE_STT_QUERY_KEY) || '').trim().toLowerCase()
    if (!value) return true
    if (value === '0' || value === 'false' || value === 'off') return false
    if (value === '1' || value === 'true' || value === 'on') return true
    return true
  } catch {
    return true
  }
}

function floatTo16BitPCM(input: Float32Array): Int16Array {
  const output = new Int16Array(input.length)
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]))
    output[i] = s < 0 ? s * 0x8000 : s * 0x7fff
  }
  return output
}

function toBase64(data: Int16Array): string {
  const bytes = new Uint8Array(data.buffer)
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary)
}

function inferUtteranceCreatedAtMs(utterance: Pick<Utterance, 'id' | 'createdAtMs'>): number | null {
  if (typeof utterance.createdAtMs === 'number' && Number.isFinite(utterance.createdAtMs) && utterance.createdAtMs > 0) {
    return Math.floor(utterance.createdAtMs)
  }
  const match = /^u-(\d+)-/.exec(utterance.id)
  if (!match) return null
  const parsed = Number(match[1])
  if (!Number.isFinite(parsed) || parsed <= 0) return null
  return Math.floor(parsed)
}

// Stored and hydrated utterances keep explicit variants; a legacy generic `zh`
// (source, translation or target key) is resolved against the utterance's own
// languages, the room's languages and the text.
function normalizeStoredUtterance(utterance: Utterance, roomLanguages?: LanguageCandidates | null): Utterance {
  const createdAtMs = inferUtteranceCreatedAtMs(utterance)
  const canonical = canonicalizeUtteranceLanguages(utterance, { roomLanguages })
  const normalizedOriginalLang = classifyChineseLanguage(canonical.originalLang)
    ? canonical.originalLang
    : normalizeIncomingSourceLanguage(canonical.originalLang)
  if (
    canonical === utterance
    && (createdAtMs === null || createdAtMs === utterance.createdAtMs)
    && normalizedOriginalLang === utterance.originalLang
  ) return utterance
  return {
    ...canonical,
    ...(createdAtMs !== null ? { createdAtMs } : {}),
    originalLang: normalizedOriginalLang,
  }
}

function normalizeStoredUtteranceList(utterances: Utterance[]): Utterance[] {
  const seen = new Set<string>()
  return utterances
    .filter((utterance) => {
      if (!utterance || typeof utterance.id !== 'string' || !utterance.id.trim()) return false
      if (seen.has(utterance.id)) return false
      seen.add(utterance.id)
      return true
    })
    .map((utterance) => normalizeStoredUtterance(utterance))
}

function parseStoredUtterances(rawValue: string): Utterance[] {
  return normalizeStoredUtteranceList(JSON.parse(rawValue) as Utterance[])
}

function isJsonQuoteEscaped(rawValue: string, quoteIndex: number): boolean {
  let backslashCount = 0
  for (let index = quoteIndex - 1; index >= 0 && rawValue[index] === '\\'; index -= 1) {
    backslashCount += 1
  }
  return backslashCount % 2 === 1
}

export function parseRecentStoredUtterances(rawValue: string, limit: number): {
  utterances: Utterance[]
  hasOlder: boolean
} | null {
  const raw = rawValue.trim()
  if (!raw.startsWith('[') || !raw.endsWith(']') || limit <= 0) return null

  const objectJsons: string[] = []
  let firstObjectStart = raw.length
  let objectEnd = -1
  let depth = 0
  let inString = false

  for (let index = raw.length - 1; index >= 0; index -= 1) {
    const char = raw[index]
    if (char === '"') {
      if (!isJsonQuoteEscaped(raw, index)) {
        inString = !inString
      }
      continue
    }
    if (inString) {
      continue
    }
    if (char === '}') {
      if (depth === 0) objectEnd = index
      depth += 1
      continue
    }
    if (char !== '{' || depth === 0) continue

    depth -= 1
    if (depth !== 0 || objectEnd < index) continue
    firstObjectStart = index
    objectJsons.unshift(raw.slice(index, objectEnd + 1))
    objectEnd = -1
    if (objectJsons.length >= limit) break
  }

  if (objectJsons.length === 0) {
    return raw === '[]' ? { utterances: [], hasOlder: false } : null
  }

  const parsed = normalizeStoredUtteranceList(JSON.parse(`[${objectJsons.join(',')}]`) as Utterance[])
  return {
    utterances: parsed,
    hasOlder: raw.slice(0, firstObjectStart).includes('{'),
  }
}

type ConversationHydrationLeaveNoticePayload = {
  userId?: string
  name?: string | null
  handle?: string | null
  leftAtMs?: number
  isOfficial?: boolean
  isOperator?: boolean
}

type ConversationHydrationInviteNoticePayload = {
  inviteeUserId?: string
  inviteeName?: string | null
  inviteeHandle?: string | null
  invitedByUserId?: string
  invitedByName?: string | null
  invitedByHandle?: string | null
  invitedAtMs?: number
  inviteeBadge?: string
  invitedByBadge?: string
}

type ConversationHydrationPayload = {
  usageSec?: number
  messageCount?: number
  utterances?: ConversationHydrationUtterance[]
  hasMoreUtterances?: boolean
  oldestMessageCursor?: ConversationHydrationCursor | null
  conversation?: {
    isMultiMember?: boolean
  }
  leaveNotices?: ConversationHydrationLeaveNoticePayload[]
  recalledMessageIds?: string[]
  inviteNotices?: ConversationHydrationInviteNoticePayload[]
  voiceTalkNotices?: unknown
  operatorDisclosure?: boolean
}

// One member's departure (see leaveConversationChannel on the server), for
// rendering an in-room "{name} left" notice — KakaoTalk-style: this is
// chrome shown only inside the room's own message timeline, never a toast,
// push notification, or list-preview text. Not paginated: the server always
// returns the room's complete departure history regardless of the message
// window, so this can be replaced wholesale on every hydration refresh.
export type ConversationLeaveNotice = {
  userId: string
  name: string | null
  handle: string | null
  leftAtMs: number
  // Badge flags of the member who left, only when true — the notice names
  // them, so an operator's name is rendered with its label.
  isOfficial?: true
  isOperator?: true
}

export function normalizeConversationHydrationLeaveNotices(rawNotices: unknown): ConversationLeaveNotice[] {
  if (!Array.isArray(rawNotices)) return []

  const result: ConversationLeaveNotice[] = []
  for (const raw of rawNotices) {
    if (!raw || typeof raw !== 'object') continue
    const record = raw as ConversationHydrationLeaveNoticePayload
    const userId = typeof record.userId === 'string' ? record.userId.trim() : ''
    const leftAtMs = typeof record.leftAtMs === 'number' ? record.leftAtMs : Number(record.leftAtMs)
    if (!userId || !Number.isFinite(leftAtMs) || leftAtMs <= 0) continue
    result.push({
      userId,
      name: typeof record.name === 'string' ? record.name : null,
      handle: typeof record.handle === 'string' ? record.handle : null,
      leftAtMs: Math.floor(leftAtMs),
      ...readAccountBadgeFlags(record as Record<string, unknown>),
    })
  }
  return result
}

function areConversationLeaveNoticesEqual(
  left: ConversationLeaveNotice[],
  right: ConversationLeaveNotice[],
): boolean {
  return left === right || (
    left.length === right.length
    && left.every((notice, index) => {
      const candidate = right[index]
      return notice.userId === candidate.userId
        && notice.name === candidate.name
        && notice.handle === candidate.handle
        && notice.leftAtMs === candidate.leftAtMs
        && notice.isOfficial === candidate.isOfficial
        && notice.isOperator === candidate.isOperator
    })
  )
}

// One AppConversationChannelInvite row (see its doc comment on the server),
// for rendering an in-room "{inviter} invited {invitee}" notice — same
// KakaoTalk-style timeline chrome as ConversationLeaveNotice above, written
// the moment the invite happens rather than deferred to the invitee's first
// message. Not paginated, same reasoning as leave notices.
export type ConversationInviteNotice = {
  inviteeUserId: string
  inviteeName: string | null
  inviteeHandle: string | null
  invitedByUserId: string
  invitedByName: string | null
  invitedByHandle: string | null
  invitedAtMs: number
  // Account badge of each named side, present only when that account has one.
  inviteeBadge?: AccountBadgeKind
  invitedByBadge?: AccountBadgeKind
}

export function normalizeConversationHydrationInviteNotices(rawNotices: unknown): ConversationInviteNotice[] {
  if (!Array.isArray(rawNotices)) return []

  const result: ConversationInviteNotice[] = []
  for (const raw of rawNotices) {
    if (!raw || typeof raw !== 'object') continue
    const record = raw as ConversationHydrationInviteNoticePayload
    const inviteeUserId = typeof record.inviteeUserId === 'string' ? record.inviteeUserId.trim() : ''
    const invitedByUserId = typeof record.invitedByUserId === 'string' ? record.invitedByUserId.trim() : ''
    const invitedAtMs = typeof record.invitedAtMs === 'number' ? record.invitedAtMs : Number(record.invitedAtMs)
    if (!inviteeUserId || !invitedByUserId || !Number.isFinite(invitedAtMs) || invitedAtMs <= 0) continue
    const inviteeBadge = readAccountBadgeKind(record.inviteeBadge)
    const invitedByBadge = readAccountBadgeKind(record.invitedByBadge)
    result.push({
      inviteeUserId,
      inviteeName: typeof record.inviteeName === 'string' ? record.inviteeName : null,
      inviteeHandle: typeof record.inviteeHandle === 'string' ? record.inviteeHandle : null,
      invitedByUserId,
      invitedByName: typeof record.invitedByName === 'string' ? record.invitedByName : null,
      invitedByHandle: typeof record.invitedByHandle === 'string' ? record.invitedByHandle : null,
      invitedAtMs: Math.floor(invitedAtMs),
      ...(inviteeBadge ? { inviteeBadge } : {}),
      ...(invitedByBadge ? { invitedByBadge } : {}),
    })
  }
  return result
}

function areConversationInviteNoticesEqual(
  left: ConversationInviteNotice[],
  right: ConversationInviteNotice[],
): boolean {
  return left === right || (
    left.length === right.length
    && left.every((notice, index) => {
      const candidate = right[index]
      return notice.inviteeUserId === candidate.inviteeUserId
        && notice.inviteeName === candidate.inviteeName
        && notice.inviteeHandle === candidate.inviteeHandle
        && notice.invitedByUserId === candidate.invitedByUserId
        && notice.invitedByName === candidate.invitedByName
        && notice.invitedByHandle === candidate.invitedByHandle
        && notice.invitedAtMs === candidate.invitedAtMs
        && notice.inviteeBadge === candidate.inviteeBadge
        && notice.invitedByBadge === candidate.invitedByBadge
    })
  )
}

function normalizeConversationHydrationCursor(rawCursor: unknown): ConversationHydrationCursor | null {
  if (!rawCursor || typeof rawCursor !== 'object' || Array.isArray(rawCursor)) return null
  const cursor = rawCursor as Record<string, unknown>
  const createdAtMs = typeof cursor.createdAtMs === 'number' ? cursor.createdAtMs : Number(cursor.createdAtMs)
  const messageId = typeof cursor.messageId === 'string' ? cursor.messageId.trim() : ''
  if (!Number.isFinite(createdAtMs) || createdAtMs <= 0 || !messageId) return null
  return {
    createdAtMs: Math.floor(createdAtMs),
    messageId,
  }
}

export function normalizeConversationHydrationUtterances(
  rawUtterances: unknown,
  roomLanguages?: LanguageCandidates | null,
): Utterance[] {
  if (!Array.isArray(rawUtterances)) return []

  return rawUtterances
    .filter((utterance) => utterance && typeof utterance === 'object')
    .map((utterance) => {
      const record = utterance as ConversationHydrationUtterance
      // Hydration and committed live utterances share this parser, so both
      // carry the sender's badge the same way.
      const speakerBadge = readAccountBadgeKind(record.speakerBadge)
      const replyTo = normalizeMessageReplyReference(record.replyTo)
      const deletedContent = record.recalled === true ? normalizeDeletedMessageContent(record.deletedContent) : undefined
      return normalizeStoredUtterance({
        id: typeof record.id === 'string' ? record.id : '',
        ...(record.recalled === true ? { recalled: true } : {}),
        ...(deletedContent ? { deletedContent } : {}),
        ...(record.sentByViewer === true ? { sentByViewer: true } : {}),
        ...(normalizeConversationMessageImage(record.image) ? { image: normalizeConversationMessageImage(record.image) } : {}),
        ...(normalizeVoiceMessage(record.voiceMessage) ? { voiceMessage: normalizeVoiceMessage(record.voiceMessage) } : {}),
        ...(normalizeVoiceCallMessage(record.voiceCall) ? { voiceCall: normalizeVoiceCallMessage(record.voiceCall)! } : {}),
        ...(normalizeHashRushMessage(record.hashRush) ? { hashRush: normalizeHashRushMessage(record.hashRush)! } : {}),
        ...(record.voiceCaption === true ? { voiceCaption: true as const } : {}),
        originalText: typeof record.originalText === 'string' ? record.originalText : '',
        ...(typeof record.originalDisplayText === 'string' && record.originalDisplayText.trim()
          && record.originalDisplayText !== record.originalText
          ? { originalDisplayText: record.originalDisplayText }
          : {}),
        originalLang: typeof record.originalLang === 'string' ? record.originalLang : 'unknown',
        ...pickSourceLanguageBubbleFlags(record),
        targetLanguages: Array.isArray(record.targetLanguages)
          ? record.targetLanguages.filter((language): language is string => typeof language === 'string')
          : [],
        translations: typeof record.translations === 'object' && record.translations
          ? Object.fromEntries(
              Object.entries(record.translations).filter((entry): entry is [string, string] => (
                typeof entry[0] === 'string' && typeof entry[1] === 'string'
              )),
            )
          : {},
        translationFinalized: typeof record.translationFinalized === 'object' && record.translationFinalized
          ? Object.fromEntries(
              Object.entries(record.translationFinalized).filter((entry): entry is [string, boolean] => (
                typeof entry[0] === 'string' && entry[1] === true
              )),
            )
          : {},
        createdAtMs: typeof record.createdAtMs === 'number' ? record.createdAtMs : undefined,
        ...(typeof record.serverCreatedAtMs === 'number' && Number.isFinite(record.serverCreatedAtMs)
          && record.serverCreatedAtMs > 0 ? {
            serverCreatedAtMs: record.serverCreatedAtMs,
            ...(typeof record.serverMessageId === 'string' ? { serverMessageId: record.serverMessageId } : {}),
            ...(typeof record.serverPersistedAtMs === 'number' && Number.isFinite(record.serverPersistedAtMs)
              ? { serverPersistedAtMs: record.serverPersistedAtMs } : {}),
          } : {}),
        ...(typeof record.speaker === 'string' && record.speaker.trim() ? { speaker: record.speaker.trim() } : {}),
        ...(typeof record.speakerAvatarSeed === 'string' && record.speakerAvatarSeed.trim()
          ? { speakerAvatarSeed: record.speakerAvatarSeed.trim() }
          : {}),
        ...(typeof record.speakerAvatarIndex === 'number'
          ? { speakerAvatarIndex: record.speakerAvatarIndex }
          : {}),
        ...(typeof record.speakerName === 'string' && record.speakerName.trim()
          ? { speakerName: record.speakerName.trim() }
          : {}),
        ...(typeof record.speakerUserId === 'string' && record.speakerUserId.trim()
          ? { speakerUserId: record.speakerUserId.trim() }
          : {}),
        ...(typeof record.speakerImage === 'string' && record.speakerImage.trim()
          ? { speakerImage: record.speakerImage.trim() }
          : {}),
        ...(speakerBadge ? { speakerBadge } : {}),
        ...(typeof record.speakerCountry === 'string' && record.speakerCountry.trim()
          ? { speakerCountry: record.speakerCountry.trim() }
          : {}),
        ...(replyTo ? { replyTo } : {}),
      }, roomLanguages)
    })
    .map((utterance) => (utterance.recalled ? toRecalledUtterance(utterance) : utterance))
    .filter((utterance) => utterance.id && (utterance.recalled || utterance.originalText.trim()))
}

function buildConversationHydrationApiPath(
  conversationId: string,
  cursor?: ConversationHydrationCursor | null,
): string {
  const normalizedConversationId = conversationId.trim()
  const basePath = `/conversations/${encodeURIComponent(normalizedConversationId)}` as `/${string}`
  if (!cursor) return buildClientApiPath(basePath)

  const params = new URLSearchParams({
    beforeCreatedAtMs: String(cursor.createdAtMs),
    beforeMessageId: cursor.messageId,
  })
  return buildClientApiPath(`${basePath}?${params.toString()}` as `/${string}`)
}

export function normalizeSttTurnText(rawText: string): string {
  // Strip endpoint markers at the client boundary so downstream paths
  // (bubble/render/log/translate) all operate on marker-free text.
  return rawText
    .replace(/<\/?(?:end|fin)>/giu, '')
    .replace(/^[\s.,!?;:，。、…—–-]+/u, '')
    .trim()
}

export function normalizeLangForCompare(rawLanguage: string): string {
  return (rawLanguage || '').trim().replace('_', '-').toLowerCase().split('-')[0] || ''
}

function normalizeTranslationLanguageCode(rawLanguage: string): string {
  const canonical = canonicalizeTranslationLanguageCode(rawLanguage)
  if (canonical) return canonical
  return (rawLanguage || '').trim().replace(/_/g, '-')
}

function normalizeTranslationLanguageKey(rawLanguage: string): string {
  return normalizeTranslationLanguageCode(rawLanguage).toLowerCase()
}

export interface SourceLanguageContext {
  /** The room's languages; a single Chinese variant among them decides a generic `zh`. */
  candidates?: LanguageCandidates | null
  /**
   * The text was typed, so its script is evidence. Leave false for speech
   * recognition output: the recognizer writes Simplified for every speaker.
   */
  preferScript?: boolean
}

function normalizeSourceLanguageMatchKey(rawLanguage: string, rawText = '', context: SourceLanguageContext = {}): string {
  if (classifyChineseLanguage(rawLanguage)) {
    return normalizeIncomingSourceLanguage(rawLanguage, rawText, context).toLowerCase()
  }
  return normalizeLangForCompare(rawLanguage)
}

// Chinese is always resolved to zh-CN or zh-TW, never forced to one of them:
// a generic `zh` (Soniox and models often only say that) is decided by the
// room's Chinese variant and, for typed text or a room with both, the script.
function normalizeIncomingSourceLanguage(rawLanguage: string, rawText = '', context: SourceLanguageContext = {}): string {
  if (classifyChineseLanguage(rawLanguage)) {
    return resolveChineseVariant({
      language: rawLanguage,
      text: rawText,
      candidates: context.candidates,
      preferScript: context.preferScript === true,
    })
  }
  return (rawLanguage || '').trim().replace(/_/g, '-')
}

/** Rewrites a translation record's keys to canonical codes (a generic `zh` included). */
export function canonicalizeTranslationKeys(
  translationsRaw: Record<string, string>,
  context: { candidates?: LanguageCandidates | null, sourceLanguage?: string } = {},
): Record<string, string> {
  const canonical = canonicalizeUtteranceLanguages({
    id: '',
    originalText: '',
    originalLang: context.sourceLanguage || 'unknown',
    translations: translationsRaw,
  }, { roomLanguages: context.candidates })
  return canonical.translations
}

function shouldKeepSourceLanguageBubble(options?: {
  sourceLanguagesMixed?: boolean
  sourceTextHasForeignScript?: boolean
}): boolean {
  return options?.sourceLanguagesMixed === true || options?.sourceTextHasForeignScript === true
}

export function stripSourceLanguageFromTranslations(
  translationsRaw: Record<string, string>,
  sourceLanguageRaw: string,
  options?: {
    keepSourceLanguage?: boolean
  },
): Record<string, string> {
  const sourceLanguage = normalizeTranslationLanguageKey(sourceLanguageRaw)
  const translations: Record<string, string> = {}
  for (const [language, translatedText] of Object.entries(translationsRaw)) {
    const normalizedLanguage = (language || '').trim()
    const normalizedLanguageForCompare = normalizeTranslationLanguageKey(normalizedLanguage)
    const cleaned = translatedText.trim()
    if (!normalizedLanguage || !cleaned) continue
    if (!options?.keepSourceLanguage && sourceLanguage && normalizedLanguageForCompare === sourceLanguage) continue
    translations[normalizedLanguage] = cleaned
  }
  return translations
}

export function buildTurnTargetLanguagesSnapshot(
  languagesRaw: string[],
  sourceLanguageRaw: string,
  options?: {
    includeSourceLanguage?: boolean
  },
): string[] {
  const sourceLanguage = normalizeTranslationLanguageKey(sourceLanguageRaw)
  const targetLanguages: string[] = []
  const seen = new Set<string>()
  for (const languageRaw of languagesRaw) {
    const language = (languageRaw || '').trim()
    if (!language) continue
    const normalizedLanguage = normalizeTranslationLanguageKey(language)
    if (!options?.includeSourceLanguage && sourceLanguage && normalizedLanguage === sourceLanguage) continue
    const key = normalizedLanguage || language.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    targetLanguages.push(language)
  }
  return targetLanguages
}

export function filterTranslationsToTargetLanguages(
  translationsRaw: Record<string, string>,
  targetLanguagesRaw: string[],
): Record<string, string> {
  const allowedLanguages = new Set(
    targetLanguagesRaw
      .map((language) => normalizeTranslationLanguageKey(language))
      .filter(Boolean),
  )
  if (allowedLanguages.size === 0) return {}

  const translations: Record<string, string> = {}
  for (const [languageRaw, translatedText] of Object.entries(translationsRaw)) {
    const language = (languageRaw || '').trim()
    const cleaned = translatedText.trim()
    if (!language || !cleaned) continue
    if (!allowedLanguages.has(normalizeTranslationLanguageKey(language))) continue
    translations[language] = cleaned
  }
  return translations
}

export function normalizeTranslationTargets(input: {
  targetLanguages?: string[]
  translations: Record<string, string>
  translationFinalized?: Record<string, boolean>
}): Pick<Utterance, 'targetLanguages' | 'translations' | 'translationFinalized'> {
  const translations: Record<string, string> = {}
  for (const [languageRaw, translatedText] of Object.entries(input.translations || {})) {
    const language = (languageRaw || '').trim()
    const cleaned = translatedText.trim()
    if (!language || !cleaned) continue
    translations[language] = cleaned
  }

  const targetLanguages: string[] = []
  const seen = new Set<string>()
  const pushLanguage = (languageRaw: string) => {
    const language = (languageRaw || '').trim()
    if (!language) return
    const normalizedLanguage = normalizeTranslationLanguageKey(language)
    // Missing text is a waiting row, not a removed target.
    if (seen.has(normalizedLanguage)) return
    seen.add(normalizedLanguage)
    targetLanguages.push(language)
  }

  for (const language of input.targetLanguages || []) pushLanguage(language)
  for (const language of Object.keys(translations)) pushLanguage(language)

  const translationFinalized: Record<string, boolean> = {}
  for (const language of targetLanguages) {
    const finalizedKey = Object.keys(input.translationFinalized || {}).find((candidate) => (
      normalizeTranslationLanguageKey(candidate) === normalizeTranslationLanguageKey(language)
    ))
    const finalized = finalizedKey ? input.translationFinalized?.[finalizedKey] : undefined
    if (typeof finalized === 'boolean') translationFinalized[language] = finalized
  }

  return {
    targetLanguages,
    translations,
    translationFinalized,
  }
}

interface PendingUtteranceTranslationUpdate {
  translations: Record<string, string>
  translationFinalized: Record<string, boolean>
  priorities: Map<string, TranslationPriority>
  detectedSourceLanguage?: string
  sourceLanguagesMixed?: boolean
  sourceTextHasForeignScript?: boolean
  selectedLanguages?: string[]
  sourceText?: string
}

export interface UtteranceStoreState {
  utterances: Utterance[]
  translationPriorities: Map<string, TranslationPriority>
  pendingTranslationUpdates: Map<string, PendingUtteranceTranslationUpdate>
}

interface SeedTranslationState {
  translations: Record<string, string>
  priorities: Map<string, TranslationPriority>
}

export interface CurrentTurnPreviousStatePayload {
  sourceLanguage: string
  sourceText: string
  translations: Record<string, string>
}

export function buildCurrentTurnPreviousStatePayload(
  sourceLanguageRaw: string,
  sourceTextRaw: string,
  translationsRaw: Record<string, string>,
  context: SourceLanguageContext = {},
): CurrentTurnPreviousStatePayload | null {
  const sourceText = normalizeSttTurnText(sourceTextRaw)
  if (!sourceText) return null
  const sourceLanguage = normalizeIncomingSourceLanguage(sourceLanguageRaw, sourceText, context) || 'unknown'

  const translations = stripSourceLanguageFromTranslations(translationsRaw, sourceLanguage)

  return {
    sourceLanguage,
    sourceText,
    translations,
  }
}

export interface ParsedSttTranscriptMessage {
  rawText: string
  text: string
  language: string
  isFinal: boolean
  speaker: string
  finalizeSource?: string
  /** Final transcripts only: every language the recognizer labelled this turn's words with. */
  languages?: string[]
}

export function parseSttTranscriptMessage(
  message: Record<string, unknown>,
  roomLanguages?: LanguageCandidates | null,
): ParsedSttTranscriptMessage | null {
  if (message.type !== 'transcript') return null
  if (typeof message.data !== 'object' || message.data === null) return null

  const data = message.data as Record<string, unknown>
  if (typeof data.utterance !== 'object' || data.utterance === null) return null

  const utterance = data.utterance as Record<string, unknown>
  const rawText = typeof utterance.text === 'string' ? utterance.text : ''
  const text = normalizeSttTurnText(rawText)
  // Speech recognition text: the room decides the Chinese variant, not the
  // script (the recognizer writes Simplified for everyone).
  const language = normalizeIncomingSourceLanguage(
    typeof utterance.language === 'string' ? utterance.language : 'unknown',
    text || rawText,
    { candidates: roomLanguages },
  ) || 'unknown'
  const isFinal = data.is_final === true
  const finalizeSource = typeof data.finalize_source === 'string' && data.finalize_source.trim()
    ? data.finalize_source.trim()
    : ''
  const speaker = typeof utterance.speaker === 'string' && utterance.speaker.trim()
    ? utterance.speaker.trim()
    : 'unknown'
  const sttLanguageLabels = parseSttLanguageLabels(utterance.languages)

  return {
    rawText,
    text,
    language,
    isFinal,
    speaker,
    ...(finalizeSource ? { finalizeSource } : {}),
    ...(isFinal && sttLanguageLabels.length ? { languages: sttLanguageLabels } : {}),
  }
}

export interface BuildFinalizedUtterancePayloadInput {
  speaker?: string
  speakerAvatarSeed?: string
  speakerAvatarIndex?: number
  // The viewer's own real account id — a locally-produced utterance is
  // always "mine" by definition, so this is stamped at creation time rather
  // than waiting on a server round trip.
  speakerUserId?: string | null
  // The viewer's own real profile photo, stamped alongside speakerUserId for
  // the same reason — no round trip needed to know your own photo.
  speakerImage?: string | null
  rawText: string
  rawLanguage: string
  languages: string[]
  partialTranslations: Record<string, string>
  currentTurnPreviousTranslations?: Record<string, string>
  seedUtteranceTranslations?: boolean
  utteranceSerial: number
  utteranceId?: string
  nowMs?: number
  createdAtMs?: number
  previousStateSourceLanguage?: string
  previousStateSourceText?: string
}

export interface BuildFinalizedUtterancePayloadResult {
  utteranceId: string
  text: string
  language: string
  createdAtMs: number
  utterance: Utterance
  currentTurnPreviousState: CurrentTurnPreviousStatePayload | null
}

export function buildFinalizedUtterancePayload(
  input: BuildFinalizedUtterancePayloadInput,
): BuildFinalizedUtterancePayloadResult | null {
  const text = normalizeSttTurnText(input.rawText)
  const language = normalizeIncomingSourceLanguage(input.rawLanguage, text, { candidates: input.languages }) || 'unknown'
  if (!text) return null

  const createdAtMs = typeof input.createdAtMs === 'number' && Number.isFinite(input.createdAtMs)
    ? Math.floor(input.createdAtMs)
    : typeof input.nowMs === 'number' && Number.isFinite(input.nowMs)
      ? Math.floor(input.nowMs)
    : Date.now()

  const priorTranslations = stripSourceLanguageFromTranslations(
    canonicalizeTranslationKeys(input.currentTurnPreviousTranslations ?? input.partialTranslations, {
      candidates: input.languages,
      sourceLanguage: language,
    }),
    language,
  )
  const seedTranslations = input.seedUtteranceTranslations === false ? {} : priorTranslations
  const targetLanguages = buildTurnTargetLanguagesSnapshot(input.languages, language)
  const translationFinalized: Record<string, boolean> = {}
  for (const key of Object.keys(seedTranslations)) {
    translationFinalized[key] = false
  }

  const currentTurnPreviousState = buildCurrentTurnPreviousStatePayload(
    input.previousStateSourceLanguage ?? input.rawLanguage,
    input.previousStateSourceText ?? input.rawText,
    priorTranslations,
    { candidates: input.languages },
  )

  const utteranceId = input.utteranceId || buildUtteranceId(createdAtMs, input.utteranceSerial)
  const utterance: Utterance = {
    id: utteranceId,
    speaker: (input.speaker || '').trim() || 'unknown',
    ...(input.speakerAvatarSeed?.trim() ? { speakerAvatarSeed: input.speakerAvatarSeed.trim() } : {}),
    ...(typeof input.speakerAvatarIndex === 'number' ? { speakerAvatarIndex: input.speakerAvatarIndex } : {}),
    ...(input.speakerUserId ? { speakerUserId: input.speakerUserId } : {}),
    ...(input.speakerImage ? { speakerImage: input.speakerImage } : {}),
    originalText: text,
    originalLang: language,
    targetLanguages,
    translations: seedTranslations,
    translationFinalized,
    createdAtMs,
  }

  return {
    utteranceId,
    text,
    language,
    createdAtMs,
    utterance,
    currentTurnPreviousState,
  }
}

interface UseRealtimeSTTOptions {
  /** The speak trial: translate the words being spoken far more often (see EAGER_PARTIAL_TRANSLATE_STEP). */
  eagerPartialTranslate?: boolean
  languages?: string[]
  targetLanguages?: string[]
  onLimitReached?: () => void
  onTtsRequested?: (utteranceId: string, language: string) => void
  onTtsAudio?: (utteranceId: string, audioBlob: Blob, language: string, ttsText?: string) => void
  onTtsCanceled?: (utteranceId: string) => void
  enableTts?: boolean
  enableAec?: boolean
  /**
   * In a voice talk: what this phone says is a call caption, read only by
   * some people in the call. Its live drafts are not sent on the room's
   * channel, which everyone watching the room receives.
   */
  suppressLivePreview?: boolean
  /**
   * Live lines from elsewhere, drawn like the room's own live bubbles until a
   * message with the same id lands (a voice talk's interpreter, for the
   * people with interpretation on).
   */
  externalPreviews?: readonly Utterance[]
  // What a native session transcribes. Fixed when the session starts.
  captureSource?: SttCaptureSource
  // Record from the earphones' microphone instead of the phone's (shells
  // that offer the choice; others ignore it).
  earphoneMicrophone?: boolean
  sonioxManualFinalizeSilenceMs?: number
  sonioxEndpointMaxDelayMs?: number
  sonioxEndpointTuningStep?: number
  usageLimitSec?: number | null
  conversationId?: string
  isVisible?: boolean
  sessionKeyOverride?: string
  storageNamespace?: string
  translationModel?: UserSelectableTranslationModel
  // User-selected TTS model, sent with every TTS request. Undefined -> server default (gemini-3.8-flash-lite-tts).
  ttsModel?: UserSelectableTtsModel
  // The signed-in viewer's own account id, stamped onto every locally
  // finalized utterance so ChatBubble can tell "mine" from "theirs" once a
  // room has more than one real member. Unused by solo rooms.
  viewerUserId?: string | null
  // The signed-in viewer's own real profile photo, stamped alongside
  // viewerUserId so a locally finalized "own" bubble shows the real photo
  // immediately, without waiting on a server round trip.
  viewerImage?: string | null
  sttSegmentationMode?: string | null
}

// Which UI path asked for a stop. Recorded as `source` on the
// `stt_session_stopped` client event so an unexpected stop can be traced.
export type SttStopSource = 'mic_click' | 'mic_pointerup'

type StopRecordingOptions = {
  discardPendingFinalization?: boolean
  forceNativeStop?: boolean
  stopSource?: SttStopSource
}

interface SubmitExternalUtteranceInput {
  text: string
  sourceLanguage?: string
  speaker?: string
  replyTo?: MessageReplyReference | null
}

interface LocalFinalizeResult {
  utterance: Utterance
  utteranceId: string
  text: string
  lang: string
  currentTurnPreviousState: CurrentTurnPreviousStatePayload | null
  speaker: string
  speakerAvatarSeed?: string
  speakerAvatarIndex?: number
}

interface PendingSpeakerTurn {
  utteranceId: string
  utteranceSerial: number
  createdAtMs: number
  speaker: string
  speakerAvatarSeed: string
  speakerAvatarIndex: number
  rawText: string
  text: string
  language: string
  partialTranslations: Record<string, string>
  partialTranslationPriorities: Map<string, TranslationPriority>
  currentTurnPreviousState: CurrentTurnPreviousStatePayload | null
  updatedAtMs: number
  // Display-only script rendering of `source` from the latest partial
  // translation response. Ignored once the turn text moves on.
  originalDisplayText?: { source: string, text: string }
}

type PendingSpeakerTurnSnapshot = Pick<
  PendingSpeakerTurn,
  | 'utteranceId'
  | 'createdAtMs'
  | 'speaker'
  | 'speakerAvatarSeed'
  | 'speakerAvatarIndex'
  | 'language'
  | 'partialTranslations'
  | 'text'
  | 'updatedAtMs'
>

function buildPendingSpeakerTurnSnapshots(
  pendingTurnsBySpeaker: Record<string, PendingSpeakerTurn>,
): PendingSpeakerTurnSnapshot[] {
  return Object.values(pendingTurnsBySpeaker).map((turn) => ({
    utteranceId: turn.utteranceId,
    createdAtMs: turn.createdAtMs,
    speaker: turn.speaker,
    speakerAvatarSeed: turn.speakerAvatarSeed,
    speakerAvatarIndex: turn.speakerAvatarIndex,
    language: turn.language,
    partialTranslations: { ...turn.partialTranslations },
    text: turn.text,
    updatedAtMs: turn.updatedAtMs,
  }))
}

function buildPendingSpeakerTurnSignature(
  pendingTurnsBySpeaker: Record<string, PendingSpeakerTurn>,
): string {
  return buildPendingSpeakerTurnSnapshots(pendingTurnsBySpeaker)
    .sort((left, right) => left.speaker.localeCompare(right.speaker))
    .map((turn) => (
      [
        turn.utteranceId,
        String(turn.createdAtMs),
        turn.speaker,
        turn.speakerAvatarSeed,
        String(turn.speakerAvatarIndex),
        turn.language,
        Object.entries(turn.partialTranslations)
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([language, text]) => `${language}:${text}`)
          .join('\u001d'),
        turn.text,
        String(turn.updatedAtMs),
      ].join('\u001f')
    ))
    .join('\u001e')
}

export type RecentFinalizedUtterance = {
  id: string
  text: string
  language: string
  speaker?: string
  expiresAt: number
  source: 'local' | 'server'
}

const RECENT_FINALIZED_UTTERANCE_LIMIT = 12

type RecentFinalizedUtteranceMatch =
  | { kind: 'none' }
  | { kind: 'reuse_local'; utteranceId: string }
  | { kind: 'skip_duplicate_server'; utteranceId: string }

function buildUtteranceId(createdAtMs: number, utteranceSerial: number): string {
  return `u-${createdAtMs}-${utteranceSerial}`
}

function reservePendingSpeakerTurnIdentity(
  nextUtteranceSerial: number,
  createdAtMs: number,
): Pick<PendingSpeakerTurn, 'utteranceId' | 'utteranceSerial' | 'createdAtMs'> {
  return {
    utteranceId: buildUtteranceId(createdAtMs, nextUtteranceSerial),
    utteranceSerial: nextUtteranceSerial,
    createdAtMs,
  }
}

export function buildLiveUtterance(input: {
  pendingTurn: Pick<PendingSpeakerTurn, 'utteranceId' | 'createdAtMs' | 'speaker' | 'speakerAvatarSeed' | 'speakerAvatarIndex' | 'language'>
    & Partial<Pick<PendingSpeakerTurn, 'originalDisplayText'>> | null
  partialTranscript: string
  partialLang?: string | null
  partialTranslations: Record<string, string>
  languages: string[]
  // This builder handles this device's own microphone. Remote previews carry
  // their authenticated sender and are combined separately for rendering.
  viewerUserId?: string | null
  viewerImage?: string | null
  /** Tail translation: the part of each translation that will not change any more. */
  fixedTranslations?: Record<string, string>
}): Utterance | null {
  const transcript = input.partialTranscript.trim()
  if (!input.pendingTurn || !transcript) return null

  const sourceLanguage = normalizeIncomingSourceLanguage(
    input.partialLang || input.pendingTurn.language || 'unknown',
    transcript,
    { candidates: input.languages },
  ) || 'unknown'
  const targetLanguages = buildTurnTargetLanguagesSnapshot(
    input.languages,
    sourceLanguage,
  )
  const translations = filterTranslationsToTargetLanguages(
    stripSourceLanguageFromTranslations(
      canonicalizeTranslationKeys(input.partialTranslations, { candidates: input.languages, sourceLanguage }),
      sourceLanguage,
    ),
    targetLanguages,
  )
  // Display-only: valid only while the preview text is still the text the
  // server converted.
  const displayText = input.pendingTurn.originalDisplayText
  const originalDisplayText = displayText && displayText.source === transcript
    && displayText.text !== input.partialTranscript
    ? displayText.text
    : undefined

  return {
    id: input.pendingTurn.utteranceId,
    speaker: input.pendingTurn.speaker,
    speakerAvatarSeed: input.pendingTurn.speakerAvatarSeed,
    speakerAvatarIndex: input.pendingTurn.speakerAvatarIndex,
    speakerUserId: input.viewerUserId,
    speakerImage: input.viewerImage,
    originalText: input.partialTranscript,
    ...(originalDisplayText ? { originalDisplayText } : {}),
    originalLang: sourceLanguage,
    targetLanguages,
    translations,
    translationFinalized: Object.fromEntries(
      Object.keys(translations).map(language => [language, false]),
    ),
    ...(input.fixedTranslations && Object.keys(input.fixedTranslations).length > 0
      ? { translationFixed: { ...input.fixedTranslations } }
      : {}),
    createdAtMs: input.pendingTurn.createdAtMs,
  }
}

/**
 * A committed row keeps its tail state's fixed translations (the part that
 * will not change any more) until the final translation lands, so earphone
 * auto-read can go on reading the pieces already fixed.
 */
export function withBubbleTailFixedTranslations(
  utterance: Utterance,
  tail: Pick<BubbleTailState, 'translatedSource' | 'translations'> | null | undefined,
): Utterance {
  if (!tail?.translatedSource || Object.keys(tail.translations).length === 0) return utterance
  return { ...utterance, translationFixed: { ...tail.translations } }
}

export function buildLiveUtterances(input: {
  pendingTurns: Array<Pick<PendingSpeakerTurn, 'utteranceId' | 'createdAtMs' | 'speaker' | 'speakerAvatarSeed' | 'speakerAvatarIndex' | 'language' | 'text' | 'partialTranslations'>
    & Partial<Pick<PendingSpeakerTurn, 'originalDisplayText'>>>
  languages: string[]
  viewerUserId?: string | null
  viewerImage?: string | null
  fixedTranslationsByUtteranceId?: Record<string, Record<string, string>>
}): Utterance[] {
  const sortedPendingTurns = [...input.pendingTurns].sort((left, right) => {
    const leftCreatedAt = typeof left.createdAtMs === 'number' ? left.createdAtMs : 0
    const rightCreatedAt = typeof right.createdAtMs === 'number' ? right.createdAtMs : 0
    if (leftCreatedAt !== rightCreatedAt) return leftCreatedAt - rightCreatedAt
    return left.utteranceId.localeCompare(right.utteranceId)
  })

  return sortedPendingTurns.flatMap((pendingTurn) => {
    const utterance = buildLiveUtterance({
      pendingTurn,
      partialTranscript: pendingTurn.text,
      partialLang: pendingTurn.language,
      partialTranslations: pendingTurn.partialTranslations,
      languages: input.languages,
      viewerUserId: input.viewerUserId,
      viewerImage: input.viewerImage,
      fixedTranslations: input.fixedTranslationsByUtteranceId?.[pendingTurn.utteranceId],
    })
    return utterance ? [utterance] : []
  })
}

export function mergeDisplayUtterances(input: {
  utterances: Utterance[]
  liveUtterances: Utterance[]
}): Utterance[] {
  const committedIds = new Set(input.utterances.map((utterance) => utterance.id))
  const combined = [
    ...input.utterances.map((utterance, originalIndex) => ({
      utterance: normalizeStoredUtterance(utterance),
      originalIndex,
    })),
    ...input.liveUtterances
      .filter((utterance) => !committedIds.has(utterance.id))
      .map((utterance, index) => ({
        utterance: normalizeStoredUtterance(utterance),
        originalIndex: input.utterances.length + index,
      })),
  ]

  combined.sort((left, right) => {
    if (left.utterance.serverCreatedAtMs !== undefined || right.utterance.serverCreatedAtMs !== undefined) {
      return compareUtteranceOrder(left.utterance, right.utterance)
    }
    const leftCreatedAt = inferUtteranceCreatedAtMs(left.utterance)
    const rightCreatedAt = inferUtteranceCreatedAtMs(right.utterance)
    if (leftCreatedAt !== null && rightCreatedAt !== null && leftCreatedAt !== rightCreatedAt) {
      return leftCreatedAt - rightCreatedAt
    }
    if (leftCreatedAt !== null && rightCreatedAt === null) return -1
    if (leftCreatedAt === null && rightCreatedAt !== null) return 1
    return left.originalIndex - right.originalIndex
  })

  return combined.map(({ utterance }) => utterance)
}

type TranslationPriorityKind = 'initial' | 'partial' | 'final'

interface TranslationPriority {
  kind: TranslationPriorityKind
  seq: number
}

interface PendingTurnTranslationRuntime {
  hasFiredInitialRequest: boolean
  lastTranslateLen: number
  latestRequestSeq: number
  lastRequestSignature: string
  lastTargetSignature: string
  lastRequestedText: string
  lastRequestedAtMs: number
  controller: AbortController | null
  /** The in-flight request whose streamed pieces the bubble already shows. */
  streamingController: AbortController | null
}

interface TranslationApplyFallbackMatch {
  sourceText: string
  sourceLanguage: string
}

const TRANSLATION_PRIORITY_KIND_ORDER: Record<TranslationPriorityKind, number> = {
  initial: 0,
  partial: 1,
  final: 2,
}

export function buildLiveTranslateRequestSignature(input: {
  utteranceId: number | string
  speaker?: string | null
  language: string
  text: string
  targetLanguages?: string[]
}): string {
  const normalizedSpeaker = (input.speaker || '').trim() || 'unknown'
  const normalizedLanguage = (input.language || 'unknown').trim() || 'unknown'
  const normalizedText = input.text.trim()
  const targetLanguageSignature = buildLanguageSelectionSignature(input.targetLanguages || [])
  return `${String(input.utteranceId)}::${normalizedSpeaker}::${normalizedLanguage}::${targetLanguageSignature}::${normalizedText}`
}

export function isDuplicateTimedSignature(input: {
  previousSig: string
  previousExpiresAt: number
  nextSig: string
  nowMs: number
}): boolean {
  return Boolean(
    input.nextSig
    && input.previousSig === input.nextSig
    && input.nowMs < input.previousExpiresAt
  )
}

function normalizeFinalizeReuseText(rawText: string): string {
  return normalizeSttTurnText(rawText)
    .replace(/[\s.,!?;:，。、…—–-]+$/u, '')
    .trim()
}

function normalizeFinalizeExpansionText(rawText: string): string {
  return normalizeSttTurnText(rawText)
    .toLowerCase()
    .replace(/[“”]/gu, '"')
    .replace(/[‘’]/gu, "'")
    .replace(/[\s.,!?;:，。、…—–-]+/gu, ' ')
    .trim()
}

function hasCjkOrHangulText(text: string): boolean {
  return /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/u.test(text)
}

function isFinalizeExpansionCompatible(recentTextRaw: string, nextTextRaw: string): boolean {
  const recentText = normalizeFinalizeExpansionText(recentTextRaw)
  const nextText = normalizeFinalizeExpansionText(nextTextRaw)
  if (!recentText || !nextText || recentText === nextText) return false
  if (!nextText.startsWith(recentText)) return false

  const nextChar = nextText[recentText.length] || ''
  if (!nextChar || /\s/u.test(nextChar)) return true

  const recentLength = Array.from(recentText).length
  if (recentLength >= 6) return true
  return recentLength >= 3 && hasCjkOrHangulText(recentText)
}

function normalizeRecentFinalizedSpeaker(rawSpeaker?: string | null): string {
  return (rawSpeaker || '').trim() || 'unknown'
}

function isRecentFinalizedSpeakerCompatible(
  recentFinalizedUtterance: RecentFinalizedUtterance,
  speaker?: string | null,
): boolean {
  if (!recentFinalizedUtterance.speaker || !speaker) return true
  const recentSpeaker = normalizeRecentFinalizedSpeaker(recentFinalizedUtterance.speaker)
  const nextSpeaker = normalizeRecentFinalizedSpeaker(speaker)
  // The server's stop fallback re-sends the client's pending text without a
  // speaker, so an unknown speaker confirms whichever turn the client finalized.
  if (recentSpeaker === 'unknown' || nextSpeaker === 'unknown') return true
  return recentSpeaker === nextSpeaker
}

export function rememberRecentFinalizedUtterance(input: {
  recentFinalizedUtterances: RecentFinalizedUtterance[]
  utterance: RecentFinalizedUtterance
  nowMs: number
  limit?: number
}): RecentFinalizedUtterance[] {
  const limit = Math.max(1, input.limit ?? RECENT_FINALIZED_UTTERANCE_LIMIT)
  return [
    ...input.recentFinalizedUtterances.filter((utterance) => (
      utterance.expiresAt > input.nowMs
      && utterance.id !== input.utterance.id
    )),
    input.utterance,
  ].slice(-limit)
}

export function classifyRecentFinalizedUtteranceMatch(input: {
  pendingUtteranceId?: string | null
  finalizedUtteranceId: string
  recentFinalizedUtterance?: RecentFinalizedUtterance | null
  recentFinalizedUtterances?: RecentFinalizedUtterance[]
  nowMs: number
  text: string
  language: string
  speaker?: string | null
  roomLanguages?: LanguageCandidates | null
}): RecentFinalizedUtteranceMatch {
  if (input.pendingUtteranceId) return { kind: 'none' }
  const candidates = input.recentFinalizedUtterances?.length
    ? input.recentFinalizedUtterances
    : (input.recentFinalizedUtterance ? [input.recentFinalizedUtterance] : [])
  for (const recentFinalizedUtterance of [...candidates].reverse()) {
    if (input.nowMs >= recentFinalizedUtterance.expiresAt) continue
    if (!isRecentFinalizedSpeakerCompatible(recentFinalizedUtterance, input.speaker)) continue
    const matchContext = { candidates: input.roomLanguages }
    if (
      normalizeSourceLanguageMatchKey(recentFinalizedUtterance.language, recentFinalizedUtterance.text, matchContext)
      !== normalizeSourceLanguageMatchKey(input.language, input.text, matchContext)
    ) {
      continue
    }
    if (recentFinalizedUtterance.id === input.finalizedUtteranceId) continue
    const sameText = normalizeFinalizeReuseText(recentFinalizedUtterance.text) === normalizeFinalizeReuseText(input.text)
    const compatibleLocalExpansion = recentFinalizedUtterance.source === 'local'
      && isFinalizeExpansionCompatible(recentFinalizedUtterance.text, input.text)
    if (!sameText && !compatibleLocalExpansion) continue
    if (recentFinalizedUtterance.source === 'local') {
      return { kind: 'reuse_local', utteranceId: recentFinalizedUtterance.id }
    }
    return { kind: 'skip_duplicate_server', utteranceId: recentFinalizedUtterance.id }
  }
  return { kind: 'none' }
}

export function shouldApplyPartialTranslationResponse(input: {
  requestUtteranceId: number
  currentUtteranceId: number
  requestSpeaker: string | null
  currentSpeaker: string | null
}): boolean {
  return (
    input.requestUtteranceId === input.currentUtteranceId
    && (input.requestSpeaker || null) === (input.currentSpeaker || null)
  )
}

export function shouldApplyLatestPartialTranslationResponse(input: {
  requestUtteranceId: number
  currentUtteranceId: number
  requestSpeaker: string | null
  currentSpeaker: string | null
  requestSeq: number
  latestRequestSeq: number
  aborted: boolean
}): boolean {
  if (input.aborted) return false
  if (input.requestSeq !== input.latestRequestSeq) return false
  return shouldApplyPartialTranslationResponse({
    requestUtteranceId: input.requestUtteranceId,
    currentUtteranceId: input.currentUtteranceId,
    requestSpeaker: input.requestSpeaker,
    currentSpeaker: input.currentSpeaker,
  })
}

export function shouldApplyPendingTurnPartialTranslationResponse(input: {
  requestUtteranceId: string
  currentPendingUtteranceId: string | null
  requestSeq: number
  latestRequestSeq: number
  aborted: boolean
}): boolean {
  if (input.aborted) return false
  if (input.requestSeq !== input.latestRequestSeq) return false
  return input.requestUtteranceId === (input.currentPendingUtteranceId || null)
}

export function shouldOverrideTranslationByPriority(
  currentPriority: TranslationPriority | undefined,
  nextPriority: TranslationPriority,
): boolean {
  if (!currentPriority) return true

  const currentKindPriority = TRANSLATION_PRIORITY_KIND_ORDER[currentPriority.kind]
  const nextKindPriority = TRANSLATION_PRIORITY_KIND_ORDER[nextPriority.kind]
  if (nextKindPriority !== currentKindPriority) {
    return nextKindPriority > currentKindPriority
  }

  return nextPriority.seq > currentPriority.seq
}

export function findRecentMatchingUtteranceIndex(input: {
  utterances: Utterance[]
  sourceText: string
  sourceLanguage: string
  roomLanguages?: LanguageCandidates | null
}): number {
  const normalizedText = normalizeSttTurnText(input.sourceText)
  const matchContext = { candidates: input.roomLanguages }
  const normalizedLanguage = normalizeSourceLanguageMatchKey(input.sourceLanguage, normalizedText, matchContext)
  if (!normalizedText || !normalizedLanguage) return -1

  for (let index = input.utterances.length - 1; index >= 0; index -= 1) {
    const utterance = input.utterances[index]
    if (normalizeSttTurnText(utterance.originalText) !== normalizedText) continue
    if (normalizeSourceLanguageMatchKey(utterance.originalLang, normalizedText, matchContext) !== normalizedLanguage) continue
    return index
  }

  return -1
}

function mergeTranslationsByPriority(input: {
  utteranceId: string
  currentTranslations: Record<string, string>
  currentTranslationFinalized?: Record<string, boolean>
  currentPriorities: Map<string, TranslationPriority>
  nextTranslations: Record<string, string>
  nextPriority: TranslationPriority
  markFinalized: boolean
}): PendingUtteranceTranslationUpdate {
  const translations = { ...input.currentTranslations }
  const translationFinalized = { ...(input.currentTranslationFinalized || {}) }
  const priorities = new Map(input.currentPriorities)

  for (const [lang, text] of Object.entries(input.nextTranslations)) {
    const cleaned = text.trim()
    if (!cleaned) continue

    const bubbleKey = `${input.utteranceId}:${lang}`
    const currentPriority = priorities.get(bubbleKey)
    if (!shouldOverrideTranslationByPriority(currentPriority, input.nextPriority)) continue

    priorities.set(bubbleKey, input.nextPriority)
    translations[lang] = cleaned
    if (input.markFinalized) translationFinalized[lang] = true
  }

  return {
    translations,
    translationFinalized,
    priorities,
  }
}

export function createUtteranceStoreState(
  utterances: Utterance[],
): UtteranceStoreState {
  return {
    utterances,
    translationPriorities: new Map(),
    pendingTranslationUpdates: new Map(),
  }
}

function buildSeedTranslationState(
  targetLanguagesRaw: string[],
  sourceLanguageRaw: string,
  translationsRaw: Record<string, string>,
  prioritiesRaw: Map<string, TranslationPriority>,
  sourceText = '',
): SeedTranslationState {
  const sourceLanguage = normalizeIncomingSourceLanguage(sourceLanguageRaw, sourceText, { candidates: targetLanguagesRaw })
  const targetLanguages = buildTurnTargetLanguagesSnapshot(targetLanguagesRaw, sourceLanguage)
  const translations = filterTranslationsToTargetLanguages(
    stripSourceLanguageFromTranslations(
      canonicalizeTranslationKeys(translationsRaw, { candidates: targetLanguagesRaw, sourceLanguage }),
      sourceLanguage,
    ),
    targetLanguages,
  )
  const priorities = new Map<string, TranslationPriority>()

  for (const language of Object.keys(translations)) {
    const priority = prioritiesRaw.get(language)
    if (!priority) continue
    priorities.set(language, priority)
  }

  return {
    translations,
    priorities,
  }
}

function mergePendingTranslationUpdateIntoUtterance(
  utterance: Utterance,
  pendingUpdate: PendingUtteranceTranslationUpdate,
): Utterance {
  const settledState = normalizeTranslationTargets({
    targetLanguages: utterance.targetLanguages,
    translations: pendingUpdate.translations,
    translationFinalized: pendingUpdate.translationFinalized,
  })

  return {
    ...utterance,
    targetLanguages: settledState.targetLanguages,
    translations: settledState.translations,
    translationFinalized: settledState.translationFinalized,
  }
}

function reconcileUtteranceTranslationBase(input: {
  utterance: Utterance
  currentPriorities: Map<string, TranslationPriority>
  detectedSourceLanguage?: string
  sourceLanguagesMixed?: boolean
  sourceTextHasForeignScript?: boolean
  selectedLanguages?: string[]
  sourceText?: string
}): { utterance: Utterance, priorities: Map<string, TranslationPriority> } {
  // Callers pass an already resolved source; a generic `zh` from an older
  // queued update is resolved here with the same candidates.
  const detectedSourceLanguageRaw = input.detectedSourceLanguage || ''
  const normalizedDetectedSourceLanguage = classifyChineseLanguage(detectedSourceLanguageRaw)
    ? normalizeIncomingSourceLanguage(detectedSourceLanguageRaw, input.sourceText || input.utterance.originalText, {
      candidates: [...(input.selectedLanguages || []), ...(input.utterance.targetLanguages || [])],
    })
    : normalizeTranslationLanguageCode(detectedSourceLanguageRaw)
  const keepSourceLanguageBubble = shouldKeepSourceLanguageBubble({
    sourceLanguagesMixed: input.sourceLanguagesMixed,
    sourceTextHasForeignScript: input.sourceTextHasForeignScript,
  })
  if (!normalizedDetectedSourceLanguage) {
    return {
      utterance: input.utterance,
      priorities: input.currentPriorities,
    }
  }

  const selectedLanguages = (
    input.selectedLanguages && input.selectedLanguages.length > 0
      ? input.selectedLanguages
      : [input.utterance.originalLang, ...(input.utterance.targetLanguages || [])]
  )
  const nextTargetLanguages = buildTurnTargetLanguagesSnapshot(
    selectedLanguages,
    normalizedDetectedSourceLanguage,
    {
      includeSourceLanguage: keepSourceLanguageBubble,
    },
  )
  const nextTargetLanguageSet = new Set(nextTargetLanguages)
  const nextOriginalText = input.sourceText
    ? (normalizeSttTurnText(input.sourceText) || input.utterance.originalText)
    : input.utterance.originalText
  const baseTranslations = filterTranslationsToTargetLanguages(
    stripSourceLanguageFromTranslations(input.utterance.translations, normalizedDetectedSourceLanguage, {
      keepSourceLanguage: keepSourceLanguageBubble,
    }),
    nextTargetLanguages,
  )
  const baseTranslationFinalized = Object.fromEntries(
    Object.entries(input.utterance.translationFinalized || {})
      .filter(([language, isFinalized]) => nextTargetLanguageSet.has(language) && isFinalized === true),
  )
  const nextPriorities = new Map(
    Array.from(input.currentPriorities.entries()).filter(([bubbleKey]) => {
      if (!bubbleKey.startsWith(`${input.utterance.id}:`)) return true
      const language = bubbleKey.slice(input.utterance.id.length + 1)
      return nextTargetLanguageSet.has(language)
    }),
  )
  const nextUtterance: Utterance = { ...input.utterance }
  delete nextUtterance.sourceLanguagesMixed
  delete nextUtterance.sourceTextHasForeignScript
  // The display rendering belongs to the old text.
  if (nextOriginalText !== input.utterance.originalText) delete nextUtterance.originalDisplayText
  nextUtterance.originalText = nextOriginalText
  nextUtterance.originalLang = normalizedDetectedSourceLanguage
  if (input.sourceLanguagesMixed === true) {
    nextUtterance.sourceLanguagesMixed = true
  }
  if (input.sourceTextHasForeignScript === true) {
    nextUtterance.sourceTextHasForeignScript = true
  }
  nextUtterance.targetLanguages = nextTargetLanguages
  nextUtterance.translations = baseTranslations
  nextUtterance.translationFinalized = baseTranslationFinalized

  return {
    utterance: nextUtterance,
    priorities: nextPriorities,
  }
}

function applyPendingTranslationUpdateToUtteranceState(input: {
  utterance: Utterance
  currentPriorities: Map<string, TranslationPriority>
  pendingUpdate: PendingUtteranceTranslationUpdate
}): { utterance: Utterance, priorities: Map<string, TranslationPriority> } {
  const reconciled = reconcileUtteranceTranslationBase({
    utterance: input.utterance,
    currentPriorities: input.currentPriorities,
    detectedSourceLanguage: input.pendingUpdate.detectedSourceLanguage,
    sourceLanguagesMixed: input.pendingUpdate.sourceLanguagesMixed,
    sourceTextHasForeignScript: input.pendingUpdate.sourceTextHasForeignScript,
    selectedLanguages: input.pendingUpdate.selectedLanguages,
    sourceText: input.pendingUpdate.sourceText,
  })
  let nextTranslations = { ...reconciled.utterance.translations }
  let nextTranslationFinalized = { ...(reconciled.utterance.translationFinalized || {}) }
  let nextPriorities = new Map(reconciled.priorities)

  for (const [language, translatedText] of Object.entries(input.pendingUpdate.translations)) {
    const priority = input.pendingUpdate.priorities.get(`${reconciled.utterance.id}:${language}`)
    if (!priority) continue

    const merged = mergeTranslationsByPriority({
      utteranceId: reconciled.utterance.id,
      currentTranslations: nextTranslations,
      currentTranslationFinalized: nextTranslationFinalized,
      currentPriorities: nextPriorities,
      nextTranslations: { [language]: translatedText },
      nextPriority: priority,
      markFinalized: input.pendingUpdate.translationFinalized[language] === true,
    })

    nextTranslations = merged.translations
    nextTranslationFinalized = merged.translationFinalized
    nextPriorities = merged.priorities
  }

  const settledState = normalizeTranslationTargets({
    targetLanguages: reconciled.utterance.targetLanguages,
    translations: nextTranslations,
    translationFinalized: nextTranslationFinalized,
  })

  return {
    utterance: {
      ...reconciled.utterance,
      targetLanguages: settledState.targetLanguages,
      translations: settledState.translations,
      translationFinalized: settledState.translationFinalized,
    },
    priorities: nextPriorities,
  }
}

function areOptionalStringArraysEqual(
  left: string[] | undefined,
  right: string[] | undefined,
): boolean {
  if (left === right) return true
  if (!left || !right || left.length !== right.length) return false
  return left.every((value, index) => value === right[index])
}

function areOptionalRecordsEqual<T extends string | boolean>(
  left: Record<string, T> | undefined,
  right: Record<string, T> | undefined,
): boolean {
  if (left === right) return true
  if (!left || !right) return false
  const leftKeys = Object.keys(left)
  const rightKeys = Object.keys(right)
  if (leftKeys.length !== rightKeys.length) return false
  return leftKeys.every((key) => (
    Object.prototype.hasOwnProperty.call(right, key)
    && left[key] === right[key]
  ))
}

function areUtterancesEqual(left: Utterance, right: Utterance): boolean {
  return (
    left.id === right.id
    && left.recalled === right.recalled
    && isSameDeletedMessageContent(left.deletedContent, right.deletedContent)
    && left.sentByViewer === right.sentByViewer
    && left.speaker === right.speaker
    && left.speakerAvatarSeed === right.speakerAvatarSeed
    && left.speakerAvatarIndex === right.speakerAvatarIndex
    && left.speakerName === right.speakerName
    && left.speakerUserId === right.speakerUserId
    && left.speakerImage === right.speakerImage
    && left.speakerBadge === right.speakerBadge
    && left.speakerCountry === right.speakerCountry
    && left.image?.conversationId === right.image?.conversationId
    && left.image?.messageId === right.image?.messageId
    && left.image?.width === right.image?.width
    && left.image?.height === right.image?.height
    && left.voiceMessage?.messageId === right.voiceMessage?.messageId
    && left.voiceMessage?.durationMs === right.voiceMessage?.durationMs
    && left.voiceMessage?.transcribing === right.voiceMessage?.transcribing
    && left.originalText === right.originalText
    && left.originalDisplayText === right.originalDisplayText
    && left.originalLang === right.originalLang
    && left.sourceLanguagesMixed === right.sourceLanguagesMixed
    && left.sourceTextHasForeignScript === right.sourceTextHasForeignScript
    && left.translationStatus === right.translationStatus
    && areOptionalStringArraysEqual(left.targetLanguages, right.targetLanguages)
    && areOptionalRecordsEqual(left.translations, right.translations)
    && areOptionalRecordsEqual(left.translationFinalized, right.translationFinalized)
    && left.createdAtMs === right.createdAtMs
    && left.serverCreatedAtMs === right.serverCreatedAtMs
    && left.serverMessageId === right.serverMessageId
  )
}

function appendOrReplaceUtterance(
  utterances: Utterance[],
  nextUtterance: Utterance,
): Utterance[] {
  const existingIndex = utterances.findIndex((utterance) => utterance.id === nextUtterance.id)
  const normalizedNextUtterance = normalizeStoredUtterance(nextUtterance)
  const existingUtterance = existingIndex >= 0 ? utterances[existingIndex] : null
  if (
    existingUtterance
    && (
      existingUtterance === normalizedNextUtterance
      || areUtterancesEqual(existingUtterance, normalizedNextUtterance)
    )
  ) {
    return utterances
  }

  const withoutExisting = existingIndex >= 0
    ? [
      ...utterances.slice(0, existingIndex),
      ...utterances.slice(existingIndex + 1),
    ]
    : utterances
  const nextCreatedAt = inferUtteranceCreatedAtMs(normalizedNextUtterance)
  if (nextCreatedAt === null) return [...withoutExisting, normalizedNextUtterance]

  const insertIndex = withoutExisting.findIndex((utterance) => {
    if (utterance.serverCreatedAtMs !== undefined || normalizedNextUtterance.serverCreatedAtMs !== undefined) {
      return compareUtteranceOrder(utterance, normalizedNextUtterance) > 0
    }
    const createdAt = inferUtteranceCreatedAtMs(utterance)
    return createdAt !== null && createdAt > nextCreatedAt
  })

  if (insertIndex < 0) {
    return [...withoutExisting, normalizedNextUtterance]
  }

  return [
    ...withoutExisting.slice(0, insertIndex),
    normalizedNextUtterance,
    ...withoutExisting.slice(insertIndex),
  ]
}

export function appendFinalizedUtteranceToStoreState(
  store: UtteranceStoreState,
  utterance: Utterance,
  seedTranslationState?: SeedTranslationState,
): UtteranceStoreState {
  const existingIndex = store.utterances.findIndex((item) => item.id === utterance.id)
  const baseUtterance = existingIndex >= 0 ? store.utterances[existingIndex] : utterance
  const pendingUpdate = store.pendingTranslationUpdates.get(utterance.id)
  const nextTranslationPriorities = new Map(store.translationPriorities)
  const seededTranslations = seedTranslationState?.translations || {}
  const seededTranslationFinalized: Record<string, boolean> = {
    ...(baseUtterance.translationFinalized || {}),
  }

  for (const language of Object.keys(seededTranslations)) {
    const priority = seedTranslationState?.priorities.get(language)
    if (!priority) continue
    const bubbleKey = `${utterance.id}:${language}`
    nextTranslationPriorities.set(bubbleKey, priority)
    seededTranslationFinalized[language] = false
  }

  const baseWithSeedTranslations = Object.keys(seededTranslations).length > 0
    ? mergePendingTranslationUpdateIntoUtterance({
      ...baseUtterance,
      translations: seededTranslations,
      translationFinalized: seededTranslationFinalized,
    }, {
      translations: seededTranslations,
      translationFinalized: seededTranslationFinalized,
      priorities: new Map(),
    })
    : baseUtterance

  const resolvedPendingState = pendingUpdate
    ? applyPendingTranslationUpdateToUtteranceState({
      utterance: baseWithSeedTranslations,
      currentPriorities: nextTranslationPriorities,
      pendingUpdate,
    })
    : null
  const nextUtterance = resolvedPendingState?.utterance || baseWithSeedTranslations

  const nextUtterances = appendOrReplaceUtterance(store.utterances, nextUtterance)
  if (!pendingUpdate) {
    if (nextUtterances === store.utterances) return store
    return {
      ...store,
      utterances: nextUtterances,
      translationPriorities: nextTranslationPriorities,
    }
  }

  const nextPendingTranslationUpdates = new Map(store.pendingTranslationUpdates)
  nextPendingTranslationUpdates.delete(utterance.id)

  return {
    utterances: nextUtterances,
    translationPriorities: resolvedPendingState?.priorities || nextTranslationPriorities,
    pendingTranslationUpdates: nextPendingTranslationUpdates,
  }
}

function removeTranslationPrioritiesForUtterance(
  priorities: Map<string, TranslationPriority>,
  utteranceId: string,
): Map<string, TranslationPriority> {
  let nextPriorities = priorities
  const prefix = `${utteranceId}:`
  for (const bubbleKey of priorities.keys()) {
    if (!bubbleKey.startsWith(prefix)) continue
    if (nextPriorities === priorities) {
      nextPriorities = new Map(priorities)
    }
    nextPriorities.delete(bubbleKey)
  }
  return nextPriorities
}

type HydrationOrderAnchor = Pick<Utterance, 'id' | 'createdAtMs'>
type ConversationHydrationRefreshTrigger = 'mount' | 'push' | 'poll'

export type ConversationHydrationOrderConflict = {
  utteranceId: string
  localCreatedAtMs: number
  serverCreatedAtMs: number
  crossedUtteranceIds: string[]
  crossedLiveUtteranceIds: string[]
}

function compareUtteranceOrderTimestamp(left: number, right: number): -1 | 0 | 1 {
  if (left < right) return -1
  if (left > right) return 1
  return 0
}

export function findConversationHydrationOrderConflicts(input: {
  localUtterances: HydrationOrderAnchor[]
  liveUtterances: HydrationOrderAnchor[]
  serverUtterances: HydrationOrderAnchor[]
}): ConversationHydrationOrderConflict[] {
  const localById = new Map(input.localUtterances.map((utterance) => [utterance.id, utterance]))
  const anchorsById = new Map<string, { utterance: HydrationOrderAnchor, isLive: boolean }>()

  for (const utterance of input.localUtterances) {
    anchorsById.set(utterance.id, { utterance, isLive: false })
  }
  for (const utterance of input.liveUtterances) {
    if (!anchorsById.has(utterance.id)) {
      anchorsById.set(utterance.id, { utterance, isLive: true })
    }
  }

  const conflicts: ConversationHydrationOrderConflict[] = []
  for (const serverUtterance of input.serverUtterances) {
    const localUtterance = localById.get(serverUtterance.id)
    if (!localUtterance) continue

    const localCreatedAtMs = inferUtteranceCreatedAtMs(localUtterance)
    const serverCreatedAtMs = inferUtteranceCreatedAtMs(serverUtterance)
    if (
      localCreatedAtMs === null
      || serverCreatedAtMs === null
      || localCreatedAtMs === serverCreatedAtMs
    ) {
      continue
    }

    const crossedUtteranceIds: string[] = []
    const crossedLiveUtteranceIds: string[] = []
    for (const [anchorId, anchor] of anchorsById) {
      if (anchorId === serverUtterance.id) continue
      const anchorCreatedAtMs = inferUtteranceCreatedAtMs(anchor.utterance)
      if (anchorCreatedAtMs === null) continue
      if (
        compareUtteranceOrderTimestamp(localCreatedAtMs, anchorCreatedAtMs)
        === compareUtteranceOrderTimestamp(serverCreatedAtMs, anchorCreatedAtMs)
      ) {
        continue
      }
      crossedUtteranceIds.push(anchorId)
      if (anchor.isLive) crossedLiveUtteranceIds.push(anchorId)
    }

    if (crossedUtteranceIds.length === 0) continue
    conflicts.push({
      utteranceId: serverUtterance.id,
      localCreatedAtMs,
      serverCreatedAtMs,
      crossedUtteranceIds,
      crossedLiveUtteranceIds,
    })
  }

  return conflicts
}

/** The "deleted message" placeholder: keeps the bubble's place and sender, drops its content. */
export function toRecalledUtterance(utterance: Utterance): Utterance {
  return {
    id: utterance.id,
    recalled: true,
    // Staff only; the server sends it to nobody else.
    ...(utterance.deletedContent ? { deletedContent: utterance.deletedContent } : {}),
    originalText: '',
    originalLang: utterance.originalLang,
    translations: {},
    ...(utterance.speaker !== undefined ? { speaker: utterance.speaker } : {}),
    ...(utterance.speakerAvatarSeed !== undefined ? { speakerAvatarSeed: utterance.speakerAvatarSeed } : {}),
    ...(utterance.speakerAvatarIndex !== undefined ? { speakerAvatarIndex: utterance.speakerAvatarIndex } : {}),
    ...(utterance.speakerName !== undefined ? { speakerName: utterance.speakerName } : {}),
    ...(utterance.speakerUserId !== undefined ? { speakerUserId: utterance.speakerUserId } : {}),
    ...(utterance.speakerImage !== undefined ? { speakerImage: utterance.speakerImage } : {}),
    ...(utterance.speakerCountry ? { speakerCountry: utterance.speakerCountry } : {}),
    ...(utterance.createdAtMs !== undefined ? { createdAtMs: utterance.createdAtMs } : {}),
    ...(utterance.serverCreatedAtMs !== undefined ? { serverCreatedAtMs: utterance.serverCreatedAtMs } : {}),
    ...(utterance.serverMessageId !== undefined ? { serverMessageId: utterance.serverMessageId } : {}),
  }
}

/** Blanks unsent messages in place and forgets translation work still queued for them. */
export function recallUtterancesInStoreState(
  store: UtteranceStoreState,
  utteranceIds: ReadonlySet<string>,
): UtteranceStoreState {
  let changed = false
  const utterances = store.utterances.map((utterance) => {
    if (utterance.recalled || !utteranceIds.has(utterance.id)) return utterance
    changed = true
    return toRecalledUtterance(utterance)
  })
  let translationPriorities = store.translationPriorities
  let pendingTranslationUpdates = store.pendingTranslationUpdates
  for (const utteranceId of utteranceIds) {
    translationPriorities = removeTranslationPrioritiesForUtterance(translationPriorities, utteranceId)
    if (pendingTranslationUpdates.has(utteranceId)) {
      if (pendingTranslationUpdates === store.pendingTranslationUpdates) {
        pendingTranslationUpdates = new Map(pendingTranslationUpdates)
      }
      pendingTranslationUpdates.delete(utteranceId)
    }
  }
  if (
    !changed
    && translationPriorities === store.translationPriorities
    && pendingTranslationUpdates === store.pendingTranslationUpdates
  ) {
    return store
  }
  return { utterances: changed ? utterances : store.utterances, translationPriorities, pendingTranslationUpdates }
}

export function mergeServerHydrationUtteranceIntoStoreState(
  store: UtteranceStoreState,
  utterance: Utterance,
): UtteranceStoreState {
  return mergeServerHydrationUtteranceWithRoomLanguages(store, utterance, null)
}

/** Same as mergeServerHydrationUtteranceIntoStoreState, resolving legacy `zh` keys with the room's languages. */
export function mergeServerHydrationUtteranceWithRoomLanguages(
  store: UtteranceStoreState,
  utterance: Utterance,
  roomLanguages: LanguageCandidates | null,
): UtteranceStoreState {
  const existingRaw = store.utterances.find((item) => item.id === utterance.id)
  if (utterance.recalled) {
    // Keep a local bubble where it already sits; a placeholder never merges content.
    const { deletedContent } = utterance
    const placed = !existingRaw
      ? { ...store, utterances: appendOrReplaceUtterance(store.utterances, toRecalledUtterance(utterance)) }
      : deletedContent && !isSameDeletedMessageContent(existingRaw.deletedContent, deletedContent)
        ? { ...store, utterances: store.utterances.map((item) => (item.id === utterance.id ? { ...item, deletedContent } : item)) }
        : store
    return recallUtterancesInStoreState(placed, new Set([utterance.id]))
  }
  const normalizedServerUtterance = normalizeStoredUtterance(utterance, [
    ...(existingRaw?.targetLanguages || []),
    ...(existingRaw && existingRaw.originalText === utterance.originalText ? [existingRaw.originalLang] : []),
    ...(roomLanguages || []),
  ])
  const existingUtterance = existingRaw ? normalizeStoredUtterance(existingRaw, roomLanguages) : undefined
  const existingCreatedAtMs = existingUtterance
    ? inferUtteranceCreatedAtMs(existingUtterance)
    : null
  // A locally captured utterance already has the speech-order timestamp that
  // positioned its live draft. AppMessage.createdAt is a later persistence
  // timestamp, so replacing the former with the latter can move a finalized
  // bubble across a newer live turn during push/poll hydration. Server content
  // remains authoritative. Shared messages also carry a canonical server order
  // independent of this display/capture time, so both members converge without
  // changing solo-session live-draft ordering or the pagination cursor.
  const serverUtterance = existingCreatedAtMs === null
    ? normalizedServerUtterance
    : {
        ...normalizedServerUtterance,
        createdAtMs: existingCreatedAtMs,
        ...(normalizedServerUtterance.serverCreatedAtMs === undefined && existingUtterance?.serverCreatedAtMs !== undefined
          ? { serverCreatedAtMs: existingUtterance.serverCreatedAtMs } : {}),
        ...(normalizedServerUtterance.serverMessageId === undefined && existingUtterance?.serverMessageId !== undefined
          ? { serverMessageId: existingUtterance.serverMessageId } : {}),
        // A server copy from before the reply's metadata was persisted must
        // not drop the quote the sender's own bubble already shows.
        ...(normalizedServerUtterance.serverPersistedAtMs === undefined && existingUtterance?.serverPersistedAtMs !== undefined
          ? { serverPersistedAtMs: existingUtterance.serverPersistedAtMs } : {}),
        ...(normalizedServerUtterance.replyTo === undefined && existingUtterance?.replyTo
          ? { replyTo: existingUtterance.replyTo } : {}),
        // Source delivery is now independent of translation. A raw server
        // snapshot must not erase the final translation already rendered here.
        // Both sides are canonical here, so the merge is by canonical key and
        // the server's (newer) value wins.
        ...(existingUtterance?.originalText === normalizedServerUtterance.originalText ? {
          originalLang: normalizedServerUtterance.originalLang === 'unknown'
            ? existingUtterance.originalLang : normalizedServerUtterance.originalLang,
          ...((normalizedServerUtterance.originalDisplayText ?? existingUtterance.originalDisplayText)
            ? { originalDisplayText: normalizedServerUtterance.originalDisplayText ?? existingUtterance.originalDisplayText }
            : {}),
          targetLanguages: normalizeTranslationTargets({
            targetLanguages: [
              ...(existingUtterance.targetLanguages || []),
              ...(normalizedServerUtterance.targetLanguages || []),
            ],
            translations: {
              ...existingUtterance.translations,
              ...normalizedServerUtterance.translations,
            },
          }).targetLanguages,
          translations: { ...existingUtterance.translations, ...normalizedServerUtterance.translations },
          translationFinalized: { ...existingUtterance.translationFinalized, ...normalizedServerUtterance.translationFinalized },
          translationStatus: existingUtterance.translationStatus,
          // Like the translations: the flags that keep a mixed-language
          // utterance's same-language row belong to this text. A copy that
          // lacks them (read before the translation update landed, or stored
          // by an older server) must not hide the row rendered here.
          ...pickSourceLanguageBubbleFlags(existingUtterance),
        } : {}),
      }
  const pendingUpdate = store.pendingTranslationUpdates.get(serverUtterance.id)
  const basePriorities = removeTranslationPrioritiesForUtterance(
    store.translationPriorities,
    serverUtterance.id,
  )
  const resolvedPendingState = pendingUpdate
    ? applyPendingTranslationUpdateToUtteranceState({
        utterance: serverUtterance,
        currentPriorities: basePriorities,
        pendingUpdate,
      })
    : null
  const nextUtterance = resolvedPendingState?.utterance || serverUtterance
  const nextUtterances = appendOrReplaceUtterance(store.utterances, nextUtterance)

  if (!pendingUpdate) {
    if (
      nextUtterances === store.utterances
      && basePriorities === store.translationPriorities
    ) {
      return store
    }
    return {
      ...store,
      utterances: nextUtterances,
      translationPriorities: basePriorities,
    }
  }

  const nextPendingTranslationUpdates = new Map(store.pendingTranslationUpdates)
  nextPendingTranslationUpdates.delete(serverUtterance.id)

  return {
    utterances: nextUtterances,
    translationPriorities: resolvedPendingState?.priorities || basePriorities,
    pendingTranslationUpdates: nextPendingTranslationUpdates,
  }
}

export function applyTranslationToUtteranceStoreState(input: {
  store: UtteranceStoreState
  utteranceId: string
  translations: Record<string, string>
  priority: TranslationPriority
  markFinalized: boolean
  fallbackMatch?: TranslationApplyFallbackMatch
  detectedSourceLanguage?: string
  sourceLanguagesMixed?: boolean
  sourceTextHasForeignScript?: boolean
  selectedLanguages?: string[]
  sourceText?: string
  /** The source was typed, so its script decides a generic Chinese source. */
  preferSourceScript?: boolean
  /** Source text in its Chinese variant's script (translate-finalize `sourceDisplayText`). */
  sourceDisplayText?: string
  /** The source text the request carried; `sourceDisplayText` only applies while it is unchanged. */
  requestSourceText?: string
}): UtteranceStoreState {
  const existingIndex = input.store.utterances.findIndex((utterance) => utterance.id === input.utteranceId)
  const existingTarget = existingIndex >= 0 ? input.store.utterances[existingIndex] : undefined
  // A translation that lands after the sender unsent the message has nowhere to go.
  if (existingTarget?.recalled) return input.store
  const languageCandidates = [
    ...(input.selectedLanguages || []),
    ...(existingTarget?.targetLanguages || []),
    ...(existingTarget ? [existingTarget.originalLang] : []),
  ]
  // Resolve the detected source once; reconcile, strip and filter all use it.
  const normalizedDetectedSourceLanguage = normalizeIncomingSourceLanguage(
    input.detectedSourceLanguage || '',
    input.sourceText || existingTarget?.originalText || '',
    { candidates: languageCandidates, preferScript: input.preferSourceScript === true },
  )
  const incomingTranslations = canonicalizeTranslationKeys(input.translations, {
    candidates: languageCandidates,
    sourceLanguage: normalizedDetectedSourceLanguage || existingTarget?.originalLang,
  })
  const keepSourceLanguageBubble = shouldKeepSourceLanguageBubble({
    sourceLanguagesMixed: input.sourceLanguagesMixed,
    sourceTextHasForeignScript: input.sourceTextHasForeignScript,
  })
  let idx = existingIndex
  if (idx < 0 && input.fallbackMatch) {
    idx = findRecentMatchingUtteranceIndex({
      utterances: input.store.utterances,
      sourceText: input.fallbackMatch.sourceText,
      sourceLanguage: input.fallbackMatch.sourceLanguage,
      roomLanguages: input.selectedLanguages,
    })
  }

  if (idx < 0) {
    const queuedTranslations = normalizedDetectedSourceLanguage
      ? stripSourceLanguageFromTranslations(incomingTranslations, normalizedDetectedSourceLanguage, {
        keepSourceLanguage: keepSourceLanguageBubble,
      })
      : incomingTranslations
    const existingPending = input.store.pendingTranslationUpdates.get(input.utteranceId)
    const mergedPending = mergeTranslationsByPriority({
      utteranceId: input.utteranceId,
      currentTranslations: existingPending?.translations || {},
      currentTranslationFinalized: existingPending?.translationFinalized,
      currentPriorities: existingPending?.priorities || new Map(),
      nextTranslations: queuedTranslations,
      nextPriority: input.priority,
      markFinalized: input.markFinalized,
    })

    const nextPendingTranslationUpdates = new Map(input.store.pendingTranslationUpdates)
    nextPendingTranslationUpdates.set(input.utteranceId, {
      ...mergedPending,
      detectedSourceLanguage: (input.detectedSourceLanguage ? normalizedDetectedSourceLanguage : undefined)
        ?? existingPending?.detectedSourceLanguage,
      sourceLanguagesMixed: input.sourceLanguagesMixed ?? existingPending?.sourceLanguagesMixed,
      sourceTextHasForeignScript: input.sourceTextHasForeignScript ?? existingPending?.sourceTextHasForeignScript,
      selectedLanguages: input.selectedLanguages ?? existingPending?.selectedLanguages,
      sourceText: input.sourceText ?? existingPending?.sourceText,
    })

    return {
      ...input.store,
      pendingTranslationUpdates: nextPendingTranslationUpdates,
    }
  }

  const target = input.store.utterances[idx]
  const reconciled = reconcileUtteranceTranslationBase({
    utterance: target,
    currentPriorities: input.store.translationPriorities,
    detectedSourceLanguage: normalizedDetectedSourceLanguage,
    sourceLanguagesMixed: input.sourceLanguagesMixed,
    sourceTextHasForeignScript: input.sourceTextHasForeignScript,
    selectedLanguages: input.selectedLanguages,
    sourceText: input.sourceText,
  })
  const baseTarget = reconciled.utterance
  const nextTranslations = normalizedDetectedSourceLanguage
    ? filterTranslationsToTargetLanguages(
      stripSourceLanguageFromTranslations(incomingTranslations, normalizedDetectedSourceLanguage, {
        keepSourceLanguage: keepSourceLanguageBubble,
      }),
      baseTarget.targetLanguages || [],
    )
    : incomingTranslations
  const merged = mergeTranslationsByPriority({
    utteranceId: baseTarget.id,
    currentTranslations: baseTarget.translations,
    currentTranslationFinalized: baseTarget.translationFinalized,
    currentPriorities: reconciled.priorities,
    nextTranslations,
    nextPriority: input.priority,
    markFinalized: input.markFinalized,
  })

  const settledState = input.markFinalized
    ? normalizeTranslationTargets({
      targetLanguages: baseTarget.targetLanguages,
      translations: merged.translations,
      translationFinalized: merged.translationFinalized,
    })
    : null

  const nextTarget: Utterance = {
    ...baseTarget,
    targetLanguages: settledState?.targetLanguages || baseTarget.targetLanguages,
    translations: settledState?.translations || merged.translations,
    translationFinalized: settledState?.translationFinalized || merged.translationFinalized,
  }
  // Display-only script rendering. It applies only while the utterance still
  // holds the exact text that was sent; the recognized text is never replaced.
  const sourceDisplayText = (input.sourceDisplayText || '').trim() ? input.sourceDisplayText : undefined
  if (
    sourceDisplayText
    && input.requestSourceText !== undefined
    && target.originalText === input.requestSourceText
    && nextTarget.originalText === input.requestSourceText
    && sourceDisplayText !== nextTarget.originalText
  ) {
    nextTarget.originalDisplayText = sourceDisplayText
  }

  const nextUtterances = [
    ...input.store.utterances.slice(0, idx),
    nextTarget,
    ...input.store.utterances.slice(idx + 1),
  ]

  let nextPendingTranslationUpdates = input.store.pendingTranslationUpdates
  if (
    input.utteranceId !== target.id
    && input.store.pendingTranslationUpdates.has(input.utteranceId)
  ) {
    nextPendingTranslationUpdates = new Map(input.store.pendingTranslationUpdates)
    nextPendingTranslationUpdates.delete(input.utteranceId)
  }

  return {
    utterances: nextUtterances,
    translationPriorities: merged.priorities,
    pendingTranslationUpdates: nextPendingTranslationUpdates,
  }
}

export function replaceFinalizedUtteranceSourceInStoreState(input: {
  store: UtteranceStoreState
  utteranceId: string
  sourceText: string
  sourceLanguage: string
  selectedLanguages: string[]
}): UtteranceStoreState {
  const sourceText = normalizeSttTurnText(input.sourceText)
  if (!sourceText) return input.store

  const idx = input.store.utterances.findIndex((utterance) => utterance.id === input.utteranceId)
  if (idx < 0) return input.store

  const target = input.store.utterances[idx]
  const normalizedSourceLanguage = normalizeIncomingSourceLanguage(input.sourceLanguage, sourceText, {
    candidates: input.selectedLanguages,
  })
  // The finalize flags describe this exact text. A final that only confirms
  // it gets no new finalize translation, so dropping them here would hide the
  // same-language row for good; a changed text drops them until its own
  // finalize translation lands.
  const textUnchanged = sourceText === target.originalText
  const reconciled = normalizedSourceLanguage
    ? reconcileUtteranceTranslationBase({
      utterance: target,
      currentPriorities: input.store.translationPriorities,
      detectedSourceLanguage: normalizedSourceLanguage,
      selectedLanguages: input.selectedLanguages,
      sourceText,
      ...(textUnchanged ? pickSourceLanguageBubbleFlags(target) : {}),
    })
    : {
      utterance: (() => {
        const next: Utterance = { ...target, originalText: sourceText }
        if (!textUnchanged) {
          delete next.originalDisplayText
          delete next.sourceLanguagesMixed
          delete next.sourceTextHasForeignScript
        }
        return next
      })(),
      priorities: input.store.translationPriorities,
    }

  const nextUtterances = [
    ...input.store.utterances.slice(0, idx),
    reconciled.utterance,
    ...input.store.utterances.slice(idx + 1),
  ]

  return {
    ...input.store,
    utterances: nextUtterances,
    translationPriorities: reconciled.priorities,
  }
}

/** Tail fill: the leading source of an open bubble and its fixed translations. */
interface BubbleTailState {
  translatedSource: string
  translations: Record<string, string>
  /** The last fixed piece and its translations: the only context the server sends the model. */
  contextSource?: string
  contextTranslations?: Record<string, string>
  /** How the previous bubble ended: context while this bubble has nothing fixed yet. */
  previousSource?: string
  previousSourceLanguage?: string
  previousTranslations?: Record<string, string>
}

interface TranslateApiResult {
  translations: Record<string, string>
  /** Tail mode: the bubble's new fixed part, when this answer translated more of it. */
  tailFill?: BubbleTailState
  sourceLanguage?: string
  // Present only when it differs from the text that was sent.
  sourceDisplayText?: string
  sourceLanguagesMixed?: boolean
  sourceTextHasForeignScript?: boolean
  ttsLanguage?: string
  ttsAudioBase64?: string
  ttsAudioMime?: string
  provider?: string
  infrastructureProvider?: string
  model?: string
  translationPromptTokens?: number
  translationCompletionTokens?: number
  translationTotalTokens?: number
}

function buildRenderableTargetLanguagesForUtterance(utterance: Pick<
  Utterance,
  'originalLang' | 'targetLanguages' | 'translations' | 'translationFinalized' | 'sourceLanguagesMixed' | 'sourceTextHasForeignScript'
>): string[] {
  const sourceLanguage = normalizeTranslationLanguageKey(utterance.originalLang)
  const candidates: string[] = []
  const seen = new Set<string>()
  const keepSourceLanguageBubble = shouldKeepSourceLanguageBubble({
    sourceLanguagesMixed: utterance.sourceLanguagesMixed,
    sourceTextHasForeignScript: utterance.sourceTextHasForeignScript,
  })

  const pushCandidate = (rawLanguage: string | undefined) => {
    const language = (rawLanguage || '').trim()
    if (!language) return
    const key = normalizeTranslationLanguageKey(language) || language.toLowerCase()
    if (!keepSourceLanguageBubble && sourceLanguage && key === sourceLanguage) return
    if (seen.has(key)) return
    seen.add(key)
    candidates.push(language)
  }

  for (const language of utterance.targetLanguages || []) pushCandidate(language)
  for (const language of Object.keys(utterance.translations || {})) pushCandidate(language)
  for (const language of Object.keys(utterance.translationFinalized || {})) pushCandidate(language)

  return candidates
}

export function resolveRenderedTtsCandidateFromUtterance(utterance: Pick<
  Utterance,
  'originalLang' | 'targetLanguages' | 'translations' | 'translationFinalized' | 'sourceLanguagesMixed' | 'sourceTextHasForeignScript'
>): { language: string, text: string } | null {
  for (const language of buildRenderableTargetLanguagesForUtterance(utterance)) {
    const text = (utterance.translations[language] || '').trim()
    if (!text) continue
    return { language, text }
  }

  return null
}

interface RecentTurnContextPayload {
  sourceLanguage: string
  sourceText: string
  translations: Record<string, string>
  occurredAtMs: number
  ageMs: number
  isFinalized: boolean
}

interface ClientEventLogPayload {
  eventType:
    | 'stt_session_started'
    | 'stt_session_stopped'
    | 'stt_turn_started'
    | 'stt_turn_finalized'
    | 'stt_auto_reconnect'
    | 'conversation_hydration_order_preserved'
  clientMessageId?: string
  sourceLanguage?: string
  sourceText?: string
  translations?: Record<string, string>
  sttDurationMs?: number
  totalDurationMs?: number
  provider?: string
  infrastructureProvider?: string
  model?: string
  translationPromptTokens?: number
  translationCompletionTokens?: number
  translationTotalTokens?: number
  metadata?: Record<string, unknown>
  keepalive?: boolean
}

function createSpeakerAvatarSeed(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `avatar_${crypto.randomUUID().replace(/-/g, '')}`
  }
  return `avatar_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`
}

function buildClientContextPayload(usageSec: number): Record<string, unknown> {
  if (typeof window === 'undefined') {
    return { usageSec }
  }

  const nativeTracking = resolveNativeAppTrackingContext({
    detail: (window as NativeAppUpdateWindow).__MINGLE_NATIVE_APP_UPDATE_STATUS,
    apiNamespace: resolveRuntimeApiNamespace(),
    isNativeAppRuntime: isNativeAppRuntime(),
  })

  let timezone: string | null = null
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || null
  } catch {
    timezone = null
  }

  return {
    language: navigator.language || null,
    pageLanguage: document.documentElement?.lang || null,
    referrer: document.referrer || null,
    fullUrl: window.location.href || null,
    queryParams: window.location.search || null,
    pathname: window.location.pathname || null,
    screenWidth: window.screen?.width ?? null,
    screenHeight: window.screen?.height ?? null,
    timezone,
    platform: navigator.platform || null,
    clientPlatform: nativeTracking.clientPlatform,
    apiNamespace: nativeTracking.apiNamespace,
    appVersion: nativeTracking.appVersion || process.env.NEXT_PUBLIC_APP_VERSION || null,
    usageSec,
  }
}

function isSttDebugEnabled(): boolean {
  if (typeof window === 'undefined') return false
  try {
    const forced = window.localStorage.getItem(LS_KEY_STT_DEBUG)
    if (forced === '1') return true
    if (forced === '0') return false
  } catch {
    // no-op
  }
  return /(?:\?|&)sttDebug=1(?:&|$)/.test(window.location.search || '')
}

function logSttDebug(event: string, payload?: Record<string, unknown>) {
  if (!isSttDebugEnabled()) return
  if (payload) {
    console.log('[MingleSTT]', event, payload)
    return
  }
  console.log('[MingleSTT]', event)
}

function buildDebugTextPreview(rawText: string): string {
  const normalized = rawText.trim().replace(/\s+/g, ' ')
  if (!normalized) return ''
  return normalized.slice(0, 120)
}

const OLDER_SERVER_PAGES_PER_LOAD = 5
const OLDER_SERVER_PAGE_TIMEOUT_MS = 15_000
const SERVER_HYDRATION_TIMEOUT_MS = 10_000
const MOUNT_HYDRATION_RETRY_COUNT = 2
const LOAD_BATCH_SIZE = LOCAL_UTTERANCE_CACHE_LIMIT

export default function useRealtimeSTT({
  eagerPartialTranslate = false,
  languages,
  targetLanguages,
  onLimitReached,
  onTtsRequested,
  onTtsAudio,
  onTtsCanceled,
  enableTts,
  enableAec = false,
  suppressLivePreview = false,
  externalPreviews,
  captureSource = 'microphone',
  earphoneMicrophone = false,
  sonioxManualFinalizeSilenceMs = DEFAULT_SONIOX_SILENCE_MS,
  sonioxEndpointMaxDelayMs = DEFAULT_SONIOX_ENDPOINT_MAX_DELAY_MS,
  sonioxEndpointTuningStep = DEFAULT_SONIOX_ENDPOINT_TUNING_STEP,
  usageLimitSec = DEFAULT_USAGE_LIMIT_SEC,
  conversationId,
  isVisible = true,
  sessionKeyOverride,
  storageNamespace,
  translationModel,
  ttsModel,
  viewerUserId = null,
  viewerImage = null,
  sttSegmentationMode,
}: UseRealtimeSTTOptions) {
  const effectiveTargetLanguages = useMemo(
    () => targetLanguages ?? languages ?? [],
    [languages, targetLanguages],
  )
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('idle')
  const connectionStatusRef = useRef<ConnectionStatus>(connectionStatus)
  connectionStatusRef.current = connectionStatus
  const [nativeSttQueueRevision, setNativeSttQueueRevision] = useState(0)

  // Cached utterances from localStorage. Conversation rooms keep only a latest-message warm cache.
  const storedUtterancesRef = useRef<Utterance[]>([])
  const storageLoadedCountRef = useRef(0)
  const [hasOlderUtterances, setHasOlderUtterances] = useState(false)
  const [isStorageHydrated, setIsStorageHydrated] = useState(false)
  const storageHydratedRef = useRef(false)
  const pendingHasOlderUtterancesRef = useRef<boolean | null>(null)
  const serverOlderCursorRef = useRef<ConversationHydrationCursor | null>(null)
  const hasOlderServerUtterancesRef = useRef(false)
  const isLoadingOlderServerUtterancesRef = useRef(false)

  const [utteranceStore, setUtteranceStore] = useState<UtteranceStoreState>(() => createUtteranceStoreState([]))
  const utterances = utteranceStore.utterances
  const [partialTranscript, setPartialTranscript] = useState('')
  const [partialTranslations, setPartialTranslations] = useState<Record<string, string>>({})
  const [partialLang, setPartialLang] = useState<string | null>(null)
  const [pendingTurnRenderVersion, setPendingTurnRenderVersion] = useState(0)
  const [partialTranslateTick, setPartialTranslateTick] = useState(0)
  const [volume, setVolume] = useState(0)
  const [usageSec, setUsageSec] = useState(0)
  const [messageCount, setMessageCount] = useState(0)
  // Whether the server confirms this room has 2+ real members. Starts false
  // (solo-room behavior) until the first hydration response lands, then
  // gates whether locally produced utterances get stamped with the
  // viewer's real account id/photo at all — a true solo room's diarized
  // "speaker" turns must never be treated as the viewer's own account.
  const [isSharedRoom, setIsSharedRoom] = useState(false)
  const [leaveNotices, setLeaveNotices] = useState<ConversationLeaveNotice[]>([])
  const [inviteNotices, setInviteNotices] = useState<ConversationInviteNotice[]>([])
  const [voiceTalkNotices, setVoiceTalkNotices] = useState<VoiceTalkNotice[]>([])
  // Server-owned like the notices: whether the room has an active member run
  // by HashChat staff (hydration's operatorDisclosure). Drives the pinned
  // disclosure notice; false until the first hydration response.
  const [operatorDisclosure, setOperatorDisclosure] = useState(false)
  // Membership/invites are deliberately server-authoritative, never optimistic
  // (see docs/local-first-conversation-plan.md on the client-SoT branch) — a
  // fresh mount starts with empty notices and fills them after hydration.
  // This flag distinguishes a cold empty room from a completed empty snapshot;
  // it must not block presentation of the local transcript.
  const [isInitialServerHydrationPending, setIsInitialServerHydrationPending] = useState(true)
  const effectiveViewerUserId = isSharedRoom ? viewerUserId : null
  const effectiveViewerImage = isSharedRoom ? viewerImage : null
  const outboxTrackingUserId = useMemo(() => getOrCreateTrackingUserId(), [])
  const trackingClientMessageOutboxOwnerIdentity = useMemo(() => buildClientMessageOutboxOwnerIdentity({
    trackingUserId: outboxTrackingUserId,
  }), [outboxTrackingUserId])
  const clientMessageOutboxOwnerIdentity = useMemo(() => buildClientMessageOutboxOwnerIdentity({
    userId: viewerUserId,
    trackingUserId: outboxTrackingUserId,
  }), [outboxTrackingUserId, viewerUserId])
  const finalizationApiNamespace = resolveRuntimeApiNamespace()
  const realtimeScope = JSON.stringify([clientMessageOutboxOwnerIdentity, finalizationApiNamespace, conversationId])
  const livePreviewSender = useMemo(() => { void realtimeScope; return new LivePreviewSender() }, [realtimeScope])
  const suppressLivePreviewRef = useRef(suppressLivePreview)
  useEffect(() => { suppressLivePreviewRef.current = suppressLivePreview }, [suppressLivePreview])
  const remotePreviews = useMemo(() => { void realtimeScope; return new RemotePreviews() }, [realtimeScope])
  const [remotePreviewVersion, setRemotePreviewVersion] = useState(0)
  const localUtteranceCacheLimit = conversationId ? LOCAL_UTTERANCE_CACHE_LIMIT : undefined
  const buildLocalUtteranceCache = useCallback((items: Utterance[]) => (
    buildPersistedUtteranceCache(items, localUtteranceCacheLimit)
  ), [localUtteranceCacheLimit])
  const persistLocalUtterancesSnapshot = useCallback((items: Utterance[]) => {
    persistUtterancesSnapshot(items, storageNamespace, { maxItems: localUtteranceCacheLimit })
  }, [localUtteranceCacheLimit, storageNamespace])

  useEffect(() => {
    if (typeof window === 'undefined') return
    let cancelled = false
    let fullStorageParseTimer: ReturnType<typeof setTimeout> | null = null
    let messageCountFromUtteranceSnapshot = 0

    const applyStoredUtterances = (
      all: Utterance[],
      options?: { updateMessageCount?: boolean },
    ) => {
      if (cancelled) return
      const nextMessageCount = countPersistedUtterances(all)
      messageCountFromUtteranceSnapshot = Math.max(messageCountFromUtteranceSnapshot, nextMessageCount)
      const cached = buildLocalUtteranceCache(all)
      storedUtterancesRef.current = cached
      const initial = cached.slice(-LOAD_BATCH_SIZE)
      storageLoadedCountRef.current = initial.length
      setUtteranceStore(createUtteranceStoreState(initial))
      setHasOlderUtterances(cached.length > initial.length)
      if (cached.length !== all.length) {
        persistLocalUtterancesSnapshot(cached)
      }
      if (options?.updateMessageCount) {
        setMessageCount((current) => Math.max(current, nextMessageCount))
      }
    }

    try {
      restoreDurableFinalizationCache(clientMessageOutboxOwnerIdentity, finalizationApiNamespace)
      const stored = localStorage.getItem(buildStorageKey(LS_KEY_UTTERANCES, storageNamespace))
      if (stored) {
        const recent = parseRecentStoredUtterances(stored, LOAD_BATCH_SIZE)
        if (recent) {
          messageCountFromUtteranceSnapshot = countPersistedUtterances(recent.utterances)
          const cachedRecent = buildLocalUtteranceCache(recent.utterances)
          storedUtterancesRef.current = cachedRecent
          storageLoadedCountRef.current = cachedRecent.length
          setUtteranceStore(createUtteranceStoreState(cachedRecent))
          setHasOlderUtterances(recent.hasOlder)
          fullStorageParseTimer = setTimeout(() => {
            fullStorageParseTimer = null
            try {
              applyStoredUtterances(parseStoredUtterances(stored), { updateMessageCount: true })
            } catch {
              // Keep the already-rendered recent batch when full history parsing fails.
            }
          }, 0)
        } else {
          applyStoredUtterances(parseStoredUtterances(stored))
        }
      }
    } catch {
      storedUtterancesRef.current = []
      storageLoadedCountRef.current = 0
      setUtteranceStore(createUtteranceStoreState([]))
      setHasOlderUtterances(false)
    }

    try {
      const parsedUsage = Number.parseInt(
        localStorage.getItem(buildStorageKey(LS_KEY_USAGE, storageNamespace)) || '0',
        10,
      )
      setUsageSec(Number.isFinite(parsedUsage) && parsedUsage >= 0 ? parsedUsage : 0)
    } catch {
      setUsageSec(0)
    }

    try {
      const parsedMessageCount = Number.parseInt(
        localStorage.getItem(buildStorageKey(LS_KEY_MESSAGE_COUNT, storageNamespace)) || '0',
        10,
      )
      setMessageCount(Math.max(
        normalizePersistedMessageCount(parsedMessageCount),
        messageCountFromUtteranceSnapshot,
      ))
    } catch {
      setMessageCount(messageCountFromUtteranceSnapshot)
    }

    storageHydratedRef.current = true
    setIsStorageHydrated(true)

    return () => {
      cancelled = true
      if (fullStorageParseTimer) {
        clearTimeout(fullStorageParseTimer)
      }
    }
  }, [buildLocalUtteranceCache, clientMessageOutboxOwnerIdentity, finalizationApiNamespace, persistLocalUtterancesSnapshot, storageNamespace])

  const audioContextRef = useRef<AudioContext | null>(null)
  const utterancesRef = useRef<Utterance[]>(utterances)
  const logClientEventRef = useRef<((payload: ClientEventLogPayload) => Promise<void>) | null>(null)
  const hydrationOrderDiagnosticKeysRef = useRef<Set<string>>(new Set())
  const streamRef = useRef<MediaStream | null>(null)
  const socketRef = useRef<WebSocket | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null)
  const animationFrameRef = useRef<number | null>(null)
  const processorRef = useRef<ScriptProcessorNode | null>(null)
  const utteranceIdRef = useRef(0)
  const usageIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const lastAudioChunkAtRef = useRef(0)
  const isBackgroundRecoveringRef = useRef(false)
  const wasBackgroundedRef = useRef(false)
  const onLimitReachedRef = useRef(onLimitReached)
  onLimitReachedRef.current = onLimitReached

  // Ref mirror of partialTranslations for synchronous read
  // (avoids nesting setUtterances inside setPartialTranslations updater,
  //  which causes duplicates in React Strict Mode)
  const partialTranslationsRef = useRef<Record<string, string>>({})
  // Tail fill per open bubble (utterance id): the part the listener has read never changes.
  const bubbleTailByUtteranceIdRef = useRef<Record<string, BubbleTailState>>({})
  // The bubble that ended last, with its tail state, so the next bubble can start from its last piece.
  const lastFinishedBubbleRef = useRef<{ utteranceId: string, tail: BubbleTailState | null, finishedAtMs: number } | null>(null)
  const partialTranscriptRef = useRef('')
  const partialLangRef = useRef<string | null>(null)
  const pendingTurnsBySpeakerRef = useRef<Record<string, PendingSpeakerTurn>>({})
  const pendingTurnTranslationRuntimeRef = useRef<Record<string, PendingTurnTranslationRuntime>>({})
  const finalizedTurnTranslationControllersRef = useRef<Record<string, AbortController>>({})
  const activePartialSpeakerRef = useRef<string | null>(null)
  const isStoppingRef = useRef(false)
  const onTtsRequestedRef = useRef(onTtsRequested)
  onTtsRequestedRef.current = onTtsRequested
  const onTtsAudioRef = useRef(onTtsAudio)
  onTtsAudioRef.current = onTtsAudio
  const onTtsCanceledRef = useRef(onTtsCanceled)
  onTtsCanceledRef.current = onTtsCanceled
  const enableTtsRef = useRef(enableTts)
  enableTtsRef.current = enableTts
  const stopFinalizeDedupRef = useRef<{ utteranceId: string, expiresAt: number }>({ utteranceId: '', expiresAt: 0 })

  const finalizedTtsSignatureRef = useRef<Map<string, string>>(new Map())
  const pendingFinalizedTtsUtteranceIdsRef = useRef<Set<string>>(new Set())
  // Monotonically increasing sequence number for translation requests.
  // Final translations use this to keep newer final responses ahead of older ones.
  const translateSeqRef = useRef(0)
  const conversationClearSequenceRef = useRef(0)
  const recentFinalizedUtterancesRef = useRef<RecentFinalizedUtterance[]>([])
  const sessionKeyRef = useRef('')
  const speakerAvatarSessionSeedRef = useRef('')
  const speakerAvatarAssignmentsRef = useRef<Record<string, number>>({})
  const turnStartedAtRef = useRef<number | null>(null)

  const hasActiveSessionRef = useRef(false)
  const useNativeSttRef = useRef(false)
  const nativeStopRequestedRef = useRef(false)
  const nativeStopIntentKeyRef = useRef('')
  nativeStopIntentKeyRef.current = JSON.stringify([
    clientMessageOutboxOwnerIdentity, finalizationApiNamespace, conversationId || storageNamespace || 'default',
  ])
  const nativeSttConversationIdRef = useRef<string | null>(null)
  const nativeSttSessionIdRef = useRef<string | null>(null)
  const nativeSttRequestedSessionIdRef = useRef<string | null>(null)
  // A requested session ID is only a provisional identity until native status
  // or a native message confirms it. This prevents a remounted room from
  // dropping the still-running singleton's messages as a stale generation.
  const nativeSttSessionAuthoritativeRef = useRef(false)
  const [nativeSttBridgeListenerReady, setNativeSttBridgeListenerReady] = useState(false)
  const nativeSttStatusSequenceRef = useRef(0)
  const conversationIdRef = useRef(conversationId)
  conversationIdRef.current = conversationId
  const isVisibleRef = useRef(isVisible)
  isVisibleRef.current = isVisible
  const targetLanguagesRef = useRef(effectiveTargetLanguages)
  targetLanguagesRef.current = effectiveTargetLanguages
  const connectionErrorResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const getCurrentTargetLanguages = useCallback(() => targetLanguagesRef.current, [])
  const bumpPendingTurnRenderVersion = useCallback(() => {
    setPendingTurnRenderVersion((prev) => prev + 1)
  }, [])

  const getPendingTurnTranslationRuntime = useCallback((utteranceId: string): PendingTurnTranslationRuntime => {
    const existing = pendingTurnTranslationRuntimeRef.current[utteranceId]
    if (existing) return existing
    const runtime: PendingTurnTranslationRuntime = {
      hasFiredInitialRequest: false,
      lastTranslateLen: 0,
      latestRequestSeq: 0,
      lastRequestSignature: '',
      lastTargetSignature: buildLanguageSelectionSignature(targetLanguagesRef.current),
      lastRequestedText: '',
      lastRequestedAtMs: 0,
      controller: null,
      streamingController: null,
    }
    pendingTurnTranslationRuntimeRef.current[utteranceId] = runtime
    return runtime
  }, [])

  const clearPendingTurnTranslationRuntime = useCallback((utteranceId: string) => {
    const runtime = pendingTurnTranslationRuntimeRef.current[utteranceId]
    if (runtime?.controller) {
      runtime.controller.abort()
    }
    delete pendingTurnTranslationRuntimeRef.current[utteranceId]
  }, [])

  const clearAllPendingTurnTranslationRuntime = useCallback(() => {
    for (const runtime of Object.values(pendingTurnTranslationRuntimeRef.current)) {
      runtime.controller?.abort()
    }
    pendingTurnTranslationRuntimeRef.current = {}
  }, [])

  const clearFinalizedTurnTranslationController = useCallback((utteranceId: string) => {
    const controller = finalizedTurnTranslationControllersRef.current[utteranceId]
    if (!controller) return
    controller.abort()
    delete finalizedTurnTranslationControllersRef.current[utteranceId]
  }, [])

  const clearAllFinalizedTurnTranslationControllers = useCallback(() => {
    for (const controller of Object.values(finalizedTurnTranslationControllersRef.current)) {
      controller.abort()
    }
    finalizedTurnTranslationControllersRef.current = {}
  }, [])

  const removePendingTurn = useCallback((speaker: string) => {
    const pendingTurn = pendingTurnsBySpeakerRef.current[speaker]
    if (!pendingTurn) return
    clearPendingTurnTranslationRuntime(pendingTurn.utteranceId)
    delete pendingTurnsBySpeakerRef.current[speaker]
    bumpPendingTurnRenderVersion()
  }, [bumpPendingTurnRenderVersion, clearPendingTurnTranslationRuntime])

  const clearConnectionErrorResetTimer = useCallback(() => {
    if (!connectionErrorResetTimerRef.current) return
    clearTimeout(connectionErrorResetTimerRef.current)
    connectionErrorResetTimerRef.current = null
  }, [])
  const pendingNativeStopAckResolverRef = useRef<(() => void) | null>(null)
  const pendingNativeStopAckTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingNativeStopCompletionRef = useRef<Promise<void> | null>(null)
  const clearPendingNativeStopAckTimeout = useCallback(() => {
    if (!pendingNativeStopAckTimeoutRef.current) return
    clearTimeout(pendingNativeStopAckTimeoutRef.current)
    pendingNativeStopAckTimeoutRef.current = null
  }, [])
  const resolvePendingNativeStopAck = useCallback(() => {
    nativeStopIntent.complete(nativeStopIntentKeyRef.current)
    clearPendingNativeStopAckTimeout()
    const resolve = pendingNativeStopAckResolverRef.current
    pendingNativeStopAckResolverRef.current = null
    // A terminal native event can resolve a stop before the awaiting caller's
    // finally block runs. Clear the completion marker here as well, otherwise
    // a later stop could mistake an already-resolved promise for a new stop.
    pendingNativeStopCompletionRef.current = null
    resolve?.()
  }, [clearPendingNativeStopAckTimeout])
  const clearUtterancePersistTimer = useCallback(() => {
    if (!utterancePersistTimerRef.current) return
    clearTimeout(utterancePersistTimerRef.current)
    utterancePersistTimerRef.current = null
  }, [])
  const nativeMicPermissionRecoveryActionRef = useRef<NativeMicPermissionRecoveryAction>('none')
  const nativeShellSupportsOpenAppSettingsRef = useRef(false)
  const serverHydrationKeyRef = useRef('')
  const serverHydrationInFlightRef = useRef<Promise<void> | null>(null)
  const queuedServerHydrationTriggerRef = useRef<ConversationHydrationRefreshTrigger | null>(null)
  const nativeSttOwnerKeyRef = useRef('')
  const nativeSttOwnerLeaseIdRef = useRef('')
  if (!nativeSttOwnerKeyRef.current) {
    nativeSttOwnerKeyRef.current = [
      'native-stt-owner',
      conversationId || 'no-conversation',
      storageNamespace || sessionKeyOverride || 'default',
    ].join(':')
  }
  if (!nativeSttOwnerLeaseIdRef.current) {
    nativeSttOwnerLeaseIdRef.current = createNativeSttOwnerLeaseId()
  }

  const claimCurrentNativeSttOwner = useCallback(() => {
    claimNativeSttOwner(
      nativeSttOwnerKeyRef.current,
      nativeSttOwnerLeaseIdRef.current,
    )
  }, [])

  const releaseCurrentNativeSttOwner = useCallback(() => {
    releaseNativeSttOwner(
      nativeSttOwnerKeyRef.current,
      nativeSttOwnerLeaseIdRef.current,
    )
  }, [])

  const isCurrentNativeSttOwner = useCallback(() => (
    isNativeSttOwner(
      nativeSttOwnerKeyRef.current,
      nativeSttOwnerLeaseIdRef.current,
    )
  ), [])

  useEffect(() => {
    if (!isVisible || !shouldUseNativeSttBridge()) return

    claimNativeSttVisibleConsumer(
      nativeSttOwnerKeyRef.current,
      nativeSttOwnerLeaseIdRef.current,
    )
    return () => {
      releaseNativeSttVisibleConsumer(
        nativeSttOwnerKeyRef.current,
        nativeSttOwnerLeaseIdRef.current,
      )
    }
  }, [isVisible, nativeSttBridgeListenerReady])

  useEffect(() => {
    if (!shouldUseNativeSttBridge()) return
    logSttDebug('native.room.mount', {
      conversationId: conversationId || null,
      ownerKey: nativeSttOwnerKeyRef.current,
      leaseId: nativeSttOwnerLeaseIdRef.current,
    })
    return () => {
      logSttDebug('native.room.unmount', {
        conversationId: conversationId || null,
        ownerKey: nativeSttOwnerKeyRef.current,
        leaseId: nativeSttOwnerLeaseIdRef.current,
      })
    }
  }, [conversationId])

  useEffect(() => {
    if (!shouldUseNativeSttBridge()) return
    logSttDebug('native.room.visibility', {
      conversationId: conversationId || null,
      isVisible,
      ownerKey: nativeSttOwnerKeyRef.current,
      leaseId: nativeSttOwnerLeaseIdRef.current,
    })
  }, [conversationId, isVisible])

  const claimCurrentNativeSttOwnerIfUnclaimed = useCallback(() => {
    if (!activeNativeSttOwnerKey) {
      claimCurrentNativeSttOwner()
    }
    return isCurrentNativeSttOwner()
  }, [claimCurrentNativeSttOwner, isCurrentNativeSttOwner])

  const claimCurrentNativeSttOwnerForMessage = useCallback((message: {
    conversationId?: string
    queueId?: string
  }): boolean => {
    if (claimCurrentNativeSttOwnerIfUnclaimed()) return true
    // A same-room hook can be remounted while the previous hook is still
    // running its cleanup. Do not let that cleanup or the old listener steal
    // the new hook's lease, and do not let it release the new owner later.
    if (activeNativeSttOwnerKey === nativeSttOwnerKeyRef.current) {
      const messageConversationId = (message.conversationId || '').trim()
      const isSameRoomMessage = !messageConversationId
        || messageConversationId === (conversationId || '').trim()
      if (isVisibleRef.current && isSameRoomMessage) {
        logSttDebug('native.queue.owner_takeover_same_key', {
          conversationId: (conversationId || '').trim() || null,
          queueId: message.queueId || null,
        })
        claimCurrentNativeSttOwner()
        return true
      }
      logSttDebug('native.queue.owner_blocked_same_key', {
        conversationId: conversationId || null,
        queueId: message.queueId || null,
      })
      return false
    }
    if (!shouldTakeOverNativeSttOwnerForMessage({
      hasActiveOwner: Boolean(activeNativeSttOwnerKey),
      isCurrentOwner: isCurrentNativeSttOwner(),
      messageConversationId: message.conversationId,
      currentConversationId: conversationId,
      isVisible: isVisibleRef.current,
    })) {
      logSttDebug('native.queue.owner_blocked', {
        conversationId: conversationId || null,
        messageConversationId: message.conversationId || null,
        queueId: message.queueId || null,
      })
      return false
    }

    logSttDebug('native.queue.owner_takeover', {
      conversationId: conversationId || null,
      queueId: message.queueId || null,
    })
    claimCurrentNativeSttOwner()
    return true
  }, [claimCurrentNativeSttOwner, claimCurrentNativeSttOwnerIfUnclaimed, conversationId, isCurrentNativeSttOwner])

  const sendNativeSttCommand = useCallback((command: NativeSttBridgeCommand): boolean => {
    if (typeof window === 'undefined') return false
    const bridge = window.ReactNativeWebView
    if (!bridge || typeof bridge.postMessage !== 'function') return false
    try {
      bridge.postMessage(JSON.stringify(command))
      return true
    } catch {
      return false
    }
  }, [])

  useEffect(() => {
    const normalizedConversationId = (conversationId || '').trim()
    if (
      !isVisible
      || !normalizedConversationId
      || !nativeSttBridgeListenerReady
      || !shouldUseNativeSttBridge()
    ) return

    logSttDebug('native.status.request', {
      conversationId: normalizedConversationId,
    })
    sendNativeSttCommand({
      type: 'native_stt_status_request',
      payload: {
        conversationId: normalizedConversationId,
      },
    })
  }, [conversationId, isVisible, nativeSttBridgeListenerReady, sendNativeSttCommand])

  useEffect(() => {
    useNativeSttRef.current = shouldUseNativeSttBridge()
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!shouldUseNativeSttBridge()) return
    const cachedWindow = window as NativeAppUpdateWindow
    const cachedNativeStatus = typeof cachedWindow.__MINGLE_LAST_NATIVE_STT_STATUS === 'string'
      ? cachedWindow.__MINGLE_LAST_NATIVE_STT_STATUS
      : null
    const cachedConversationId = readCachedNativeSttConversationId(cachedWindow)
    const cachedSessionId = readCachedNativeSttSessionId(cachedWindow)
    if (cachedConversationId && cachedConversationId !== (conversationId || '').trim()) return
    if (
      isLiveNativeBridgeStatus(cachedNativeStatus)
      && cachedSessionId
      && cachedConversationId === (conversationId || '').trim()
    ) {
      nativeSttConversationIdRef.current = cachedConversationId
      nativeSttSessionIdRef.current = cachedSessionId
      nativeSttRequestedSessionIdRef.current = cachedSessionId
      nativeSttSessionAuthoritativeRef.current = false
      logSttDebug('native.cache.provisional_session', {
        conversationId: cachedConversationId,
        sessionId: cachedSessionId,
      })
      return
    }
    const cachedStatusBelongsToCurrentConversation = Boolean(cachedConversationId)
      && cachedConversationId === (conversationId || '').trim()
    if (!cachedStatusBelongsToCurrentConversation || !isTerminalNativeBridgeStatus(cachedNativeStatus)) {
      return
    }
    if (activeNativeSttOwnerKey && !isCurrentNativeSttOwner()) return
    nativeSttConversationIdRef.current = null
    nativeSttSessionIdRef.current = null
    nativeSttRequestedSessionIdRef.current = null
    nativeSttSessionAuthoritativeRef.current = false
    connectionStatusRef.current = 'idle'
    setConnectionStatus('idle')
  }, [conversationId, isCurrentNativeSttOwner])

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!shouldUseNativeSttBridge()) return
    const cachedWindow = window as NativeAppUpdateWindow
    const cachedPermission = typeof cachedWindow.__MINGLE_LAST_NATIVE_MIC_PERMISSION === 'string'
      ? cachedWindow.__MINGLE_LAST_NATIVE_MIC_PERMISSION
      : null
    if (!cachedPermission) return
    nativeMicPermissionRecoveryActionRef.current = resolveCachedNativeMicPermissionRecoveryAction({
      apiNamespace: resolveRuntimeApiNamespace(),
      permission: cachedPermission,
    })
  }, [])

  const hasOlderUtterancesFromRefs = useCallback(() => (
    storedUtterancesRef.current.length > storageLoadedCountRef.current
    || hasOlderServerUtterancesRef.current
  ), [])

  // The visible list and the warm cache must both blank an unsent message:
  // buildMergedUtterances re-adds whatever the cache still holds.
  const applyRecalledMessageIds = useCallback((rawIds: unknown) => {
    const recalledIds = new Set(normalizeRecalledMessageIds(rawIds))
    if (recalledIds.size === 0) return
    const stored = storedUtterancesRef.current
    const newlyRecalledIds = new Set<string>()
    for (const utterance of [...stored, ...utterancesRef.current]) {
      if (recalledIds.has(utterance.id) && !utterance.recalled) newlyRecalledIds.add(utterance.id)
    }
    if (newlyRecalledIds.size === 0) return
    storedUtterancesRef.current = stored.map((utterance) => (
      newlyRecalledIds.has(utterance.id) ? toRecalledUtterance(utterance) : utterance
    ))
    setUtteranceStore((current) => recallUtterancesInStoreState(current, newlyRecalledIds))
    setMessageCount((current) => Math.max(0, normalizePersistedMessageCount(current) - newlyRecalledIds.size))
  }, [])

  // The sender's own screen blanks the bubble as soon as the recall succeeds.
  useEffect(() => {
    if (typeof window === 'undefined' || !conversationId) return
    const onRecalled = (event: Event) => {
      const detail = (event as CustomEvent<MessageRecalledEventDetail>).detail
      if (detail?.conversationId === conversationId) applyRecalledMessageIds([detail.messageId])
    }
    window.addEventListener(MESSAGE_RECALLED_EVENT, onRecalled)
    return () => window.removeEventListener(MESSAGE_RECALLED_EVENT, onRecalled)
  }, [applyRecalledMessageIds, conversationId])

  // The caller's own room shows a retranslation at once; other members pick
  // it up on the hydration the server's room notification triggers.
  useEffect(() => {
    if (typeof window === 'undefined' || !conversationId) return
    const onRetranslated = (event: Event) => {
      const detail = (event as CustomEvent<MessageRetranslatedEventDetail>).detail
      if (!detail || detail.conversationId !== conversationId) return
      // The warm cache too: buildMergedUtterances re-adds whatever it holds.
      storedUtterancesRef.current = storedUtterancesRef.current.map((utterance) => applyRetranslationToUtterance(utterance, detail))
      setUtteranceStore((current) => {
        let changed = false
        const utterances = current.utterances.map((utterance) => {
          const next = applyRetranslationToUtterance(utterance, detail)
          if (next !== utterance) changed = true
          return next
        })
        return changed ? { ...current, utterances } : current
      })
    }
    window.addEventListener(MESSAGE_RETRANSLATED_EVENT, onRetranslated)
    return () => window.removeEventListener(MESSAGE_RETRANSLATED_EVENT, onRetranslated)
  }, [conversationId])

  const applyPendingHasOlderUtterances = useCallback(() => {
    const pendingHasOlderUtterances = pendingHasOlderUtterancesRef.current
    if (pendingHasOlderUtterances === null) return
    pendingHasOlderUtterancesRef.current = null
    setHasOlderUtterances(pendingHasOlderUtterances)
  }, [])

  const queueHasOlderUtterancesRefresh = useCallback(() => {
    pendingHasOlderUtterancesRef.current = hasOlderUtterancesFromRefs()
    void Promise.resolve().then(applyPendingHasOlderUtterances)
  }, [applyPendingHasOlderUtterances, hasOlderUtterancesFromRefs])

  const buildConversationHydrationHeaders = useCallback(() => {
    const nativeTracking = resolveNativeAppTrackingContext({
      detail: (window as NativeAppUpdateWindow).__MINGLE_NATIVE_APP_UPDATE_STATUS,
      apiNamespace: resolveRuntimeApiNamespace(),
      isNativeAppRuntime: isNativeAppRuntime(),
    })

    const headers: Record<string, string> = {
      'x-mingle-user-id': getOrCreateTrackingUserId(),
      'x-mingle-api-namespace': nativeTracking.apiNamespace || resolveRuntimeApiNamespace(),
    }

    if (nativeTracking.clientPlatform) {
      headers['x-mingle-client-platform'] = nativeTracking.clientPlatform
    }
    if (nativeTracking.appVersion) {
      headers['x-mingle-app-version'] = nativeTracking.appVersion
    }

    return headers
  }, [])

  // Initialize hasOlderUtterances after mount
  useEffect(() => {
    if (pendingHasOlderUtterancesRef.current !== null) {
      applyPendingHasOlderUtterances()
      return
    }

    setHasOlderUtterances(hasOlderUtterancesFromRefs())
  }, [applyPendingHasOlderUtterances, hasOlderUtterancesFromRefs, utterances])

  // Merge current state with cached utterances for persistence.
  // Conversation-room persistence is trimmed on write so localStorage stays a warm cache, not history SoT.
  const buildMergedUtterances = useCallback((current: Utterance[]) => {
    const stored = storedUtterancesRef.current
    if (stored.length === 0) return current
    const visibleIds = new Set(current.map(u => u.id))
    const olderNotLoaded = stored.filter(u => !visibleIds.has(u.id))
    return [...olderNotLoaded, ...current]
  }, [])

  const bumpMessageCountForNewUtterance = useCallback((utterance: Utterance) => {
    const id = typeof utterance.id === 'string' ? utterance.id.trim() : ''
    const originalText = typeof utterance.originalText === 'string' ? utterance.originalText.trim() : ''
    if (!id || !originalText) return
    const isKnownUtterance = utterancesRef.current.some((item) => item.id === id)
      || storedUtterancesRef.current.some((item) => item.id === id)
    if (isKnownUtterance) return

    const visibleMessageCount = countPersistedUtterances(buildMergedUtterances(utterancesRef.current))
    setMessageCount((current) => Math.max(normalizePersistedMessageCount(current), visibleMessageCount) + 1)
  }, [buildMergedUtterances])

  const mergeServerHydrationUtterances = useCallback((
    store: UtteranceStoreState,
    utterancesFromServer: Utterance[],
  ): UtteranceStoreState => {
    let nextStore = store
    const roomLanguages = getCurrentTargetLanguages()
    for (const utterance of utterancesFromServer) {
      nextStore = mergeServerHydrationUtteranceWithRoomLanguages(nextStore, remotePreviews.mergeCommitted(utterance), roomLanguages)
    }
    return nextStore
  }, [getCurrentTargetLanguages, remotePreviews])

  const reportConversationHydrationOrderConflicts = useCallback((
    trigger: ConversationHydrationRefreshTrigger,
    utterancesFromServer: Utterance[],
  ) => {
    const liveUtterances = Object.values(pendingTurnsBySpeakerRef.current).map((turn) => ({
      id: turn.utteranceId,
      createdAtMs: turn.createdAtMs,
    }))
    const conflicts = findConversationHydrationOrderConflicts({
      localUtterances: utterancesRef.current,
      liveUtterances,
      serverUtterances: utterancesFromServer.filter(utterance => utterance.serverCreatedAtMs === undefined),
    })

    for (const conflict of conflicts) {
      const diagnosticKey = [
        conversationId || 'unknown',
        conflict.utteranceId,
        conflict.localCreatedAtMs,
        conflict.serverCreatedAtMs,
      ].join(':')
      const reportedKeys = hydrationOrderDiagnosticKeysRef.current
      if (reportedKeys.has(diagnosticKey)) continue
      if (reportedKeys.size >= HYDRATION_ORDER_DIAGNOSTIC_DEDUPE_LIMIT) {
        const oldestKey = reportedKeys.values().next().value
        if (typeof oldestKey === 'string') reportedKeys.delete(oldestKey)
      }
      reportedKeys.add(diagnosticKey)

      void logClientEventRef.current?.({
        eventType: 'conversation_hydration_order_preserved',
        metadata: {
          conversationId: conversationId || null,
          trigger,
          utteranceId: conflict.utteranceId,
          localCreatedAtMs: conflict.localCreatedAtMs,
          serverCreatedAtMs: conflict.serverCreatedAtMs,
          timestampDeltaMs: conflict.serverCreatedAtMs - conflict.localCreatedAtMs,
          crossedUtteranceCount: conflict.crossedUtteranceIds.length,
          crossedUtteranceIds: conflict.crossedUtteranceIds.slice(0, 10),
          crossedLiveUtteranceIds: conflict.crossedLiveUtteranceIds.slice(0, 10),
          localTimestampPreserved: true,
        },
        keepalive: true,
      })
    }
  }, [conversationId])

  /**
   * One page of server history before `serverCursor`. 'nothing_new' when every message on it is
   * already on screen: merging it changes nothing, so the screen's "loading older" state would
   * never be released by a re-render.
   */
  const fetchOlderServerPage = useCallback(async (
    serverCursor: ConversationHydrationCursor,
  ): Promise<'loaded' | 'nothing_new' | 'failed'> => {
    if (!conversationId) return 'failed'
    const response = await fetch(buildConversationHydrationApiPath(conversationId, serverCursor), {
      cache: 'no-store',
      headers: buildConversationHydrationHeaders(),
      // A request that never settles would leave the "loading older" spinner up for good.
      signal: timeoutSignal(OLDER_SERVER_PAGE_TIMEOUT_MS),
    })
    if (!response.ok) return 'failed'

    const payload = await response.json() as ConversationHydrationPayload
    if (payload.conversation) {
      setIsSharedRoom(payload.conversation.isMultiMember === true)
    }
    const nextLeaveNotices = normalizeConversationHydrationLeaveNotices(payload.leaveNotices)
    setLeaveNotices((current) => (
      areConversationLeaveNoticesEqual(current, nextLeaveNotices) ? current : nextLeaveNotices
    ))
    const nextInviteNotices = normalizeConversationHydrationInviteNotices(payload.inviteNotices)
    setInviteNotices((current) => (
      areConversationInviteNoticesEqual(current, nextInviteNotices) ? current : nextInviteNotices
    ))
    setVoiceTalkNotices((current) => mergeVoiceTalkNotices(current, normalizeVoiceTalkNotices(payload.voiceTalkNotices)))
    setOperatorDisclosure(payload.operatorDisclosure === true)
    applyRecalledMessageIds(payload.recalledMessageIds)
    const nextMessageCount = normalizePersistedMessageCount(
      typeof payload.messageCount === 'number' ? payload.messageCount : Number(payload.messageCount),
    )
    if (nextMessageCount > 0) {
      setMessageCount((current) => Math.max(current, nextMessageCount))
    }
    const nextServerCursor = normalizeConversationHydrationCursor(payload.oldestMessageCursor)
    hasOlderServerUtterancesRef.current = payload.hasMoreUtterances === true && nextServerCursor !== null
    serverOlderCursorRef.current = nextServerCursor

    const utterancesFromServer = normalizeConversationHydrationUtterances(payload.utterances, getCurrentTargetLanguages())
    if (utterancesFromServer.length === 0) return 'nothing_new'
    const shownIds = new Set(utterancesRef.current.map((utterance) => utterance.id))
    const hasNewUtterance = utterancesFromServer.some((utterance) => !shownIds.has(utterance.id))

    setUtteranceStore((current) => {
      const nextStore = mergeServerHydrationUtterances(current, utterancesFromServer)
      const nextStoredUtterances = buildLocalUtteranceCache(buildMergedUtterances(nextStore.utterances))
      storedUtterancesRef.current = nextStoredUtterances
      storageLoadedCountRef.current = nextStore.utterances.length
      pendingHasOlderUtterancesRef.current = hasOlderUtterancesFromRefs()
      return nextStore
    })
    queueHasOlderUtterancesRefresh()
    return hasNewUtterance ? 'loaded' : 'nothing_new'
  }, [
    applyRecalledMessageIds,
    buildConversationHydrationHeaders,
    getCurrentTargetLanguages,
    buildLocalUtteranceCache,
    buildMergedUtterances,
    conversationId,
    hasOlderUtterancesFromRefs,
    mergeServerHydrationUtterances,
    queueHasOlderUtterancesRefresh,
  ])

  const loadOlderUtterances = useCallback(async (): Promise<boolean> => {
    const stored = storedUtterancesRef.current
    const alreadyLoaded = storageLoadedCountRef.current
    if (alreadyLoaded < stored.length) {
      const nextCount = Math.min(alreadyLoaded + LOAD_BATCH_SIZE, stored.length)
      const startIdx = stored.length - nextCount
      const endIdx = stored.length - alreadyLoaded
      const olderBatch = stored.slice(startIdx, endIdx)

      storageLoadedCountRef.current = nextCount
      setHasOlderUtterances(nextCount < stored.length || hasOlderServerUtterancesRef.current)
      setUtteranceStore((prev) => ({
        ...prev,
        utterances: [...olderBatch, ...prev.utterances],
      }))
      return true
    }

    if (
      !conversationId
      || !serverOlderCursorRef.current
      || !hasOlderServerUtterancesRef.current
      || isLoadingOlderServerUtterancesRef.current
    ) {
      setHasOlderUtterances(hasOlderUtterancesFromRefs())
      return false
    }

    isLoadingOlderServerUtterancesRef.current = true
    try {
      // The local cache can reach further back than the server cursor, so a page may hold only
      // messages already on screen. Keep paging until one brings something new.
      for (let page = 0; page < OLDER_SERVER_PAGES_PER_LOAD; page += 1) {
        const cursor = serverOlderCursorRef.current
        if (!cursor || !hasOlderServerUtterancesRef.current) break
        const outcome = await fetchOlderServerPage(cursor)
        if (outcome === 'loaded') return true
        if (outcome === 'failed') return false
      }
      setHasOlderUtterances(hasOlderUtterancesFromRefs())
      return false
    } catch {
      return false
    } finally {
      isLoadingOlderServerUtterancesRef.current = false
    }
  }, [
    conversationId,
    fetchOlderServerPage,
    hasOlderUtterancesFromRefs,
  ])

  // Forward AEC toggle to native module in real-time (hot-swap mid-session).
  const prevEnableAecRef = useRef(enableAec)
  useEffect(() => {
    if (prevEnableAecRef.current === enableAec) return
    prevEnableAecRef.current = enableAec
    if (!useNativeSttRef.current) return
    sendNativeSttCommand({ type: 'native_stt_set_aec', payload: { enabled: enableAec } })
  }, [enableAec, sendNativeSttCommand])

  // The same for the microphone pick: a running session switches at once.
  const prevEarphoneMicrophoneRef = useRef(earphoneMicrophone)
  useEffect(() => {
    if (prevEarphoneMicrophoneRef.current === earphoneMicrophone) return
    prevEarphoneMicrophoneRef.current = earphoneMicrophone
    if (!useNativeSttRef.current) return
    sendNativeSttCommand({ type: 'native_stt_set_earphone_microphone', payload: { enabled: earphoneMicrophone } })
  }, [earphoneMicrophone, sendNativeSttCommand])

  // Persist utterances to localStorage (debounced to avoid stringify on every update)
  const utterancePersistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    if (!storageHydratedRef.current) return
    clearUtterancePersistTimer()
    utterancePersistTimerRef.current = setTimeout(() => {
      utterancePersistTimerRef.current = null
      persistLocalUtterancesSnapshot(buildMergedUtterances(utterances))
    }, 1000)
    return () => {
      clearUtterancePersistTimer()
    }
  }, [utterances, buildMergedUtterances, clearUtterancePersistTimer, persistLocalUtterancesSnapshot])

  // Flush pending localStorage write when app goes to background
  useEffect(() => {
    if (!storageHydratedRef.current) return
    const flushUtterances = () => {
      if (!utterancePersistTimerRef.current) return
      clearUtterancePersistTimer()
      persistLocalUtterancesSnapshot(buildMergedUtterances(utterancesRef.current))
    }
    document.addEventListener('visibilitychange', flushUtterances)
    return () => document.removeEventListener('visibilitychange', flushUtterances)
  }, [buildMergedUtterances, clearUtterancePersistTimer, persistLocalUtterancesSnapshot])

  // Persist usage to localStorage
  useEffect(() => {
    if (!storageHydratedRef.current) return
    try {
      localStorage.setItem(buildStorageKey(LS_KEY_USAGE, storageNamespace), String(usageSec))
    } catch { /* ignore */ }
  }, [storageNamespace, usageSec])

  // Persist message count separately from the utterance warm cache.
  useEffect(() => {
    if (!storageHydratedRef.current) return
    persistMessageCountSnapshot(messageCount, storageNamespace)
  }, [messageCount, storageNamespace])

  // Shared by the one-shot mount hydration below and by conversation-events
  // push/poll (a second real member's messages otherwise never appear in an
  // already-open room, since nothing else here re-fetches after mount).
  const performServerHydrationRefresh = useCallback((
    trigger: ConversationHydrationRefreshTrigger,
  ): Promise<boolean> => {
    if (!conversationId) return Promise.resolve(true)

    return fetch(buildConversationHydrationApiPath(conversationId), {
      cache: 'no-store',
      headers: buildConversationHydrationHeaders(),
      // A request that never settles on a weak network would hold every later
      // refresh (push, poll) behind it and leave the room blank.
      signal: timeoutSignal(SERVER_HYDRATION_TIMEOUT_MS),
    })
      .then(async (response) => {
        if (!response.ok) return null
        return response.json() as Promise<ConversationHydrationPayload>
      })
      .then((payload) => {
        if (!payload) return false

        if (payload.conversation) {
          setIsSharedRoom(payload.conversation.isMultiMember === true)
        }
        const nextLeaveNotices = normalizeConversationHydrationLeaveNotices(payload.leaveNotices)
        setLeaveNotices((current) => (
          areConversationLeaveNoticesEqual(current, nextLeaveNotices) ? current : nextLeaveNotices
        ))
        const nextInviteNotices = normalizeConversationHydrationInviteNotices(payload.inviteNotices)
        setInviteNotices((current) => (
          areConversationInviteNoticesEqual(current, nextInviteNotices) ? current : nextInviteNotices
        ))
        setVoiceTalkNotices((current) => mergeVoiceTalkNotices(current, normalizeVoiceTalkNotices(payload.voiceTalkNotices)))
    setOperatorDisclosure(payload.operatorDisclosure === true)
        applyRecalledMessageIds(payload.recalledMessageIds)

        const nextUsageSec = (
          typeof payload.usageSec === 'number'
          && Number.isFinite(payload.usageSec)
          && payload.usageSec > 0
        ) ? Math.floor(payload.usageSec) : 0

        if (nextUsageSec > 0) {
          setUsageSec((current) => Math.max(current, nextUsageSec))
        }

        const nextMessageCount = normalizePersistedMessageCount(
          typeof payload.messageCount === 'number' ? payload.messageCount : Number(payload.messageCount),
        )
        if (nextMessageCount > 0) {
          setMessageCount((current) => Math.max(current, nextMessageCount))
        }

        const nextServerCursor = normalizeConversationHydrationCursor(payload.oldestMessageCursor)
        hasOlderServerUtterancesRef.current = payload.hasMoreUtterances === true && nextServerCursor !== null
        serverOlderCursorRef.current = nextServerCursor
        const utterancesFromServer = normalizeConversationHydrationUtterances(payload.utterances, getCurrentTargetLanguages())

        if (utterancesFromServer.length === 0) {
          setHasOlderUtterances(hasOlderUtterancesFromRefs())
          return true
        }

        reportConversationHydrationOrderConflicts(trigger, utterancesFromServer)

        setUtteranceStore((current) => {
          const nextStore = mergeServerHydrationUtterances(current, utterancesFromServer)
          if (nextStore === current) return current
          const nextStoredUtterances = buildLocalUtteranceCache(buildMergedUtterances(nextStore.utterances))
          storedUtterancesRef.current = nextStoredUtterances
          storageLoadedCountRef.current = nextStore.utterances.length
          pendingHasOlderUtterancesRef.current = hasOlderUtterancesFromRefs()
          return nextStore
        })
        queueHasOlderUtterancesRefresh()
        return true
      })
      .catch(() => {
        // Keep local state when server hydration fails.
        return false
      })
  }, [
    applyRecalledMessageIds,
    buildConversationHydrationHeaders,
    getCurrentTargetLanguages,
    buildLocalUtteranceCache,
    buildMergedUtterances,
    conversationId,
    hasOlderUtterancesFromRefs,
    mergeServerHydrationUtterances,
    queueHasOlderUtterancesRefresh,
    reportConversationHydrationOrderConflicts,
  ])

  const refreshFromServerHydration = useCallback((
    trigger: ConversationHydrationRefreshTrigger,
  ): Promise<void> => {
    const inFlight = serverHydrationInFlightRef.current
    if (inFlight) {
      queuedServerHydrationTriggerRef.current = trigger
      return inFlight
    }

    const hydrationPromise = (async () => {
      let nextTrigger: ConversationHydrationRefreshTrigger | null = trigger
      while (nextTrigger) {
        queuedServerHydrationTriggerRef.current = null
        let loaded = await performServerHydrationRefresh(nextTrigger)
        // Entering a room is the one load the user is staring at: try again
        // right away instead of waiting for the next push or poll.
        for (let attempt = 0; !loaded && nextTrigger === 'mount' && attempt < MOUNT_HYDRATION_RETRY_COUNT; attempt += 1) {
          loaded = await performServerHydrationRefresh(nextTrigger)
        }
        nextTrigger = queuedServerHydrationTriggerRef.current
      }
    })().finally(() => {
      serverHydrationInFlightRef.current = null
    })

    serverHydrationInFlightRef.current = hydrationPromise
    return hydrationPromise
  }, [performServerHydrationRefresh])

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!conversationId) {
      // Nothing to hydrate (demo/legacy callers without a real room) — don't
      // hold a caller waiting on isInitialServerHydrationPending forever.
      setIsInitialServerHydrationPending(false)
      return
    }
    if (!isStorageHydrated) return

    const hydrationKey = `${conversationId}:${sessionKeyOverride || ''}`
    if (serverHydrationKeyRef.current === hydrationKey) return
    serverHydrationKeyRef.current = hydrationKey

    void refreshFromServerHydration('mount').finally(() => {
      setIsInitialServerHydrationPending(false)
    })
  }, [conversationId, isStorageHydrated, refreshFromServerHydration, sessionKeyOverride])

  // Live sync: a solo room never needed this (nothing else can add a
  // message), but a room shared by more than one real account does — without
  // it, another member's messages only show up on next mount/reload. Opens a
  // push channel on mingle-messaging with membership-checked capabilities.
  // Preview and committed payloads render immediately; invalidation, reconnect
  // and bounded recovery polling still reconcile authoritative history.
  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!conversationId) return

    let cancelled = false
    let socket: WebSocket | null = null
    let reconnectTimer: number | null = null
    let lastRealtimeActivityAt = Date.now()
    let lastRecoveryAt = Date.now()
    let writerToken: string | null = null
    let socketSessionKey = ''
    let renewing = false

    const getTokens = async () => {
      const response = await fetch(
        buildClientApiPath(`/conversations/${encodeURIComponent(conversationId)}/realtime-token${viewerUserId ? '?live=1' : ''}` as `/${string}`),
        { cache: 'no-store', headers: buildConversationHydrationHeaders() },
      )
      if (!response.ok || cancelled) return null
      const result = await response.json() as { token?: string; writerToken?: string | null; sessionKey?: string; userId?: string }
      if (cancelled || (viewerUserId && result.userId && result.userId !== viewerUserId)) return null
      return result
    }

    const clearReconnectTimer = () => {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer)
        reconnectTimer = null
      }
    }
    const scheduleReconnect = () => {
      if (cancelled) return
      clearReconnectTimer()
      reconnectTimer = window.setTimeout(() => {
        void openSocket()
      }, 5_000)
    }

    const openSocket = async () => {
      if (cancelled) return
      try {
        const payload = await getTokens()
        if (cancelled) return
        if (!payload) { scheduleReconnect(); return }
        const token = payload.token
        const wsBase = getConversationEventsWsUrl()
        if (!token || !wsBase || cancelled) {
          // A missing token/URL means realtime is intentionally unavailable in
          // this deployment. The 20-second poll below is the fallback; retrying
          // token setup every five seconds would add more load than the poll.
          return
        }

        writerToken = payload.writerToken ?? null
        socketSessionKey = payload.sessionKey ?? ''
        socket = new WebSocket(`${wsBase}?token=${encodeURIComponent(token)}${viewerUserId ? '&live=1' : ''}`)
        socket.onopen = () => {
          lastRealtimeActivityAt = Date.now()
          // Recover messages committed while disconnected; live frames never
          // replace history recovery or durable delivery.
          void refreshFromServerHydration('push')
        }
        socket.onmessage = (event) => {
          if (cancelled) return
          lastRealtimeActivityAt = Date.now()
          try {
            const frame = JSON.parse(event.data)
            if (socketSessionKey && frame.sessionKey !== socketSessionKey) return
            if (frame.type === 'read_receipt') {
              window.dispatchEvent(new CustomEvent(MESSAGE_READ_RECEIPTS_REFRESH_EVENT, { detail: conversationId }))
              return
            }
            if (frame.type === 'presence') {
              // Who has the room open right now (the voice talk panel shows it).
              if (conversationId) publishRoomPresence(conversationId, frame.userIds)
              return
            }
            if (frame.type === 'utterance_preview') {
              if (frame.utterance?.speakerUserId === viewerUserId && typeof frame.orderReceipt === 'string') {
                rememberLiveVoiceOrder({ ownerIdentity: clientMessageOutboxOwnerIdentity, apiNamespace: finalizationApiNamespace,
                  sessionKey: socketSessionKey, clientMessageId: frame.utterance.id }, frame.orderReceipt)
              }
              if (remotePreviews.accept(frame as PreviewEvent)) {
                setRemotePreviewVersion(v => v + 1)
                // A very short turn can finalize before its first echo arrives.
                // Carry the same order into that local row, not just live JSX.
                setUtteranceStore(current => {
                  const existing = current.utterances.find(u => u.id === frame.utterance.id)
                  if (!existing) return current
                  const ordered = remotePreviews.applyOrder(existing)
                  return ordered === existing ? current : {
                    ...current, utterances: appendOrReplaceUtterance(current.utterances, ordered),
                  }
                })
              }
              return
            }
            if (frame.type === 'utterance_committed') {
              const roomLanguages = getCurrentTargetLanguages()
              const incoming = normalizeConversationHydrationUtterances([frame.utterance], roomLanguages)[0]
              if (incoming) {
                livePreviewSender.committed(incoming.id)
                setUtteranceStore(current => mergeServerHydrationUtteranceWithRoomLanguages(
                  current, remotePreviews.mergeCommitted(incoming), roomLanguages,
                ))
                return
              }
            }
          } catch { return }
          window.dispatchEvent(new CustomEvent(MESSAGE_REACTIONS_REFRESH_EVENT, { detail: conversationId }))
          window.dispatchEvent(new CustomEvent(MESSAGE_READ_RECEIPTS_REFRESH_EVENT, { detail: conversationId }))
          void refreshFromServerHydration('push')
        }
        socket.onclose = () => {
          if (cancelled) return
          socket = null
          scheduleReconnect()
        }
      } catch {
        // Realtime push failed to set up — the poll fallback below still runs.
        scheduleReconnect()
      }
    }

    void openSocket()

    const liveTimer = window.setInterval(() => {
      if (cancelled) return
      livePreviewSender.flush(frame => {
        // Dropped, not kept for later: a caption's draft never goes out.
        if (suppressLivePreviewRef.current) return true
        if (!writerToken || socket?.readyState !== WebSocket.OPEN || socket.bufferedAmount > 256_000) return false
        const orderReceipt = getVoiceOrderReceipt({ ownerIdentity: clientMessageOutboxOwnerIdentity,
          apiNamespace: finalizationApiNamespace, sessionKey: socketSessionKey, clientMessageId: String(frame.id) })
        socket.send(JSON.stringify({ ...frame, writerToken, orderReceipt }))
        return true
      })
      // Also expires abandoned drafts if a sender disconnects mid-sentence.
      if (remotePreviews.expire()) setRemotePreviewVersion(v => v + 1)
    }, LIVE_PREVIEW_FLUSH_INTERVAL_MS)
    const renewTimer = window.setInterval(() => {
      if (renewing || socket?.readyState !== WebSocket.OPEN) return
      renewing = true
      void getTokens().then(payload => {
        if (cancelled || socket?.readyState !== WebSocket.OPEN) return
        if (!payload?.token || (socketSessionKey && payload.sessionKey !== socketSessionKey)) {
          writerToken = null
          remotePreviews.clear()
          setRemotePreviewVersion(v => v + 1)
          socket.close()
          return
        }
        writerToken = payload.writerToken ?? null
        socket.send(JSON.stringify({ type: 'renew', token: payload.token }))
      }).catch(() => { writerToken = null }).finally(() => { renewing = false })
    }, 20_000)

    const pollTimer = window.setInterval(() => {
      // Preview heartbeats prove the socket works, not that every DB commit's
      // publish succeeded. Keep bounded reconciliation during continuous speech.
      const now = Date.now()
      const recoveryDue = document.visibilityState === 'visible' && now - lastRecoveryAt >= 60_000
      if (!recoveryDue && !shouldRunRealtimeFallbackRefresh({
        isDocumentVisible: document.visibilityState === 'visible',
        socketReadyState: socket?.readyState,
        lastRealtimeActivityAt,
        now,
      })) return
      lastRecoveryAt = now
      void refreshFromServerHydration('poll')
    }, REALTIME_FALLBACK_POLL_INTERVAL_MS)

    return () => {
      cancelled = true
      clearReconnectTimer()
      window.clearInterval(pollTimer)
      window.clearInterval(liveTimer)
      window.clearInterval(renewTimer)
      if (socket) {
        socket.onclose = null
        socket.close()
      }
    }
  }, [buildConversationHydrationHeaders, conversationId, getCurrentTargetLanguages, refreshFromServerHydration, livePreviewSender, remotePreviews, viewerUserId, clientMessageOutboxOwnerIdentity, finalizationApiNamespace])

  useEffect(() => {
    utterancesRef.current = utterances
  }, [utterances])

  useEffect(() => {
    partialTranscriptRef.current = partialTranscript
  }, [partialTranscript])

  useEffect(() => {
    partialLangRef.current = partialLang
  }, [partialLang])

  const ensureSessionKey = useCallback(() => {
    if (sessionKeyRef.current) return sessionKeyRef.current
    const resolved = getOrCreateSessionKey(storageNamespace, sessionKeyOverride)
    sessionKeyRef.current = resolved
    return resolved
  }, [sessionKeyOverride, storageNamespace])

  const ensureSpeakerAvatarSessionSeed = useCallback(() => {
    if (speakerAvatarSessionSeedRef.current) return speakerAvatarSessionSeedRef.current
    const resolved = createSpeakerAvatarSeed()
    speakerAvatarSessionSeedRef.current = resolved
    return resolved
  }, [])

  const clearSpeakerAvatarSession = useCallback(() => {
    speakerAvatarSessionSeedRef.current = ''
    speakerAvatarAssignmentsRef.current = {}
  }, [])

  const ensureSpeakerAvatarAssignment = useCallback((rawSpeaker: string): {
    speakerAvatarSeed: string
    speakerAvatarIndex: number
  } => {
    const speakerAvatarSeed = ensureSpeakerAvatarSessionSeed()
    const { speakerKey, avatarIndex } = assignSpeakerAvatarIndex(
      rawSpeaker,
      speakerAvatarAssignmentsRef.current,
      speakerAvatarSeed,
    )
    speakerAvatarAssignmentsRef.current[speakerKey] = avatarIndex
    return {
      speakerAvatarSeed,
      speakerAvatarIndex: avatarIndex,
    }
  }, [ensureSpeakerAvatarSessionSeed])

  useEffect(() => {
    ensureSessionKey()
  }, [ensureSessionKey])

  const appendUtterances = useCallback((items: Utterance[]) => {
    if (items.length === 0) return
    setUtteranceStore((prev) => {
      const seen = new Set(prev.utterances.map((utterance) => utterance.id))
      const merged = [...prev.utterances]
      for (const item of items) {
        if (seen.has(item.id)) continue
        seen.add(item.id)
        merged.push(item)
      }
      if (merged.length === prev.utterances.length) return prev
      return {
        ...prev,
        utterances: merged,
      }
    })
  }, [])

  const normalizedUsageLimitSec = (
    typeof usageLimitSec === 'number'
    && Number.isFinite(usageLimitSec)
    && usageLimitSec > 0
  ) ? usageLimitSec : null
  const isLimitReached = normalizedUsageLimitSec !== null && usageSec >= normalizedUsageLimitSec
  const persistedUtteranceCount = useMemo(
    () => Math.max(messageCount, countPersistedUtterances(buildMergedUtterances(utterances))),
    [buildMergedUtterances, messageCount, utterances],
  )

  const stopAudioPipeline = useCallback((options?: { closeContext?: boolean }) => {
    const shouldCloseContext = options?.closeContext === true
    if (usageIntervalRef.current) {
      clearInterval(usageIntervalRef.current)
      usageIntervalRef.current = null
    }
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current)
      animationFrameRef.current = null
    }
    if (processorRef.current) {
      processorRef.current.disconnect()
      processorRef.current = null
    }
    if (sourceRef.current) {
      sourceRef.current.disconnect()
      sourceRef.current = null
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
    const context = audioContextRef.current
    if (context && context.state !== 'closed') {
      if (shouldCloseContext) {
        audioContextRef.current = null
        void context.close().catch(() => {})
      } else if (context.state === 'running') {
        // Keep context for next STT start; closing can disrupt playback route on iOS.
        void context.suspend().catch(() => {})
      }
    }
    analyserRef.current = null
    setVolume(0)
  }, [])

  const cleanup = useCallback(() => {
    stopAudioPipeline({ closeContext: true })
    if (socketRef.current) {
      socketRef.current.close()
      socketRef.current = null
    }
  }, [stopAudioPipeline])

  const resetToIdle = useCallback(() => {
    clearConnectionErrorResetTimer()
    resolvePendingNativeStopAck()
    isStoppingRef.current = false
    hasActiveSessionRef.current = false
    nativeStopRequestedRef.current = false
    nativeSttConversationIdRef.current = null
    nativeSttSessionIdRef.current = null
    nativeSttRequestedSessionIdRef.current = null
    nativeSttSessionAuthoritativeRef.current = false
    stopFinalizeDedupRef.current = { utteranceId: '', expiresAt: 0 }
    turnStartedAtRef.current = null
    clearSpeakerAvatarSession()
    cleanup()
    releaseCurrentNativeSttOwner()
    connectionStatusRef.current = 'idle'
    setConnectionStatus('idle')
  }, [cleanup, clearConnectionErrorResetTimer, clearSpeakerAvatarSession, releaseCurrentNativeSttOwner, resolvePendingNativeStopAck])

  const scheduleConnectionErrorReset = useCallback(() => {
    clearConnectionErrorResetTimer()
    connectionErrorResetTimerRef.current = setTimeout(() => {
      connectionErrorResetTimerRef.current = null
      resetToIdle()
    }, CONNECTION_ERROR_RESET_DELAY_MS)
  }, [clearConnectionErrorResetTimer, resetToIdle])

  // A session that dropped on its own starts again on its own, within the
  // limits in stt-auto-reconnect.ts. The hook's own states are left as they
  // are (error, then idle, then connecting); `isAutoReconnecting` covers the
  // whole time from the drop to the result, so the room does not read the gap
  // as a stop.
  const [isAutoReconnecting, setIsAutoReconnecting] = useState(false)
  const [autoReconnectPausedCount, setAutoReconnectPausedCount] = useState(0)
  const resetToIdleRef = useRef(resetToIdle)
  resetToIdleRef.current = resetToIdle
  const startRecordingRef = useRef<() => Promise<void>>(async () => {})
  const stopRecordingGracefullyRef = useRef<(
    notifyLimitReached?: boolean,
    stopReason?: string,
    options?: { forceNativeStop?: boolean, keepAutoReconnect?: boolean },
  ) => Promise<void>>(async () => {})
  const [sttAutoReconnect] = useState(() => createSttAutoReconnect({
    now: () => Date.now(),
    random: () => Math.random(),
    setTimer: (callback, delayMs) => setTimeout(callback, delayMs),
    clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
    canReconnectNow: () => isVisibleRef.current && typeof document !== 'undefined' && !document.hidden,
    isOnline: () => typeof navigator === 'undefined' || navigator.onLine !== false,
    isStopRequested: () => isStoppingRef.current
      || nativeStopRequestedRef.current
      || nativeStopIntent.isStopped(nativeStopIntentKeyRef.current),
    getConnectionStatus: () => connectionStatusRef.current,
    prepareStart: () => {
      // The error state resets itself after a second; an attempt that begins
      // under that timer would be reset by it.
      if (connectionStatusRef.current === 'error') resetToIdleRef.current()
    },
    start: () => startRecordingRef.current(),
    stopAttempt: (reason) => {
      void stopRecordingGracefullyRef.current(false, reason, { forceNativeStop: true })
    },
    onCycleChange: setIsAutoReconnecting,
    onOutcome: (outcome, info) => {
      logSttDebug(`reconnect.${outcome}`, info)
      console.warn('[MingleSTT] reconnect', outcome, info)
      void logClientEventRef.current?.({
        eventType: 'stt_auto_reconnect',
        metadata: { outcome, ...info },
        keepalive: true,
      })
      if (outcome === 'gave_up') setAutoReconnectPausedCount((count) => count + 1)
    },
  }))
  useEffect(() => () => { sttAutoReconnect.cancel('unmount') }, [sttAutoReconnect])
  useEffect(() => {
    if (connectionStatus === 'ready') sttAutoReconnect.noteReady()
  }, [connectionStatus, sttAutoReconnect])
  useEffect(() => {
    // Only a room on screen reconnects.
    if (!isVisible) sttAutoReconnect.cancel('room_hidden')
  }, [isVisible, sttAutoReconnect])
  useEffect(() => {
    const handleOnline = () => { sttAutoReconnect.noteOnline() }
    window.addEventListener('online', handleOnline)
    return () => { window.removeEventListener('online', handleOnline) }
  }, [sttAutoReconnect])

  const resetVisiblePartialState = useCallback(() => {
    setPartialTranslations({})
    partialTranslationsRef.current = {}
    setPartialTranscript('')
    partialTranscriptRef.current = ''
    setPartialLang(null)
    partialLangRef.current = null
  }, [])

  const getLatestPendingTurn = useCallback((): PendingSpeakerTurn | null => {
    const pendingTurns = Object.values(pendingTurnsBySpeakerRef.current)
      .filter((turn) => turn.text.trim())
      .sort((left, right) => right.updatedAtMs - left.updatedAtMs)
    return pendingTurns[0] || null
  }, [])

  const findPendingTurnByUtteranceId = useCallback((utteranceId: string): PendingSpeakerTurn | null => {
    for (const pendingTurn of Object.values(pendingTurnsBySpeakerRef.current)) {
      if (pendingTurn.utteranceId === utteranceId) return pendingTurn
    }
    return null
  }, [])

  const syncVisiblePendingTurn = useCallback((preferredSpeaker?: string | null) => {
    const preferredTurn = preferredSpeaker
      ? pendingTurnsBySpeakerRef.current[preferredSpeaker] || null
      : null
    const nextTurn = preferredTurn || getLatestPendingTurn()
    const nextSpeaker = nextTurn?.speaker || null
    const shouldPreserveVisibleState = Boolean(
      nextSpeaker
      && activePartialSpeakerRef.current === nextSpeaker,
    )

    if (!shouldPreserveVisibleState) {
      resetVisiblePartialState()
    }

    activePartialSpeakerRef.current = nextSpeaker
    setPartialTranscript(nextTurn?.text || '')
    partialTranscriptRef.current = nextTurn?.text || ''
    setPartialLang(nextTurn?.language || null)
    partialLangRef.current = nextTurn?.language || null
    const nextTranslations = nextTurn?.partialTranslations || {}
    setPartialTranslations(nextTranslations)
    partialTranslationsRef.current = nextTranslations
  }, [getLatestPendingTurn, resetVisiblePartialState])

  const clearPartialBuffers = useCallback(() => {
    pendingTurnsBySpeakerRef.current = {}
    activePartialSpeakerRef.current = null
    clearAllPendingTurnTranslationRuntime()
    resetVisiblePartialState()
    turnStartedAtRef.current = null
    bumpPendingTurnRenderVersion()
  }, [bumpPendingTurnRenderVersion, clearAllPendingTurnTranslationRuntime, resetVisiblePartialState])

  const buildRecentTurnContextPayload = useCallback((excludeUtteranceId?: string): RecentTurnContextPayload[] => {
    const now = Date.now()
    // Age is measured from when a turn ended to when the current bubble
    // started: a long previous bubble that ran straight into this one is the
    // closest context there is, however long this bubble then takes.
    const lastFinished = lastFinishedBubbleRef.current
    const currentStartMs = excludeUtteranceId ? inferUtteranceCreatedAtMs({ id: excludeUtteranceId }) : null
    const referenceMs = currentStartMs !== null && currentStartMs <= now ? currentStartMs : now
    const recentTurns: RecentTurnContextPayload[] = []

    for (const utterance of utterancesRef.current) {
      if (utterance.image || utterance.voiceMessage) continue
      if (excludeUtteranceId && utterance.id === excludeUtteranceId) continue
      // Only the viewer's own bubble can be the first half of their sentence.
      if (isOtherSpeakerUtterance(utterance, effectiveViewerUserId)) continue
      const occurredAtMs = inferUtteranceCreatedAtMs(utterance)
      if (occurredAtMs === null || occurredAtMs > now) continue
      const endedAtMs = utterance.id === lastFinished?.utteranceId ? lastFinished.finishedAtMs : occurredAtMs
      const ageMs = Math.max(0, referenceMs - endedAtMs)
      if (ageMs > RECENT_TURN_CONTEXT_WINDOW_MS) continue

      const sourceText = utterance.originalText.trim()
      if (!sourceText) continue

      const sourceLanguage = (utterance.originalLang || 'unknown').trim() || 'unknown'
      const translations = stripSourceLanguageFromTranslations(utterance.translations || {}, sourceLanguage)
      const translationLanguages = Object.keys(translations)
      const isFinalized = (
        translationLanguages.length > 0
        && translationLanguages.every((language) => utterance.translationFinalized?.[language] === true)
      )

      recentTurns.push({
        sourceLanguage,
        sourceText,
        translations,
        occurredAtMs,
        ageMs,
        isFinalized,
      })
    }

    recentTurns.sort((a, b) => a.occurredAtMs - b.occurredAtMs)
    return recentTurns
  }, [effectiveViewerUserId])

  const buildConversationContextPayload = useCallback((excludeUtteranceId?: string): ConversationContextLinePayload[] => (
    buildConversationContextLines({
      utterances: utterancesRef.current,
      viewerUserId: effectiveViewerUserId,
      excludeUtteranceId,
      nowMs: Date.now(),
    })
  ), [effectiveViewerUserId])

  // The previous bubble's last piece: what followed its last fixed part, or the
  // whole bubble when nothing in it was fixed. Only bubbles that ended recently.
  const buildPreviousBubblePiece = useCallback((excludeUtteranceId: string): Pick<BubbleTailState, 'previousSource' | 'previousSourceLanguage' | 'previousTranslations'> | null => {
    const lastFinished = lastFinishedBubbleRef.current
    const now = Date.now()
    let previous: Utterance | null = null
    for (const utterance of utterancesRef.current) {
      if (utterance.image || utterance.voiceMessage || utterance.id === excludeUtteranceId || !utterance.originalText.trim()) continue
      if (isOtherSpeakerUtterance(utterance, effectiveViewerUserId)) continue
      const endedAtMs = utterance.id === lastFinished?.utteranceId
        ? lastFinished.finishedAtMs
        : inferUtteranceCreatedAtMs(utterance)
      if (endedAtMs === null || now - endedAtMs > PREVIOUS_BUBBLE_PIECE_WINDOW_MS || endedAtMs > now) continue
      previous = utterance
    }
    if (!previous) return null
    const sourceLanguage = (previous.originalLang || '').trim()
    const sourceText = previous.originalText.trim()
    const translations = stripSourceLanguageFromTranslations(previous.translations || {}, sourceLanguage || 'unknown')
    const tail = lastFinished?.utteranceId === previous.id ? lastFinished.tail : null
    let pieceSource = sourceText
    let pieceTranslations: Record<string, string> = translations
    if (tail?.translatedSource && sourceText.startsWith(tail.translatedSource)) {
      const rest = sourceText.slice(tail.translatedSource.length).trim()
      if (rest) {
        pieceSource = rest
        pieceTranslations = {}
        for (const [language, text] of Object.entries(translations)) {
          const fixed = tail.translations[language] || ''
          if (fixed && text.startsWith(fixed) && text.slice(fixed.length).trim()) {
            pieceTranslations[language] = text.slice(fixed.length).trim()
          }
        }
      } else if (tail.contextSource) {
        pieceSource = tail.contextSource
        pieceTranslations = tail.contextTranslations || {}
      }
    }
    return {
      previousSource: pieceSource,
      ...(sourceLanguage ? { previousSourceLanguage: sourceLanguage } : {}),
      previousTranslations: pieceTranslations,
    }
  }, [effectiveViewerUserId])

  // ===== HTTP Translation via versioned API namespace =====
  const translateViaApi = useCallback(async (
    text: string,
    sourceLanguage: string,
    targetLanguages: string[],
    options?: {
      signal?: AbortSignal
      ttsLanguage?: string
      enableTts?: boolean
      isFinal?: boolean
      clientMessageId?: string
      currentTurnPreviousState?: CurrentTurnPreviousStatePayload | null
      excludeUtteranceId?: string
      /** The bubble being translated, left out of the conversation context. */
      currentUtteranceId?: string
      sttDurationMs?: number
      totalDurationMs?: number
      bubbleTail?: BubbleTailState
      /** Interim only: streams the answer and gets the translations so far (display only). */
      onPartialTranslations?: (translations: Record<string, string>) => void
    },
  ): Promise<TranslateApiResult> => {
    const apiPath = buildClientApiPath('/translate/finalize')
    const shouldRedetectSourceLanguage = (
      options?.isFinal === true
      && shouldRedetectFinalizeSourceLanguage(apiPath, sourceLanguage)
    )
    const langs = shouldRedetectSourceLanguage
      ? targetLanguages
      : targetLanguages.filter(l => l !== sourceLanguage)
    if (!text.trim() || langs.length === 0) return { translations: {} }
    const recentTurns = buildRecentTurnContextPayload(options?.excludeUtteranceId)
    try {
      const body: Record<string, unknown> = { text, targetLanguages: langs }
      if (sourceLanguage.trim()) {
        body.sourceLanguage = sourceLanguage
      }
      if (recentTurns.length > 0) {
        body.recentTurns = recentTurns
        body.immediatePreviousTurn = recentTurns[recentTurns.length - 1]
      }
      const conversationContext = buildConversationContextPayload(options?.currentUtteranceId || options?.excludeUtteranceId)
      if (conversationContext.length > 0) body.conversationContext = conversationContext
      body.isFinal = options?.isFinal === true
      body.sessionKey = ensureSessionKey()
      body.clientContext = buildClientContextPayload(usageSec)
      if (options?.clientMessageId) {
        body.clientMessageId = options.clientMessageId
      }
      if (typeof options?.sttDurationMs === 'number' && Number.isFinite(options.sttDurationMs) && options.sttDurationMs >= 0) {
        body.sttDurationMs = Math.floor(options.sttDurationMs)
      }
      if (typeof options?.totalDurationMs === 'number' && Number.isFinite(options.totalDurationMs) && options.totalDurationMs >= 0) {
        body.totalDurationMs = Math.floor(options.totalDurationMs)
      }
      if (options?.currentTurnPreviousState) {
        body.currentTurnPreviousState = options.currentTurnPreviousState
      }
      if (options?.bubbleTail) {
        body.bubbleTail = options.bubbleTail
      }
      body.clientBundleRev = LIVE_TRANSLATE_CLIENT_BUNDLE_REV
      if (translationModel) {
        body.translationModel = translationModel
      }
      const onPartialTranslations = options?.isFinal === true ? undefined : options?.onPartialTranslations
      if (onPartialTranslations) body.stream = true
      const normalizedTtsLang = (options?.ttsLanguage || '').trim()
      if (normalizedTtsLang && options?.isFinal !== true) {
        body.tts = {
          language: normalizedTtsLang,
          enabled: options?.enableTts === true,
          ...(ttsModel ? { ttsModel } : {}),
        }
      }
      const res = await fetch(buildClientApiPath('/translate/finalize'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-mingle-user-id': getOrCreateTrackingUserId(),
          ...(onPartialTranslations ? { Accept: `${TRANSLATE_STREAM_CONTENT_TYPE}, application/json` } : {}),
        },
        body: JSON.stringify(body),
        signal: options?.signal,
      })
      let status = res.status
      let data: Record<string, unknown>
      if (onPartialTranslations && res.ok && isTranslateStreamResponse(res)) {
        const final = await readTranslateStream(res, (partial) => {
          if (options?.signal?.aborted) return
          onPartialTranslations(canonicalizeTranslationKeys(partial, { candidates: targetLanguages, sourceLanguage }))
        })
        if (!final) return { translations: {} }
        status = final.status
        data = final.body
      } else {
        data = res.ok ? await res.json() as Record<string, unknown> : {}
      }
      if (status < 200 || status >= 300) {
        // 402: the sender has no coins, so the message goes out untranslated.
        if (status === 402) notifyCoinsExhausted()
        return { translations: {} }
      }
      // A message went out: a new device is asked for notifications now (@/lib/push-prompt).
      if (options?.isFinal === true) requestPushPromptAfterSend()
      if (typeof data.coinBalance === 'number') applyCoinBalance(data.coinBalance)
      if (data.coinExhausted === true) notifyCoinsExhausted()
      if (typeof data.unavailableModel === 'string') notifyTranslationModelUnavailable(data.unavailableModel)
      const ttsAudioBase64 = typeof data.ttsAudioBase64 === 'string' ? data.ttsAudioBase64 : undefined
      const responseSourceLanguage = typeof data.sourceLanguage === 'string'
        ? normalizeIncomingSourceLanguage(data.sourceLanguage, text, { candidates: [sourceLanguage, ...targetLanguages] })
        : undefined
      const rawTranslations = data.translations && typeof data.translations === 'object' && !Array.isArray(data.translations)
        ? Object.fromEntries(Object.entries(data.translations as Record<string, unknown>)
          .filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
        : {}
      const rawTailFill = data.tailFill && typeof data.tailFill === 'object' && !Array.isArray(data.tailFill)
        ? data.tailFill as Record<string, unknown>
        : null
      const tailFill: BubbleTailState | undefined = rawTailFill
        && typeof rawTailFill.translatedSource === 'string'
        && rawTailFill.translations && typeof rawTailFill.translations === 'object'
        ? {
          translatedSource: rawTailFill.translatedSource,
          translations: canonicalizeTranslationKeys(
            Object.fromEntries(Object.entries(rawTailFill.translations as Record<string, unknown>)
              .filter((entry): entry is [string, string] => typeof entry[1] === 'string')),
            { candidates: targetLanguages, sourceLanguage },
          ),
          ...(typeof rawTailFill.contextSource === 'string' && rawTailFill.contextTranslations
            && typeof rawTailFill.contextTranslations === 'object'
            ? {
              contextSource: rawTailFill.contextSource,
              contextTranslations: canonicalizeTranslationKeys(
                Object.fromEntries(Object.entries(rawTailFill.contextTranslations as Record<string, unknown>)
                  .filter((entry): entry is [string, string] => typeof entry[1] === 'string')),
                { candidates: targetLanguages, sourceLanguage },
              ),
            }
            : {}),
        }
        : undefined
      return {
        translations: canonicalizeTranslationKeys(rawTranslations, {
          candidates: targetLanguages,
          sourceLanguage: responseSourceLanguage || sourceLanguage,
        }),
        ...(tailFill ? { tailFill } : {}),
        sourceLanguage: responseSourceLanguage,
        ...(typeof data.sourceDisplayText === 'string' && data.sourceDisplayText.trim() && data.sourceDisplayText !== text
          ? { sourceDisplayText: data.sourceDisplayText }
          : {}),
        sourceLanguagesMixed: data.sourceLanguagesMixed === true,
        sourceTextHasForeignScript: data.sourceTextHasForeignScript === true,
        ttsLanguage: typeof data.ttsLanguage === 'string' ? data.ttsLanguage : undefined,
        ttsAudioBase64,
        ttsAudioMime: typeof data.ttsAudioMime === 'string' ? data.ttsAudioMime : undefined,
        provider: typeof data.provider === 'string' ? data.provider : undefined,
        infrastructureProvider: typeof data.infrastructureProvider === 'string' ? data.infrastructureProvider : undefined,
        model: typeof data.model === 'string' ? data.model : undefined,
        translationPromptTokens: typeof data.translationPromptTokens === 'number' ? data.translationPromptTokens : undefined,
        translationCompletionTokens: typeof data.translationCompletionTokens === 'number' ? data.translationCompletionTokens : undefined,
        translationTotalTokens: typeof data.translationTotalTokens === 'number' ? data.translationTotalTokens : undefined,
      }
    } catch {
      return { translations: {} }
    }
  }, [buildConversationContextPayload, buildRecentTurnContextPayload, ensureSessionKey, translationModel, ttsModel, usageSec])

  const logClientEvent = useCallback(async (payload: ClientEventLogPayload) => {
    try {
      const resolvedSessionKey = ensureSessionKey()
      const body: Record<string, unknown> = {
        eventType: payload.eventType,
        sessionKey: resolvedSessionKey,
        clientContext: buildClientContextPayload(usageSec),
      }

      if (payload.clientMessageId) body.clientMessageId = payload.clientMessageId
      if (payload.sourceLanguage) body.sourceLanguage = payload.sourceLanguage
      if (payload.sourceText) body.sourceText = payload.sourceText
      if (payload.translations && Object.keys(payload.translations).length > 0) {
        body.translations = payload.translations
      }
      if (typeof payload.sttDurationMs === 'number' && Number.isFinite(payload.sttDurationMs) && payload.sttDurationMs >= 0) {
        body.sttDurationMs = Math.floor(payload.sttDurationMs)
      }
      if (typeof payload.totalDurationMs === 'number' && Number.isFinite(payload.totalDurationMs) && payload.totalDurationMs >= 0) {
        body.totalDurationMs = Math.floor(payload.totalDurationMs)
      }
      if (payload.provider) body.provider = payload.provider
      if (payload.infrastructureProvider) body.infrastructureProvider = payload.infrastructureProvider
      if (payload.model) body.model = payload.model
      if (typeof payload.translationPromptTokens === 'number' && Number.isFinite(payload.translationPromptTokens) && payload.translationPromptTokens >= 0) {
        body.translationPromptTokens = Math.floor(payload.translationPromptTokens)
      }
      if (typeof payload.translationCompletionTokens === 'number' && Number.isFinite(payload.translationCompletionTokens) && payload.translationCompletionTokens >= 0) {
        body.translationCompletionTokens = Math.floor(payload.translationCompletionTokens)
      }
      if (typeof payload.translationTotalTokens === 'number' && Number.isFinite(payload.translationTotalTokens) && payload.translationTotalTokens >= 0) {
        body.translationTotalTokens = Math.floor(payload.translationTotalTokens)
      }
      if (payload.metadata) body.metadata = payload.metadata

      const endpoint = buildClientApiPath('/log/client-event')
      if (
        payload.eventType === 'stt_turn_finalized'
        && payload.clientMessageId
        && payload.sourceText?.trim()
      ) {
        enqueueClientMessageOutboxRecord({
          id: buildClientMessageOutboxId({
            ownerIdentity: clientMessageOutboxOwnerIdentity,
            sessionKey: resolvedSessionKey,
            clientMessageId: payload.clientMessageId,
          }),
          ownerIdentity: clientMessageOutboxOwnerIdentity,
          endpoint,
          body: JSON.stringify(body),
          trackingUserId: outboxTrackingUserId,
        })
        await flushClientMessageOutbox({
          ownerIdentity: clientMessageOutboxOwnerIdentity,
        })
        return
      }

      const requestInit: RequestInit = {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-mingle-user-id': getOrCreateTrackingUserId(),
        },
        body: JSON.stringify(body),
        keepalive: payload.keepalive === true,
      }

      const maxAttempts = resolveLogClientEventMaxAttempts(payload.clientMessageId)
      let lastError: unknown = null
      for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        try {
          const res = await fetch(endpoint, requestInit)
          if (res.ok) return
          lastError = new Error(`log/client-event responded with ${res.status}`)
        } catch (error) {
          lastError = error
        }
        if (attempt < maxAttempts - 1) {
          await sleep(LOG_CLIENT_EVENT_RETRY_DELAY_MS)
        }
      }
      if (process.env.NODE_ENV !== 'production') {
        console.warn('[log-client-event] giving up after retries', { eventType: payload.eventType, lastError })
      }
    } catch {
      // Logging must not affect UX.
    }
  }, [clientMessageOutboxOwnerIdentity, ensureSessionKey, outboxTrackingUserId, usageSec])
  logClientEventRef.current = logClientEvent

  useEffect(() => {
    if (!viewerUserId || typeof window === 'undefined') return

    let cancelled = false
    void adoptDurableFinalizations(
      trackingClientMessageOutboxOwnerIdentity, clientMessageOutboxOwnerIdentity, finalizationApiNamespace,
    ).then(() => {
      if (!cancelled) return flushDurableFinalizations(clientMessageOutboxOwnerIdentity, finalizationApiNamespace, true)
    })
    void adoptClientMessageOutboxRecords({
      fromOwnerIdentity: trackingClientMessageOutboxOwnerIdentity,
      toOwnerIdentity: clientMessageOutboxOwnerIdentity,
    }).then(() => {
      if (cancelled) return
      return flushClientMessageOutbox({
        ownerIdentity: clientMessageOutboxOwnerIdentity,
        force: true,
      })
    })

    return () => {
      cancelled = true
    }
  }, [clientMessageOutboxOwnerIdentity, finalizationApiNamespace, trackingClientMessageOutboxOwnerIdentity, viewerUserId])

  useEffect(() => {
    if (typeof window === 'undefined') return

    const flushOutbox = (force = false) => {
      void flushDurableFinalizations(clientMessageOutboxOwnerIdentity, finalizationApiNamespace, force)
      void flushClientMessageOutbox({
        ownerIdentity: clientMessageOutboxOwnerIdentity,
        force,
      })
    }
    const releaseOwner = retainDurableFinalizationOwner(clientMessageOutboxOwnerIdentity, finalizationApiNamespace)
    const handleOnline = () => flushOutbox(true)
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') flushOutbox(true)
    }

    flushOutbox(true)
    window.addEventListener('online', handleOnline)
    document.addEventListener('visibilitychange', handleVisibilityChange)
    const retryTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') flushOutbox()
    }, 15_000)

    return () => {
      window.removeEventListener('online', handleOnline)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.clearInterval(retryTimer)
      releaseOwner()
    }
  }, [clientMessageOutboxOwnerIdentity, finalizationApiNamespace])

  const synthesizeTtsViaApi = useCallback(async (text: string, language: string): Promise<Blob | null> => {
    const normalizedText = text.trim()
    const normalizedLang = language.trim()
    if (!normalizedText || !normalizedLang) return null
    try {
      const res = await fetch(buildClientApiPath('/tts/inworld'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-mingle-user-id': getOrCreateTrackingUserId(),
        },
        body: JSON.stringify({
          text: normalizedText,
          language: normalizedLang,
          sessionKey: ensureSessionKey(),
          clientContext: buildClientContextPayload(usageSec),
          ...(ttsModel ? { ttsModel } : {}),
        }),
      })
      if (res.status === 402) notifyCoinsExhausted({ userInitiated: true })
      if (!res.ok) return null
      applyCoinBalanceFromHeaders(res.headers)
      const arrayBuffer = await res.arrayBuffer()
      if (!arrayBuffer || arrayBuffer.byteLength === 0) return null
      const mime = res.headers.get('content-type') || 'audio/mpeg'
      return new Blob([arrayBuffer], { type: mime })
    } catch {
      return null
    }
  }, [ensureSessionKey, ttsModel, usageSec])

  const requestTtsForRenderedTranslation = useCallback((
    utteranceId: string,
    options?: {
      renderedLanguage?: string
      renderedText?: string
    },
  ) => {
    if (!enableTtsRef.current) return
    const ttsTargetLang = (options?.renderedLanguage || '').trim()
    if (!ttsTargetLang) {
      onTtsCanceledRef.current?.(utteranceId)
      return
    }
    const ttsText = (options?.renderedText || '').trim()
    if (!ttsText) {
      onTtsCanceledRef.current?.(utteranceId)
      return
    }

    const signature = `${ttsTargetLang}::${ttsText}`
    if (finalizedTtsSignatureRef.current.get(utteranceId) === signature) return

    const queueAudioIfValid = (audioBlob: Blob | null): boolean => {
      if (!audioBlob || audioBlob.size === 0) return false
      if (finalizedTtsSignatureRef.current.get(utteranceId) === signature) {
        // 이미 같은 시그니처로 큐잉됨 — 중복 차단
        return true
      }
      finalizedTtsSignatureRef.current.set(utteranceId, signature)
      onTtsAudioRef.current?.(utteranceId, audioBlob, ttsTargetLang, ttsText)
      return true
    }

    void synthesizeTtsViaApi(ttsText, ttsTargetLang).then((fallbackBlob) => {
      if (queueAudioIfValid(fallbackBlob)) return
      onTtsCanceledRef.current?.(utteranceId)
    })
  }, [synthesizeTtsViaApi])

  useEffect(() => {
    if (pendingFinalizedTtsUtteranceIdsRef.current.size === 0) return

    const consumedUtteranceIds: string[] = []
    for (const utteranceId of pendingFinalizedTtsUtteranceIdsRef.current.values()) {
      const utterance = utterances.find((item) => item.id === utteranceId)
      if (!utterance) continue

      const renderedTtsCandidate = resolveRenderedTtsCandidateFromUtterance(utterance)
      if (!renderedTtsCandidate) {
        onTtsCanceledRef.current?.(utteranceId)
        consumedUtteranceIds.push(utteranceId)
        continue
      }

      requestTtsForRenderedTranslation(utteranceId, {
        renderedLanguage: renderedTtsCandidate.language,
        renderedText: renderedTtsCandidate.text,
      })
      consumedUtteranceIds.push(utteranceId)
    }

    for (const utteranceId of consumedUtteranceIds) {
      pendingFinalizedTtsUtteranceIdsRef.current.delete(utteranceId)
    }
  }, [requestTtsForRenderedTranslation, utterances])

  useEffect(() => {
    const apply = (record: ReturnType<typeof readDurableFinalizations>[number]) => {
      if (record.ownerIdentity !== clientMessageOutboxOwnerIdentity || record.apiNamespace !== finalizationApiNamespace
        || record.storageNamespace !== (storageNamespace || '')) return
      // Preserve foreground playback timing: translation rendering must not
      // wait for the following server write. Recovered/background jobs have no
      // foreground controller and must never autoplay old messages.
      const foreground = finalizedTurnTranslationControllersRef.current[record.utterance.id]
      if (record.result && foreground && !foreground.signal.aborted && enableTtsRef.current) {
        pendingFinalizedTtsUtteranceIdsRef.current.add(record.utterance.id)
      }
      const seq = ++translateSeqRef.current
      // The full room selection at finalize time (it still contains the local
      // source guess), so a redetected sibling Chinese variant keeps both.
      const selectedLanguages = resolveDurableFinalizationSelectedLanguages(record, getCurrentTargetLanguages())
      setUtteranceStore(prev => {
        let next = { ...prev, utterances: appendOrReplaceUtterance(prev.utterances, record.utterance) }
        if (record.result) next = applyTranslationToUtteranceStoreState({
          store: next, utteranceId: record.utterance.id,
          translations: record.result.translations, priority: { kind: 'final', seq }, markFinalized: true,
          detectedSourceLanguage: record.result.sourceLanguage,
          sourceLanguagesMixed: record.result.sourceLanguagesMixed,
          sourceTextHasForeignScript: record.result.sourceTextHasForeignScript,
          selectedLanguages,
          sourceText: record.utterance.originalText,
          preferSourceScript: isTypedDurableFinalization(record),
          sourceDisplayText: record.result.sourceDisplayText,
          requestSourceText: typeof record.translationBody?.text === 'string' ? record.translationBody.text : undefined,
        })
        return next
      })
    }
    for (const record of readDurableFinalizations(clientMessageOutboxOwnerIdentity, finalizationApiNamespace)) apply(record)
    return subscribeDurableFinalizations(({ record }) => apply(record))
  }, [clientMessageOutboxOwnerIdentity, finalizationApiNamespace, getCurrentTargetLanguages, storageNamespace])

  const finalizePendingLocally = useCallback((
    rawText: string,
    rawLang: string,
    options?: {
      speaker?: string
      speakerAvatarSeed?: string
      speakerAvatarIndex?: number
      partialTranslations?: Record<string, string>
      partialTranslationPriorities?: Map<string, TranslationPriority>
      utteranceId?: string
      utteranceSerial?: number
      createdAtMs?: number
      previousStateSourceLanguage?: string
      previousStateSourceText?: string
      fallbackCurrentTurnPreviousState?: CurrentTurnPreviousStatePayload | null
      replyTo?: MessageReplyReference | null
    },
  ): LocalFinalizeResult | null => {
    const text = normalizeSttTurnText(rawText)
    if (!text) return null

    const now = Date.now()
    const reservedUtteranceSerial = options?.utteranceSerial ?? (utteranceIdRef.current + 1)
    if (options?.utteranceSerial === undefined) {
      utteranceIdRef.current = reservedUtteranceSerial
    }
    const targetLanguages = getCurrentTargetLanguages()
    const seedTranslationState = buildSeedTranslationState(
      targetLanguages,
      rawLang,
      options?.partialTranslations ?? partialTranslationsRef.current,
      options?.partialTranslationPriorities ?? new Map(),
      text,
    )
    const localPayload = buildFinalizedUtterancePayload({
      speaker: options?.speaker,
      speakerAvatarSeed: options?.speakerAvatarSeed,
      speakerAvatarIndex: options?.speakerAvatarIndex,
      speakerUserId: effectiveViewerUserId,
      speakerImage: effectiveViewerImage,
      rawText,
      rawLanguage: rawLang,
      languages: targetLanguages,
      partialTranslations: seedTranslationState.translations,
      currentTurnPreviousTranslations: seedTranslationState.translations,
      utteranceSerial: reservedUtteranceSerial,
      utteranceId: options?.utteranceId,
      nowMs: now,
      createdAtMs: options?.createdAtMs,
      previousStateSourceLanguage: options?.previousStateSourceLanguage,
      previousStateSourceText: options?.previousStateSourceText,
    })
    if (!localPayload) return null
    if (options?.replyTo) localPayload.utterance = { ...localPayload.utterance, replyTo: options.replyTo }
    localPayload.utterance = withBubbleTailFixedTranslations(
      localPayload.utterance,
      bubbleTailByUtteranceIdRef.current[localPayload.utteranceId],
    )
    localPayload.utterance = remotePreviews.applyOrder(localPayload.utterance)
    if (isDuplicateTimedSignature({
      previousSig: stopFinalizeDedupRef.current.utteranceId,
      previousExpiresAt: stopFinalizeDedupRef.current.expiresAt,
      nextSig: localPayload.utteranceId,
      nowMs: now,
    })) {
      return null
    }
    stopFinalizeDedupRef.current = {
      utteranceId: localPayload.utteranceId,
      expiresAt: now + 5_000,
    }
    const fallbackCurrentTurnPreviousState = options?.fallbackCurrentTurnPreviousState ?? null
    const currentTurnPreviousState = (
      localPayload.currentTurnPreviousState
      && Object.keys(localPayload.currentTurnPreviousState.translations).length > 0
    ) ? localPayload.currentTurnPreviousState : (fallbackCurrentTurnPreviousState || localPayload.currentTurnPreviousState)

    bumpMessageCountForNewUtterance(localPayload.utterance)
    setUtteranceStore((prev) => appendFinalizedUtteranceToStoreState(
      prev,
      localPayload.utterance,
      seedTranslationState,
    ))
    recentFinalizedUtterancesRef.current = rememberRecentFinalizedUtterance({
      recentFinalizedUtterances: recentFinalizedUtterancesRef.current,
      utterance: {
        id: localPayload.utteranceId,
        text: localPayload.text,
        language: localPayload.language,
        speaker: localPayload.utterance.speaker,
        expiresAt: now + 5_000,
        source: 'local',
      },
      nowMs: now,
    })
    return {
      utterance: localPayload.utterance,
      utteranceId: localPayload.utteranceId,
      text: localPayload.text,
      lang: localPayload.language,
      currentTurnPreviousState,
      speaker: localPayload.utterance.speaker || 'unknown',
      speakerAvatarSeed: localPayload.utterance.speakerAvatarSeed,
      speakerAvatarIndex: localPayload.utterance.speakerAvatarIndex,
    }
  }, [bumpMessageCountForNewUtterance, getCurrentTargetLanguages, effectiveViewerUserId, effectiveViewerImage, remotePreviews])

  const buildLocalFinalizeOptionsForSpeaker = useCallback((speaker: string, fallbackLanguage: string) => {
    const pendingTurn = pendingTurnsBySpeakerRef.current[speaker] || null
    const speakerLanguage = pendingTurn?.language || fallbackLanguage || 'unknown'
    const fallbackCurrentTurnPreviousState = pendingTurn?.currentTurnPreviousState || null

    return {
      pendingTurn,
      options: {
        speaker,
        speakerAvatarSeed: pendingTurn?.speakerAvatarSeed,
        speakerAvatarIndex: pendingTurn?.speakerAvatarIndex,
        partialTranslations: pendingTurn?.partialTranslations || {},
        partialTranslationPriorities: new Map(pendingTurn?.partialTranslationPriorities || []),
        utteranceId: pendingTurn?.utteranceId,
        utteranceSerial: pendingTurn?.utteranceSerial,
        createdAtMs: pendingTurn?.createdAtMs,
        previousStateSourceLanguage: pendingTurn?.language || speakerLanguage,
        previousStateSourceText: pendingTurn?.text || '',
        fallbackCurrentTurnPreviousState,
      },
    }
  }, [])

  const getPendingTurnsForLocalFinalize = useCallback((): PendingSpeakerTurn[] => (
    Object.values(pendingTurnsBySpeakerRef.current)
      .filter((turn) => turn.text.trim())
      .sort((left, right) => left.updatedAtMs - right.updatedAtMs)
  ), [])

  const getActivePendingTurn = useCallback((): PendingSpeakerTurn | null => {
    const activeSpeaker = activePartialSpeakerRef.current
    if (activeSpeaker) {
      return pendingTurnsBySpeakerRef.current[activeSpeaker] || null
    }
    return getLatestPendingTurn()
  }, [getLatestPendingTurn])

  const finalizeTurnWithTranslation = useCallback((
    localFinalizeResult: LocalFinalizeResult,
    options?: {
      sttDurationMs?: number
      reason?: string
      speaker?: string
      speakerAvatarSeed?: string
      speakerAvatarIndex?: number
      /** Recognizer labels of this turn, when the STT server sent its own final. */
      sttLanguages?: string[]
    },
  ) => {
    const { utteranceId, text, lang, currentTurnPreviousState, utterance } = localFinalizeResult
    livePreviewSender.update(utterance, true)
    const targetLanguages = [...getCurrentTargetLanguages()]
    const isSingleLanguageMode = targetLanguages.length === 1
    const skipTranslation = targetLanguages.length === 0 || (
      isSingleLanguageMode
      && normalizeTranslationLanguageKey(lang) === normalizeTranslationLanguageKey(targetLanguages[0])
    )
    const sessionKey = ensureSessionKey()
    const clientContext = buildClientContextPayload(usageSec)
    const recentTurns = buildRecentTurnContextPayload(utteranceId)
    const conversationContext = buildConversationContextPayload(utteranceId)
    // The final request translates only what is left after the fixed part.
    // A bubble finalized twice (stop, then the server's own final) keeps its fixed part.
    const bubbleTail = bubbleTailByUtteranceIdRef.current[utteranceId]
      || (lastFinishedBubbleRef.current?.utteranceId === utteranceId ? lastFinishedBubbleRef.current.tail : null)
      || undefined
    delete bubbleTailByUtteranceIdRef.current[utteranceId]
    lastFinishedBubbleRef.current = { utteranceId, tail: bubbleTail || null, finishedAtMs: Date.now() }
    const translationBody: Record<string, unknown> | null = skipTranslation ? null : {
      text, sourceLanguage: lang, targetLanguages, isFinal: true,
      sessionKey, clientContext, clientMessageId: utteranceId,
      sttDurationMs: options?.sttDurationMs,
      // Typed messages are billed per message; spoken turns are covered by the voice minute.
      ...(options?.reason === 'manual_text_input' ? { typedMessage: true } : {}),
      currentTurnPreviousState,
      ...(options?.sttLanguages?.length ? { sttLanguages: options.sttLanguages } : {}),
      ...(bubbleTail?.translatedSource ? { bubbleTail } : {}),
      clientBundleRev: LIVE_TRANSLATE_CLIENT_BUNDLE_REV,
      ...(translationModel ? { translationModel } : {}),
      ...(recentTurns.length ? { recentTurns, immediatePreviousTurn: recentTurns[recentTurns.length - 1] } : {}),
      ...(conversationContext.length ? { conversationContext } : {}),
    }
    // Synchronous write-ahead journal: never clear the composer with the only
    // copy of this message stranded behind a translation request.
    const record = enqueueDurableFinalization({
      ownerIdentity: clientMessageOutboxOwnerIdentity,
      apiNamespace: finalizationApiNamespace,
      trackingUserId: outboxTrackingUserId,
      conversationId: conversationId || '',
      storageNamespace: storageNamespace || '',
      utterance: {
        ...utterance,
        speaker: options?.speaker ?? utterance.speaker,
        speakerAvatarSeed: options?.speakerAvatarSeed ?? utterance.speakerAvatarSeed,
        speakerAvatarIndex: options?.speakerAvatarIndex ?? utterance.speakerAvatarIndex,
      },
      translationBody,
      eventBody: {
        eventType: 'stt_turn_finalized', sessionKey, clientContext,
        clientMessageId: utteranceId, sourceLanguage: lang, sourceText: text,
        targetLanguages: [...(utterance.targetLanguages || [])],
        sttDurationMs: options?.sttDurationMs, totalDurationMs: options?.sttDurationMs ?? 0,
        metadata: {
          reason: options?.reason || 'unknown', singleLanguageMode: isSingleLanguageMode,
          skipTranslation, hasInlineTts: false,
          speaker: options?.speaker ?? localFinalizeResult.speaker ?? null,
          speakerAvatarSeed: options?.speakerAvatarSeed ?? localFinalizeResult.speakerAvatarSeed ?? null,
          speakerAvatarIndex: options?.speakerAvatarIndex ?? localFinalizeResult.speakerAvatarIndex ?? null,
          ...(utterance.replyTo ? { replyTo: utterance.replyTo } : {}),
        },
      },
    })
    const ttsTargetLang = skipTranslation ? '' : targetLanguages.filter(l => l !== lang)[0] || ''
    if (enableTtsRef.current && ttsTargetLang) onTtsRequestedRef.current?.(utteranceId, ttsTargetLang)
    clearFinalizedTurnTranslationController(utteranceId)
    const controller = new AbortController()
    const clearSequence = conversationClearSequenceRef.current
    finalizedTurnTranslationControllersRef.current[utteranceId] = controller
    // A view's controller only gates playback. Durable delivery can resume on
    // another screen or after restart without replaying historical speech.
    void deliverDurableFinalization(record).then(result => {
      if (controller.signal.aborted || clearSequence !== conversationClearSequenceRef.current) {
        if (ttsTargetLang) onTtsCanceledRef.current?.(utteranceId)
        return
      }
      if ((!result || !Object.keys(result.translations).length) && ttsTargetLang) onTtsCanceledRef.current?.(utteranceId)
    }).finally(() => {
      if (finalizedTurnTranslationControllersRef.current[utteranceId] === controller) {
        delete finalizedTurnTranslationControllersRef.current[utteranceId]
      }
    })
  }, [buildConversationContextPayload, buildRecentTurnContextPayload, clearFinalizedTurnTranslationController, clientMessageOutboxOwnerIdentity,
    conversationId, ensureSessionKey, finalizationApiNamespace, getCurrentTargetLanguages, outboxTrackingUserId,
    storageNamespace, translationModel, usageSec, livePreviewSender])

  const submitExternalUtterance = useCallback((input: SubmitExternalUtteranceInput): string | null => {
    const text = normalizeSttTurnText(input.text)
    if (!text) return null

    const speaker = (input.speaker || '').trim() || 'manual'
    // Typed text: its script is real evidence for the Chinese variant.
    const sourceLanguage = normalizeIncomingSourceLanguage(input.sourceLanguage || '', text, {
      candidates: getCurrentTargetLanguages(),
      preferScript: true,
    }) || 'unknown'
    const speakerAvatar = ensureSpeakerAvatarAssignment(speaker)
    const localFinalizeResult = finalizePendingLocally(text, sourceLanguage, {
      speaker,
      speakerAvatarSeed: speakerAvatar.speakerAvatarSeed,
      speakerAvatarIndex: speakerAvatar.speakerAvatarIndex,
      partialTranslations: {},
      partialTranslationPriorities: new Map(),
      previousStateSourceLanguage: sourceLanguage,
      previousStateSourceText: text,
      fallbackCurrentTurnPreviousState: null,
      replyTo: input.replyTo ?? null,
    })

    if (!localFinalizeResult) return null

    finalizeTurnWithTranslation(localFinalizeResult, {
      reason: 'manual_text_input',
    })

    return localFinalizeResult.utteranceId
  }, [ensureSpeakerAvatarAssignment, finalizePendingLocally, finalizeTurnWithTranslation, getCurrentTargetLanguages])

  const clearConversationHistory = useCallback((options?: { preservePendingDelivery?: boolean }) => {
    livePreviewSender.clear()
    remotePreviews.clear()
    const wasActiveSession = hasActiveSessionRef.current
    if (!options?.preservePendingDelivery) {
      discardDurableFinalizations(clientMessageOutboxOwnerIdentity, finalizationApiNamespace, conversationId || '')
    }

    conversationClearSequenceRef.current += 1
    clearConnectionErrorResetTimer()
    clearAllFinalizedTurnTranslationControllers()
    clearUtterancePersistTimer()
    isStoppingRef.current = true
    stopFinalizeDedupRef.current = { utteranceId: '', expiresAt: 0 }

    if (useNativeSttRef.current) {
      nativeStopRequestedRef.current = true
      void sendNativeSttCommand({
        type: 'native_stt_stop',
        payload: {
          force: true,
          pendingText: '',
          pendingLanguage: '',
        },
      })
    }

    clearPartialBuffers()
    resetToIdle()
    storedUtterancesRef.current = []
    storageLoadedCountRef.current = 0
    utterancesRef.current = []
    recentFinalizedUtterancesRef.current = []
    finalizedTtsSignatureRef.current.clear()
    pendingFinalizedTtsUtteranceIdsRef.current.clear()
    utteranceIdRef.current = 0
    persistLocalUtterancesSnapshot([])
    setMessageCount(0)
    setHasOlderUtterances(false)
    setUtteranceStore(createUtteranceStoreState([]))

    if (wasActiveSession) {
      void logClientEvent({
        eventType: 'stt_session_stopped',
        metadata: {
          reason: 'conversation_history_cleared',
        },
        keepalive: true,
      })
    }
  }, [
    clientMessageOutboxOwnerIdentity,
    finalizationApiNamespace,
    conversationId,
    clearAllFinalizedTurnTranslationControllers,
    clearConnectionErrorResetTimer,
    clearUtterancePersistTimer,
    clearPartialBuffers,
    logClientEvent,
    persistLocalUtterancesSnapshot,
    resetToIdle,
    sendNativeSttCommand,
    livePreviewSender,
    remotePreviews,
  ])

  const replaceConversationHistoryForQa = useCallback((items: Utterance[], options?: { loadAll?: boolean }) => {
    clearUtterancePersistTimer()

    const seen = new Set<string>()
    const normalized = items
      .filter((item) => {
        if (!item || typeof item.id !== 'string' || !item.id.trim()) return false
        if (seen.has(item.id)) return false
        seen.add(item.id)
        return true
      })
      .map((utterance) => normalizeStoredUtterance(utterance))

    const cached = options?.loadAll ? normalized : buildLocalUtteranceCache(normalized)
    storedUtterancesRef.current = cached
    const initial = options?.loadAll ? cached : cached.slice(-LOAD_BATCH_SIZE)
    storageLoadedCountRef.current = initial.length
    utterancesRef.current = initial
    recentFinalizedUtterancesRef.current = []
    finalizedTtsSignatureRef.current.clear()
    pendingFinalizedTtsUtteranceIdsRef.current.clear()
    stopFinalizeDedupRef.current = { utteranceId: '', expiresAt: 0 }
    setHasOlderUtterances(!options?.loadAll && (cached.length > initial.length || hasOlderServerUtterancesRef.current))
    setUtteranceStore(createUtteranceStoreState(initial))
    setMessageCount(countPersistedUtterances(normalized))
    persistLocalUtterancesSnapshot(normalized)
  }, [buildLocalUtteranceCache, clearUtterancePersistTimer, persistLocalUtterancesSnapshot])
  const prepareForDeletion = useCallback(() => {
    conversationClearSequenceRef.current += 1
    clearConnectionErrorResetTimer()
    clearAllFinalizedTurnTranslationControllers()
    clearPartialBuffers()
    stopFinalizeDedupRef.current = { utteranceId: '', expiresAt: 0 }
    turnStartedAtRef.current = null
    recentFinalizedUtterancesRef.current = []
    pendingFinalizedTtsUtteranceIdsRef.current.clear()
    finalizedTtsSignatureRef.current.clear()
  }, [
    clearAllFinalizedTurnTranslationControllers,
    clearConnectionErrorResetTimer,
    clearPartialBuffers,
  ])

  const stopRecordingGracefully = useCallback(async (
    notifyLimitReached = false,
    stopReason?: string,
    options?: { forceNativeStop?: boolean, stopSource?: SttStopSource, keepAutoReconnect?: boolean },
  ) => {
    // Any stop ends a reconnect in progress, except the stops that are part
    // of one (the browser went offline, a connect that timed out).
    if (options?.keepAutoReconnect !== true) {
      const betweenAttempts = sttAutoReconnect.isActive() && !sttAutoReconnect.isAttempting()
      sttAutoReconnect.cancel(stopReason || 'stop')
      // Between attempts nothing is running, so there is no session to stop
      // (a native stop would wait five seconds for an answer that never comes).
      if (
        betweenAttempts
        && options?.forceNativeStop !== true
        && connectionStatusRef.current !== 'connecting'
        && connectionStatusRef.current !== 'ready'
      ) {
        if (connectionStatusRef.current === 'error') resetToIdle()
        return
      }
    }
    if (isStoppingRef.current || pendingNativeStopCompletionRef.current) {
      const deadline = Date.now() + NATIVE_STOP_ACK_TIMEOUT_MS + 250
      const pendingStop = pendingNativeStopCompletionRef.current
      if (pendingStop) {
        await pendingStop
      }
      while (isStoppingRef.current && Date.now() < deadline) {
        await sleep(25)
      }
      return
    }
    isStoppingRef.current = true
    const useNativeStt = useNativeSttRef.current
      || (options?.forceNativeStop === true && shouldUseNativeSttBridge())
    let waitingForNativeStopAck = false

    stopAudioPipeline({ closeContext: false })

    const socket = socketRef.current
    const activePendingTurn = (
      activePartialSpeakerRef.current
      ? pendingTurnsBySpeakerRef.current[activePartialSpeakerRef.current] || null
      : getLatestPendingTurn()
    )
    const pendingText = activePendingTurn?.text.trim() || ''
    const pendingLang = activePendingTurn?.language || 'unknown'
    const localFinalizeResults: LocalFinalizeResult[] = []

    for (const pendingTurn of getPendingTurnsForLocalFinalize()) {
      const { options } = buildLocalFinalizeOptionsForSpeaker(pendingTurn.speaker, pendingTurn.language)
      const localFinalizeResult = finalizePendingLocally(
        pendingTurn.rawText,
        pendingTurn.language,
        options,
      )
      if (localFinalizeResult) {
        localFinalizeResults.push(localFinalizeResult)
      }
    }
    const sttDurationMs = turnStartedAtRef.current ? Math.max(0, Date.now() - turnStartedAtRef.current) : undefined
    clearPartialBuffers()

    if (useNativeStt) {
      nativeStopRequestedRef.current = true
      nativeStopIntent.stop(nativeStopIntentKeyRef.current, NATIVE_STOP_ACK_TIMEOUT_MS)
      clearPendingNativeStopAckTimeout()
      const nativeStopAckPromise = new Promise<void>((resolve) => {
        pendingNativeStopAckResolverRef.current = resolve
        pendingNativeStopAckTimeoutRef.current = setTimeout(() => {
          nativeStopIntent.complete(nativeStopIntentKeyRef.current)
          pendingNativeStopAckTimeoutRef.current = null
          pendingNativeStopAckResolverRef.current = null
          nativeStopRequestedRef.current = false
          nativeSttConversationIdRef.current = null
          nativeSttSessionIdRef.current = null
          nativeSttRequestedSessionIdRef.current = null
          nativeSttSessionAuthoritativeRef.current = false
          releaseCurrentNativeSttOwner()
          connectionStatusRef.current = 'idle'
          setConnectionStatus('idle')
          resolve()
        }, NATIVE_STOP_ACK_TIMEOUT_MS)
      })
      pendingNativeStopCompletionRef.current = nativeStopAckPromise
      const posted = sendNativeSttCommand({
        type: 'native_stt_stop',
        payload: {
          ...(options?.forceNativeStop !== true && conversationId
            ? { conversationId }
            : {}),
          ...(options?.forceNativeStop !== true && nativeSttSessionIdRef.current
            ? { sessionId: nativeSttSessionIdRef.current }
            : {}),
          pendingText,
          pendingLanguage: pendingLang,
          ...(options?.forceNativeStop === true ? { force: true } : {}),
        },
      })
      if (posted) {
        waitingForNativeStopAck = true
      } else {
        nativeStopRequestedRef.current = false
        pendingNativeStopAckResolverRef.current = null
        clearPendingNativeStopAckTimeout()
        pendingNativeStopCompletionRef.current = null
      }
      if (waitingForNativeStopAck) {
        connectionStatusRef.current = 'idle'
        setConnectionStatus('idle')
        const wasActiveSession = hasActiveSessionRef.current
        hasActiveSessionRef.current = false
        clearSpeakerAvatarSession()

        if (notifyLimitReached) {
          onLimitReachedRef.current?.()
        }

        const resolvedStopReason = stopReason || (notifyLimitReached ? 'usage_limit_reached' : 'manual_stop')
        if (wasActiveSession) {
          void logClientEvent({
            eventType: 'stt_session_stopped',
            metadata: {
              reason: resolvedStopReason,
              ...(options?.stopSource ? { source: options.stopSource } : {}),
            },
            keepalive: true,
          })
        }

        turnStartedAtRef.current = null
        for (const localFinalizeResult of localFinalizeResults) {
          finalizeTurnWithTranslation(localFinalizeResult, {
            sttDurationMs,
            reason: notifyLimitReached ? 'usage_limit_reached' : 'manual_stop',
          })
        }

        try {
          await nativeStopAckPromise
        } finally {
          isStoppingRef.current = false
          if (pendingNativeStopCompletionRef.current === nativeStopAckPromise) {
            pendingNativeStopCompletionRef.current = null
          }
        }
        return
      } else {
        nativeStopRequestedRef.current = false
        nativeSttConversationIdRef.current = null
        nativeSttSessionIdRef.current = null
        nativeSttRequestedSessionIdRef.current = null
        nativeSttSessionAuthoritativeRef.current = false
        releaseCurrentNativeSttOwner()
      }
    } else {
      // Fire-and-forget stop_recording to server (so it can clean up STT provider)
      try {
        if (socket && socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({
            type: 'stop_recording',
            data: {
              pending_text: pendingText,
              pending_language: pendingLang,
            },
          }))
        }
      } catch { /* ignore */ }

      // Close socket immediately — no need to wait for ACK since translation is HTTP.
      if (socketRef.current) {
        socketRef.current.close()
        socketRef.current = null
      }
    }
    if (!waitingForNativeStopAck) {
      connectionStatusRef.current = 'idle'
      setConnectionStatus('idle')
    }
    isStoppingRef.current = false
    nativeSttConversationIdRef.current = null
    nativeSttSessionIdRef.current = null
    nativeSttRequestedSessionIdRef.current = null
    nativeSttSessionAuthoritativeRef.current = false
    const wasActiveSession = hasActiveSessionRef.current
    hasActiveSessionRef.current = false
    clearSpeakerAvatarSession()

    if (notifyLimitReached) {
      onLimitReachedRef.current?.()
    }

    const resolvedStopReason = stopReason || (notifyLimitReached ? 'usage_limit_reached' : 'manual_stop')
    if (wasActiveSession) {
      void logClientEvent({
        eventType: 'stt_session_stopped',
        metadata: {
          reason: resolvedStopReason,
          ...(options?.stopSource ? { source: options.stopSource } : {}),
        },
        keepalive: true,
      })
    }

    turnStartedAtRef.current = null
    for (const localFinalizeResult of localFinalizeResults) {
      finalizeTurnWithTranslation(localFinalizeResult, {
        sttDurationMs,
        reason: notifyLimitReached ? 'usage_limit_reached' : 'manual_stop',
      })
    }
  }, [
    buildLocalFinalizeOptionsForSpeaker,
    clearPartialBuffers,
    finalizePendingLocally,
    finalizeTurnWithTranslation,
    getLatestPendingTurn,
    getPendingTurnsForLocalFinalize,
    logClientEvent,
    sendNativeSttCommand,
    clearPendingNativeStopAckTimeout,
    clearSpeakerAvatarSession,
    conversationId,
    releaseCurrentNativeSttOwner,
    resetToIdle,
    stopAudioPipeline,
    sttAutoReconnect,
  ])
  stopRecordingGracefullyRef.current = stopRecordingGracefully

  const stopRecordingWithOptions = useCallback(async (options?: StopRecordingOptions) => {
    if (options?.discardPendingFinalization) {
      prepareForDeletion()
    }
    await stopRecordingGracefully(false, undefined, {
      forceNativeStop: options?.forceNativeStop,
      stopSource: options?.stopSource,
    })
  }, [prepareForDeletion, stopRecordingGracefully])

  useEffect(() => {
    if (!shouldRunNativeConnectingWatchdog({
      connectionStatus,
      useNativeStt: useNativeSttRef.current,
      isCurrentOwner: isCurrentNativeSttOwner(),
      isVisible,
      isStopping: isStoppingRef.current,
      nativeStopRequested: nativeStopRequestedRef.current,
    })) {
      return
    }

    let reconcileTimeout: number | null = null
    const forceRecoverFromConnectTimeout = () => {
      if (!shouldRunNativeConnectingWatchdog({
        connectionStatus: connectionStatusRef.current,
        useNativeStt: useNativeSttRef.current,
        isCurrentOwner: isCurrentNativeSttOwner(),
        isVisible,
        isStopping: isStoppingRef.current,
        nativeStopRequested: nativeStopRequestedRef.current,
      })) {
        return
      }

      logSttDebug('native.connect.watchdog_timeout', {
        conversationId: conversationId || null,
        timeoutMs: NATIVE_CONNECT_WATCHDOG_MS,
      })
      void logClientEvent({
        eventType: 'stt_session_stopped',
        metadata: {
          reason: 'native_connect_timeout',
          timeoutMs: NATIVE_CONNECT_WATCHDOG_MS,
        },
        keepalive: true,
      })
      // During a reconnect this is one failed attempt, not the end of it.
      const reconnectAttempt = sttAutoReconnect.isAttempting()
      void stopRecordingGracefully(false, 'native_connect_timeout', {
        forceNativeStop: true,
        keepAutoReconnect: reconnectAttempt,
      }).then(() => {
        if (reconnectAttempt) sttAutoReconnect.noteAttemptAborted()
      })
    }

    const timeout = window.setTimeout(() => {
      if (!shouldRunNativeConnectingWatchdog({
        connectionStatus: connectionStatusRef.current,
        useNativeStt: useNativeSttRef.current,
        isCurrentOwner: isCurrentNativeSttOwner(),
        isVisible,
        isStopping: isStoppingRef.current,
        nativeStopRequested: nativeStopRequestedRef.current,
      })) {
        return
      }

      // A delayed status event is recoverable. Ask RN/native for the actual
      // singleton state once before force-stopping a session that may already
      // be recording successfully behind a WebView transition.
      logSttDebug('native.connect.watchdog_probe', {
        conversationId: conversationId || null,
        timeoutMs: NATIVE_CONNECT_WATCHDOG_MS,
      })

      const requestedConversationId = (conversationId || '').trim()
      const posted = requestedConversationId
        ? sendNativeSttCommand({
            type: 'native_stt_status_request',
            payload: { conversationId: requestedConversationId },
          })
        : false
      if (!posted) {
        forceRecoverFromConnectTimeout()
        return
      }

      reconcileTimeout = window.setTimeout(() => {
        reconcileTimeout = null
        forceRecoverFromConnectTimeout()
      }, NATIVE_CONNECT_RECONCILE_GRACE_MS)
    }, NATIVE_CONNECT_WATCHDOG_MS)

    return () => {
      window.clearTimeout(timeout)
      if (reconcileTimeout !== null) {
        window.clearTimeout(reconcileTimeout)
      }
    }
  }, [connectionStatus, conversationId, isCurrentNativeSttOwner, isVisible, logClientEvent, sendNativeSttCommand, stopRecordingGracefully, sttAutoReconnect])

  const visualize = useCallback(() => {
    if (analyserRef.current) {
      const dataArray = new Uint8Array(analyserRef.current.frequencyBinCount)
      analyserRef.current.getByteTimeDomainData(dataArray)
      let sum = 0
      for (let i = 0; i < dataArray.length; i++) {
        sum += Math.pow((dataArray[i] - 128) / 128, 2)
      }
      const rms = Math.sqrt(sum / dataArray.length)
      setVolume(rms)
      animationFrameRef.current = requestAnimationFrame(visualize)
    } else {
      setVolume(0)
    }
  }, [])

  const startAudioProcessing = useCallback(() => {
    if (!audioContextRef.current || !streamRef.current || !socketRef.current) return

    const context = audioContextRef.current
    const stream = streamRef.current
    const socket = socketRef.current

    const source = context.createMediaStreamSource(stream)
    sourceRef.current = source
    const analyser = context.createAnalyser()
    analyser.fftSize = 256
    source.connect(analyser)
    analyserRef.current = analyser
    visualize()

    const processor = context.createScriptProcessor(4096, 1, 1)
    processorRef.current = processor
    source.connect(processor)
    processor.connect(context.destination)
    processor.onaudioprocess = (e) => {
      if (socket.readyState === WebSocket.OPEN) {
        lastAudioChunkAtRef.current = Date.now()
        const inputData = e.inputBuffer.getChannelData(0)
        const pcmData = floatTo16BitPCM(inputData)
        const base64Data = toBase64(pcmData)
        socket.send(JSON.stringify({
          type: 'audio_chunk',
          data: { chunk: base64Data }
        }))
      }
    }
  }, [visualize])

  const finalizePendingTurnsLocallyForStop = useCallback((reason: string) => {
    const localFinalizeResults: LocalFinalizeResult[] = []
    for (const pendingTurn of getPendingTurnsForLocalFinalize()) {
      const { options } = buildLocalFinalizeOptionsForSpeaker(pendingTurn.speaker, pendingTurn.language)
      const result = finalizePendingLocally(
        pendingTurn.rawText,
        pendingTurn.language,
        options,
      )
      if (result) {
        localFinalizeResults.push(result)
      }
    }
    if (localFinalizeResults.length === 0) return

    const sttDurationMs = turnStartedAtRef.current ? Math.max(0, Date.now() - turnStartedAtRef.current) : undefined
    clearPartialBuffers()
    turnStartedAtRef.current = null
    for (const result of localFinalizeResults) {
      finalizeTurnWithTranslation(result, {
        sttDurationMs,
        reason,
      })
    }
  }, [
    buildLocalFinalizeOptionsForSpeaker,
    clearPartialBuffers,
    finalizePendingLocally,
    finalizeTurnWithTranslation,
    getPendingTurnsForLocalFinalize,
  ])

  const handleSttTransportError = useCallback((details?: Record<string, unknown>) => {
    logSttDebug('transport.error', details)
    console.error('[MingleSTT] transport.error', details || {})
    const wasActiveSession = hasActiveSessionRef.current
    hasActiveSessionRef.current = false
    sttAutoReconnect.noteDrop('error', details, wasActiveSession)

    const localFinalizeResults: LocalFinalizeResult[] = []
    for (const pendingTurn of getPendingTurnsForLocalFinalize()) {
      const { options } = buildLocalFinalizeOptionsForSpeaker(pendingTurn.speaker, pendingTurn.language)
      const result = finalizePendingLocally(
        pendingTurn.rawText,
        pendingTurn.language,
        options,
      )
      if (result) {
        localFinalizeResults.push(result)
      }
    }
    const sttDurationMs = turnStartedAtRef.current ? Math.max(0, Date.now() - turnStartedAtRef.current) : undefined
    clearPartialBuffers()
    turnStartedAtRef.current = null
    for (const result of localFinalizeResults) {
      finalizeTurnWithTranslation(result, {
        sttDurationMs,
        reason: 'transport_error',
      })
    }

    if (wasActiveSession) {
      void logClientEvent({
        eventType: 'stt_session_stopped',
        metadata: {
          reason: 'transport_error',
          details: details || null,
        },
        keepalive: true,
      })
    }

    cleanup()
    clearSpeakerAvatarSession()
    if (details?.native === true) {
      nativeStopRequestedRef.current = false
      nativeSttConversationIdRef.current = null
      nativeSttSessionIdRef.current = null
      nativeSttRequestedSessionIdRef.current = null
      nativeSttSessionAuthoritativeRef.current = false
      releaseCurrentNativeSttOwner()
    }
    connectionStatusRef.current = 'error'
    setConnectionStatus('error')
    scheduleConnectionErrorReset()
  }, [
    buildLocalFinalizeOptionsForSpeaker,
    cleanup,
    clearPartialBuffers,
    clearSpeakerAvatarSession,
    finalizePendingLocally,
    finalizeTurnWithTranslation,
    getPendingTurnsForLocalFinalize,
    logClientEvent,
    releaseCurrentNativeSttOwner,
    scheduleConnectionErrorReset,
    sttAutoReconnect,
  ])

  const handleSttTransportClose = useCallback((details?: Record<string, unknown>) => {
    logSttDebug('transport.close', details)
    console.warn('[MingleSTT] transport.close', details || {})
    // A terminal provider error is followed by a socket close. Keep the error
    // state until its existing reset timer fires, rather than hiding it at once.
    if (connectionStatusRef.current === 'error') return
    const wasActiveSession = hasActiveSessionRef.current
    hasActiveSessionRef.current = false

    if (!isStoppingRef.current) {
      sttAutoReconnect.noteDrop('close', details, wasActiveSession)
      const localFinalizeResults: LocalFinalizeResult[] = []
      for (const pendingTurn of getPendingTurnsForLocalFinalize()) {
        const { options } = buildLocalFinalizeOptionsForSpeaker(pendingTurn.speaker, pendingTurn.language)
        const result = finalizePendingLocally(
          pendingTurn.rawText,
          pendingTurn.language,
          options,
        )
        if (result) {
          localFinalizeResults.push(result)
        }
      }
      const sttDurationMs = turnStartedAtRef.current ? Math.max(0, Date.now() - turnStartedAtRef.current) : undefined
      clearPartialBuffers()
      turnStartedAtRef.current = null
      for (const result of localFinalizeResults) {
        finalizeTurnWithTranslation(result, {
          sttDurationMs,
          reason: 'transport_close',
        })
      }
    }

    if (wasActiveSession) {
      void logClientEvent({
        eventType: 'stt_session_stopped',
        metadata: {
          reason: isStoppingRef.current ? 'stt_stop_close' : 'transport_close',
          details: details || null,
        },
        keepalive: true,
      })
    }

    resetToIdle()
  }, [
    buildLocalFinalizeOptionsForSpeaker,
    clearPartialBuffers,
    finalizePendingLocally,
    finalizeTurnWithTranslation,
    getPendingTurnsForLocalFinalize,
    logClientEvent,
    resetToIdle,
    sttAutoReconnect,
  ])

  const handleSttServerMessage = useCallback((message: Record<string, unknown>) => {
    // mingle-stt ended the session because the balance hit zero (docs/coin-iap-spec.md 3.5).
    if (message.type === 'error' && message.error_code === COIN_INSUFFICIENT_ERROR) {
      notifyCoinsExhausted()
      handleSttTransportError({ native: useNativeSttRef.current, code: COIN_INSUFFICIENT_ERROR })
      return
    }
    const serverError = parseSttServerError(message)
    if (serverError) {
      handleSttTransportError({ native: useNativeSttRef.current, ...serverError })
      return
    }
    if (message.status === 'ready') {
      if (useNativeSttRef.current && (isStoppingRef.current || nativeStopRequestedRef.current
        || nativeStopIntent.isStopped(nativeStopIntentKeyRef.current))) return
      connectionStatusRef.current = 'ready'
      setConnectionStatus('ready')
      lastAudioChunkAtRef.current = Date.now()
      if (!hasActiveSessionRef.current) {
        hasActiveSessionRef.current = true
        void logClientEvent({
          eventType: 'stt_session_started',
        })
      }
      if (!useNativeSttRef.current) {
        startAudioProcessing()
      } else {
        setVolume(0)
      }

      return
    }

    if (message.type === 'stop_recording_ack') {
      if (nativeStopRequestedRef.current || nativeStopIntent.isStopped(nativeStopIntentKeyRef.current)) {
        finalizePendingTurnsLocallyForStop('native_stop_ack')
        nativeStopRequestedRef.current = false
        releaseCurrentNativeSttOwner()
        resolvePendingNativeStopAck()
      }
      return
    }

    const transcript = parseSttTranscriptMessage(message, getCurrentTargetLanguages())
    if (transcript) {
      const { rawText, text, language: lang, isFinal, speaker, finalizeSource, languages: sttLanguages } = transcript
      logSttDebug('transcript.received', {
        speaker,
        isFinal,
        language: lang,
        finalizeSource: finalizeSource || null,
        rawTextPreview: buildDebugTextPreview(rawText),
        textPreview: buildDebugTextPreview(text),
      })

      if ((isStoppingRef.current || (useNativeSttRef.current
        && nativeStopIntent.isStopped(nativeStopIntentKeyRef.current))) && !isFinal) {
        return
      }

      if (isFinal) {
        // Ignore non-meaningful turns (only "." / spaces) entirely.
        // No bubble, translation, or TTS should be produced.
        const pendingTurn = pendingTurnsBySpeakerRef.current[speaker] || null
        const { options } = buildLocalFinalizeOptionsForSpeaker(speaker, lang)
        if (!text) {
          removePendingTurn(speaker)
          syncVisiblePendingTurn()
          return
        }
        const now = Date.now()
        const hadTurnStart = turnStartedAtRef.current !== null
        const sttDurationMs = hadTurnStart && turnStartedAtRef.current
          ? Math.max(0, now - turnStartedAtRef.current)
          : undefined
        turnStartedAtRef.current = null

        const targetLanguages = getCurrentTargetLanguages()
        const nextUtteranceSerial = pendingTurn?.utteranceSerial ?? (utteranceIdRef.current + 1)
        const seedTranslationState = buildSeedTranslationState(
          targetLanguages,
          lang,
          options.partialTranslations,
          options.partialTranslationPriorities,
          text,
        )
        const finalizedPayload = buildFinalizedUtterancePayload({
          speaker,
          speakerAvatarSeed: pendingTurn?.speakerAvatarSeed || ensureSpeakerAvatarAssignment(speaker).speakerAvatarSeed,
          speakerAvatarIndex: (
            typeof pendingTurn?.speakerAvatarIndex === 'number'
              ? pendingTurn.speakerAvatarIndex
              : ensureSpeakerAvatarAssignment(speaker).speakerAvatarIndex
          ),
          speakerUserId: effectiveViewerUserId,
          speakerImage: effectiveViewerImage,
          rawText,
          rawLanguage: lang,
          languages: targetLanguages,
          partialTranslations: seedTranslationState.translations,
          currentTurnPreviousTranslations: seedTranslationState.translations,
          utteranceSerial: nextUtteranceSerial,
          utteranceId: pendingTurn?.utteranceId,
          nowMs: now,
          createdAtMs: pendingTurn?.createdAtMs ?? now,
          previousStateSourceLanguage: options.previousStateSourceLanguage || lang,
          previousStateSourceText: options.previousStateSourceText || pendingTurn?.text || text,
        })
        if (!finalizedPayload) {
          return
        }
        // Like a stop: the committed row keeps the part already fixed (and read
        // aloud piece by piece) until its final translation lands.
        finalizedPayload.utterance = withBubbleTailFixedTranslations(
          finalizedPayload.utterance,
          bubbleTailByUtteranceIdRef.current[finalizedPayload.utteranceId],
        )
        const finalizedAvatar = getSpeakerAvatar(
          finalizedPayload.utterance.speaker,
          finalizedPayload.utterance.speakerAvatarSeed,
          finalizedPayload.utterance.speakerAvatarIndex,
        )
        logSttDebug('transcript.avatar_mapping', {
          speaker: finalizedPayload.utterance.speaker || 'unknown',
          speakerAvatarSeed: finalizedPayload.utterance.speakerAvatarSeed || null,
          speakerAvatarIndex: finalizedPayload.utterance.speakerAvatarIndex ?? null,
          isFinal: true,
          avatarName: finalizedAvatar.name,
          avatarSrc: finalizedAvatar.src,
          utteranceId: finalizedPayload.utteranceId,
        })
        const recentFinalizedMatch = classifyRecentFinalizedUtteranceMatch({
          pendingUtteranceId: pendingTurn?.utteranceId || null,
          finalizedUtteranceId: finalizedPayload.utteranceId,
          recentFinalizedUtterances: recentFinalizedUtterancesRef.current,
          nowMs: now,
          text: finalizedPayload.text,
          language: finalizedPayload.language,
          speaker,
          roomLanguages: targetLanguages,
        })
        if (recentFinalizedMatch.kind === 'skip_duplicate_server') {
          logSttDebug('finalize.skip_duplicate_server', {
            reusedUtteranceId: recentFinalizedMatch.utteranceId,
            text: finalizedPayload.text,
            language: finalizedPayload.language,
          })
          removePendingTurn(speaker)
          syncVisiblePendingTurn()
          return
        }
        const recentLocalReuseUtteranceId = (
          recentFinalizedMatch.kind === 'reuse_local'
            ? recentFinalizedMatch.utteranceId
            : null
        )
        const reusedUtterance = recentLocalReuseUtteranceId
          ? utterancesRef.current.find(item => item.id === recentLocalReuseUtteranceId)
          : undefined
        let reusedSpeakerAvatarSeed = reusedUtterance?.speakerAvatarSeed
        let reusedSpeakerAvatarIndex = reusedUtterance?.speakerAvatarIndex
        // An unknown-speaker final must not erase the speaker the local turn already had.
        const reconciledSpeaker = (
          normalizeRecentFinalizedSpeaker(finalizedPayload.utterance.speaker) === 'unknown'
          && reusedUtterance?.speaker
        ) ? reusedUtterance.speaker : finalizedPayload.utterance.speaker
        if (recentLocalReuseUtteranceId) {
          logSttDebug('finalize.reuse_recent_utterance', {
            reusedUtteranceId: recentLocalReuseUtteranceId,
            text: finalizedPayload.text,
            language: finalizedPayload.language,
          })
          setUtteranceStore((prev) => {
            const existingUtterance = prev.utterances.find(
              (utterance) => utterance.id === recentLocalReuseUtteranceId,
            )
            reusedSpeakerAvatarSeed = existingUtterance?.speakerAvatarSeed
            reusedSpeakerAvatarIndex = existingUtterance?.speakerAvatarIndex
            return replaceFinalizedUtteranceSourceInStoreState({
              store: prev,
              utteranceId: recentLocalReuseUtteranceId,
              sourceText: finalizedPayload.text,
              sourceLanguage: finalizedPayload.language,
              selectedLanguages: targetLanguages,
            })
          })
        } else {
          utteranceIdRef.current = nextUtteranceSerial
        }
        const fallbackCurrentTurnPreviousState = options.fallbackCurrentTurnPreviousState
        const currentTurnPreviousState = (
          finalizedPayload.currentTurnPreviousState
          && Object.keys(finalizedPayload.currentTurnPreviousState.translations).length > 0
        ) ? finalizedPayload.currentTurnPreviousState : (fallbackCurrentTurnPreviousState || finalizedPayload.currentTurnPreviousState)
        if (!recentLocalReuseUtteranceId) {
          bumpMessageCountForNewUtterance(finalizedPayload.utterance)
          setUtteranceStore((prev) => appendFinalizedUtteranceToStoreState(
            prev,
            finalizedPayload.utterance,
            seedTranslationState,
          ))
        }
        recentFinalizedUtterancesRef.current = rememberRecentFinalizedUtterance({
          recentFinalizedUtterances: recentFinalizedUtterancesRef.current,
          utterance: {
            id: recentLocalReuseUtteranceId || finalizedPayload.utteranceId,
            text: finalizedPayload.text,
            language: finalizedPayload.language,
            speaker: reconciledSpeaker || speaker,
            expiresAt: now + 2_000,
            source: 'server',
          },
          nowMs: now,
        })

        // The server's final for a bubble that stop already finalized: the same
        // text needs no second translation, and a changed text keeps showing what
        // is translated so far while its own translation is on the way.
        const reusedFinalIsSameText = Boolean(reusedUtterance)
          && reusedUtterance?.originalText === finalizedPayload.text
          && reusedUtterance?.originalLang === finalizedPayload.language
        if (!reusedFinalIsSameText) finalizeTurnWithTranslation(
          {
            utterance: {
              ...finalizedPayload.utterance,
              ...(reusedUtterance ? {
                translations: { ...reusedUtterance.translations },
                translationFinalized: Object.fromEntries(Object.keys(reusedUtterance.translations || {}).map(key => [key, false])),
                ...(reusedUtterance.translationFixed ? { translationFixed: reusedUtterance.translationFixed } : {}),
              } : {}),
              speaker: reconciledSpeaker,
              id: recentLocalReuseUtteranceId || finalizedPayload.utteranceId,
              createdAtMs: (recentLocalReuseUtteranceId
                ? utterancesRef.current.find(item => item.id === recentLocalReuseUtteranceId)?.createdAtMs
                : undefined) ?? finalizedPayload.utterance.createdAtMs,
            },
            utteranceId: recentLocalReuseUtteranceId || finalizedPayload.utteranceId,
            text: finalizedPayload.text,
            lang: finalizedPayload.language,
            currentTurnPreviousState,
            speaker: reconciledSpeaker || speaker,
          },
          {
            sttDurationMs,
            reason: finalizeSource ? `stt_server_final:${finalizeSource}` : 'stt_server_final',
            ...(sttLanguages ? { sttLanguages } : {}),
            speaker: reconciledSpeaker,
            ...resolveReconciledSpeakerAvatar({
              reusedSpeakerAvatarSeed,
              reusedSpeakerAvatarIndex,
              fallbackSpeakerAvatarSeed: finalizedPayload.utterance.speakerAvatarSeed,
              fallbackSpeakerAvatarIndex: finalizedPayload.utterance.speakerAvatarIndex,
            }),
          },
        )
        removePendingTurn(speaker)
        syncVisiblePendingTurn()
      } else {
        if (!turnStartedAtRef.current && text) {
          turnStartedAtRef.current = Date.now()
          void logClientEvent({
            eventType: 'stt_turn_started',
            sourceLanguage: lang,
            sourceText: text,
          })
        }
        const now = Date.now()
        const existingPendingTurn = pendingTurnsBySpeakerRef.current[speaker] || null
        const turnIdentity = existingPendingTurn || reservePendingSpeakerTurnIdentity(utteranceIdRef.current + 1, now)
        const pendingSpeakerAvatarAssignment = ensureSpeakerAvatarAssignment(speaker)
        const pendingSpeakerAvatarSeed = existingPendingTurn?.speakerAvatarSeed || pendingSpeakerAvatarAssignment.speakerAvatarSeed
        const pendingSpeakerAvatarIndex = (
          typeof existingPendingTurn?.speakerAvatarIndex === 'number'
            ? existingPendingTurn.speakerAvatarIndex
            : pendingSpeakerAvatarAssignment.speakerAvatarIndex
        )
        if (!existingPendingTurn) {
          utteranceIdRef.current = turnIdentity.utteranceSerial
          if (conversationId && text) reserveVoiceOrder({
            ownerIdentity: clientMessageOutboxOwnerIdentity, apiNamespace: finalizationApiNamespace,
            sessionKey: ensureSessionKey(), clientMessageId: turnIdentity.utteranceId,
          }, buildClientApiPath('/log/client-event'), outboxTrackingUserId)
        }
        pendingTurnsBySpeakerRef.current[speaker] = {
          ...turnIdentity,
          speaker,
          speakerAvatarSeed: pendingSpeakerAvatarSeed,
          speakerAvatarIndex: pendingSpeakerAvatarIndex,
          rawText,
          text,
          language: lang,
          partialTranslations: existingPendingTurn?.partialTranslations || {},
          partialTranslationPriorities: existingPendingTurn?.partialTranslationPriorities || new Map(),
          currentTurnPreviousState: existingPendingTurn?.currentTurnPreviousState || null,
          updatedAtMs: now,
        }
        const pendingAvatar = getSpeakerAvatar(speaker, pendingSpeakerAvatarSeed, pendingSpeakerAvatarIndex)
        logSttDebug('transcript.avatar_mapping', {
          speaker,
          speakerAvatarSeed: pendingSpeakerAvatarSeed,
          speakerAvatarIndex: pendingSpeakerAvatarIndex,
          isFinal: false,
          avatarName: pendingAvatar.name,
          avatarSrc: pendingAvatar.src,
          utteranceId: turnIdentity.utteranceId,
        })
        bumpPendingTurnRenderVersion()
        syncVisiblePendingTurn(speaker)
      }
    }
  }, [
    buildLocalFinalizeOptionsForSpeaker,
    bumpMessageCountForNewUtterance,
    bumpPendingTurnRenderVersion,
    finalizePendingTurnsLocallyForStop,
    handleSttTransportError,
    finalizeTurnWithTranslation,
    getCurrentTargetLanguages,
    logClientEvent,
    ensureSpeakerAvatarAssignment,
    conversationId,
    clientMessageOutboxOwnerIdentity,
    finalizationApiNamespace,
    ensureSessionKey,
    outboxTrackingUserId,
    removePendingTurn,
    startAudioProcessing,
    releaseCurrentNativeSttOwner,
    resolvePendingNativeStopAck,
    syncVisiblePendingTurn,
    effectiveViewerUserId,
    effectiveViewerImage,
  ])

  const startRecording = useCallback(async () => {
    await ensureCoinBillingIdentity()
    // No coins: the mic stays off and the "out of coins" sheet opens instead.
    if (!ensureCoinsForPaidFeature()) return
    // A remounted visible hook shares the previous hook's stop window.
    while (nativeStopIntent.isPending(nativeStopIntentKeyRef.current)) {
      await sleep(25)
    }
    if (isStoppingRef.current || pendingNativeStopCompletionRef.current) {
      logSttDebug('recording.start.waiting_for_stop')
      const deadline = Date.now() + NATIVE_STOP_ACK_TIMEOUT_MS + 250
      const pendingStop = pendingNativeStopCompletionRef.current
      if (pendingStop) {
        await pendingStop
      }
      while (isStoppingRef.current && Date.now() < deadline) {
        await sleep(25)
      }
      if (isStoppingRef.current) {
        logSttDebug('recording.start.blocked_by_stop', {
          isStopping: isStoppingRef.current,
        })
        return
      }
    }
    if (connectionStatusRef.current === 'connecting' || connectionStatusRef.current === 'ready') {
      logSttDebug('recording.start.duplicate_suppressed', {
        connectionStatus: connectionStatusRef.current,
        conversationId: conversationId || null,
        sessionId: nativeSttSessionIdRef.current,
      })
      return
    }
    const useNativeStt = shouldUseNativeSttBridge()
    const targetLanguages = [...getCurrentTargetLanguages()]
    useNativeSttRef.current = useNativeStt
    if (useNativeStt && typeof window !== 'undefined') {
      const cachedWindow = window as NativeAppUpdateWindow
      const cachedNativeStatus = cachedWindow.__MINGLE_LAST_NATIVE_STT_STATUS
      const cachedConversationId = readCachedNativeSttConversationId(cachedWindow)
      const cachedSessionId = readCachedNativeSttSessionId(cachedWindow)
      const currentConversationId = (conversationId || '').trim()
      const canReuseCachedSession = isLiveNativeBridgeStatus(cachedNativeStatus)
        && !nativeStopIntent.isStopped(nativeStopIntentKeyRef.current)
        && Boolean(cachedSessionId)
        && Boolean(currentConversationId)
        && cachedConversationId === currentConversationId
      const nativeSessionId = canReuseCachedSession && cachedSessionId
        ? cachedSessionId
        : createNativeSttSessionId()
      nativeSttConversationIdRef.current = currentConversationId || null
      nativeSttSessionIdRef.current = nativeSessionId
      nativeSttRequestedSessionIdRef.current = nativeSessionId
      nativeSttSessionAuthoritativeRef.current = false
      if (
        isLiveNativeBridgeStatus(cachedNativeStatus)
        && cachedConversationId
        && currentConversationId
        && cachedConversationId !== currentConversationId
      ) {
        // Native STT is a process-wide singleton. Queue the old-room stop
        // before this room's start; the React Native bridge serializes both
        // commands so a stale session cannot make this start look inert.
        logSttDebug('native.start.stop_previous_session', {
          conversationId: currentConversationId,
          previousConversationId: cachedConversationId,
          previousStatus: cachedNativeStatus,
        })
        sendNativeSttCommand({
          type: 'native_stt_stop',
          payload: {
            pendingText: '',
            pendingLanguage: 'unknown',
            force: true,
          },
        })
      }
    }
    if (shouldOpenNativeMicSettingsOnRetry({
      useNativeStt,
      connectionStatus: connectionStatusRef.current,
      recoveryAction: nativeMicPermissionRecoveryActionRef.current,
      supportsNativeOpenAppSettingsCommand: nativeShellSupportsOpenAppSettingsRef.current,
    })) {
      const opened = sendNativeSttCommand({
        type: 'native_open_app_settings',
        payload: {
          reason: 'microphone_permission_denied',
        },
      })
      if (opened) {
        nativeMicPermissionRecoveryActionRef.current = 'none'
        return
      }
    }
    logSttDebug('recording.start.request', {
      useNativeStt,
      wsUrl: getWsUrl(),
      targetLanguagesCount: targetLanguages.length,
    })
    if (!useNativeStt && (
      socketRef.current
      && (socketRef.current.readyState === WebSocket.OPEN || socketRef.current.readyState === WebSocket.CONNECTING)
    )) {
      return
    }

    // Check limit before starting
    if (normalizedUsageLimitSec !== null && usageSec >= normalizedUsageLimitSec) {
      onLimitReachedRef.current?.()
      return
    }

    try {
      connectionStatusRef.current = 'connecting'
      setConnectionStatus('connecting')
      stopFinalizeDedupRef.current = { utteranceId: '', expiresAt: 0 }
      turnStartedAtRef.current = null
      recentFinalizedUtterancesRef.current = []
      hasActiveSessionRef.current = false
      pendingTurnsBySpeakerRef.current = {}
      clearAllPendingTurnTranslationRuntime()
      activePartialSpeakerRef.current = null
      setPartialTranscript('')
      partialTranscriptRef.current = ''
      setPartialTranslations({})
      partialTranslationsRef.current = {}
      setPartialLang(null)
      partialLangRef.current = null
      bumpPendingTurnRenderVersion()

      if (useNativeStt) {
        nativeStopIntent.start(nativeStopIntentKeyRef.current)
        nativeStopRequestedRef.current = false
        claimCurrentNativeSttOwner()
        const runtimeBehaviorContext = resolveSttRuntimeBehaviorContext()
        const nativeSessionId = nativeSttSessionIdRef.current || createNativeSttSessionId()
        nativeSttConversationIdRef.current = conversationId || null
        nativeSttSessionIdRef.current = nativeSessionId
        nativeSttRequestedSessionIdRef.current = nativeSessionId
        nativeSttSessionAuthoritativeRef.current = false
        logSttDebug('native.start.begin', {
          conversationId: conversationId || null,
          sessionId: nativeSessionId,
        })
        const posted = sendNativeSttCommand({
          type: 'native_stt_start',
          payload: {
            conversationId: conversationId || '',
            sessionId: nativeSessionId,
            wsUrl: appendCoinBillingToWsUrl(getWsUrl(), ensureSessionKey()),
            sttModel: 'soniox',
            aecEnabled: enableAec,
            ...(captureSource === 'device_audio' ? { captureSource } : {}),
            ...(earphoneMicrophone ? { earphoneMicrophone } : {}),
            apiNamespace: runtimeBehaviorContext.apiNamespace,
            releaseVariant: runtimeBehaviorContext.releaseVariant,
            behaviorProfile: runtimeBehaviorContext.behaviorProfile,
            sonioxManualFinalizeSilenceMs,
            ...(sttSegmentationMode ? { sttSegmentationMode } : {}),
            sonioxEndpointMaxDelayMs,
            sonioxEndpointTuningStep,
          },
        })
        if (!posted) {
          nativeSttConversationIdRef.current = null
          nativeSttSessionIdRef.current = null
          nativeSttRequestedSessionIdRef.current = null
          nativeSttSessionAuthoritativeRef.current = false
          releaseCurrentNativeSttOwner()
          throw new Error('native_stt_bridge_unavailable')
        }
        return
      }

      logSttDebug('web.start.begin')
      if (typeof window !== 'undefined' && !window.isSecureContext) {
        throw new Error('secure_context_required_for_microphone')
      }
      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
        throw new Error('media_devices_api_unavailable')
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: enableAec,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        }
      })
      streamRef.current = stream

      let context = audioContextRef.current
      if (!context || context.state === 'closed') {
        context = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
        audioContextRef.current = context
      }
      if (context.state === 'suspended') {
        try {
          await context.resume()
        } catch { /* no-op */ }
      }

      const socket = new WebSocket(appendCoinBillingToWsUrl(getWsUrl(), ensureSessionKey()))
      socketRef.current = socket

      socket.onopen = () => {
        const runtimeBehaviorContext = resolveSttRuntimeBehaviorContext()
        const config = {
          sample_rate: context.sampleRate,
          stt_model: 'soniox',
          api_namespace: runtimeBehaviorContext.apiNamespace,
          release_variant: runtimeBehaviorContext.releaseVariant,
          behavior_profile: runtimeBehaviorContext.behaviorProfile,
          soniox_manual_finalize_silence_ms: sonioxManualFinalizeSilenceMs,
          ...(sttSegmentationMode ? { stt_segmentation_mode: sttSegmentationMode } : {}),
          soniox_endpoint_max_delay_ms: sonioxEndpointMaxDelayMs,
          soniox_endpoint_tuning_step: sonioxEndpointTuningStep,
        }
        socket.send(JSON.stringify(config))
      }

      socket.onmessage = (event) => {
        if (socket !== socketRef.current) return
        try {
          const rawMessage = typeof event.data === 'string' ? event.data : String(event.data)
          const message = JSON.parse(rawMessage) as Record<string, unknown>
          handleSttServerMessage(message)
        } catch {
          // ignore malformed payload
        }
      }

      socket.onerror = () => {
        if (socket !== socketRef.current) return
        handleSttTransportError({ native: false })
      }

      socket.onclose = (event) => {
        if (socket !== socketRef.current) return
        handleSttTransportClose({ native: false, code: event.code, reason: event.reason })
      }
    } catch (error) {
      logSttDebug('recording.start.failed', {
        native: useNativeStt,
        message: error instanceof Error ? error.message : String(error),
        name: error instanceof Error ? error.name : 'unknown',
      })
      console.error('[MingleSTT] recording.start.failed', {
        native: useNativeStt,
        message: error instanceof Error ? error.message : String(error),
        name: error instanceof Error ? error.name : 'unknown',
        wsUrl: getWsUrl(),
        origin: typeof window !== 'undefined' ? window.location.origin : null,
        isSecureContext: typeof window !== 'undefined' ? window.isSecureContext : null,
      })
      cleanup()
      if (useNativeStt) {
        nativeSttConversationIdRef.current = null
        nativeSttSessionIdRef.current = null
        nativeSttRequestedSessionIdRef.current = null
        nativeSttSessionAuthoritativeRef.current = false
      }
      // The browser's microphone question was answered with "no".
      if (!useNativeStt && error instanceof DOMException && error.name === 'NotAllowedError') {
        void showMicrophoneRefused().catch(() => undefined)
        resetToIdle()
        return
      }
      releaseCurrentNativeSttOwner()
      connectionStatusRef.current = 'error'
      setConnectionStatus('error')
      scheduleConnectionErrorReset()
    }
  }, [bumpPendingTurnRenderVersion, claimCurrentNativeSttOwner, cleanup, clearAllPendingTurnTranslationRuntime, conversationId, enableAec, captureSource, earphoneMicrophone, ensureSessionKey, getCurrentTargetLanguages, handleSttServerMessage, handleSttTransportClose, handleSttTransportError, normalizedUsageLimitSec, releaseCurrentNativeSttOwner, resetToIdle, scheduleConnectionErrorReset, sendNativeSttCommand, sonioxEndpointMaxDelayMs, sonioxEndpointTuningStep, sonioxManualFinalizeSilenceMs, sttSegmentationMode, usageSec])
  startRecordingRef.current = startRecording

  // Keep the native listener stable while a session is active. Usage tracking
  // changes several callbacks on each tick, and re-subscribing here would
  // create a gap in which Android can deliver a transcript or status replay.
  const nativeSttEventHandlersRef = useRef({
    claimCurrentNativeSttOwner,
    claimCurrentNativeSttOwnerForMessage,
    claimCurrentNativeSttOwnerIfUnclaimed,
    finalizePendingTurnsLocallyForStop,
    handleSttServerMessage,
    handleSttTransportClose,
    handleSttTransportError,
    isCurrentNativeSttOwner,
    releaseCurrentNativeSttOwner,
    resetToIdle,
    resolvePendingNativeStopAck,
  })
  nativeSttEventHandlersRef.current = {
    claimCurrentNativeSttOwner,
    claimCurrentNativeSttOwnerForMessage,
    claimCurrentNativeSttOwnerIfUnclaimed,
    finalizePendingTurnsLocallyForStop,
    handleSttServerMessage,
    handleSttTransportClose,
    handleSttTransportError,
    isCurrentNativeSttOwner,
    releaseCurrentNativeSttOwner,
    resetToIdle,
    resolvePendingNativeStopAck,
  }

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!shouldUseNativeSttBridge()) return
    useNativeSttRef.current = true

    const handleNativeEvent = (event: Event) => {
      const detail = (event as CustomEvent<NativeSttBridgeEvent>).detail
      if (!detail || typeof detail !== 'object') return
      const handlers = nativeSttEventHandlersRef.current
      const currentConversationId = (conversationIdRef.current || '').trim()

      const eventConversationId = 'conversationId' in detail
        && typeof detail.conversationId === 'string'
        ? detail.conversationId.trim()
        : ''
      const eventSessionId = 'sessionId' in detail
        && typeof detail.sessionId === 'string'
        ? detail.sessionId.trim()
        : ''
      const isReplayStatus = detail.type === 'status' && detail.replay === true
      const eventSequence = detail.type === 'status'
        && typeof detail.eventSequence === 'number'
        && Number.isFinite(detail.eventSequence)
        ? detail.eventSequence
        : null
      const replayIsLive = isReplayStatus && isLiveNativeBridgeStatus(detail.status)
      if (
        eventSequence !== null
        && eventSequence < nativeSttStatusSequenceRef.current
      ) {
        logSttDebug('native.status.sequence_blocked', {
          conversationId: currentConversationId || null,
          eventSequence,
          currentSequence: nativeSttStatusSequenceRef.current,
        })
        return
      }
      if (
        eventSequence !== null
        && eventSequence > nativeSttStatusSequenceRef.current
      ) {
        nativeSttStatusSequenceRef.current = eventSequence
      }
      if (isReplayStatus && eventConversationId !== currentConversationId) {
        logSttDebug('native.replay.conversation_blocked', {
          conversationId: currentConversationId || null,
          eventConversationId: eventConversationId || null,
        })
        return
      }
      if (detail.type === 'message' && !isNativeSttMessageForConversation(detail, currentConversationId)) {
        return
      }

      // A room can remain mounted while the user is looking at another
      // surface. Once the same room is visible again, its new hook instance is
      // the only consumer allowed to adopt the singleton's status or drain a
      // transcript. Without this guard, the hidden instance can remove the
      // shared queued message before the visible instance sees it.
      const hiddenConsumerHasVisiblePeer = !isVisibleRef.current
        && hasAnotherVisibleNativeSttConsumer(
          nativeSttOwnerKeyRef.current,
          nativeSttOwnerLeaseIdRef.current,
        )
      if (
        hiddenConsumerHasVisiblePeer
        && (detail.type === 'status'
          || detail.type === 'message'
          || detail.type === 'error'
          || detail.type === 'close')
      ) {
        logSttDebug('native.event.defer_hidden_consumer', {
          conversationId: currentConversationId || null,
          eventConversationId: eventConversationId || null,
          eventSessionId: eventSessionId || null,
          eventType: detail.type,
        })
        return
      }

      if (detail.type === 'status' && isLiveNativeBridgeStatus(detail.status)
        && nativeStopIntent.isStopped(nativeStopIntentKeyRef.current)) {
        logSttDebug('native.status.skip_stop_intent', { status: detail.status })
        return
      }

      const provisionalSessionId = nativeSttSessionAuthoritativeRef.current
        ? null
        : nativeSttRequestedSessionIdRef.current || nativeSttSessionIdRef.current
      if (
        !isReplayStatus
        && shouldDeferNativeSttSessionEvent({
          eventSessionId,
          provisionalSessionId,
          activeSessionIsAuthoritative: nativeSttSessionAuthoritativeRef.current,
        })
      ) {
        logSttDebug('native.event.provisional_session_blocked', {
          conversationId: currentConversationId || null,
          eventConversationId: eventConversationId || null,
          eventSessionId: eventSessionId || null,
          provisionalSessionId,
          eventType: detail.type,
        })
        return
      }
      if (!isReplayStatus && shouldBlockNativeSttSessionEvent({
        eventSessionId,
        activeSessionId: nativeSttSessionIdRef.current,
        activeSessionIsAuthoritative: nativeSttSessionAuthoritativeRef.current,
      })) {
        logSttDebug('native.event.session_blocked', {
          conversationId: currentConversationId || null,
          eventConversationId: eventConversationId || null,
          eventSessionId: eventSessionId || null,
          activeSessionId: nativeSttSessionIdRef.current || null,
          eventType: detail.type,
        })
        return
      }
      if (
        eventConversationId
        && eventConversationId !== currentConversationId
        && (detail.type === 'status' || detail.type === 'error' || detail.type === 'close')
      ) {
        logSttDebug('native.event.conversation_blocked', {
          conversationId: currentConversationId || null,
          eventConversationId,
          eventType: detail.type,
        })
        return
      }

      if (isReplayStatus) {
        // A visible room can outlive the WebView/native listener that first
        // received the session. A status replay is authoritative for this
        // room, so replace a stale local generation before processing any
        // queued transcript messages.
        nativeSttConversationIdRef.current = replayIsLive ? eventConversationId : null
        nativeSttSessionIdRef.current = replayIsLive ? (eventSessionId || null) : null
        nativeSttRequestedSessionIdRef.current = replayIsLive ? (eventSessionId || null) : null
        nativeSttSessionAuthoritativeRef.current = replayIsLive && Boolean(eventSessionId)
        if (replayIsLive && isVisibleRef.current) {
          // A remounted visible hook must take the lease back from its old
          // same-room instance. The lease prevents that old cleanup from
          // releasing this instance afterwards.
          handlers.claimCurrentNativeSttOwner()
        }
      }

      let adoptedNativeSession = false
      if (
        eventSessionId
        && (detail.type === 'message'
          || (detail.type === 'status' && isLiveNativeBridgeStatus(detail.status)))
        && (!nativeSttSessionAuthoritativeRef.current || !nativeSttSessionIdRef.current)
      ) {
        nativeSttSessionIdRef.current = eventSessionId
        nativeSttRequestedSessionIdRef.current = eventSessionId
        nativeSttSessionAuthoritativeRef.current = true
        adoptedNativeSession = true
      }
      if (
        eventConversationId
        && (detail.type === 'status' || detail.type === 'message')
        && (!isReplayStatus || replayIsLive)
      ) {
        nativeSttConversationIdRef.current = eventConversationId
      }
      if (adoptedNativeSession && detail.type === 'message') {
        setNativeSttQueueRevision((current) => current + 1)
      }

      if (detail.type === 'capabilities') {
        nativeShellSupportsOpenAppSettingsRef.current = detail.openAppSettings === true
        return
      }

      if (detail.type === 'status') {
        const previousConnectionStatus = connectionStatusRef.current
        const nextConnectionStatus = resolveConnectionStatusFromNativeBridgeStatus({
          nativeStatus: detail.status,
          previousConnectionStatus,
        })
        const nativeStopInProgress = detail.stopping === true
          || detail.status.trim().toLowerCase() === 'stopping'
        const isTerminalStatus = nextConnectionStatus === 'idle' || nextConnectionStatus === 'error'
        const canTakeOverVisibleStatus = isVisibleRef.current
          && Boolean(eventConversationId)
          && eventConversationId === currentConversationId
          && shouldTakeOverNativeSttOwnerForMessage({
            hasActiveOwner: true,
            isCurrentOwner: handlers.isCurrentNativeSttOwner(),
            messageConversationId: eventConversationId,
            currentConversationId,
            isVisible: isVisibleRef.current,
          })
        // A replay is already scoped to this room by the conversation check
        // above. It must be allowed to reset this room's local UI even when a
        // different room owns the process-wide native singleton; applying the
        // replay does not release that other room's lease.
        const hasStatusOwner = isReplayStatus
          ? true
          : isTerminalStatus
            ? !activeNativeSttOwnerKey || handlers.isCurrentNativeSttOwner()
              || (canTakeOverVisibleStatus
                ? (handlers.claimCurrentNativeSttOwner(), true)
                : false)
            : handlers.claimCurrentNativeSttOwnerIfUnclaimed()
              || (canTakeOverVisibleStatus
                ? (handlers.claimCurrentNativeSttOwner(), true)
                : false)
        if (
          !hasStatusOwner
        ) {
          logSttDebug('native.status.owner_blocked', {
            conversationId: currentConversationId || null,
            nativeStatus: detail.status,
          })
          return
        }
        logSttDebug('native.status', {
          conversationId: currentConversationId || null,
          sessionId: eventSessionId || nativeSttSessionIdRef.current || null,
          nativeStatus: detail.status,
          previousConnectionStatus,
          nextConnectionStatus,
          isCurrentOwner: handlers.isCurrentNativeSttOwner(),
        })
        if (!shouldApplyNativeBridgeConnectionStatus({
          nextConnectionStatus,
          isStopping: isStoppingRef.current,
          nativeStopRequested: nativeStopRequestedRef.current,
          stopIntent: nativeStopIntent.isStopped(nativeStopIntentKeyRef.current),
        })) {
          logSttDebug('native.status.skip_stop_pending', { status: detail.status })
          return
        }
        if (nextConnectionStatus === 'connecting' || nextConnectionStatus === 'ready') {
          nativeMicPermissionRecoveryActionRef.current = 'none'
        }
        if (nextConnectionStatus === 'ready') {
          hasActiveSessionRef.current = true
        }
        if (shouldCompleteNativeStopFromStatus({
          status: detail.status, stopping: nativeStopInProgress, stopRequested: nativeStopRequestedRef.current,
        })) {
          nativeStopRequestedRef.current = false
          handlers.releaseCurrentNativeSttOwner()
          handlers.resolvePendingNativeStopAck()
        }
        if (nextConnectionStatus === 'idle' && isReplayStatus && !nativeStopInProgress) {
          hasActiveSessionRef.current = false
          handlers.releaseCurrentNativeSttOwner()
        }
        if (isTerminalNativeBridgeStatus(detail.status) && !nativeStopRequestedRef.current) {
          nativeSttConversationIdRef.current = null
          nativeSttSessionIdRef.current = null
          nativeSttRequestedSessionIdRef.current = null
          nativeSttSessionAuthoritativeRef.current = false
          if (handlers.isCurrentNativeSttOwner()) {
            handlers.releaseCurrentNativeSttOwner()
          }
        }
        if (nextConnectionStatus) {
          connectionStatusRef.current = nextConnectionStatus
          setConnectionStatus(nextConnectionStatus)
          setNativeSttQueueRevision((current) => current + 1)
        }
        return
      }

      if (detail.type === 'message') {
        let message: Record<string, unknown>
        try {
          const parsed: unknown = JSON.parse(detail.raw)
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return
          message = parsed as Record<string, unknown>
        } catch { return }
        if (!handlers.claimCurrentNativeSttOwnerForMessage(detail)) {
          return
        }
        if (detail.queueId && typeof window !== 'undefined') {
          const cachedWindow = window as NativeAppUpdateWindow
          cachedWindow.__MINGLE_NATIVE_STT_MESSAGE_QUEUE = removeNativeSttQueuedMessage(
            readNativeSttMessageQueue(cachedWindow.__MINGLE_NATIVE_STT_MESSAGE_QUEUE),
            detail.queueId,
          )
        }
        if (shouldPromoteConnectionStatusFromNativeActivity({
          previousConnectionStatus: connectionStatusRef.current,
          isStopping: isStoppingRef.current,
          nativeStopRequested: nativeStopRequestedRef.current,
          stopIntent: nativeStopIntent.isStopped(nativeStopIntentKeyRef.current),
          message,
        })) {
          logSttDebug('native.message.promote_ready', {
            previousConnectionStatus: connectionStatusRef.current,
          })
          nativeMicPermissionRecoveryActionRef.current = 'none'
          hasActiveSessionRef.current = true
          connectionStatusRef.current = 'ready'
          setConnectionStatus('ready')
        }
        try {
          if (!shouldHandleNativeBridgeServerMessage({
            message,
            isStopping: isStoppingRef.current,
            nativeStopRequested: nativeStopRequestedRef.current,
            stopIntent: nativeStopIntent.isStopped(nativeStopIntentKeyRef.current),
          })) {
            logSttDebug('native.message.skip_stop_pending_ready')
            return
          }
          handlers.handleSttServerMessage(message)
        } catch {
          // ignore malformed payload
        }
        return
      }

      if (detail.type === 'permission') {
        logSttDebug('native.permission', {
          permission: detail.permission,
          platform: detail.platform,
        })
        const recoveryAction = resolveNativeMicPermissionRecoveryAction(detail)
        nativeMicPermissionRecoveryActionRef.current = recoveryAction
        if (
          recoveryAction === 'open_ios_settings'
          && handlers.isCurrentNativeSttOwner()
          && connectionStatusRef.current !== 'idle'
        ) {
          handlers.resetToIdle()
        }
        return
      }

      if (detail.type === 'error') {
        if (activeNativeSttOwnerKey && !handlers.isCurrentNativeSttOwner()) {
          return
        }
        logSttDebug('native.error', { message: detail.message })
        if (nativeStopRequestedRef.current || nativeStopIntent.isStopped(nativeStopIntentKeyRef.current)) {
          handlers.finalizePendingTurnsLocallyForStop('native_stop_error')
          nativeStopRequestedRef.current = false
          handlers.releaseCurrentNativeSttOwner()
          handlers.resolvePendingNativeStopAck()
          nativeSttConversationIdRef.current = null
          nativeSttSessionIdRef.current = null
          nativeSttRequestedSessionIdRef.current = null
          nativeSttSessionAuthoritativeRef.current = false
          connectionStatusRef.current = 'idle'
          setConnectionStatus('idle')
          return
        }
        const recoveryAction = resolveNativeMicPermissionRecoveryAction(detail)
        nativeMicPermissionRecoveryActionRef.current = recoveryAction
        if (shouldResetConnectionToIdleForNativeMicRecovery(detail)) {
          logSttDebug('native.error.permission_recovery_idle', {
            message: detail.message,
            code: detail.code,
            platform: detail.platform,
          })
          handlers.resetToIdle()
          return
        }
        if (isNativeDeviceAudioConsentDeclined(detail)) {
          logSttDebug('native.error.device_audio_consent_declined', { code: detail.code })
          handlers.resetToIdle()
          return
        }
        handlers.handleSttTransportError({ native: true, message: detail.message })
        return
      }

      if (detail.type === 'close') {
        if (activeNativeSttOwnerKey && !handlers.isCurrentNativeSttOwner()) {
          return
        }
        logSttDebug('native.close', { reason: detail.reason })
        if (nativeStopRequestedRef.current || nativeStopIntent.isStopped(nativeStopIntentKeyRef.current)) {
          handlers.finalizePendingTurnsLocallyForStop('native_stop_close')
          nativeStopRequestedRef.current = false
          handlers.releaseCurrentNativeSttOwner()
          handlers.resolvePendingNativeStopAck()
          nativeSttConversationIdRef.current = null
          nativeSttSessionIdRef.current = null
          nativeSttRequestedSessionIdRef.current = null
          nativeSttSessionAuthoritativeRef.current = false
          connectionStatusRef.current = 'idle'
          setConnectionStatus('idle')
          return
        }
        handlers.handleSttTransportClose({ native: true, reason: detail.reason })
      }
    }

    window.addEventListener(NATIVE_STT_EVENT, handleNativeEvent as EventListener)
    setNativeSttBridgeListenerReady(true)
    return () => {
      window.removeEventListener(NATIVE_STT_EVENT, handleNativeEvent as EventListener)
      setNativeSttBridgeListenerReady(false)
    }
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!isStorageHydrated) return
    if (!shouldUseNativeSttBridge()) return
    if (!isVisible) return

    const cachedWindow = window as NativeAppUpdateWindow
    const queuedMessages = readNativeSttMessageQueue(cachedWindow.__MINGLE_NATIVE_STT_MESSAGE_QUEUE)
    const { matching: conversationMatching, remaining: conversationRemaining } = splitNativeSttMessagesForConversation(
      queuedMessages,
      conversationId,
    )
    // Do not destroy a tagged transcript while a remounted room is waiting
    // for the native status replay to tell it the active session generation.
    // The conversation ID is already a safe boundary; the session filter can
    // discard an actually stale generation once the authoritative ID arrives.
    const currentSessionId = nativeSttSessionIdRef.current
    const canResolveTaggedSession = nativeSttSessionAuthoritativeRef.current
    const deferredTaggedMessages = canResolveTaggedSession
      ? []
      : conversationMatching.filter((message) => Boolean(message.sessionId))
    const sessionFilterCandidates = deferredTaggedMessages.length > 0
      ? conversationMatching.filter((message) => !message.sessionId)
      : conversationMatching
    const { matching, stale } = filterNativeSttMessagesForSession(
      sessionFilterCandidates,
      currentSessionId,
    )
    const deferredSet = new Set(deferredTaggedMessages)
    const remaining = queuedMessages.filter((message) => (
      conversationRemaining.includes(message) || deferredSet.has(message)
    ))
    if (deferredTaggedMessages.length > 0 && matching.length === 0 && stale.length === 0) {
      logSttDebug('native.queue.defer_session_resolution', {
        conversationId: conversationId || null,
        deferredCount: deferredTaggedMessages.length,
        sessionAuthoritative: canResolveTaggedSession,
      })
      return
    }
    if (matching.length === 0 && stale.length === 0) return
    if (stale.length > 0) {
      logSttDebug('native.queue.drop_stale_session', {
        conversationId: conversationId || null,
        currentSessionId: nativeSttSessionIdRef.current || null,
        staleCount: stale.length,
        sessionAuthoritative: canResolveTaggedSession,
      })
    }
    if (matching.length > 0) {
      const ownershipMessage = matching.find((message) => Boolean(message.conversationId)) || matching[0]
      if (!claimCurrentNativeSttOwnerForMessage(ownershipMessage)) return
    }

    logSttDebug('native.queue.drain', {
      conversationId: conversationId || null,
      queuedCount: queuedMessages.length,
      matchingCount: matching.length,
      staleCount: stale.length,
      deferredCount: deferredTaggedMessages.length,
      remainingCount: remaining.length,
      sessionAuthoritative: canResolveTaggedSession,
    })

    cachedWindow.__MINGLE_NATIVE_STT_MESSAGE_QUEUE = remaining
    for (const queuedMessage of matching as NativeSttQueuedMessage[]) {
      window.dispatchEvent(new CustomEvent(NATIVE_STT_EVENT, {
        detail: {
          type: 'message',
          raw: queuedMessage.raw,
          ...(queuedMessage.conversationId ? { conversationId: queuedMessage.conversationId } : {}),
          ...(queuedMessage.sessionId ? { sessionId: queuedMessage.sessionId } : {}),
          ...(queuedMessage.queueId ? { queueId: queuedMessage.queueId } : {}),
        } satisfies NativeSttBridgeMessageEvent,
      }))
    }
  }, [claimCurrentNativeSttOwnerForMessage, conversationId, isStorageHydrated, isVisible, nativeSttQueueRevision])

  useEffect(() => {
    if (!shouldTrackUsageForConnectionStatus(connectionStatus)) {
      if (usageIntervalRef.current) {
        clearInterval(usageIntervalRef.current)
        usageIntervalRef.current = null
      }
      return
    }

    if (usageIntervalRef.current) return

    usageIntervalRef.current = setInterval(() => {
      setUsageSec(prev => {
        const next = prev + 1
        if (normalizedUsageLimitSec !== null && next >= normalizedUsageLimitSec) {
          setTimeout(() => {
            void stopRecordingGracefully(true)
          }, 0)
        }
        return next
      })
    }, 1000)

    return () => {
      if (usageIntervalRef.current) {
        clearInterval(usageIntervalRef.current)
        usageIntervalRef.current = null
      }
    }
  }, [connectionStatus, normalizedUsageLimitSec, stopRecordingGracefully])

  const recoverFromBackgroundIfNeeded = useCallback(async () => {
    if (useNativeSttRef.current) return
    if (connectionStatus !== 'ready') return
    if (isBackgroundRecoveringRef.current) return
    isBackgroundRecoveringRef.current = true

    try {
      const context = audioContextRef.current
      if (context?.state === 'suspended') {
        try {
          await context.resume()
        } catch { /* no-op */ }
      }

      const track = streamRef.current?.getAudioTracks()?.[0] ?? null
      const trackDead = !track || track.readyState !== 'live'
      const contextNotRunning = !audioContextRef.current || audioContextRef.current.state !== 'running'
      const noChunksTooLong = (Date.now() - lastAudioChunkAtRef.current) > 3000

      if (trackDead || contextNotRunning || noChunksTooLong) {
        await stopRecordingGracefully()
        await new Promise<void>((resolve) => {
          window.setTimeout(() => resolve(), 120)
        })
        await startRecording()
      }
    } finally {
      isBackgroundRecoveringRef.current = false
    }
  }, [connectionStatus, startRecording, stopRecordingGracefully])

  useEffect(() => {
    const pendingTurns = Object.entries(pendingTurnsBySpeakerRef.current)
    if (pendingTurns.length === 0) return

    for (const [speaker, pendingTurn] of pendingTurns) {
      const targetLanguages = buildTurnTargetLanguagesSnapshot(effectiveTargetLanguages, pendingTurn.language)
      const nextTranslations = filterTranslationsToTargetLanguages(
        stripSourceLanguageFromTranslations(pendingTurn.partialTranslations, pendingTurn.language),
        targetLanguages,
      )
      const nextPriorities = new Map<string, TranslationPriority>()
      for (const language of Object.keys(nextTranslations)) {
        const priority = pendingTurn.partialTranslationPriorities.get(language)
        if (priority) {
          nextPriorities.set(language, priority)
        }
      }

      pendingTurnsBySpeakerRef.current[speaker] = {
        ...pendingTurn,
        partialTranslations: nextTranslations,
        partialTranslationPriorities: nextPriorities,
        currentTurnPreviousState: buildCurrentTurnPreviousStatePayload(
          pendingTurn.language,
          pendingTurn.text,
          nextTranslations,
        ),
      }
    }

    bumpPendingTurnRenderVersion()
    syncVisiblePendingTurn(activePartialSpeakerRef.current)
  }, [bumpPendingTurnRenderVersion, effectiveTargetLanguages, syncVisiblePendingTurn])

  const partialTranslateMode: PartialTranslateMode = eagerPartialTranslate ? 'both' : PARTIAL_TRANSLATE_MODE
  const partialTranslateStep = eagerPartialTranslate ? EAGER_PARTIAL_TRANSLATE_STEP : PARTIAL_TRANSLATE_STEP
  const partialTranslateIntervalMs = eagerPartialTranslate ? EAGER_PARTIAL_TRANSLATE_INTERVAL_MS : PARTIAL_TRANSLATE_INTERVAL_MS
  useEffect(() => {
    if (partialTranslateMode !== 'time' && partialTranslateMode !== 'both') return
    if (connectionStatus !== 'ready') return

    const timer = window.setInterval(() => {
      setPartialTranslateTick((prev) => prev + 1)
    }, partialTranslateIntervalMs)

    return () => {
      window.clearInterval(timer)
    }
  }, [connectionStatus, partialTranslateIntervalMs, partialTranslateMode])

  // ===== Partial translation: fire immediately once, then re-trigger per configured mode =====
  useEffect(() => {
    const pendingTurns = Object.values(pendingTurnsBySpeakerRef.current)
    const targetLanguages = [...effectiveTargetLanguages]
    const targetLanguageSignature = buildLanguageSelectionSignature(targetLanguages)
    if (connectionStatus !== 'ready' || targetLanguages.length === 0 || pendingTurns.length === 0) return

    for (const pendingTurn of pendingTurns) {
      const trimmed = pendingTurn.text.trim()
      const currentLang = pendingTurn.language || 'unknown'
      const len = trimmed.length
      if (len === 0) continue

      if (
        targetLanguages.length === 1
        && normalizeTranslationLanguageKey(currentLang) === normalizeTranslationLanguageKey(targetLanguages[0] || '')
      ) {
        continue
      }

      const runtime = getPendingTurnTranslationRuntime(pendingTurn.utteranceId)
      const isInitialPartialRequest = !runtime.hasFiredInitialRequest
      const targetLanguagesChanged = runtime.lastTargetSignature !== targetLanguageSignature
      // A request in flight finishes first: requests go out every few
      // characters, so aborting the previous one would often leave the bubble
      // with no answer at all. Its answer re-runs this effect, which then asks
      // for the text heard meanwhile. A request that hangs is replaced.
      if (shouldWaitForInFlightPartialTranslate({
        hasActiveRequest: Boolean(runtime.controller && !runtime.controller.signal.aborted),
        targetLanguagesChanged,
        elapsedSinceLastRequestMs: Math.max(0, Date.now() - runtime.lastRequestedAtMs),
      })) continue
      const scheduleDecision = shouldTriggerPartialTranslate({
        mode: partialTranslateMode,
        isInitialRequest: isInitialPartialRequest,
        targetLanguagesChanged,
        textLength: len,
        currentText: trimmed,
        lastRequestedText: runtime.lastRequestedText,
        lastTranslateLen: runtime.lastTranslateLen,
        charStep: partialTranslateStep,
        elapsedSinceLastRequestMs: Math.max(0, Date.now() - runtime.lastRequestedAtMs),
        intervalMs: partialTranslateIntervalMs,
      })
      if (!scheduleDecision.shouldRequest) continue
      // A new request cancels the one in flight. At the trial's pace that could
      // cancel every answer before its first word: one just sent is left to
      // write (the next tick, a second later at most, asks again).
      if (
        eagerPartialTranslate
        && !isInitialPartialRequest
        && !targetLanguagesChanged
        && runtime.controller
        && Date.now() - runtime.lastRequestedAtMs < EAGER_PARTIAL_TRANSLATE_MIN_GAP_MS
      ) continue
      runtime.hasFiredInitialRequest = true
      runtime.lastTranslateLen = scheduleDecision.nextLastTranslateLen

      const requestSignature = buildLiveTranslateRequestSignature({
        utteranceId: pendingTurn.utteranceId,
        speaker: pendingTurn.speaker,
        language: currentLang,
        text: trimmed,
        targetLanguages,
      })
      if (runtime.lastRequestSignature === requestSignature) {
        logSttDebug('partial.translate.skip_duplicate', {
          requestUtteranceId: pendingTurn.utteranceId,
          requestSpeaker: pendingTurn.speaker,
          currentLang,
          targetLanguages,
          text: trimmed,
        })
        continue
      }

      runtime.lastRequestSignature = requestSignature
      runtime.lastTargetSignature = targetLanguageSignature
      runtime.lastRequestedText = trimmed
      runtime.lastRequestedAtMs = Date.now()
      const requestSeq = runtime.latestRequestSeq + 1
      runtime.latestRequestSeq = requestSeq
      const requestPriority: TranslationPriority = {
        kind: isInitialPartialRequest ? 'initial' : 'partial',
        seq: requestSeq,
      }
      runtime.controller?.abort()
      const controller = new AbortController()
      runtime.controller = controller

      const isCurrentRequest = () => {
        const latestRuntime = pendingTurnTranslationRuntimeRef.current[pendingTurn.utteranceId]
        return Boolean(latestRuntime) && latestRuntime?.latestRequestSeq === requestSeq && !controller.signal.aborted
      }
      // Writes translations into the bubble, per language, when this request outranks what it shows.
      const applyTranslationsToPendingTurn = (
        translations: Record<string, string>,
        update?: (turn: PendingSpeakerTurn) => Partial<PendingSpeakerTurn>,
      ) => {
        const latestPendingTurn = findPendingTurnByUtteranceId(pendingTurn.utteranceId)
        if (!latestPendingTurn) return
        const latestTargetLanguages = buildTurnTargetLanguagesSnapshot(targetLanguages, currentLang)
        const filteredExisting = filterTranslationsToTargetLanguages(
          stripSourceLanguageFromTranslations(latestPendingTurn.partialTranslations, currentLang),
          latestTargetLanguages,
        )
        const filteredNew = filterTranslationsToTargetLanguages(
          stripSourceLanguageFromTranslations(translations, currentLang),
          latestTargetLanguages,
        )
        const nextTranslations = { ...filteredExisting }
        const nextPriorities = new Map(latestPendingTurn.partialTranslationPriorities)
        for (const [language, translatedText] of Object.entries(filteredNew)) {
          const currentPriority = nextPriorities.get(language)
          // Streamed pieces and the finished answer of one request replace each other.
          const sameRequest = currentPriority?.kind === requestPriority.kind && currentPriority.seq === requestPriority.seq
          if (!sameRequest && !shouldOverrideTranslationByPriority(currentPriority, requestPriority)) continue
          nextTranslations[language] = translatedText
          nextPriorities.set(language, requestPriority)
        }

        const updatedPendingTurn: PendingSpeakerTurn = {
          ...latestPendingTurn,
          ...(update ? update(latestPendingTurn) : {}),
          partialTranslations: nextTranslations,
          partialTranslationPriorities: nextPriorities,
          currentTurnPreviousState: buildCurrentTurnPreviousStatePayload(
            currentLang,
            trimmed,
            nextTranslations,
          ),
        }
        pendingTurnsBySpeakerRef.current[latestPendingTurn.speaker] = updatedPendingTurn
        if (activePartialSpeakerRef.current === latestPendingTurn.speaker) {
          partialTranslationsRef.current = nextTranslations
          setPartialTranslations(nextTranslations)
        }
        bumpPendingTurnRenderVersion()
      }

      translateViaApi(trimmed, currentLang, targetLanguages, {
        signal: controller.signal,
        currentUtteranceId: pendingTurn.utteranceId,
        // Each piece shows as the model writes it; the finished answer replaces it.
        onPartialTranslations: (translations) => {
          if (!isCurrentRequest()) return
          const latestRuntime = pendingTurnTranslationRuntimeRef.current[pendingTurn.utteranceId]
          if (latestRuntime) latestRuntime.streamingController = controller
          applyTranslationsToPendingTurn(translations)
        },
        currentTurnPreviousState: pendingTurn.currentTurnPreviousState,
        // Tail fill: keep what is already translated, add only finished sentences.
        bubbleTail: (() => {
          const tail = bubbleTailByUtteranceIdRef.current[pendingTurn.utteranceId]
            || { translatedSource: '', translations: {} }
          if (tail.translatedSource) return tail
          const previousPiece = buildPreviousBubblePiece(pendingTurn.utteranceId)
          return previousPiece ? { ...tail, ...previousPiece } : tail
        })(),
      }).then((result) => {
        const latestPendingTurn = findPendingTurnByUtteranceId(pendingTurn.utteranceId)
        const latestRuntime = pendingTurnTranslationRuntimeRef.current[pendingTurn.utteranceId]
        if (latestRuntime?.controller === controller) {
          latestRuntime.controller = null
        }
        if (latestRuntime?.streamingController === controller) {
          latestRuntime.streamingController = null
        }
        if (!latestPendingTurn) return
        if (!latestRuntime) return
        if (!shouldApplyPendingTurnPartialTranslationResponse({
          requestUtteranceId: pendingTurn.utteranceId,
          currentPendingUtteranceId: latestPendingTurn.utteranceId,
          requestSeq,
          latestRequestSeq: latestRuntime.latestRequestSeq,
          aborted: controller.signal.aborted,
        })) {
          logSttDebug('partial.translate.skip_stale', {
            requestUtteranceId: pendingTurn.utteranceId,
            currentPendingUtteranceId: latestPendingTurn.utteranceId,
            requestSpeaker: pendingTurn.speaker,
            currentSpeaker: latestPendingTurn.speaker,
            requestSeq,
            latestRequestSeq: latestRuntime.latestRequestSeq,
            aborted: controller.signal.aborted,
            text: trimmed,
          })
          return
        }

        if (result.tailFill) {
          bubbleTailByUtteranceIdRef.current[pendingTurn.utteranceId] = result.tailFill
        }
        // Fixed part + this fill + the provisional rest (display only; tailFill keeps the fixed part).
        applyTranslationsToPendingTurn(result.translations, () => ({
          originalDisplayText: result.sourceDisplayText
            ? { source: trimmed, text: result.sourceDisplayText }
            : undefined,
        }))
      })
    }
  }, [
    bumpPendingTurnRenderVersion,
    buildPreviousBubblePiece,
    connectionStatus,
    findPendingTurnByUtteranceId,
    getPendingTurnTranslationRuntime,
    effectiveTargetLanguages,
    partialTranslateTick,
    eagerPartialTranslate,
    partialTranslateIntervalMs,
    partialTranslateMode,
    partialTranslateStep,
    pendingTurnRenderVersion,
    translateViaApi,
  ])

  const toggleRecording = useCallback(() => {
    if (connectionStatus === 'ready' || connectionStatus === 'connecting') {
      void stopRecordingGracefully()
    } else {
      void startRecording()
    }
  }, [connectionStatus, startRecording, stopRecordingGracefully])

  useEffect(() => {
    return () => {
      clearConnectionErrorResetTimer()
      if (useNativeSttRef.current && isCurrentNativeSttOwner() && isTopLevelTabSwitchPending()) {
        // The whole conversations page is unmounting for a tab switch. Native
        // STT keeps running; the list re-attaches this room as a hidden
        // consumer when the conversations tab returns.
        logSttDebug('native.unmount.keep_for_tab_switch', {
          conversationId: conversationId || null,
          connectionStatus: connectionStatusRef.current,
        })
      } else if (useNativeSttRef.current && isCurrentNativeSttOwner()) {
        nativeStopRequestedRef.current = true
        logSttDebug('native.unmount.stop', {
          conversationId: conversationId || null,
          connectionStatus: connectionStatusRef.current,
        })
        void sendNativeSttCommand({
          type: 'native_stt_stop',
          payload: {
            // Room teardown is a recovery boundary. If the WebView missed
            // the native acknowledgement, a room-scoped stop can be rejected
            // as stale and leave Android recording after this hook unmounts.
            force: true,
            pendingText: '',
            pendingLanguage: 'unknown',
          },
        })
      }
      resolvePendingNativeStopAck()
      releaseCurrentNativeSttOwner()
      cleanup()
    }
  }, [clearConnectionErrorResetTimer, cleanup, conversationId, isCurrentNativeSttOwner, releaseCurrentNativeSttOwner, resolvePendingNativeStopAck, sendNativeSttCommand])

  useEffect(() => {
    const shouldStop = () => connectionStatus === 'ready' || connectionStatus === 'connecting'

    const handleOffline = () => {
      if (!shouldStop()) return
      // Stopped for the network, not by the user: it starts again when the
      // network is back in time.
      const wasListening = connectionStatus === 'ready' || sttAutoReconnect.isActive()
      void stopRecordingGracefully(false, 'offline', { keepAutoReconnect: true }).then(() => {
        sttAutoReconnect.noteOffline(wasListening)
      })
    }

    window.addEventListener('offline', handleOffline)

    return () => {
      window.removeEventListener('offline', handleOffline)
    }
  }, [connectionStatus, stopRecordingGracefully, sttAutoReconnect])

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) {
        wasBackgroundedRef.current = true
        return
      }
      if (!wasBackgroundedRef.current) return
      wasBackgroundedRef.current = false
      void recoverFromBackgroundIfNeeded()
    }

    const handlePageShow = () => {
      if (document.hidden) return
      wasBackgroundedRef.current = false
      void recoverFromBackgroundIfNeeded()
    }

    const handleFocus = () => {
      if (document.hidden) return
      void recoverFromBackgroundIfNeeded()
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('pageshow', handlePageShow)
    window.addEventListener('focus', handleFocus)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('pageshow', handlePageShow)
      window.removeEventListener('focus', handleFocus)
    }
  }, [recoverFromBackgroundIfNeeded])

  const pendingTurnsSignature = `${pendingTurnRenderVersion}\u001d${buildPendingSpeakerTurnSignature(pendingTurnsBySpeakerRef.current)}`
  const liveUtteranceLanguages = getCurrentTargetLanguages()
  const pendingTurnSnapshots = useMemo(() => {
    void pendingTurnsSignature
    return buildPendingSpeakerTurnSnapshots(pendingTurnsBySpeakerRef.current)
  }, [pendingTurnsSignature])
  const activePendingTurn = getActivePendingTurn()
  const localLiveUtterances = useMemo(() => buildLiveUtterances({
    pendingTurns: pendingTurnSnapshots,
    languages: liveUtteranceLanguages,
    viewerUserId: effectiveViewerUserId,
    viewerImage: effectiveViewerImage,
    fixedTranslationsByUtteranceId: Object.fromEntries(
      Object.entries(bubbleTailByUtteranceIdRef.current)
        .filter(([, tail]) => Boolean(tail.translatedSource))
        .map(([utteranceId, tail]) => [utteranceId, tail.translations]),
    ),
  }), [pendingTurnSnapshots, liveUtteranceLanguages, effectiveViewerUserId, effectiveViewerImage])
  useEffect(() => { livePreviewSender.setPartials(localLiveUtterances) }, [livePreviewSender, localLiveUtterances])
  const liveUtterances = useMemo(() => {
    void remotePreviewVersion
    const own = localLiveUtterances.map(u => {
      const time = remotePreviews.orderFor(viewerUserId, u.id)
      return time ? { ...u, serverCreatedAtMs: time } : u
    })
    // A line of my own from outside (a voice talk's caption) shows only while
    // this phone's own speech-to-text draws nothing: in a call the room's STT
    // is off, so the call's caption is the only live view of what I say.
    const external = (externalPreviews ?? []).filter((u) => (
      (u.speakerUserId !== viewerUserId || own.length === 0) && !utterances.some((committed) => committed.id === u.id)
    )).map((u) => {
      const knownSpeaker = utterances.find((committed) => committed.speakerUserId === u.speakerUserId)
      return knownSpeaker?.speakerImage && !u.speakerImage ? { ...u, speakerImage: knownSpeaker.speakerImage } : u
    })
    return [...own, ...remotePreviews.visible(utterances, viewerUserId), ...external].sort(compareUtteranceOrder)
  }, [externalPreviews, localLiveUtterances, remotePreviews, remotePreviewVersion, utterances, viewerUserId])
  const liveUtterance = useMemo(() => buildLiveUtterance({
    pendingTurn: activePendingTurn,
    partialTranscript: activePendingTurn?.text || partialTranscript,
    partialLang: activePendingTurn?.language || partialLang,
    partialTranslations: activePendingTurn?.partialTranslations || partialTranslations,
    languages: liveUtteranceLanguages,
    viewerUserId: effectiveViewerUserId,
    viewerImage: effectiveViewerImage,
  }), [
    activePendingTurn,
    partialLang,
    partialTranscript,
    partialTranslations,
    liveUtteranceLanguages,
    effectiveViewerUserId,
    effectiveViewerImage,
  ])

  // Reports what our TTS is saying so the STT server can pass it to Soniox as
  // agent text. A no-op when no STT session is live; the server drops it for
  // providers other than Soniox v6.
  const sendAgentText = useCallback((text: string, endOfSegment: boolean) => {
    if (useNativeSttRef.current) {
      if (!isCurrentNativeSttOwner()) return
      sendNativeSttCommand({ type: 'native_stt_agent_text', payload: { text, endOfSegment } })
      return
    }
    const socket = socketRef.current
    if (!socket || socket.readyState !== WebSocket.OPEN) return
    try {
      socket.send(JSON.stringify({ type: 'agent_text', data: { text, end_of_segment: endOfSegment } }))
    } catch { /* best-effort */ }
  }, [isCurrentNativeSttOwner, sendNativeSttCommand])

  return {
    connectionStatus,
    utterances,
    liveUtterances,
    liveUtterance,
    partialTranscript,
    volume,
    toggleRecording,
    isActive: connectionStatus !== 'idle' && connectionStatus !== 'error',
    isReady: connectionStatus === 'ready',
    isConnecting: connectionStatus === 'connecting',
    isError: connectionStatus === 'error',
    /** From a drop until speech recognition is back, or the room is paused. */
    isAutoReconnecting,
    /** Counts the reconnects that gave up and left the room paused. */
    autoReconnectPausedCount,
    isNativeSttSessionOwner: useNativeSttRef.current ? isCurrentNativeSttOwner() : false,
    partialTranslations,
    partialLang,
    usageSec,
    isLimitReached,
    usageLimitSec: normalizedUsageLimitSec,
    appendUtterances,
    submitExternalUtterance,
    refreshConversationMessages: refreshFromServerHydration,
    clearConversationHistory,
    prepareForDeletion,
    loadOlderUtterances,
    hasOlderUtterances,
    isStorageHydrated,
    persistedUtteranceCount,
    leaveNotices,
    inviteNotices,
    voiceTalkNotices,
    operatorDisclosure,
    isInitialServerHydrationPending,
    replaceConversationHistoryForQa,
    ensureSessionKey,
    startRecording,
    stopRecording: stopRecordingWithOptions,
    sendAgentText,
  }
}
