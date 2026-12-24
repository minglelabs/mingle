import { resolveNationalityCountry } from '@/lib/nationality'
import type { Prisma } from '@prisma/client/index'
import { normalizeMessageReplyReference } from '@/lib/message-reply'
import { resolveVerifiedMessageReplyReference } from '@/server/message-reply-target'
import { after, NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { getAuthOptions } from '@/lib/auth-options'
import { prisma } from '@/lib/prisma'
import {
  createTrackedEventLog,
  ensureTrackingContext,
  parseClientContext,
  sanitizeNonNegativeInt,
} from '@/lib/app-analytics'
import { resolveUserIdForTrackedWrite } from '@/lib/request-user-identity'
import {
  CONVERSATION_HISTORY_CLEARED_EVENT_TYPE,
  parseConversationMessageCreatedAtMs,
} from '@/lib/conversation-history-clear'
import {
  normalizeLang,
  sanitizeJsonObject,
  sanitizeTargetLanguages,
  sanitizeText,
  sanitizeTranslations,
} from '@/app/api/log/client-event/sanitize'
import { classifyChineseLanguage } from '@/lib/chinese-variant'
import { resolveAccountBadge } from '@/lib/account-badge'
import { readMessageRecalledAtMs } from '@/lib/message-recall'
import { pickSourceLanguageBubbleFlags } from '@/lib/source-language-bubble-flags'
import { normalizeChineseContent } from '@/server/chinese-script-conversion'
import { maybeGenerateConversationTitleForSession } from '@/server/conversation-auto-title'
import { notifyConversationMessage, reserveConversationVoiceOrder } from '@/server/conversation-realtime'
import { readVoiceCaptionTag } from '@/lib/voice-caption'
import { resolveVoiceCaptionTagForSpeech } from '@/server/voice/voice-caption-lookup'
import { verifyVoiceOrderReceipt } from '@/lib/voice-order-receipt'
import { sendPushNotificationForConversationMessage } from '@/server/push-notifications'
import { claimConversationMessagePush, MESSAGE_PUSH_TRANSLATION_WAIT_MS, readMessageFinalTranslations } from '@/server/conversation-message-push'
import { notifyOperatorInboxActivity } from '@/server/operator-inbox/notify'
import { waitForFinalize } from '@/server/translation/finalize-outcomes'
import { SENDER_UPDATE_GRACE_MS, backfillMessageTranslations, needsTranslationBackfill } from '@/server/translation/backfill-message-translations'
import {
  isMessageSenderBlockedInConversation,
  listChannelMemberUserIdsBySessionKey,
  materializePendingConversationInvitees,
} from '@/lib/app-conversations'

export const runtime = 'nodejs'

const ALLOWED_EVENT_TYPES = new Set([
  'stt_session_started',
  'stt_session_stopped',
  'stt_turn_started',
  'stt_turn_finalized',
  // One per reconnect after a drop, with its outcome (stt-auto-reconnect.ts).
  'stt_auto_reconnect',
  'conversation_hydration_order_preserved',
  // Temporary field diagnostics, see src/lib/ui-diagnostics.ts.
  'ui_diagnostic',
  // Coin store and purchase failures, see src/lib/coin-store-diagnostics.ts.
  'coin_store_event',
  // The app was opened, once per UTC day per account (src/lib/app-open-log.ts):
  // weekly retention counts people who only looked around too.
  'app_open',
])

// This is a defensive ceiling for a client-reported single-turn duration, not a
// usage or billing limit. A normal turn should be much shorter, but the generous
// ceiling avoids rejecting a genuinely long uninterrupted utterance while still
// blocking stale/background timers measured in hours or days.
const MAX_REPORTED_TURN_DURATION_MS = 30 * 60 * 1000

type DurationValidation = {
  sttDurationMs: number | null | undefined
  totalDurationMs: number | null | undefined
  anomaly: {
    fields: string[]
    reasons: string[]
  } | null
}

function validateReportedTurnDurations(body: Record<string, unknown>): DurationValidation {
  const hasSttDuration = Object.prototype.hasOwnProperty.call(body, 'sttDurationMs')
  const hasTotalDuration = Object.prototype.hasOwnProperty.call(body, 'totalDurationMs')
  const anomalyFields: string[] = []
  const anomalyReasons: string[] = []

  const addAnomaly = (field: string, reason: string) => {
    if (!anomalyFields.includes(field)) anomalyFields.push(field)
    if (!anomalyReasons.includes(reason)) anomalyReasons.push(reason)
  }

  const sanitizeDuration = (field: string, present: boolean): number | null | undefined => {
    if (!present) return undefined
    const parsed = sanitizeNonNegativeInt(body[field])
    if (parsed === null) {
      addAnomaly(field, 'not_a_non_negative_integer')
      return null
    }
    if (parsed > MAX_REPORTED_TURN_DURATION_MS) {
      addAnomaly(field, 'exceeds_max_reported_turn_duration')
      return null
    }
    return parsed
  }

  const sttDurationMs = sanitizeDuration('sttDurationMs', hasSttDuration)
  let totalDurationMs = sanitizeDuration('totalDurationMs', hasTotalDuration)

  if (sttDurationMs === null && totalDurationMs !== undefined && totalDurationMs !== null) {
    totalDurationMs = null
    addAnomaly('totalDurationMs', 'paired_with_invalid_stt_duration')
  } else if (
    typeof sttDurationMs === 'number'
    && typeof totalDurationMs === 'number'
    && totalDurationMs < sttDurationMs
  ) {
    totalDurationMs = null
    addAnomaly('totalDurationMs', 'less_than_stt_duration')
  }

  return {
    sttDurationMs,
    totalDurationMs,
    anomaly: anomalyFields.length > 0
      ? { fields: anomalyFields, reasons: anomalyReasons }
      : null,
  }
}

function addDurationAnomalyMetadata(
  metadata: Prisma.JsonObject,
  anomaly: DurationValidation['anomaly'],
) {
  if (!anomaly) return
  metadata.durationAnomaly = true
  metadata.durationAnomalyFields = anomaly.fields
  metadata.durationAnomalyReasons = anomaly.reasons
  metadata.durationAnomalyMaxMs = MAX_REPORTED_TURN_DURATION_MS
}

function stripEndpointMarkers(text: string): string {
  return text.replace(/<\/?(?:end|fin)>/giu, '')
}

async function shouldSkipFinalizedTurnPersistence(args: {
  clientMessageId: string
  sessionKey: string
}): Promise<boolean> {
  const { clientMessageId, sessionKey } = args
  if (!sessionKey) return false

  const latestConversationClearEvent = await prisma.appEventLog.findFirst({
    where: {
      sessionKey,
      eventType: CONVERSATION_HISTORY_CLEARED_EVENT_TYPE,
    },
    orderBy: { createdAt: 'desc' },
    select: {
      createdAt: true,
      metadata: true,
    },
  })
  if (!latestConversationClearEvent) return false

  const metadata = (
    latestConversationClearEvent.metadata
    && typeof latestConversationClearEvent.metadata === 'object'
    && !Array.isArray(latestConversationClearEvent.metadata)
  ) ? latestConversationClearEvent.metadata as Record<string, unknown> : null

  const clearCutoffMs = sanitizeNonNegativeInt(metadata?.clientClearedAtMs)
    ?? latestConversationClearEvent.createdAt.getTime()
  const messageCreatedAtMs = parseConversationMessageCreatedAtMs(clientMessageId)

  if (messageCreatedAtMs === null) {
    return false
  }

  return messageCreatedAtMs <= clearCutoffMs
}

export async function handleLogClientEventV1(request: NextRequest) {
  let body: Record<string, unknown>
  try {
    body = (await request.json()) as Record<string, unknown>
  } catch {
    const response = NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 })
    ensureTrackingContext(request, response)
    return response
  }

  const eventType = sanitizeText(body.eventType, 64)
  const sessionKeyHint = sanitizeText(body.sessionKey, 128)
  const clientMessageId = sanitizeText(body.clientMessageId, 128)
  // A generic Chinese source stays `zh` until normalizeChineseContent resolves it.
  const declaredSourceLanguage = typeof body.sourceLanguage === 'string' && classifyChineseLanguage(body.sourceLanguage) === 'zh'
    ? 'zh'
    : normalizeLang(body.sourceLanguage)
  const sourceTextRaw = sanitizeText(body.sourceText, 20000)
  const sourceText = sourceTextRaw ? stripEndpointMarkers(sourceTextRaw).trim() : null
  const durationValidation = validateReportedTurnDurations(body)
  const { sttDurationMs, totalDurationMs } = durationValidation
  const provider = sanitizeText(body.provider, 64)
  const infrastructureProvider = sanitizeText(body.infrastructureProvider, 64)
  const model = sanitizeText(body.model, 128)
  const translationPromptTokens = sanitizeNonNegativeInt(body.translationPromptTokens)
  const translationCompletionTokens = sanitizeNonNegativeInt(body.translationCompletionTokens)
  const translationTotalTokens = sanitizeNonNegativeInt(body.translationTotalTokens)
  const requestedTargetLanguages = sanitizeTargetLanguages(body.targetLanguages)
  const clientMetadata = sanitizeJsonObject(body.metadata)
  const requestTranslations = sanitizeTranslations(body.translations, { keepGenericChinese: true })
  // Chinese variants are made consistent on write: the source language is
  // zh-CN or zh-TW, every Chinese translation is in its variant's script, and
  // a requested sibling variant is filled by conversion. The source text is
  // stored exactly as sent.
  const normalizedContent = normalizeChineseContent({
    sourceLanguage: declaredSourceLanguage,
    sourceText: sourceText ?? '',
    translations: requestTranslations,
    targetLanguages: requestedTargetLanguages,
    candidates: requestedTargetLanguages,
    // Only typed text carries script evidence; the client already marks it.
    sourceScriptIsEvidence: clientMetadata?.reason === 'manual_text_input',
  })
  const sourceLanguage = normalizedContent.sourceLanguage || 'unknown'
  const translations = normalizedContent.translations
  // The mixed-language flags come from the same finalize translation as the
  // translations sent with them, so only a write that carries a translation
  // result sets (or clears) them. A source-only write keeps the stored ones.
  const carriesTranslationResult = Object.keys(requestTranslations).length > 0
  const sourceLanguageBubbleFlags = pickSourceLanguageBubbleFlags(body)
  const originalDisplayText = normalizedContent.sourceDisplayText
  const translationTargetLanguages = sanitizeTargetLanguages(normalizedContent.targetLanguages)
  const clientContext = parseClientContext(body.clientContext)
  const usageSecFromBody = sanitizeNonNegativeInt(body.usageSec)

  if (usageSecFromBody !== null) {
    clientContext.usageSec = usageSecFromBody
  }

  if (!eventType || !ALLOWED_EVENT_TYPES.has(eventType)) {
    const response = NextResponse.json({ error: 'eventType is invalid.' }, { status: 400 })
    ensureTrackingContext(request, response, { sessionKeyHint })
    return response
  }

  const response = NextResponse.json({ ok: true })
  const tracking = ensureTrackingContext(request, response, { sessionKeyHint })

  try {
    const session = await getServerSession(getAuthOptions())
    const userId = await resolveUserIdForTrackedWrite({
      request,
      session,
      tracking,
      clientContext,
    })
    if (!userId) {
      const unauthorizedResponse = NextResponse.json(
        { error: 'authenticated_user_required' },
        { status: 401 },
      )
      ensureTrackingContext(request, unauthorizedResponse, {
        externalUserIdHint: tracking.externalUserId,
        sessionKeyHint: tracking.sessionKey,
      })
      return unauthorizedResponse
    }
    let messageId: string | null = null

    if (eventType === 'stt_turn_started' && body.reserveOrder === true && clientMessageId) {
      if (await isMessageSenderBlockedInConversation({ sessionKey: tracking.sessionKey, userId })) {
        return NextResponse.json({ error: 'conversation_unavailable' }, { status: 403 })
      }
      return NextResponse.json({ ok: true, orderReceipt: await reserveConversationVoiceOrder({
        userId, sessionKey: tracking.sessionKey, clientMessageId,
      }) })
    }

    if (eventType === 'stt_turn_finalized' && clientMessageId && sourceText) {
      const [shouldIgnoreDueToConversationClear, isSenderBlocked] = await Promise.all([
        shouldSkipFinalizedTurnPersistence({
          clientMessageId,
          sessionKey: tracking.sessionKey,
        }),
        // Defense in depth behind the client's own composer/mic gating — a
        // block between the two members of this room means neither side's
        // messages should persist any more, even from a stale client.
        isMessageSenderBlockedInConversation({
          sessionKey: tracking.sessionKey,
          userId,
        }),
      ])

      const messageMetadata: Prisma.JsonObject = {
        clientMessageId,
        sourceLanguage,
        provider: provider ?? null,
        infrastructureProvider: infrastructureProvider ?? null,
        model: model ?? null,
        translationLanguages: Object.keys(translations),
        translationTargetLanguages,
        ...(carriesTranslationResult ? sourceLanguageBubbleFlags : {}),
      }
      if (clientMetadata) {
        messageMetadata.clientMetadata = clientMetadata
      }
      const verifiedReplyTo = clientMetadata?.replyTo && !isSenderBlocked
        ? await resolveVerifiedMessageReplyReference({ sessionKey: tracking.sessionKey, raw: clientMetadata.replyTo }).catch(() => null)
        : null
      if (verifiedReplyTo) messageMetadata.replyTo = verifiedReplyTo
      const orderScope = { userId, sessionKey: tracking.sessionKey, clientMessageId }
      let orderStartedAtMs = verifyVoiceOrderReceipt(body.orderReceipt, orderScope)
      if (orderStartedAtMs === null && !shouldIgnoreDueToConversationClear && !isSenderBlocked) {
        // Finalization can beat the first socket echo. Resolve the SAME live
        // reservation instead of falling back to the later DB creation time.
        orderStartedAtMs = verifyVoiceOrderReceipt(await reserveConversationVoiceOrder(orderScope), orderScope)
      }
      if (orderStartedAtMs !== null) messageMetadata.orderStartedAtMs = orderStartedAtMs
      addDurationAnomalyMetadata(messageMetadata, durationValidation.anomaly)
      // Speech in a voice talk (never typed text) is a caption: only the
      // people in the call with interpretation on, and the speaker, read it.
      // Decided when the message is first written; later updates keep it.
      const voiceCaptionForNewMessage = clientMetadata?.reason !== 'manual_text_input'
        ? await resolveVoiceCaptionTagForSpeech({ sessionKey: tracking.sessionKey, speakerUserId: userId }).catch(() => null)
        : null

      if (
        process.env.NODE_ENV !== 'production'
        && !(typeof clientMetadata?.speaker === 'string' && clientMetadata.speaker.trim())
      ) {
        console.warn('[log-client-event] persisting stt_turn_finalized without speaker info', {
          clientMessageId,
          sessionKey: tracking.sessionKey,
        })
      }

      persist: if (!shouldIgnoreDueToConversationClear && !isSenderBlocked) {
        // SOURCE and every TRANSLATION_FINAL row must land in one commit —
        // a concurrent reader (the conversation list's own poll, not just
        // the post-write WS notify below) can otherwise observe the message
        // mid-write with only the source text visible and no translation
        // yet, which is what makes the list flash original-language text
        // before "later" flipping to the translated preview.
        const message = await prisma.$transaction(async tx => {
          // Serialize source/translation/retry writes even before the row exists.
          // Never erase or replace a persisted display-order key on an update.
          const lockKey = JSON.stringify([tracking.sessionKey, clientMessageId])
          await tx.$queryRaw`SELECT true AS locked FROM pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`
          const existing = await tx.appMessage.findUnique({
            where: { sessionKey_clientMessageId: { sessionKey: tracking.sessionKey, clientMessageId } },
            select: { metadata: true, createdAt: true },
          })
          // A late translation update or outbox retry must not resurrect a
          // message its sender already unsent (the upsert clears isDeleted).
          // The recall takes this same lock, so the two never interleave.
          if (readMessageRecalledAtMs(existing?.metadata) !== null) return null
          if (existing) {
            const metadata = sanitizeJsonObject(existing.metadata)
            const previousTargetLanguages = sanitizeTargetLanguages(metadata?.translationTargetLanguages)
            if (requestedTargetLanguages.length === 0 && previousTargetLanguages.length > 0) {
              messageMetadata.translationTargetLanguages = sanitizeTargetLanguages([
                ...previousTargetLanguages,
                ...Object.keys(translations),
              ])
            }
            // Source and translation retries re-send the same reply; never let
            // a failed re-lookup erase the quote saved on the first write.
            if (!messageMetadata.replyTo && metadata?.replyTo) messageMetadata.replyTo = metadata.replyTo
            const savedOrder = metadata?.orderStartedAtMs
            messageMetadata.orderStartedAtMs = typeof savedOrder === 'number' && Number.isFinite(savedOrder) && savedOrder > 0
              ? savedOrder : existing.createdAt.getTime()
            if (!carriesTranslationResult) Object.assign(messageMetadata, pickSourceLanguageBubbleFlags(metadata))
            const savedCaption = readVoiceCaptionTag(metadata)
            if (savedCaption) messageMetadata.voiceCaption = savedCaption
          } else if (voiceCaptionForNewMessage) {
            messageMetadata.voiceCaption = voiceCaptionForNewMessage
          }
          return tx.appMessage.upsert({
            where: {
              sessionKey_clientMessageId: {
                sessionKey: tracking.sessionKey,
                clientMessageId,
              },
            },
            create: {
              user: {
                connect: { id: userId },
              },
              sessionKey: tracking.sessionKey,
              clientMessageId,
              isDeleted: false,
              sourceLanguage,
              translationProvider: infrastructureProvider ?? provider ?? undefined,
              translationModel: model ?? undefined,
              translationPromptTokens: translationPromptTokens ?? undefined,
              translationCompletionTokens: translationCompletionTokens ?? undefined,
              translationTotalTokens: translationTotalTokens ?? undefined,
              sttDurationMs,
              totalDurationMs,
              metadata: messageMetadata,
            },
            update: {
              user: {
                connect: { id: userId },
              },
              isDeleted: false,
              sourceLanguage,
              translationProvider: infrastructureProvider ?? provider ?? undefined,
              translationModel: model ?? undefined,
              translationPromptTokens: translationPromptTokens ?? undefined,
              translationCompletionTokens: translationCompletionTokens ?? undefined,
              translationTotalTokens: translationTotalTokens ?? undefined,
              sttDurationMs,
              totalDurationMs,
              metadata: messageMetadata,
            },
            select: {
              id: true,
              createdAt: true,
              metadata: true,
              user: { select: { name: true, image: true, isOfficial: true, isOperator: true, nationalityCountry: true, primaryLanguages: true } },
            },
          })
        })
        if (!message) break persist
        const persistedOrder = sanitizeJsonObject(message.metadata)?.orderStartedAtMs
        orderStartedAtMs = typeof persistedOrder === 'number' && Number.isFinite(persistedOrder) && persistedOrder > 0
          ? persistedOrder : message.createdAt.getTime()
        const persistedMetadata = sanitizeJsonObject(message.metadata)
        const voiceCaption = readVoiceCaptionTag(persistedMetadata)
        const persistedTargetLanguages = sanitizeTargetLanguages(
          persistedMetadata?.translationTargetLanguages ?? messageMetadata.translationTargetLanguages,
        )
        const committedTargetLanguages = sanitizeTargetLanguages([
          ...persistedTargetLanguages,
          ...Object.keys(translations),
        ])
        messageId = message.id

        await prisma.appMessageContent.upsert({
          where: {
            messageId_contentType_language: {
              messageId: message.id,
              contentType: 'SOURCE',
              language: sourceLanguage,
            },
          },
          create: {
            messageId: message.id,
            contentType: 'SOURCE',
            language: sourceLanguage,
            isDeleted: false,
            text: sourceText,
            provider: infrastructureProvider ?? provider ?? undefined,
            model: model ?? undefined,
          },
          update: {
            isDeleted: false,
            text: sourceText,
            provider: infrastructureProvider ?? provider ?? undefined,
            model: model ?? undefined,
          },
        })

        for (const [language, translatedText] of Object.entries(translations)) {
          await prisma.appMessageContent.upsert({
            where: {
              messageId_contentType_language: {
                messageId: message.id,
                contentType: 'TRANSLATION_FINAL',
                language,
              },
            },
            create: {
              messageId: message.id,
              contentType: 'TRANSLATION_FINAL',
              language,
              isDeleted: false,
              text: translatedText,
              provider: infrastructureProvider ?? provider ?? undefined,
              model: model ?? undefined,
            },
            update: {
              isDeleted: false,
              text: translatedText,
              provider: infrastructureProvider ?? provider ?? undefined,
              model: model ?? undefined,
            },
          })
        }

        // An invitee gets no DB record and can't see the room at all until
        // this, the owner's first real message — see
        // pendingInviteeUserIds' doc comment. Must run before the
        // notify below, so a freshly-materialized member's push actually
        // reaches them. Passing this message's own createdAt keeps THIS
        // message itself already bubble-attributed as multi-member — see
        // materializePendingConversationInvitees's joinedAt doc comment.
        let committedMemberUserIds: string[] | null = null
        try {
          if (body.translationUpdate !== true) {
            committedMemberUserIds = await materializePendingConversationInvitees(tracking.sessionKey, message.createdAt)
          }
          if (Array.isArray(committedMemberUserIds)) {
            console.info('[conversation-message] membership-ready', {
              messageId,
              memberCount: committedMemberUserIds.length,
            })
          }
        } catch (error) {
          console.error('Materializing pending conversation invitees failed:', error)
        }

        // If this was the first message in a pending-invite room, use the
        // member IDs returned from the committed materialization transaction.
        // Otherwise, use the current membership snapshot for an already-live
        // room. In both cases the list fan-out is based on a stable member set.
        const memberUserIds = committedMemberUserIds
          ?? await listChannelMemberUserIdsBySessionKey(tracking.sessionKey).catch(() => [])
        try {
          // Lets any other member's already-open room — and their conversation
          // LIST screen — pick this up without waiting on their own poll cycle.
          // The publish helper absorbs transport failures, but awaiting it here
          // keeps the request alive long enough for the messaging service to
          // receive the event instead of dropping it after the response ends.
          // Retained membership rows include departed users. Match history's
          // point-in-time attribution; a solo turn retried after an invitation
          // must not suddenly become an account-attributed shared-room bubble.
          const sharedAtMessage = memberUserIds.length >= 2 && await prisma.appConversationChannelMember.count({
            where: { channel: { sessionKey: tracking.sessionKey }, joinedAt: { lte: message.createdAt },
              OR: [{ leftAt: null }, { leftAt: { gt: message.createdAt } }] },
          }).then(count => count >= 2).catch(() => false)
          const replyTo = normalizeMessageReplyReference(persistedMetadata?.replyTo)
          if (voiceCaption) {
            // A call caption: no text goes out on the room's channel (people
            // outside the call watch it too) and the room lists do not move.
            // Open rooms reload, and the server gives each viewer what they
            // may read.
            await notifyConversationMessage(tracking.sessionKey, [])
          } else if (sharedAtMessage) {
            // An operator / official sender stays labeled on the live bubble
            // too (`speakerBadge`, only present when the sender has a badge).
            const speakerBadge = resolveAccountBadge(message.user)
            const speakerCountry = message.user ? resolveNationalityCountry(message.user.nationalityCountry, message.user.primaryLanguages) : null
            await notifyConversationMessage(tracking.sessionKey, memberUserIds, {
              id: clientMessageId, originalText: sourceText, originalLang: sourceLanguage,
              ...(originalDisplayText ? { originalDisplayText } : {}),
              ...pickSourceLanguageBubbleFlags(persistedMetadata ?? messageMetadata),
              translations, translationFinalized: Object.fromEntries(Object.keys(translations).map(lang => [lang, true])),
              targetLanguages: committedTargetLanguages, createdAtMs: message.createdAt.getTime(),
              serverCreatedAtMs: orderStartedAtMs ?? message.createdAt.getTime(), serverMessageId: message.id,
              serverPersistedAtMs: message.createdAt.getTime(),
              speakerUserId: userId, speakerName: message.user?.name ?? null, speakerImage: message.user?.image ?? null,
              ...(speakerBadge ? { speakerBadge } : {}),
              ...(speakerCountry ? { speakerCountry } : {}),
              ...(replyTo ? { replyTo } : {}),
            })
          } else {
            await notifyConversationMessage(tracking.sessionKey, memberUserIds)
          }
        } catch (error) {
          console.error('Conversation realtime notification failed:', error)
        }
        if (messageId && !voiceCaption) {
          const pushArgs = {
            messageId,
            sessionKey: tracking.sessionKey,
            sourceText,
            sourceLanguage,
            senderUserId: userId,
            memberUserIds,
          }
          const sendMessagePush = async (pushTranslations: Record<string, string>) => {
            try {
              await sendPushNotificationForConversationMessage({ ...pushArgs, translations: pushTranslations })
            } catch (error) {
              console.error('Conversation message push failed:', error)
            }
          }
          // The push shows each recipient the translation into their language. When the original
          // arrives ahead of its translation, its translation update sends the push; the original
          // only sends it (untranslated) if that update has not come within the wait.
          if (body.translationUpdate === true) {
            // A later re-translation of an old message is not news to the room.
            const isFreshMessage = Date.now() - message.createdAt.getTime() <= MESSAGE_PUSH_TRANSLATION_WAIT_MS * 2
            if (isFreshMessage && claimConversationMessagePush(messageId)) await sendMessagePush(translations)
          } else if (body.translationPending === true && Object.keys(translations).length === 0) {
            const pendingMessageId = messageId
            after(async () => {
              await new Promise((resolve) => setTimeout(resolve, MESSAGE_PUSH_TRANSLATION_WAIT_MS))
              if (!claimConversationMessagePush(pendingMessageId)) return
              await sendMessagePush(await readMessageFinalTranslations(pendingMessageId))
            })
          } else if (claimConversationMessagePush(messageId)) {
            await sendMessagePush(translations)
          }
        }
        // A message stored without some translations (the app's translation request was
        // cut off, refused or failed, or its answer is slow to come back over the sender's
        // connection) gets them from the server, unless the app's own translationUpdate
        // lands first. A translationUpdate itself never schedules one.
        if (messageId && !voiceCaption && body.translationUpdate !== true
          && needsTranslationBackfill({ targetLanguages: committedTargetLanguages, sourceLanguage, translations })) {
          const backfill = { messageId, sessionKey: tracking.sessionKey, targetLanguages: committedTargetLanguages }
          after(async () => {
            try {
              const translated = clientMessageId ? await waitForFinalize(tracking.sessionKey, clientMessageId, sourceText) : null
              // The sender's app has the answer too and usually stores it within a moment.
              if (translated) await new Promise((resolve) => setTimeout(resolve, SENDER_UPDATE_GRACE_MS))
              await backfillMessageTranslations({ ...backfill, translated })
            } catch (error) {
              console.error('Message translation backfill failed:', error instanceof Error ? error.name : 'unknown')
            }
          })
        }
        // The AI title can take minutes (the ChatGPT pool waits up to 120s and retries),
        // so it runs after the response and never holds the sender's write.
        if (body.translationPending !== true && !voiceCaption) {
          after(async () => {
            try {
              await maybeGenerateConversationTitleForSession({ sessionKey: tracking.sessionKey })
            } catch (error) {
              console.error('Conversation auto title generation failed:', error)
            }
          })
        }
        if (messageId && body.translationUpdate !== true && !voiceCaption) {
          const committedMessageId = messageId
          // Staff alerts run after the response so their realtime publication
          // cannot delay the sender.
          after(async () => {
            try {
              await notifyOperatorInboxActivity({
                sessionKey: tracking.sessionKey,
                senderUserId: userId,
                memberUserIds,
                messageId: committedMessageId,
                preview: sourceText,
                kind: 'text',
              })
            } catch (error) {
              console.error('Operator inbox notify failed:', error)
            }
          })
        }
      }
    }

    const eventMetadata: Prisma.JsonObject = {}
    if (clientMessageId) eventMetadata.clientMessageId = clientMessageId
    if (sourceLanguage && sourceLanguage !== 'unknown') eventMetadata.sourceLanguage = sourceLanguage
    if (sourceText) eventMetadata.sourceTextLength = sourceText.length
    if (Object.keys(translations).length > 0) eventMetadata.translations = translations
    if (provider) eventMetadata.provider = provider
    if (infrastructureProvider) eventMetadata.infrastructureProvider = infrastructureProvider
    if (model) eventMetadata.model = model
    if (translationPromptTokens !== null) eventMetadata.translationPromptTokens = translationPromptTokens
    if (translationCompletionTokens !== null) eventMetadata.translationCompletionTokens = translationCompletionTokens
    if (translationTotalTokens !== null) eventMetadata.translationTotalTokens = translationTotalTokens
    if (typeof sttDurationMs === 'number') eventMetadata.sttDurationMs = sttDurationMs
    if (typeof totalDurationMs === 'number') eventMetadata.totalDurationMs = totalDurationMs
    addDurationAnomalyMetadata(eventMetadata, durationValidation.anomaly)
    if (clientMetadata) eventMetadata.clientMetadata = clientMetadata

    await createTrackedEventLog({
      userId,
      tracking,
      clientContext,
      sessionKey: tracking.sessionKey,
      messageId,
      eventType,
      ...(body.translationUpdate === true ? { skipAnalyticsCapture: true } : {}),
      metadata: Object.keys(eventMetadata).length > 0 ? eventMetadata : undefined,
    })

    return response
  } catch (error) {
    console.error('Client event logging failed:', error)
    const errorResponse = NextResponse.json({ error: 'client_event_log_failed' }, { status: 500 })
    ensureTrackingContext(request, errorResponse, { sessionKeyHint })
    return errorResponse
  }
}
