'use client'

import { memo, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type TouchEvent } from 'react'
import Image from 'next/image'
import { AnimatePresence, motion } from 'framer-motion'
import type { AppLocale } from '@/i18n'
import { getCoinCopy } from '@/i18n/coin-copy'
import { UserRound } from 'lucide-react'
import { canonicalizeTranslationLanguageCode } from '@/lib/translation-languages'
import {
  classifyChineseLanguage,
  getSiblingChineseVariant,
  listChineseVariants,
  resolveChineseVariant,
  toChineseVariant,
} from '@/lib/chinese-variant'
import { getSttLanguageDisplayName, getSttLanguageFlag } from '@/lib/stt-languages'
import LanguageFlag from '@/components/language-flag'
import FlagEmoji from '@/components/flag-emoji'
import { countryFlagEmoji, normalizeNationalityCountry } from '@/lib/nationality'
import {
  hasRenderableChatBubbleTimestamp,
  formatChatBubbleTimestampLines,
} from './chat-bubble.timestamp'
import ChatBubbleTimestamp from './ChatBubbleTimestamp'
import CopyableBubbleSurface from './CopyableBubbleSurface'
import ConversationImageBubble from './ConversationImageBubble'
import DeletedMessageForStaff from './DeletedMessageForStaff'
import VoiceCallStartedBubble from './VoiceCallStartedBubble'
import HashRushStartedBubble from './HashRushStartedBubble'
import { normalizeHashRushMessage, type HashRushMessage } from '@/lib/hash-rush-message'
import { voiceCallMessageOf, type VoiceCallMessage } from '@/lib/voice-call-message'
import { isWordlessVoiceMessage, normalizeVoiceMessage, type VoiceMessage } from '@/lib/voice-message'
import VoiceMessageBubble, { VoiceMessagePlayRow } from './VoiceMessageBubble'
import { normalizeConversationMessageImage, type ConversationMessageImage } from '@/lib/conversation-image'
import { MessageReactionScope, MessageReactionBadges } from './MessageReactions'
import { MessageRecallScope } from './MessageRecall'
import { MessageRetranslateScope } from './MessageRetranslate'
import { MessageReadReceipt } from './MessageReadReceipts'
import { MessageReplyQuote, MessageReplyScope } from './MessageReply'
import { buildMessageReplyReference } from '@/lib/message-reply'
import { messageRecallCopy } from '@/lib/message-recall'
import { isSameDeletedMessageContent, type DeletedMessageContent } from '@/lib/deleted-message-content'
import type { MessageReplyReference } from '@/lib/message-reply'
import { resolveLivePhoneDemoCopyActionCopy } from './live-phone-demo.copy-actions'
import { resolveLivePhoneDemoTtsActionCopy } from './live-phone-demo.tts-actions'
import { getSpeakerAvatar } from './speaker-avatar'
import {
  DEFAULT_BUBBLE_DISPLAY_MODE,
  type LivePhoneDemoBubbleDisplayMode,
} from './live-phone-demo.bubble-display'
import { useMonotonicBubbleSize } from './live-phone-demo.bubble-width'
import { holdLastShownTranslation } from './live-phone-demo.translation-hold'
import ChatAccountBadge from './ChatAccountBadge'
import { readAccountBadgeKind } from './chat-account-badge.logic'
import type { AccountBadgeKind } from '@/lib/account-badge'
import {
  arePlaybackKeyListsEqual,
  buildOriginalBubblePlaybackKey as buildOriginalPlaybackKey,
  buildTranslationBubblePlaybackKey as buildTranslationPlaybackKey,
  resolveBubbleTtsIndicatorState,
  type BubbleTtsIndicatorState,
} from './live-phone-demo.bubble-tts-indicator'

const CHAT_BUBBLE_TEXT_LINE_HEIGHT = 1.15
const MESSAGE_BUBBLE_MAX_WIDTH = '100%'
// The widest label a same-day relative time can show (the clock face is English everywhere).
const CHAT_BUBBLE_META_WIDEST_TIME = '59m ago'

/** 버블 텍스트 끝에 표시되는 음파 재생 중 표시 */
const BUBBLE_DOUBLE_TAP_MAX_DELAY_MS = 300
const BUBBLE_DOUBLE_TAP_MAX_DISTANCE_PX = 30
const BUBBLE_TOGGLE_GUARD_MS = 500
function ignoreSurfaceDoubleTap() {}
const BUBBLE_LONG_PRESS_DELAY_MS = 450
const BUBBLE_LONG_PRESS_CANCEL_DISTANCE_PX = 10
const BUBBLE_LONG_PRESS_CLICK_GUARD_MS = 800

/** The bubble's text surface whose box is vertically nearest `y`. */
function findNearestCopyableSurface(bubble: HTMLElement, y: number): HTMLElement | null {
  let nearest: HTMLElement | null = null
  let nearestDistance = Infinity
  for (const surface of Array.from(bubble.querySelectorAll<HTMLElement>('[data-copyable-bubble]'))) {
    const rect = surface.getBoundingClientRect()
    const distance = y < rect.top ? rect.top - y : y > rect.bottom ? y - rect.bottom : 0
    if (distance < nearestDistance) {
      nearest = surface
      nearestDistance = distance
    }
  }
  return nearest
}

function SpeakingIndicator({ label }: { label: string }) {
  return (
    <span
      className="ms-1.5 inline-flex items-end gap-[2px] align-middle"
      style={{ height: '13px' }}
      aria-label={label}
    >
      {[0, 0.15, 0.3].map((delay, i) => (
        <motion.span
          key={i}
          className="block w-[2.5px] rounded-full bg-sky-400"
          animate={{ height: ['30%', '100%', '30%'] }}
          transition={{
            duration: 0.6,
            repeat: Infinity,
            delay,
            ease: 'easeInOut',
          }}
          style={{ height: '30%' }}
        />
      ))}
    </span>
  )
}

const TTS_INDICATOR_BAR_DELAYS_S = [0, 0.15, 0.3]

/** TTS requested / queued / synthesizing: the resting "…" of the bars, static. */
function TtsPendingIndicator({ label }: { label: string }) {
  return (
    <span
      data-bubble-tts-indicator="pending"
      role="img"
      className="ms-1.5 inline-flex items-end gap-[2px] align-middle"
      style={{ height: '13px' }}
      aria-label={label}
    >
      {TTS_INDICATOR_BAR_DELAYS_S.map((delay) => (
        <span key={delay} className="block w-[2.5px] rounded-full bg-sky-400" style={{ height: '30%' }} />
      ))}
    </span>
  )
}

/** Audio actually playing: the bars move (CSS scaleY, see globals.css). */
function TtsPlayingIndicator({ label }: { label: string }) {
  return (
    <span
      data-bubble-tts-indicator="playing"
      role="img"
      className="ms-1.5 inline-flex items-end gap-[2px] align-middle"
      style={{ height: '13px' }}
      aria-label={label}
    >
      {TTS_INDICATOR_BAR_DELAYS_S.map((delay) => (
        <span
          key={delay}
          className="mingle-tts-playing-bar block h-full w-[2.5px] rounded-full bg-sky-400"
          style={{ animationDelay: `${delay}s` }}
        />
      ))}
    </span>
  )
}

function BubbleTtsIndicator({
  state,
  playingLabel,
  preparingLabel,
}: {
  state: BubbleTtsIndicatorState | null
  playingLabel: string
  preparingLabel: string
}) {
  if (state === 'playing') return <TtsPlayingIndicator label={playingLabel} />
  if (state === 'pending') return <TtsPendingIndicator label={preparingLabel} />
  if (state === 'speaking') return <SpeakingIndicator label={playingLabel} />
  return null
}

// How long a stored message may go without any translation before its empty
// language rows are dropped instead of showing "…" forever.
const STALE_UNTRANSLATED_MS = 60_000

export interface Utterance {
  // The sender unsent this message; it renders as a "deleted message"
  // placeholder and carries no text, translations or photo.
  recalled?: boolean
  // Staff only: what the unsent message said, shown under the placeholder's words.
  deletedContent?: DeletedMessageContent
  // The viewer sent this message, as confirmed by the server. Unlike
  // speakerUserId it is also set for turns sent while the room was solo.
  sentByViewer?: boolean
  image?: ConversationMessageImage
  // This message announces a voice talk that started: it renders as a card
  // with a Join button instead of text.
  voiceCall?: VoiceCallMessage
  /** A recording to play (see voice-message.ts). */
  voiceMessage?: VoiceMessage
  // A Hash Rush game that started: the same kind of card.
  hashRush?: HashRushMessage
  /** Said in a voice talk: only this viewer and the others with interpretation on see it. */
  voiceCaption?: true
  id: string
  speaker?: string
  speakerAvatarSeed?: string
  speakerAvatarIndex?: number
  // The real sender name for a shared-room message. This is deliberately
  // separate from `speaker`, which is a solo-room diarization label.
  speakerName?: string | null
  // The real account that sent this message, if known — distinct from
  // `speaker`, which is a free-text diarization label used within one
  // solo session. Lets the bubble tell "mine" from "theirs" in a room
  // shared by more than one real account.
  speakerUserId?: string | null
  // The sender's real uploaded profile photo. Populated only once the room
  // has 2+ real members — a real photo (not the generated animal avatar) is
  // what makes a shared room read as "a conversation with a person" rather
  // than a solo interpreter session.
  speakerImage?: string | null
  // The sender's 국적 (ISO 3166-1 alpha-2): the flag on the avatar. A person's
  // flag is always their nationality, never a language (owner, 2026-12-11).
  speakerCountry?: string | null
  // The sender's account badge ('operator' = run by HashChat staff, 'official'
  // = the HashChat team's account), shown next to speakerName. Comes from
  // hydration, committed live utterances and live previews (the latter from
  // the sender's signed writer token).
  speakerBadge?: AccountBadgeKind | null
  originalText: string
  // The original rendered in the script of its Chinese variant (Traditional
  // for zh-TW, Simplified for zh-CN), supplied by the server when that
  // differs from the recognized text. Display-only: `originalText` stays the
  // identity used for matching, dedupe and persistence.
  originalDisplayText?: string
  originalLang: string
  sourceLanguagesMixed?: boolean
  sourceTextHasForeignScript?: boolean
  targetLanguages?: string[]
  translations: Record<string, string>
  translationFinalized?: Record<string, boolean>
  // Per language, the leading part of an interim translation that will not
  // change any more (tail translation of an open bubble). Shown like a final
  // translation and read aloud piece by piece.
  translationFixed?: Record<string, string>
  // 'unbilled': sent with no Hash, delivered without translations.
  translationStatus?: 'pending' | 'retrying' | 'unbilled'
  createdAtMs?: number
  serverCreatedAtMs?: number
  serverMessageId?: string
  // Server-clock storage time; see ConversationHydrationUtterance.
  serverPersistedAtMs?: number
  // Snapshot of the message this one replies to (see message-reply.ts).
  replyTo?: MessageReplyReference
}

