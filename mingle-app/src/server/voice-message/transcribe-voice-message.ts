import type { Prisma } from '@prisma/client'
import { listChannelMemberUserIdsBySessionKey, listConversationTranslationLanguagesBySessionKey } from '@/lib/app-conversations'
import { readMessageRecalledAtMs } from '@/lib/message-recall'
import { prisma } from '@/lib/prisma'
import { canonicalizeSttLanguageCode, sanitizeSttLanguageUnion } from '@/lib/stt-languages'
import { canonicalizeTranslationLanguageCode } from '@/lib/translation-languages'
import { normalizeChineseContent } from '@/server/chinese-script-conversion'
import { notifyConversationMessage } from '@/server/conversation-realtime'
import { backfillMessageTranslations } from '@/server/translation/backfill-message-translations'
import { transcribeVoiceRecording, type VoiceTranscript } from './soniox-transcribe'

/**
 * Gives a sent voice message its text (owner, 2026-12-24: "STT 배치처리 살짝
 * 해서 똑같은 텍스트로도 전사해서"): what was said replaces the placeholder as
 * the message's source text, and is translated like a typed message. The
 * message is already in the room; the text joins its bubble a few seconds
 * later. When nothing was heard or it failed, it stays a recording only.
 */
export async function transcribeVoiceMessage(args: { messageId: string; sessionKey: string; clientMessageId: string; bytes: Uint8Array }): Promise<void> {
  const { messageId, sessionKey } = args
  let roomLanguages: string[] = []
  let transcript: VoiceTranscript = { text: '', language: null }
  try {
    roomLanguages = sanitizeSttLanguageUnion((await listConversationTranslationLanguagesBySessionKey(sessionKey)).languages)
    const hints = [...new Set(roomLanguages.map((language) => language.split('-')[0]))]
    transcript = await transcribeVoiceRecording(args.bytes, hints)
  } catch (error) {
    // Never the text itself.
    console.error('[voice-message] transcription failed', error instanceof Error ? error.message.slice(0, 80) : 'unknown')
  }
  const { text } = transcript
  const spoken = canonicalizeTranslationLanguageCode(transcript.language ?? '') || canonicalizeSttLanguageCode(transcript.language ?? '') || 'unknown'
  const language = text
    ? normalizeChineseContent({ sourceLanguage: spoken, sourceText: text, translations: {}, targetLanguages: roomLanguages, candidates: roomLanguages }).sourceLanguage || 'unknown'
    : 'unknown'
  const targetLanguages = roomLanguages.filter((target) => target !== language)

  const saved = await prisma.$transaction(async (tx) => {
    // Same lock as the unsend and the translation backfill.
    const lockKey = JSON.stringify([sessionKey, args.clientMessageId])
    await tx.$queryRaw`SELECT true AS locked FROM pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`
    const current = await tx.appMessage.findUnique({ where: { id: messageId }, select: { isDeleted: true, metadata: true } })
    if (!current || current.isDeleted || readMessageRecalledAtMs(current.metadata) !== null) return false
    const metadata = (current.metadata ?? {}) as Prisma.JsonObject
    const voiceMessage = { ...(metadata.voiceMessage as Prisma.JsonObject), transcript: text ? 'ready' : 'none' }
    if (text) await tx.appMessageContent.updateMany({ where: { messageId, contentType: 'SOURCE' }, data: { text, language } })
    await tx.appMessage.update({
      where: { id: messageId },
      data: text
        ? { sourceLanguage: language, metadata: { ...metadata, voiceMessage, sourceLanguage: language, translationTargetLanguages: targetLanguages } }
        : { metadata: { ...metadata, voiceMessage } },
    })
    return true
  })
  if (!saved) return
  // The words first, then their translations as they come.
  const members = await listChannelMemberUserIdsBySessionKey(sessionKey).catch(() => [])
  await notifyConversationMessage(sessionKey, members, undefined, { timeoutMs: 3000 })
  if (text) await backfillMessageTranslations({ messageId, sessionKey, targetLanguages })
}