interface ChatBubbleProps {
  utterance: Utterance
  uiLocale: string
  preferredDisplayLanguage?: string | null
  preferredDisplayLanguages?: readonly string[]
  defaultDisplayLanguage?: string | null
  languageOrder?: readonly string[]
  /**
   * Room languages only another member picked. Their translations never
   * render for this viewer (rows, language buttons, copy text).
   */
  hiddenLanguages?: readonly string[]
  isDraft?: boolean
  onPlayOriginal?: (utterance: Utterance) => void
  onPlayTranslation?: (utterance: Utterance, language: string, text: string) => void
  bubbleTextClassName?: string
  /** Staff view (operator tool): a message its sender deleted, still shown to staff in another color. */
  deletedForOthers?: boolean
  /**
   * Pre-split single TTS key (legacy UI): renders the original animated
   * indicator for requested and playing alike.
   */
  speakingPlaybackKey?: string
  /** Keys whose TTS is requested, queued or synthesizing: static "…". */
  pendingPlaybackKeys?: readonly string[]
  /** Key whose audio is actually playing: animated bars. */
  playingPlaybackKey?: string
  shouldAnimateEntrance?: boolean
  /**
   * The current viewer's own account id. When it matches the utterance's
   * `speakerUserId`, the bubble renders on the right (avatar after the
   * bubble) instead of the room's default left-anchored layout — used by
   * rooms with more than one real member. Omitted (or non-matching) keeps
   * today's solo-room layout exactly as-is.
   */
  viewerUserId?: string | null
  /**
   * Opens the given real account's profile. Called when the viewer taps
   * an identified member's avatar in a shared room. The profile surface
   * resolves the viewer's own id through `/profile` and another member's id
   * through `/users/{id}`, so both directions use the same callback.
   */
  onOpenProfile?: (userId: string) => void
  bubbleDisplayMode?: LivePhoneDemoBubbleDisplayMode
  /**
   * The previous row is a message from the same speaker, so this bubble
   * continues their run: no name or photo again, just the bubble under the
   * first one (an empty column keeps it aligned).
   */
  isGroupContinuation?: boolean
}

function normalizeLanguageCode(rawLanguage: string): string {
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

type DisplayLanguageUtterance = Pick<
  Utterance,
  'originalLang' | 'originalText' | 'targetLanguages' | 'translations' | 'translationFinalized'
>

/**
 * One display-language key for every surface (web bubble, native PiP,
 * latest-message preview). Keys are lower-case catalog codes; a Chinese key
 * is always zh-cn or zh-tw, never a bare zh, so zh / zh-CN / zh-cn / zh-Hans
 * collapse into one row, button and flag.
 */
export type DisplayLanguageResolver = {
  /** Display language of the original: zh-CN / zh-TW for any Chinese original. */
  originalLanguage: string
  originalKey: string
  keyOf: (rawLanguage: string | null | undefined, text?: string | null) => string
  /** The code handed to renderers for a key (canonical casing for Chinese). */
  displayCodeOf: (rawLanguage: string, key?: string) => string
}

function listUtteranceLanguageCandidates(utterance: DisplayLanguageUtterance): string[] {
  return [
    ...(utterance.targetLanguages || []),
    ...Object.keys(utterance.translations || {}),
    ...Object.keys(utterance.translationFinalized || {}),
  ]
}

export function resolveOriginalDisplayLanguage(
  originalLanguage: string,
  candidateLanguages: readonly string[] = [],
  roomLanguageOrder: readonly string[] = [],
  originalText?: string | null,
): string {
  const chinese = classifyChineseLanguage(originalLanguage)
  if (chinese === 'zh-CN' || chinese === 'zh-TW') return chinese
  if (chinese !== 'zh') return originalLanguage

  // A generic zh original (legacy rows, spectate/share snapshots). A single
  // Chinese variant among the translations was most likely produced for the
  // other variant, so the original is its sibling (weak tie-breaker only).
  const translatedVariants = listChineseVariants(candidateLanguages)
  return resolveChineseVariant({
    language: 'zh',
    text: originalText,
    candidates: roomLanguageOrder.length > 0 ? roomLanguageOrder : candidateLanguages,
    fallback: translatedVariants.length === 1 ? getSiblingChineseVariant(translatedVariants[0]) : null,
  })
}

export function createDisplayLanguageResolver(
  utterance: DisplayLanguageUtterance,
  languageOrder: readonly string[] = [],
): DisplayLanguageResolver {
  const originalLanguage = resolveOriginalDisplayLanguage(
    utterance.originalLang,
    listUtteranceLanguageCandidates(utterance),
    languageOrder,
    utterance.originalText,
  )
  const originalKey = normalizeTranslationLanguageKey(originalLanguage)
  const rawOriginalKey = (utterance.originalLang || '').trim().toLowerCase()
  const originalVariant = toChineseVariant(originalLanguage)
  const variantCandidates = [...languageOrder, ...(utterance.targetLanguages || [])]

  const resolveGenericChineseKey = (text: string | null | undefined): string => {
    if (originalVariant) {
      // A generic zh value next to a Chinese original is either a copy of the
      // original or the translation meant for the sibling variant.
      return resolveChineseVariant({
        language: 'zh',
        text,
        preferScript: true,
        candidates: variantCandidates.filter((language) => toChineseVariant(language) !== originalVariant),
        fallback: originalVariant,
      }).toLowerCase()
    }
    return resolveChineseVariant({
      language: 'zh',
      text,
      preferScript: true,
      candidates: variantCandidates,
    }).toLowerCase()
  }

  const keyOf = (rawLanguage: string | null | undefined, text?: string | null): string => {
    const language = (rawLanguage || '').trim()
    if (!language) return ''
    if (rawOriginalKey && language.toLowerCase() === rawOriginalKey) return originalKey
    const chinese = classifyChineseLanguage(language)
    if (chinese === 'zh-CN' || chinese === 'zh-TW') return chinese.toLowerCase()
    if (chinese === 'zh') {
      const value = text ?? utterance.translations?.[language]
      return resolveGenericChineseKey(typeof value === 'string' ? value : null)
    }
    return normalizeTranslationLanguageKey(language)
  }

  const displayCodeOf = (rawLanguage: string, key = keyOf(rawLanguage)): string => {
    if (key === originalKey) return originalLanguage
    if (key === 'zh-cn') return 'zh-CN'
    if (key === 'zh-tw') return 'zh-TW'
    return (rawLanguage || '').trim()
  }

  return { originalLanguage, originalKey, keyOf, displayCodeOf }
}

/** The original as it should be read: in its Chinese variant's script when the server supplied one. */
export function resolveOriginalDisplayText(utterance: Pick<Utterance, 'originalText' | 'originalDisplayText'>): string {
  const displayText = utterance.originalDisplayText
  return typeof displayText === 'string' && displayText.trim() ? displayText : utterance.originalText
}

function getOriginalLanguageBadgeLabel(rawLanguage: string): string {
  const normalized = normalizeLanguageCode(rawLanguage)
  if (!normalized || normalized === 'unknown') {
    return '❓'
  }
  return rawLanguage
}

/**
 * A key that can only be a copy of the original, never a deliberate
 * same-language rendering: a bare `zh` key, or any key of a legacy generic
 * `zh` original. Mixed-language speech keeps its same-language bubble
 * (e.g. a ko original with a full-Korean `ko` rendering) otherwise.
 */
function isGenericChineseOriginalAlias(
  rawLanguage: string,
  utterance: DisplayLanguageUtterance,
): boolean {
  return classifyChineseLanguage(rawLanguage) === 'zh'
    || classifyChineseLanguage(utterance.originalLang) === 'zh'
}

function normalizeEchoComparisonText(text: string): string {
  return text.normalize('NFC').replace(/\s+/g, ' ').trim()
}

/**
 * A mixed-language original keeps its same-language row only when that row
 * says something new. When the model returns the original unchanged (e.g.
 * "이거 deadline이 언제까지였지?" with "deadline" kept in Latin script), the row
 * just repeats the source line.
 */
function isSameLanguageEchoOfOriginal(
  utterance: Pick<Utterance, 'originalText' | 'originalDisplayText' | 'translations'>,
  rawLanguage: string,
): boolean {
  const translated = utterance.translations?.[rawLanguage]
  if (typeof translated !== 'string' || !translated.trim()) return false
  const rendered = normalizeEchoComparisonText(translated)
  return [utterance.originalText, utterance.originalDisplayText]
    .some((original) => typeof original === 'string' && normalizeEchoComparisonText(original) === rendered)
}

export function buildTargetLanguagesForUtterance(
  utterance: Utterance,
  languageOrder: readonly string[] = [],
  resolver: DisplayLanguageResolver = createDisplayLanguageResolver(utterance, languageOrder),
  hiddenLanguages: readonly string[] = [],
): string[] {
  const keepSourceLanguageBubble = (
    utterance.sourceLanguagesMixed === true
    || utterance.sourceTextHasForeignScript === true
  )
  const targetLanguages: string[] = []
  const seen = new Set<string>()
  const hiddenKeys = new Set(hiddenLanguages.map((language) => resolver.keyOf(language)))

  const pushLanguage = (rawLanguage: string) => {
    const language = (rawLanguage || '').trim()
    if (!language) return
    const key = resolver.keyOf(language)
    if (!key) return
    if (
      key === resolver.originalKey
      && (
        !keepSourceLanguageBubble
        || isGenericChineseOriginalAlias(language, utterance)
        || isSameLanguageEchoOfOriginal(utterance, language)
      )
    ) {
      return
    }
    if (seen.has(key) || hiddenKeys.has(key)) return
    seen.add(key)
    targetLanguages.push(resolver.displayCodeOf(language, key))
  }

  for (const language of utterance.targetLanguages || []) pushLanguage(language)
  for (const language of Object.keys(utterance.translations || {})) pushLanguage(language)
  for (const language of Object.keys(utterance.translationFinalized || {})) pushLanguage(language)

  return targetLanguages
}

function buildLanguageOptionsForUtterance(
  resolver: DisplayLanguageResolver,
  targetLanguages: readonly string[],
  languageOrder?: readonly string[],
): string[] {
  const originalLanguage = resolver.originalLanguage
  const availableByKey = new Map<string, string>()
  for (const language of [originalLanguage, ...targetLanguages]) {
    const key = resolver.keyOf(language)
    if (key && !availableByKey.has(key)) availableByKey.set(key, language)
  }

  const options: string[] = []
  const seen = new Set<string>()
  const pushLanguage = (rawLanguage: string, fromRoomOrder: boolean) => {
    const language = (rawLanguage || '').trim()
    if (!language) return
    const key = resolver.keyOf(language) || language.toLowerCase()
    if (seen.has(key)) return
    const available = availableByKey.get(key)
    // A room's Chinese variant that is neither the original, a turn target
    // nor translated would stay an empty button forever.
    if (!available && fromRoomOrder && classifyChineseLanguage(language)) return
    seen.add(key)
    options.push(available || language)
  }

  if (languageOrder?.length) {
    for (const language of languageOrder) pushLanguage(language, true)
    for (const language of targetLanguages) pushLanguage(language, false)
    pushLanguage(originalLanguage, false)
  } else {
    pushLanguage(originalLanguage, false)
    for (const language of targetLanguages) pushLanguage(language, false)
  }

  return options
}

function buildCombinedUtteranceCopyText(
  originalFlag: string,
  originalText: string,
  translationEntries: Array<{ lang: string, text: string }>,
): string {
  const lines = [`${originalFlag} ${originalText}`]

  for (const entry of translationEntries) {
    lines.push(`${getSttLanguageFlag(entry.lang)} ${entry.text}`)
  }

  return lines.join('\n')
}

export type DisplayTranslation = {
  text: string
  finalized: boolean | undefined
}

/**
 * The translation for a display language. When several raw keys collapse
 * into that language (zh, zh-cn, zh-CN), the finalized one wins, then the
 * newest (last inserted) one with text.
 */
export function findDisplayTranslation(
  utterance: Pick<Utterance, 'translations' | 'translationFinalized'>,
  language: string,
  resolver: DisplayLanguageResolver,
): DisplayTranslation {
  const targetKey = resolver.keyOf(language)
  if (!targetKey) return { text: '', finalized: undefined }

  const finalizedRecord = utterance.translationFinalized || {}
  const findFinalized = (rawKey: string): boolean | undefined => {
    if (Object.prototype.hasOwnProperty.call(finalizedRecord, rawKey)) return finalizedRecord[rawKey]
    const alias = Object.keys(finalizedRecord).find((key) => resolver.keyOf(key) === targetKey)
    return alias ? finalizedRecord[alias] : undefined
  }

  let best: (DisplayTranslation & { rank: number }) | null = null
  for (const [rawKey, value] of Object.entries(utterance.translations || {})) {
    if (typeof value !== 'string' || !value.trim()) continue
    if (resolver.keyOf(rawKey, value) !== targetKey) continue
    const finalized = findFinalized(rawKey)
    const rank = finalized === false ? 1 : 2
    if (!best || rank >= best.rank) best = { text: value, finalized, rank }
  }
  if (best) return { text: best.text, finalized: best.finalized }

  const finalizedAlias = Object.keys(finalizedRecord).find((key) => resolver.keyOf(key) === targetKey)
  return { text: '', finalized: finalizedAlias ? finalizedRecord[finalizedAlias] : undefined }
}

export function findLanguageRecordValue<T>(
  record: Record<string, T> | undefined,
  language: string,
  resolver?: DisplayLanguageResolver,
): T | undefined {
  if (!record) return undefined

  const keyOf = resolver
    ? (key: string) => resolver.keyOf(key, typeof record[key] === 'string' ? record[key] as string : null)
    : normalizeTranslationLanguageKey
  const targetKey = resolver ? resolver.keyOf(language) : normalizeTranslationLanguageKey(language)
  const matchingKeys = Object.keys(record).filter((key) => keyOf(key) === targetKey)
  // Prefer the newest non-empty alias when several raw keys collapse into one.
  for (let index = matchingKeys.length - 1; index >= 0; index -= 1) {
    const value = record[matchingKeys[index]]
    if (typeof value !== 'string' || value.trim()) return value
  }
  return matchingKeys.length ? record[matchingKeys[matchingKeys.length - 1]] : undefined
}

export function resolveInitialDisplayLanguage(
  preferredLanguages: readonly string[] | null | undefined,
  explicitDisplayLanguage: string | null | undefined,
  originalLanguage: string,
  targetLanguages: readonly string[],
  roomLanguageOrder: readonly string[] = [],
  resolver: DisplayLanguageResolver = createDisplayLanguageResolver({
    originalLang: originalLanguage,
    originalText: '',
    targetLanguages: [...targetLanguages],
    translations: {},
  }, roomLanguageOrder),
): string {
  const availableLanguages = [originalLanguage, ...targetLanguages]
  const findAvailableLanguage = (rawLanguage: string | null | undefined) => {
    const languageKey = resolver.keyOf(rawLanguage || '')
    if (!languageKey) return null
    return availableLanguages.find((language) => resolver.keyOf(language) === languageKey) || null
  }

  const explicitMatch = findAvailableLanguage(explicitDisplayLanguage)
  if (explicitMatch) {
    return explicitMatch
  }

  const originalKey = resolver.keyOf(originalLanguage)
  for (const preferredLanguage of preferredLanguages || []) {
    const preferredKey = resolver.keyOf(preferredLanguage)
    if (!preferredKey) continue

    if (preferredKey === originalKey) {
      return originalLanguage
    }

    const roomLanguage = roomLanguageOrder.find((language) => resolver.keyOf(language) === preferredKey)
    if (!roomLanguage) continue

    const roomLanguageMatch = findAvailableLanguage(roomLanguage)
    if (roomLanguageMatch) {
      return roomLanguageMatch
    }
  }

  for (const roomLanguage of roomLanguageOrder) {
    const roomLanguageMatch = findAvailableLanguage(roomLanguage)
    if (roomLanguageMatch) {
      return roomLanguageMatch
    }
  }

  return availableLanguages[0] || originalLanguage
}

export function resolveSelectedBubbleLanguage(messageId: string, automaticLanguage: string,
  selection: { messageId: string; language: string } | null): string {
  return selection?.messageId === messageId ? selection.language : automaticLanguage
}

function ChatLanguageBadge({
  lang,
  isOriginal = false,
  isSelected = false,
  variant = 'circle',
  uiLocale,
  originalLanguageLabel,
  translationLanguageLabel,
  onSelect,
}: {
  lang: string
  isOriginal?: boolean
  isSelected?: boolean
  variant?: 'circle' | 'icon'
  uiLocale: string
  originalLanguageLabel: string
  translationLanguageLabel: string
  onSelect?: () => void
}) {
  const languageLabel = getSttLanguageDisplayName(lang, uiLocale)
    || (isOriginal ? getOriginalLanguageBadgeLabel(lang) : lang)
  const isIconVariant = variant === 'icon'

  return (
    <button
      type="button"
      data-chat-language-badge
      data-chat-language={lang}
      data-chat-language-role={isOriginal ? 'original' : 'translation'}
      data-chat-language-badge-variant={variant}
      aria-label={`${isOriginal ? originalLanguageLabel : translationLanguageLabel}: ${languageLabel}`}
      aria-pressed={isSelected}
      title={languageLabel}
      onPointerDown={(event) => event.stopPropagation()}
      onTouchStart={(event) => event.stopPropagation()}
      onTouchEnd={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation()
        onSelect?.()
      }}
      className={isIconVariant
        // 36px wide per flag, and the touch area reaches 8px above and below
        // the 20px line (the ::before), so a flag between two others is easy to hit.
        ? "relative inline-flex h-5 w-9 shrink-0 items-center justify-center bg-transparent p-0 align-middle text-[17px] leading-none before:absolute before:inset-x-0 before:-inset-y-2 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/80 focus-visible:ring-offset-1"
        : 'relative inline-flex h-[30px] w-[42px] shrink-0 items-center justify-center bg-transparent p-0 align-middle text-[17px] leading-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/80 focus-visible:ring-offset-1'}
    >
      <span
        data-chat-language-badge-visual
        aria-hidden="true"
        className={isIconVariant
          ? `pointer-events-none relative box-border inline-flex h-[18px] w-[18px] items-center justify-center bg-transparent text-[17px] leading-none transition-transform active:scale-95 ${isSelected ? 'border-b-2 border-amber-400' : ''}`
          : `pointer-events-none relative inline-flex h-[30px] w-[30px] items-center justify-center rounded-full border bg-white text-[17px] leading-none shadow-[0_2px_7px_rgba(15,23,42,0.12)] transition-transform active:scale-95 ${
            isSelected
              ? 'border-amber-400 ring-1 ring-amber-200/80'
              : 'border-gray-200/80'
          }`}
      >
        <LanguageFlag language={lang} className="text-[17px] leading-none" />
        {isOriginal && (
          <span
            data-original-language-quote-badge
            aria-hidden="true"
            className={`absolute ${isIconVariant ? '-end-1 -top-1 h-[10px] w-[10px]' : '-end-1 -top-1 h-[12px] w-[12px]'} inline-flex items-center justify-center overflow-hidden rounded-full border border-white bg-white text-black shadow-[0_1px_3px_rgba(15,23,42,0.18)]`}
          >
            <Image
              data-original-language-quote-icon
              aria-hidden="true"
              src="/chat/original-language-quote.png"
              alt=""
              width={isIconVariant ? 10 : 12}
              height={isIconVariant ? 10 : 12}
              className={isIconVariant ? 'h-[9px] w-[9px] object-contain' : 'h-[11px] w-[11px] object-contain'}
              unoptimized
            />
          </span>
        )}
      </span>
    </button>
  )
}

interface ExpandedChatBubbleRowProps {
  utterance: Utterance
  lang: string
  text: string
  isOriginal: boolean
  isDraft: boolean
  translationState?: 'interim' | 'final'
  bubbleTextClassName: string
  copyActionCopy: ReturnType<typeof resolveLivePhoneDemoCopyActionCopy>
  ttsActionCopy: ReturnType<typeof resolveLivePhoneDemoTtsActionCopy>
  allText: string
  uiLocale: string
  originalLanguageLabel: string
  translationLanguageLabel: string
  isSelected: boolean
  showDivider: boolean
  speakingPlaybackKey?: string
  pendingPlaybackKeys?: readonly string[]
  playingPlaybackKey?: string
  onPlayOriginal?: (utterance: Utterance) => void
  onPlayTranslation?: (utterance: Utterance, language: string, text: string) => void
  onSelectLanguage?: (language: string) => void
  /** Set when the bubble itself handles the double tap (fold); the row then does nothing on it. */
  onDoubleTap?: () => void
}

function ExpandedChatBubbleRow({
  utterance,
  lang,
  text,
  isOriginal,
  isDraft,
  translationState,
  bubbleTextClassName,
  copyActionCopy,
  ttsActionCopy,
  allText,
  uiLocale,
  originalLanguageLabel,
  translationLanguageLabel,
  isSelected,
  showDivider,
  speakingPlaybackKey,
  pendingPlaybackKeys,
  playingPlaybackKey,
  onPlayOriginal,
  onPlayTranslation,
  onSelectLanguage,
  onDoubleTap,
}: ExpandedChatBubbleRowProps) {
  const hasText = Boolean(text.trim())
  const rowPlaybackKey = isOriginal
    ? buildOriginalPlaybackKey(utterance.id, utterance.originalLang)
    : buildTranslationPlaybackKey(utterance.id, lang)
  const ttsIndicatorState = resolveBubbleTtsIndicatorState(rowPlaybackKey, {
    speakingPlaybackKey,
    pendingPlaybackKeys,
    playingPlaybackKey,
  })
  const textClassName = isOriginal
    ? `${bubbleTextClassName} ${isDraft ? 'text-gray-400' : 'text-gray-900'}`
    : `${bubbleTextClassName} ${translationState === 'interim' ? 'text-gray-500' : 'text-gray-700'}`
  const bubbleBody = (
    <p
      data-expanded-bubble-content
      style={{ lineHeight: CHAT_BUBBLE_TEXT_LINE_HEIGHT }}
      className={`${textClassName} min-w-0 whitespace-pre-wrap break-words`}
    >
      <span
        data-expanded-bubble-meta
        className="me-1.5 inline-flex align-middle whitespace-nowrap"
      >
        <ChatLanguageBadge
          lang={lang}
          isOriginal={isOriginal}
          isSelected={isSelected}
          variant="icon"
          uiLocale={uiLocale}
          originalLanguageLabel={originalLanguageLabel}
          translationLanguageLabel={translationLanguageLabel}
          onSelect={() => onSelectLanguage?.(lang)}
        />
      </span>
      {hasText ? (
        <span data-expanded-bubble-text dir="auto" className="align-middle">
          {text}
          <BubbleTtsIndicator
            state={ttsIndicatorState}
            playingLabel={copyActionCopy.playingIndicatorLabel}
            preparingLabel={ttsActionCopy.preparingIndicatorLabel}
          />
          {isOriginal && isDraft && (
            <span className="ms-0.5 inline-block h-3 w-1 rounded-full bg-amber-400 align-middle animate-pulse" />
          )}
        </span>
      ) : (
        <span
          data-interim-translation-cursor
          className="inline-flex h-4 items-center gap-0.5 align-middle"
        >
          <span className="h-1 w-1 animate-bounce rounded-full bg-amber-400" style={{ animationDelay: '0ms' }} />
          <span className="h-1 w-1 animate-bounce rounded-full bg-amber-400" style={{ animationDelay: '150ms' }} />
          <span className="h-1 w-1 animate-bounce rounded-full bg-amber-400" style={{ animationDelay: '300ms' }} />
        </span>
      )}
    </p>
  )
  const bubbleSurfaceClassName = 'block min-w-0 w-full rounded-xl bg-transparent px-0 py-0 shadow-none'
  const bubble = hasText ? (
    <CopyableBubbleSurface
      {...(isOriginal ? { 'data-original-bubble-body': true } : { 'data-translation-bubble-body': true })}
      text={text}
      allText={allText}
      copyBubbleLabel={copyActionCopy.copyBubbleLabel}
      copyAllBubblesLabel={copyActionCopy.copyAllBubblesLabel}
      playPronunciationLabel={isOriginal && isDraft ? undefined : ttsActionCopy.playPronunciationLabel}
      onPlayPronunciation={isOriginal
        ? (!isDraft ? (() => onPlayOriginal?.(utterance)) : undefined)
        : (() => onPlayTranslation?.(utterance, lang, text))}
      retranslateLanguage={!isOriginal && translationState === 'final' ? lang : undefined}
      onDoubleTap={onDoubleTap}
      className={bubbleSurfaceClassName}
    >
      {bubbleBody}
    </CopyableBubbleSurface>
  ) : (
    <div
      {...(isOriginal ? { 'data-original-bubble-body': true } : { 'data-translation-bubble-body': true })}
      data-translation-state={translationState}
      className={bubbleSurfaceClassName}
    >
      {bubbleBody}
    </div>
  )

  return (
    <>
      {showDivider && (
        <div
          data-expanded-bubble-divider
          aria-hidden="true"
          className="my-0.5 h-px w-full bg-gray-200/60"
        />
      )}
      <div
        data-expanded-chat-bubble-row
        data-translation-state={translationState}
        className="w-full min-w-0 py-0.5"
      >
        <div
          data-expanded-bubble-content-wrapper
          data-display-language={lang}
          data-translation-state={isOriginal ? undefined : translationState}
          className="min-w-0 flex-1"
        >
          {bubble}
        </div>
      </div>
    </>
  )
}

function isOnVoicePlayRow(target: EventTarget): boolean {
  return target instanceof Element && Boolean(target.closest('[data-voice-message]'))
}

function ChatBubble({
  utterance,
  uiLocale,
  preferredDisplayLanguage,
  preferredDisplayLanguages,
  defaultDisplayLanguage,
  languageOrder,
  hiddenLanguages,
  isDraft = false,
  onPlayOriginal,
  onPlayTranslation,
  bubbleTextClassName = 'text-sm',
  deletedForOthers = false,
  speakingPlaybackKey,
  pendingPlaybackKeys,
  playingPlaybackKey,
  shouldAnimateEntrance = true,
  viewerUserId,
  onOpenProfile,
  bubbleDisplayMode = DEFAULT_BUBBLE_DISPLAY_MODE,
  isGroupContinuation = false,
}: ChatBubbleProps) {
  const isRecalled = utterance.recalled === true
  const messageImage = isRecalled ? null : normalizeConversationMessageImage(utterance.image)
  const voiceRecording = isRecalled ? undefined : normalizeVoiceMessage(utterance.voiceMessage)
  // Once its words are written down it is a text bubble with the recording on top.
  const wordlessVoice = isWordlessVoiceMessage(utterance) ? voiceRecording : undefined
  const voiceCallMessage = isRecalled ? null : voiceCallMessageOf(utterance)
  const hashRushMessage = isRecalled ? null : normalizeHashRushMessage(utterance.hashRush)
  // A card (a call or a game that started), not text: no language row, no controls.
  const announcementCard = !!voiceCallMessage || !!hashRushMessage
  const isOwnMessage = Boolean(
    viewerUserId && utterance.speakerUserId && utterance.speakerUserId === viewerUserId,
  )
  // A real, identified account only exists once speakerUserId is populated
  // — the server only sets it once the room has 2+ real members, so this
  // doubles as "is this a shared-room bubble" without a separate prop.
  const isSharedRoomMember = Boolean(utterance.speakerUserId)
  const isCounterpartMessage = isSharedRoomMember && !isOwnMessage
  const canOpenSpeakerProfile = isSharedRoomMember && typeof onOpenProfile === 'function'
  const speakerName = utterance.speakerName?.trim() || ''
  // Labels the sender's NAME, so it follows the same shared-room gate.
  const speakerBadge = isSharedRoomMember ? readAccountBadgeKind(utterance.speakerBadge) : null
  const displayLanguageResolver = createDisplayLanguageResolver(utterance, languageOrder)
  const displayLanguageKey = displayLanguageResolver.keyOf
  const originalDisplayLanguage = displayLanguageResolver.originalLanguage
  const originalDisplayText = resolveOriginalDisplayText(utterance)
  const flag = getSttLanguageFlag(originalDisplayLanguage)
  const speakerCountry = normalizeNationalityCountry(utterance.speakerCountry)
  // Only a voice with no account behind it (a solo session's diarized speaker)
  // keeps the language it spoke in; an account shows its nationality or nothing.
  const avatarFlagLanguage = utterance.speakerUserId ? null : originalDisplayLanguage
  const originalLanguageBadgeLabel = getOriginalLanguageBadgeLabel(originalDisplayLanguage)
  const avatar = getSpeakerAvatar(
    utterance.speaker,
    utterance.speakerAvatarSeed,
    utterance.speakerAvatarIndex,
  )
  const speakerLabel = (utterance.speaker || '').trim() || 'speaker'
  const copyActionCopy = resolveLivePhoneDemoCopyActionCopy(uiLocale)
  const ttsActionCopy = resolveLivePhoneDemoTtsActionCopy(uiLocale)
  const lastBubbleTapRef = useRef<{ time: number, x: number, y: number } | null>(null)
  const lastBubbleToggleAtRef = useRef(0)
  const bubbleLongPressRef = useRef<{ x: number, y: number, timer: ReturnType<typeof setTimeout> } | null>(null)
  const suppressBubbleClickUntilRef = useRef(0)
  const [isBubbleExpanded, setIsBubbleExpanded] = useState(
    bubbleDisplayMode === 'expanded',
  )
  // The room's setting changed: taken in this same render, not in an effect a
  // commit later, so every row already has its new height when the room places
  // the view (it left a view that followed the latest message far above the
  // end, QA 12-12).
  const [syncedBubbleDisplayMode, setSyncedBubbleDisplayMode] = useState(bubbleDisplayMode)
  if (syncedBubbleDisplayMode !== bubbleDisplayMode) {
    setSyncedBubbleDisplayMode(bubbleDisplayMode)
    setIsBubbleExpanded(bubbleDisplayMode === 'expanded')
  }
  // The two layouts are separate elements that overlap while they cross-fade.
  const expandedBubbleRef = useRef<HTMLDivElement | null>(null)
  const collapsedBubbleRef = useRef<HTMLDivElement | null>(null)
  useMonotonicBubbleSize(
    utterance.id,
    `${bubbleTextClassName}|${isBubbleExpanded ? 'expanded' : 'collapsed'}`,
    isBubbleExpanded ? expandedBubbleRef : collapsedBubbleRef,
  )
  // Keep target language list fixed per utterance so language toggles
  // do not retroactively add/remove bubbles on old messages.
  const targetLangs = buildTargetLanguagesForUtterance(
    utterance,
    languageOrder,
    displayLanguageResolver,
    hiddenLanguages,
  )
  // Sent with no Hash: delivered without translations, so the empty language
  // rows are dropped instead of waiting forever on "…".
  const isUnbilled = utterance.translationStatus === 'unbilled' && !isRecalled
  // The server does not keep that state: a stored message that still has no
  // translation a minute after it was sent is never getting one (no Hash, or a
  // failed provider), for its sender after a reload and for everyone else.
  const mayGoStaleUntranslated = !isDraft && !isRecalled && !isUnbilled
    && utterance.translationStatus === undefined
    && typeof utterance.createdAtMs === 'number'
    && Object.values(utterance.translations || {}).every((value) => !value?.trim())
  const [staleCheckAtMs, setStaleCheckAtMs] = useState(() => Date.now())
  const untranslatedAgeMs = typeof utterance.createdAtMs === 'number' ? staleCheckAtMs - utterance.createdAtMs : 0
  useEffect(() => {
    if (!mayGoStaleUntranslated || untranslatedAgeMs > STALE_UNTRANSLATED_MS) return
    const timer = setTimeout(() => setStaleCheckAtMs(Date.now()), STALE_UNTRANSLATED_MS - untranslatedAgeMs + 50)
    return () => clearTimeout(timer)
  }, [mayGoStaleUntranslated, untranslatedAgeMs])
  const isStaleUntranslated = mayGoStaleUntranslated && untranslatedAgeMs > STALE_UNTRANSLATED_MS
  const dropsEmptyTranslations = isUnbilled || isStaleUntranslated
  const allTranslationEntries = targetLangs
    .map((lang) => {
      const found = findDisplayTranslation(utterance, lang, displayLanguageResolver)
      // A translation already on screen never blanks back to "…" while the
      // message hands over from live to stored (or a late snapshot without it
      // lands): the last text stays, greyed as interim, until a new one arrives.
      const held = isRecalled ? null : holdLastShownTranslation(utterance.id, displayLanguageKey(lang), found.text)
      const text = held ?? found.text
      const finalized = held ? false : found.finalized
      // An interim translation that is all fixed already reads like a final one.
      const fixed = findLanguageRecordValue(utterance.translationFixed, lang, displayLanguageResolver)?.trim() || ''
      const isFixed = Boolean(fixed) && fixed === text.trim()
      return {
        lang,
        text,
        state: text && (finalized !== false || isFixed) ? 'final' as const : 'interim' as const,
      }
  })
  const translationEntries = dropsEmptyTranslations
    ? allTranslationEntries.filter(({ text }) => Boolean(text))
    : allTranslationEntries
  const completedTranslationEntries = translationEntries.filter(({ text }) => Boolean(text))
  const languageOptions = buildLanguageOptionsForUtterance(
    displayLanguageResolver,
    targetLangs,
    languageOrder,
  )
  const automaticDisplayLanguage = resolveInitialDisplayLanguage(
    preferredDisplayLanguages?.length
      ? preferredDisplayLanguages
      : (preferredDisplayLanguage ? [preferredDisplayLanguage] : []),
    defaultDisplayLanguage,
    originalDisplayLanguage,
    targetLangs,
    languageOrder,
    displayLanguageResolver,
  )
  // Only an explicit language selection is sticky. The automatic choice must
  // follow newly available translations after a source-only first snapshot.
  const [selectedLanguage, setDisplayLanguage] = useState<{ messageId: string; language: string } | null>(null)
  const selectDisplayLanguage = (language: string) => setDisplayLanguage({ messageId: utterance.id, language })
  const displayLanguage = resolveSelectedBubbleLanguage(utterance.id, automaticDisplayLanguage, selectedLanguage)
  const requestedActiveLanguage = languageOptions.find((language) => (
    displayLanguageKey(language) === displayLanguageKey(displayLanguage)
  )) || originalDisplayLanguage
  const activeLanguage = dropsEmptyTranslations
    && displayLanguageKey(requestedActiveLanguage) !== displayLanguageKey(originalDisplayLanguage)
    && !translationEntries.some((entry) => displayLanguageKey(entry.lang) === displayLanguageKey(requestedActiveLanguage))
    ? originalDisplayLanguage
    : requestedActiveLanguage
  const isOriginalLanguageSelected = displayLanguageKey(activeLanguage)
    === displayLanguageKey(originalDisplayLanguage)
  const activeTranslationEntry = isOriginalLanguageSelected
    ? null
    : translationEntries.find((entry) => (
      displayLanguageKey(entry.lang) === displayLanguageKey(activeLanguage)
    )) || null
  const activeText = isOriginalLanguageSelected
    ? originalDisplayText
    : activeTranslationEntry?.text || ''
  const activeIsPending = !isOriginalLanguageSelected && !activeText
  const activePlaybackKey = isOriginalLanguageSelected
    ? buildOriginalPlaybackKey(utterance.id, utterance.originalLang)
    : buildTranslationPlaybackKey(utterance.id, activeLanguage)
  const activeTtsIndicatorState = resolveBubbleTtsIndicatorState(activePlaybackKey, {
    speakingPlaybackKey,
    pendingPlaybackKeys,
    playingPlaybackKey,
  })
  const originalTextClassName = isDraft
    ? `${bubbleTextClassName} text-gray-400`
    : `${bubbleTextClassName} ${isOriginalLanguageSelected ? 'text-gray-900' : activeTranslationEntry?.state === 'interim' ? 'text-gray-400' : 'text-gray-700'}`
  const hasTimestamp = hasRenderableChatBubbleTimestamp(utterance.createdAtMs)
  // A call caption is the same bubble in another color: it is not a message
  // the whole room has.
  const isVoiceCaption = utterance.voiceCaption === true && !isRecalled
  const bubbleBackgroundClassName = deletedForOthers
    ? 'bg-rose-50 ring-1 ring-rose-200'
    : isVoiceCaption
    ? 'bg-sky-50'
    : isOwnMessage ? 'bg-amber-50/80' : 'bg-white'
  const bubbleCornerClassName = isOwnMessage ? 'rounded-ss-2xl' : 'rounded-ss-none'
  const expandedBubblePaddingClassName = isCounterpartMessage ? 'px-2 pt-0.5 pb-1' : 'px-2 py-1'
  const collapsedBubblePaddingClassName = isCounterpartMessage ? 'px-2.5 pt-0.5 pb-1' : 'px-2.5 py-1'
  const combinedUtteranceCopyText = buildCombinedUtteranceCopyText(
    flag,
    originalDisplayText,
    completedTranslationEntries,
  )

  const expandedBubbleEntries = [
    {
      key: `original:${originalDisplayLanguage}`,
      lang: originalDisplayLanguage,
      text: originalDisplayText,
      isOriginal: true,
      isDraft,
      translationState: undefined,
    },
    ...translationEntries.map((entry) => ({
      key: `translation:${entry.lang}`,
      lang: entry.lang,
      text: entry.text,
      isOriginal: false,
      isDraft: false,
      translationState: entry.state,
    })),
  ]

  // A double tap on the bubble folds or unfolds it (reading aloud stays in
  // the long-press menu). One language row has nothing to fold.
  const canToggleBubble = !messageImage && !wordlessVoice && !announcementCard && !isRecalled && expandedBubbleEntries.length > 1
  const toggleBubbleExpanded = () => {
    // One double tap can arrive twice (the touch pair, then the browser's
    // dblclick on whatever is under the finger after the bubble changed).
    const now = Date.now()
    if (now - lastBubbleToggleAtRef.current < BUBBLE_TOGGLE_GUARD_MS) return
    lastBubbleToggleAtRef.current = now
    lastBubbleTapRef.current = null
    setIsBubbleExpanded((expanded) => !expanded)
  }
  const clearBubbleLongPress = () => {
    if (bubbleLongPressRef.current) clearTimeout(bubbleLongPressRef.current.timer)
    bubbleLongPressRef.current = null
  }
  useEffect(() => () => {
    if (bubbleLongPressRef.current) clearTimeout(bubbleLongPressRef.current.timer)
  }, [])
  // A long press where no text surface takes it (padding, a divider, a flag)
  // opens the menu of the text surface nearest the finger.
  const startBubbleLongPress = (event: TouchEvent<HTMLDivElement>, touch: { clientX: number, clientY: number }) => {
    clearBubbleLongPress()
    const target = event.target instanceof Element ? event.target : null
    const onFlag = Boolean(target?.closest('[data-chat-language-badge]'))
    if (!onFlag && target?.closest('[data-copyable-bubble]')) return
    const bubble = event.currentTarget
    const { clientX: x, clientY: y } = touch
    bubbleLongPressRef.current = {
      x,
      y,
      timer: setTimeout(() => {
        bubbleLongPressRef.current = null
        const surface = findNearestCopyableSurface(bubble, y)
        if (!surface) return
        suppressBubbleClickUntilRef.current = Date.now() + BUBBLE_LONG_PRESS_CLICK_GUARD_MS
        surface.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
      }, BUBBLE_LONG_PRESS_DELAY_MS),
    }
  }
  // Caught on the whole bubble in the capture phase, so the padding, the
  // dividers and the flags count too (the flags stop their own events).
  const bubbleGestureProps = !messageImage && !isRecalled ? {
    ...(canToggleBubble ? { 'data-chat-bubble-double-tap': 'toggle' } : {}),
    onTouchStartCapture: (event: TouchEvent<HTMLDivElement>) => {
      const touch = event.touches.length === 1 ? event.touches[0] : null
      // Two quick taps on the play button play and stop; they do not fold the bubble.
      if (touch && isOnVoicePlayRow(event.target)) { lastBubbleTapRef.current = null; startBubbleLongPress(event, touch); return }
      if (!touch) { lastBubbleTapRef.current = null; clearBubbleLongPress(); return }
      const now = Date.now()
      const last = lastBubbleTapRef.current
      if (
        canToggleBubble
        && last
        && now - last.time <= BUBBLE_DOUBLE_TAP_MAX_DELAY_MS
        && Math.abs(touch.clientX - last.x) <= BUBBLE_DOUBLE_TAP_MAX_DISTANCE_PX
        && Math.abs(touch.clientY - last.y) <= BUBBLE_DOUBLE_TAP_MAX_DISTANCE_PX
      ) {
        clearBubbleLongPress()
        toggleBubbleExpanded()
        return
      }
      lastBubbleTapRef.current = { time: now, x: touch.clientX, y: touch.clientY }
      startBubbleLongPress(event, touch)
    },
    onTouchMoveCapture: (event: TouchEvent<HTMLDivElement>) => {
      const pending = bubbleLongPressRef.current
      const touch = event.touches[0]
      if (!pending || !touch) return
      if (
        Math.abs(touch.clientX - pending.x) > BUBBLE_LONG_PRESS_CANCEL_DISTANCE_PX
        || Math.abs(touch.clientY - pending.y) > BUBBLE_LONG_PRESS_CANCEL_DISTANCE_PX
      ) clearBubbleLongPress()
    },
    onTouchEndCapture: clearBubbleLongPress,
    onTouchCancelCapture: clearBubbleLongPress,
    // The finger lifting after a long press on a flag must not also pick it.
    onClickCapture: (event: ReactMouseEvent<HTMLDivElement>) => {
      if (Date.now() >= suppressBubbleClickUntilRef.current) return
      suppressBubbleClickUntilRef.current = 0
      event.preventDefault()
      event.stopPropagation()
    },
    ...(canToggleBubble ? { onDoubleClickCapture: (event: ReactMouseEvent<HTMLDivElement>) => { if (!isOnVoicePlayRow(event.target)) toggleBubbleExpanded() } } : {}),
  } : {}
  // The text surfaces inside leave the double tap to the bubble.
  const surfaceDoubleTap = canToggleBubble ? ignoreSurfaceDoubleTap : undefined

  const voicePlayRow = voiceRecording && !wordlessVoice ? (
    <VoiceMessagePlayRow
      message={voiceRecording}
      createdAtMs={utterance.serverCreatedAtMs ?? utterance.createdAtMs ?? 0}
      isOwnMessage={isOwnMessage || utterance.sentByViewer === true}
      locale={uiLocale}
    />
  ) : null

  const activeBubbleText = (
    <span
      data-current-bubble-content
      className="min-w-0"
    >
      <span
        data-current-bubble-text
        style={{ lineHeight: CHAT_BUBBLE_TEXT_LINE_HEIGHT }}
        className={originalTextClassName}
      >
        {isOriginalLanguageSelected ? (
          <span data-original-bubble-meta className="sr-only">
            {originalLanguageBadgeLabel}
          </span>
        ) : (
          <span data-translation-bubble-meta className="sr-only">
            {activeLanguage}
          </span>
        )}
        <span
          data-chat-bubble-language-badges
          className="me-1 inline-flex items-center gap-0 align-middle whitespace-nowrap"
        >
          {languageOptions.map((lang) => {
            const isOriginal = displayLanguageKey(lang)
              === displayLanguageKey(originalDisplayLanguage)
            return (
              <ChatLanguageBadge
                key={lang}
                lang={lang}
                isOriginal={isOriginal}
                isSelected={displayLanguageKey(activeLanguage) === displayLanguageKey(lang)}
                variant="icon"
                uiLocale={uiLocale}
                originalLanguageLabel={copyActionCopy.originalLanguageLabel}
                translationLanguageLabel={copyActionCopy.translationLanguageLabel}
                onSelect={() => {
                  selectDisplayLanguage(lang)
                }}
              />
            )
          })}
        </span>
        {activeIsPending ? (
          <>
            <span data-current-bubble-text-value dir="auto" className="align-middle">{originalDisplayText}</span>
            <span
              data-interim-translation-cursor
              className="inline-flex h-4 items-center gap-0.5 align-middle"
              aria-hidden="true"
            >
              <span className="h-1 w-1 animate-bounce rounded-full bg-amber-400" style={{ animationDelay: '0ms' }} />
              <span className="h-1 w-1 animate-bounce rounded-full bg-amber-400" style={{ animationDelay: '150ms' }} />
              <span className="h-1 w-1 animate-bounce rounded-full bg-amber-400" style={{ animationDelay: '300ms' }} />
            </span>
          </>
        ) : (
          <span data-current-bubble-text-value dir="auto" className="align-middle">
            {activeText}
            <BubbleTtsIndicator
              state={activeTtsIndicatorState}
              playingLabel={copyActionCopy.playingIndicatorLabel}
              preparingLabel={ttsActionCopy.preparingIndicatorLabel}
            />
            {isOriginalLanguageSelected && isDraft && (
              <span className="ms-0.5 inline-block h-3 w-1 rounded-full bg-amber-400 align-middle animate-pulse" />
            )}
          </span>
        )}
      </span>
    </span>
  )

  const activeBubbleBody = activeIsPending ? (
    <span
      data-translation-bubble-body
      data-translation-state="interim"
      className="inline rounded-xl bg-transparent px-0 py-0"
    >
      {activeBubbleText}
    </span>
  ) : (
    <CopyableBubbleSurface
      {...(isOriginalLanguageSelected ? { 'data-original-bubble-body': true } : { 'data-translation-bubble-body': true })}
      text={activeText}
      allText={combinedUtteranceCopyText}
      copyBubbleLabel={copyActionCopy.copyBubbleLabel}
      copyAllBubblesLabel={copyActionCopy.copyAllBubblesLabel}
      playPronunciationLabel={isOriginalLanguageSelected && isDraft ? undefined : ttsActionCopy.playPronunciationLabel}
      onPlayPronunciation={isOriginalLanguageSelected
        ? (!isDraft ? (() => onPlayOriginal?.(utterance)) : undefined)
        : (() => onPlayTranslation?.(utterance, activeLanguage, activeText))}
      retranslateLanguage={!isOriginalLanguageSelected && activeTranslationEntry?.state === 'final' ? activeLanguage : undefined}
      onDoubleTap={surfaceDoubleTap}
      style={{ maxWidth: '100%' }}
      className="inline rounded-xl bg-transparent px-0 py-0 shadow-none"
    >
      {activeBubbleText}
    </CopyableBubbleSurface>
  )

  // Every collapsed bubble carries its language flags inside, at the start
  // of the text: the same place as the expanded rows and the own bubbles.
  const headerSpeakerName = isGroupContinuation ? '' : speakerName
  const headerSpeakerBadge = isGroupContinuation ? null : speakerBadge
  const shouldShowSpeakerHeader = !isOwnMessage
    && isSharedRoomMember
    && (Boolean(headerSpeakerName) || Boolean(headerSpeakerBadge))
  const speakerHeader = shouldShowSpeakerHeader ? (
    <div
      data-chat-speaker-header
      className="flex h-5 min-h-5 w-max min-w-0 max-w-full items-center gap-0.5 overflow-visible px-0.5"
    >
      {headerSpeakerName && (
        <span
          data-chat-speaker-name
          className="h-5 min-w-0 max-w-[12rem] shrink-0 truncate text-sm font-medium leading-5 text-gray-500"
        >
          {headerSpeakerName}
        </span>
      )}
      {headerSpeakerBadge && (
        <span data-chat-speaker-badge className="ms-0.5 me-0.5 inline-flex shrink-0 items-center">
          <ChatAccountBadge kind={headerSpeakerBadge} locale={uiLocale} tone="dark" />
        </span>
      )}
    </div>
  ) : null

  const avatarImage = utterance.speakerImage ? (
    <Image
      src={utterance.speakerImage}
      alt={speakerLabel}
      className="h-8 w-8 rounded-full bg-white object-cover"
      width={32}
      height={32}
      unoptimized
    />
  ) : isSharedRoomMember ? (
    // A real shared-room member with no uploaded photo gets a neutral
    // placeholder, never the generated animal avatar — that system is for
    // solo-session speaker diarization, not real account identity.
    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-100">
      <UserRound size={18} className="text-gray-400" aria-hidden="true" />
    </div>
  ) : (
    <Image
      src={avatar.src}
      alt={speakerLabel}
      className="h-8 w-8 rounded-full bg-white object-cover"
      width={32}
      height={32}
      unoptimized
    />
  )

  const avatarColumn = isGroupContinuation ? (
    <div key="avatar" data-speaker-avatar-column data-speaker-avatar-hidden aria-hidden="true" className="w-10 shrink-0" />
  ) : (
    <div key="avatar" data-speaker-avatar-column className="mt-0.5 flex w-10 shrink-0 flex-col items-center gap-1">
      <div className="relative rounded-full bg-gradient-to-br from-rose-50 via-white to-amber-50 p-0.5 shadow-sm ring-1 ring-black/5">
        {canOpenSpeakerProfile && utterance.speakerUserId ? (
          <button
            type="button"
            onClick={() => onOpenProfile?.(utterance.speakerUserId as string)}
            // The visual avatar is a 32px circle, well under Apple's 44pt
            // minimum touch target — this padding/negative-margin pair
            // expands the tappable hit area without shifting layout, since
            // a precise desktop mouse click can land on a 32px circle but a
            // real finger tap on a small mobile screen often can't.
            className="-m-2 block rounded-full p-2"
            aria-label={speakerLabel}
          >
            {avatarImage}
          </button>
        ) : (
          avatarImage
        )}
        {!announcementCard && (speakerCountry || (avatarFlagLanguage && getSttLanguageFlag(avatarFlagLanguage) !== '🌐')) ? (
          // The sender's 국적, small at the avatar's bottom-left (for a voice
          // with no account, the language it spoke in).
          <span
            aria-hidden="true"
            data-speaker-avatar-flag={speakerCountry ?? avatarFlagLanguage ?? undefined}
            className="pointer-events-none absolute -bottom-[3px] -start-[3px] flex h-[15px] min-w-[15px] items-center justify-center rounded-full bg-white px-[1px] ring-1 ring-gray-200"
          >
            {speakerCountry
              ? <FlagEmoji emoji={countryFlagEmoji(speakerCountry)} className="text-[9px] leading-none" />
              : <LanguageFlag language={avatarFlagLanguage ?? ''} className="text-[9px] leading-none" />}
          </span>
        ) : null}
      </div>
    </div>
  )

  const bubbleContentSwitch = isRecalled ? (
    <div data-chat-bubble-recalled className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-3 py-2 text-[13px] italic text-slate-400">
      {messageRecallCopy(uiLocale).placeholder}
      {utterance.deletedContent ? <DeletedMessageForStaff content={utterance.deletedContent} createdAtMs={utterance.serverCreatedAtMs ?? utterance.createdAtMs ?? 0} locale={uiLocale} /> : null}
    </div>
  ) : voiceCallMessage ? (
    <VoiceCallStartedBubble
      message={voiceCallMessage}
      speakerName={speakerName}
      // `sentByViewer` is the server's word; the account id alone is withheld in some rooms.
      isOwnMessage={isOwnMessage || utterance.sentByViewer === true}
      locale={uiLocale}
    />
  ) : hashRushMessage ? (
    <HashRushStartedBubble
      message={hashRushMessage}
      speakerName={speakerName}
      isOwnMessage={isOwnMessage || utterance.sentByViewer === true}
      locale={uiLocale}
    />
  ) : messageImage ? <ConversationImageBubble image={messageImage} locale={uiLocale} /> : wordlessVoice ? (
    <VoiceMessageBubble
      message={wordlessVoice}
      createdAtMs={utterance.serverCreatedAtMs ?? utterance.createdAtMs ?? 0}
      isOwnMessage={isOwnMessage || utterance.sentByViewer === true}
      locale={uiLocale}
    />
  ) : (
    <AnimatePresence initial={false} mode="popLayout">
      {isBubbleExpanded ? (
        <motion.div
          key="expanded"
          data-chat-bubble-content-switch="expanded"
          layout="position"
          layoutDependency={isBubbleExpanded}
          initial={{ opacity: 0, y: -5 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 5 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="min-w-0 w-max max-w-full shrink"
          style={{ flexBasis: 'max-content' }}
        >
          <div
            data-chat-message-bubble-stack
            style={{ maxWidth: MESSAGE_BUBBLE_MAX_WIDTH }}
            className="min-w-0 w-fit"
          >
            <div
              ref={expandedBubbleRef}
              data-chat-message-bubble
              data-expanded-bubble-container
              {...bubbleGestureProps}
              data-display-language={originalDisplayLanguage}
              data-bubble-speaker={isOwnMessage ? 'own' : 'other'}
              className={`inline-block w-fit max-w-full rounded-2xl ${bubbleCornerClassName} border border-gray-200 ${bubbleBackgroundClassName} ${expandedBubblePaddingClassName} shadow-sm`}
            >
              {voicePlayRow}
              {expandedBubbleEntries.map((entry, index) => (
                <ExpandedChatBubbleRow
                  key={entry.key}
                  utterance={utterance}
                  lang={entry.lang}
                  text={entry.text}
                  isOriginal={entry.isOriginal}
                  isDraft={entry.isDraft}
                  translationState={entry.translationState}
                  bubbleTextClassName={bubbleTextClassName}
                  copyActionCopy={copyActionCopy}
                  ttsActionCopy={ttsActionCopy}
                  allText={combinedUtteranceCopyText}
                  uiLocale={uiLocale}
                  originalLanguageLabel={copyActionCopy.originalLanguageLabel}
                  translationLanguageLabel={copyActionCopy.translationLanguageLabel}
                  isSelected={displayLanguageKey(activeLanguage) === displayLanguageKey(entry.lang)}
                  showDivider={index > 0}
                  speakingPlaybackKey={speakingPlaybackKey}
                  pendingPlaybackKeys={pendingPlaybackKeys}
                  playingPlaybackKey={playingPlaybackKey}
                  onPlayOriginal={onPlayOriginal}
                  onPlayTranslation={onPlayTranslation}
                  onSelectLanguage={selectDisplayLanguage}
                  onDoubleTap={surfaceDoubleTap}
                />
              ))}
            </div>
            {isUnbilled ? (
              <p data-untranslated-no-coins className="mt-0.5 px-1 text-[11px] leading-snug text-gray-400">
                {getCoinCopy(uiLocale as AppLocale).untranslatedNoCoins}
              </p>
            ) : null}
          </div>
        </motion.div>
      ) : (
        <motion.div
          key="collapsed"
          data-chat-bubble-content-switch="collapsed"
          layout="position"
          layoutDependency={isBubbleExpanded}
          initial={{ opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -5 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="min-w-0 w-max max-w-full shrink"
          style={{ flexBasis: 'max-content' }}
        >
          <div
            data-chat-message-bubble-stack
            style={{ maxWidth: MESSAGE_BUBBLE_MAX_WIDTH }}
            className="min-w-0 w-fit"
          >
            <div
              ref={collapsedBubbleRef}
              data-chat-message-bubble
              data-display-language={activeLanguage}
              data-translation-state={isOriginalLanguageSelected ? undefined : activeTranslationEntry?.state}
              data-bubble-speaker={isOwnMessage ? 'own' : 'other'}
              {...bubbleGestureProps}
              className={`w-fit max-w-full rounded-2xl ${bubbleCornerClassName} border border-gray-200 ${bubbleBackgroundClassName} ${collapsedBubblePaddingClassName} shadow-sm`}
            >
              {voicePlayRow}
              <div
                data-original-bubble-row
                data-translation-bubble-row
                className="w-full"
              >
                {activeBubbleBody}
              </div>
            </div>
            {isUnbilled ? (
              <p data-untranslated-no-coins className="mt-0.5 px-1 text-[11px] leading-snug text-gray-400">
                {getCoinCopy(uiLocale as AppLocale).untranslatedNoCoins}
              </p>
            ) : null}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )

  // Own and other/animal bubbles share one meta column (read mark over the
  // time). Own messages sit at the right edge, so the
  // column hugs the bubble on its right; others hug it on the left.
  const bubbleTimestamp = hasTimestamp ? (
    <ChatBubbleTimestamp
      createdAtMs={utterance.createdAtMs}
      uiLocale={uiLocale}
      // A time on two lines (older messages) lines up on the bubble's side.
      align={isOwnMessage ? 'right' : 'left'}
      minWidth="0"
      lineHeight={1}
      className="text-[10px] font-medium text-black/[0.34]"
    />
  ) : null
  // Read mark right by the bubble: Unread / Read, with how many in a group.
  const bubbleReadReceipt = !isDraft && !isRecalled ? (
    <MessageReadReceipt
      senderUserId={utterance.speakerUserId}
      // Not yet stored → nobody can have read it; createdAtMs (device
      // clock) is only a stand-in until the server time arrives.
      createdAtMs={utterance.serverPersistedAtMs ?? utterance.createdAtMs}
      stored={typeof utterance.serverPersistedAtMs === 'number'}
      locale={uiLocale}
      align={isOwnMessage ? 'right' : 'left'}
    />
  ) : null

  const hasDatedTimestamp = hasTimestamp && formatChatBubbleTimestampLines(utterance.createdAtMs, uiLocale).length > 1
  const bubbleMeta = (
    <div
      data-chat-bubble-own-meta={isOwnMessage || undefined}
      data-chat-bubble-other-meta={isOwnMessage ? undefined : true}
      // Read mark over the time, on the bubble's bottom edge. Packed tight
      // (13px mark line, 10px time lines, no gaps) so even read mark, date and
      // time (three lines, 33px) stay within a one-line bubble.
      className={`flex shrink-0 flex-col self-end ${isOwnMessage ? 'items-end' : 'items-start'}`}
    >
      {bubbleReadReceipt}
      {hasTimestamp && !hasDatedTimestamp ? (
        // Holds the column at the widest relative time ("59m ago"), so the
        // bubble beside it keeps its width (and its line breaks) while the
        // time ticks from "9s ago" to "10s ago" to "1m ago". The sizer shares
        // the time's grid cell, so it adds no height and no gap. A dated time
        // no longer ticks and needs none.
        <div className={`grid ${isOwnMessage ? 'justify-items-end' : 'justify-items-start'}`}>
          <span
            aria-hidden="true"
            data-chat-bubble-meta-sizer
            className="invisible col-start-1 row-start-1 h-0 overflow-hidden whitespace-nowrap text-[10px] font-medium tabular-nums"
          >
            {CHAT_BUBBLE_META_WIDEST_TIME}
          </span>
          <div className="col-start-1 row-start-1">{bubbleTimestamp}</div>
        </div>
      ) : bubbleTimestamp}
    </div>
  )

  const messageColumn = (
    <motion.div
      key="message"
      data-chat-message-column
      // Animate only the expand/collapse switch. Measured on every render, a
      // bubble whose live text grew a line was animated too: framer read the
      // transcript's follow-scroll as the bubble moving and slid it back over
      // 0.32s, and eased its new height in by scaling, so every new line
      // twitched although the scroll itself lands in the same frame.
      layout
      layoutDependency={isBubbleExpanded}
      transition={{ layout: { duration: 0.32, ease: [0.22, 1, 0.36, 1] } }}
      className={isOwnMessage
        ? 'flex min-w-0 max-w-full flex-col items-end gap-px'
        : 'flex min-w-0 flex-1 flex-col items-start gap-px'}
    >
      {speakerHeader}
      {utterance.replyTo && !isRecalled && (
        <MessageReplyQuote reference={utterance.replyTo} align={isOwnMessage ? 'right' : 'left'} />
      )}
      <div
        data-chat-bubble-line
        className="flex min-w-0 max-w-full items-end gap-1"
      >
        {isOwnMessage ? (
          <>
            {bubbleMeta}
            {bubbleContentSwitch}
          </>
        ) : (
          <>
            {bubbleContentSwitch}
            {bubbleMeta}
          </>
        )}
      </div>
      <MessageReactionBadges />
    </motion.div>
  )

  const bubbleContent = isOwnMessage
    ? <>{messageColumn}</>
    : <>{avatarColumn}{messageColumn}</>
  // A solo-era turn carries no speakerUserId (see isOwnMessage), whoever sent it, so the server's own flag decides there.
  // A call's or game's card is not somebody's words to take back.
  const canRecall = !isDraft && !isRecalled && !announcementCard && (utterance.sentByViewer === true || isOwnMessage)
  // Photos carry no text of their own to translate again.
  const canRetranslate = !isDraft && !isRecalled && !messageImage && !wordlessVoice && !announcementCard
  const replyReference = isDraft || isRecalled ? null : buildMessageReplyReference(utterance)
  const reactiveContent = <MessageReactionScope id={isDraft || isRecalled ? undefined : utterance.id} locale={uiLocale}>
    <MessageRecallScope id={canRecall ? utterance.id : undefined} locale={uiLocale}>
      <MessageRetranslateScope id={canRetranslate ? utterance.id : undefined} locale={uiLocale}>
        <MessageReplyScope reference={replyReference}>{bubbleContent}</MessageReplyScope>
      </MessageRetranslateScope>
    </MessageRecallScope>
  </MessageReactionScope>

  if (!shouldAnimateEntrance) {
    return (
      <div className={`flex items-start gap-1.5 ${isOwnMessage ? 'w-full justify-end' : ''}`}>
        {reactiveContent}
      </div>
    )
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className={`flex items-start gap-1.5 ${isOwnMessage ? 'w-full justify-end' : ''}`}
    >
      {reactiveContent}
    </motion.div>
  )
}

function chatBubbleAreEqual(prev: ChatBubbleProps, next: ChatBubbleProps): boolean {
  if (prev.uiLocale !== next.uiLocale) return false
  if (prev.preferredDisplayLanguage !== next.preferredDisplayLanguage) return false
  if (prev.preferredDisplayLanguages !== next.preferredDisplayLanguages) return false
  if (prev.defaultDisplayLanguage !== next.defaultDisplayLanguage) return false
  if (prev.languageOrder !== next.languageOrder) return false
  if (prev.hiddenLanguages !== next.hiddenLanguages) return false
  if (prev.isDraft !== next.isDraft) return false
  if (prev.bubbleTextClassName !== next.bubbleTextClassName) return false
  if (prev.deletedForOthers !== next.deletedForOthers) return false
  if (prev.speakingPlaybackKey !== next.speakingPlaybackKey) return false
  if (prev.playingPlaybackKey !== next.playingPlaybackKey) return false
  if (!arePlaybackKeyListsEqual(prev.pendingPlaybackKeys, next.pendingPlaybackKeys)) return false
  if (prev.shouldAnimateEntrance !== next.shouldAnimateEntrance) return false
  if (prev.viewerUserId !== next.viewerUserId) return false
  if (prev.onOpenProfile !== next.onOpenProfile) return false
  if (prev.bubbleDisplayMode !== next.bubbleDisplayMode) return false
  if (prev.isGroupContinuation !== next.isGroupContinuation) return false

  if (prev.utterance !== next.utterance) {
    const pu = prev.utterance
    const nu = next.utterance
    if (pu.id !== nu.id) return false
    if (pu.image !== nu.image) return false
    if (pu.voiceMessage?.messageId !== nu.voiceMessage?.messageId || pu.voiceMessage?.transcribing !== nu.voiceMessage?.transcribing) return false
    if (pu.speaker !== nu.speaker) return false
    if (pu.speakerAvatarSeed !== nu.speakerAvatarSeed) return false
    if (pu.speakerAvatarIndex !== nu.speakerAvatarIndex) return false
    if (pu.speakerName !== nu.speakerName) return false
    if (pu.recalled !== nu.recalled || !isSameDeletedMessageContent(pu.deletedContent, nu.deletedContent)) return false
    if (pu.sentByViewer !== nu.sentByViewer) return false
    if (pu.speakerUserId !== nu.speakerUserId) return false
    if (pu.speakerImage !== nu.speakerImage) return false
    if (pu.speakerBadge !== nu.speakerBadge) return false
    if (pu.speakerCountry !== nu.speakerCountry) return false
    if (pu.createdAtMs !== nu.createdAtMs) return false
    if (pu.serverPersistedAtMs !== nu.serverPersistedAtMs) return false
    if (pu.originalText !== nu.originalText) return false
    if (pu.originalLang !== nu.originalLang) return false
    if (pu.sourceLanguagesMixed !== nu.sourceLanguagesMixed) return false
    if (pu.sourceTextHasForeignScript !== nu.sourceTextHasForeignScript) return false
    if (pu.translationStatus !== nu.translationStatus) return false
    if (pu.replyTo?.id !== nu.replyTo?.id || pu.replyTo?.recalled !== nu.replyTo?.recalled) return false
    if (pu.targetLanguages !== nu.targetLanguages) {
      const pt = pu.targetLanguages || []
      const nt = nu.targetLanguages || []
      if (pt.length !== nt.length) return false
      for (let i = 0; i < pt.length; i++) {
        if (pt[i] !== nt[i]) return false
      }
    }
    if (pu.translations !== nu.translations) {
      const pk = Object.keys(pu.translations)
      const nk = Object.keys(nu.translations)
      if (pk.length !== nk.length) return false
      for (const k of pk) {
        if (pu.translations[k] !== nu.translations[k]) return false
      }
    }
    if (pu.translationFixed !== nu.translationFixed) {
      const pf = pu.translationFixed || {}
      const nf = nu.translationFixed || {}
      const pk = Object.keys(pf)
      if (pk.length !== Object.keys(nf).length) return false
      for (const k of pk) {
        if (pf[k] !== nf[k]) return false
      }
    }
    if (pu.translationFinalized !== nu.translationFinalized) {
      const pf = pu.translationFinalized || {}
      const nf = nu.translationFinalized || {}
      const pk = Object.keys(pf)
      const nk = Object.keys(nf)
      if (pk.length !== nk.length) return false
      for (const k of pk) {
        if (pf[k] !== nf[k]) return false
      }
    }
  }

  return true
}

export default memo(ChatBubble, chatBubbleAreEqual)
