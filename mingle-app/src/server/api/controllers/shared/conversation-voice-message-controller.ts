import { createHash, randomUUID } from 'node:crypto'
import type { Prisma } from '@prisma/client'
import { after, NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { resolveVerifiedMessageReplyReference } from '@/server/message-reply-target'
import { mayReadMessageFile } from '@/server/staff-deleted-messages'
import { getConversationSessionKeyForMember, isMessageSenderBlockedInConversation, listChannelMemberUserIdsBySessionKey, materializePendingConversationInvitees } from '@/lib/app-conversations'
import { readVoiceWavDurationMs, VOICE_MESSAGE_MAX_BYTES, VOICE_MESSAGE_MIN_MS, VOICE_MESSAGE_TEXT } from '@/lib/voice-message'
import { voiceMessagePushTranslations } from '@/i18n/voice-message-copy'
import { deleteConversationImage as deleteObject, getConversationImage as getObject, putConversationImage as putObject } from '@/server/conversation-image-storage'
import { notifyConversationMessage } from '@/server/conversation-realtime'
import { sendPushNotificationForConversationMessage } from '@/server/push-notifications'
import { notifyOperatorInboxActivity } from '@/server/operator-inbox/notify'
import { transcribeVoiceMessage } from '@/server/voice-message/transcribe-voice-message'
import { authorizeConversationImageScope as authorize } from './conversation-image-access'

export type StoredVoiceMessage = { objectKey: string; sha256: string; durationMs: number }

/** metadata.voiceMessage of a voice message, or null when the message is not one. */
export function readStoredVoiceMessage(metadata: unknown): StoredVoiceMessage | null {
  const voice = (metadata as { voiceMessage?: Partial<Record<keyof StoredVoiceMessage, unknown>> } | null)?.voiceMessage
  return voice && typeof voice.objectKey === 'string' && /^conversation-voice\/[\w-]+\.wav$/.test(voice.objectKey)
    && typeof voice.sha256 === 'string' && typeof voice.durationMs === 'number' ? voice as StoredVoiceMessage : null
}

/** The recording as a response, for members and for the staff inbox. */
export async function voiceMessageResponse(objectKey: string): Promise<NextResponse> {
  try {
    const bytes = await getObject(objectKey)
    return new NextResponse(new Uint8Array(bytes), { headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } })
  } catch { return NextResponse.json({ error: 'voice_unavailable' }, { status: 503 }) }
}

/** Stores and sends a recording, the way a photo is sent (conversation-image-controller.ts). `replyToId`: the message of the room it answers. */
export async function postConversationVoiceMessage(request: NextRequest, conversationId: string) {
  const scope = await authorize(conversationId)
  if (scope instanceof NextResponse) return scope
  if (await isMessageSenderBlockedInConversation(scope)) return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  if (Number(request.headers.get('content-length')) > VOICE_MESSAGE_MAX_BYTES + 65536) return NextResponse.json({ error: 'voice_too_large' }, { status: 413 })
  let form: FormData
  try { form = await request.formData() } catch { return NextResponse.json({ error: 'invalid_form_data' }, { status: 400 }) }
  const file = form.get('file'), clientMessageId = form.get('clientMessageId'), replyToId = form.get('replyToId')
  if (!(file instanceof File) || !file.size || file.size > VOICE_MESSAGE_MAX_BYTES
    || typeof clientMessageId !== 'string' || !/^[\w-]{12,128}$/.test(clientMessageId)) return NextResponse.json({ error: 'invalid_voice' }, { status: 400 })
  const bytes = new Uint8Array(await file.arrayBuffer())
  const durationMs = readVoiceWavDurationMs(bytes)
  if (durationMs === null || durationMs < VOICE_MESSAGE_MIN_MS) return NextResponse.json({ error: 'invalid_voice' }, { status: 400 })
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  const identity = { sessionKey_clientMessageId: { sessionKey: scope.sessionKey, clientMessageId } }
  const isSame = (row: { userId: string | null; isDeleted: boolean | null; metadata: unknown }) => (
    row.userId === scope.userId && !row.isDeleted && readStoredVoiceMessage(row.metadata)?.sha256 === sha256
  )
  let message = await prisma.appMessage.findUnique({ where: identity })
  let created = false
  if (message && !isSame(message)) return NextResponse.json({ error: 'message_conflict' }, { status: 409 })
  if (!message) {
    const objectKey = `conversation-voice/${randomUUID()}.wav`
    try { await putObject(objectKey, bytes, 'audio/wav') }
    catch { return NextResponse.json({ error: 'voice_upload_failed' }, { status: 503 }) }
    try {
      if (!await getConversationSessionKeyForMember({ conversationId, userId: scope.userId }) || await isMessageSenderBlockedInConversation(scope)) {
        await deleteObject(objectKey).catch(() => {})
        return NextResponse.json({ error: 'forbidden' }, { status: 403 })
      }
      // A target that is gone, or not of this room, never keeps the recording from being sent.
      const replyTo = replyToId ? await resolveVerifiedMessageReplyReference({ sessionKey: scope.sessionKey, raw: { id: replyToId } }).catch(() => null) : null
      message = await prisma.appMessage.create({ data: {
        userId: scope.userId, sessionKey: scope.sessionKey, clientMessageId, sourceLanguage: 'en',
        // 'pending' until transcribeVoiceMessage is done with it.
        metadata: { voiceMessage: { objectKey, sha256, durationMs, transcript: 'pending' }, ...(replyTo ? { replyTo: replyTo as unknown as Prisma.InputJsonObject } : {}) },
        contents: { create: { contentType: 'SOURCE', language: 'en', text: VOICE_MESSAGE_TEXT } },
      } })
      created = true
    } catch (error) {
      await deleteObject(objectKey).catch(() => {})
      // A retry arriving concurrently may have committed the same recording.
      message = await prisma.appMessage.findUnique({ where: identity })
      if (!message || !isSame(message)) {
        console.error('[voice-message] persist failed', error instanceof Error ? error.name : 'unknown')
        return NextResponse.json({ error: 'voice_save_failed' }, { status: 500 })
      }
    }
  }
  if (created) {
    // Only the insert winner notifies, and a failed notification never fails a sent message.
    const messageId = message.id
    after(async () => {
      try { await transcribeVoiceMessage({ messageId, sessionKey: scope.sessionKey, clientMessageId, bytes }) }
      catch (error) { console.error('[voice-message] transcript not saved', error instanceof Error ? error.name : 'unknown') }
    })
    after(async () => {
      let memberUserIds: string[] = []
      try {
        memberUserIds = await listChannelMemberUserIdsBySessionKey(scope.sessionKey)
        await sendPushNotificationForConversationMessage({
          messageId, sessionKey: scope.sessionKey, senderUserId: scope.userId, memberUserIds,
          sourceText: VOICE_MESSAGE_TEXT, sourceLanguage: 'en', translations: voiceMessagePushTranslations(),
        })
      } catch (error) {
        console.error('[voice-message] push failed', error instanceof Error ? error.name : 'unknown')
      }
      await notifyOperatorInboxActivity({
        sessionKey: scope.sessionKey, conversationId, senderUserId: scope.userId,
        memberUserIds, messageId, preview: null, kind: 'voice',
      })
    })
  }
  await materializePendingConversationInvitees(scope.sessionKey, message.createdAt)
  const members = await listChannelMemberUserIdsBySessionKey(scope.sessionKey)
  await notifyConversationMessage(scope.sessionKey, members, undefined, { timeoutMs: 3000 })
  return NextResponse.json({ messageId: message.id, clientMessageId, durationMs }, { status: 201 })
}

export async function readConversationVoiceMessage(conversationId: string, messageId: string) {
  const scope = await authorize(conversationId)
  if (scope instanceof NextResponse) return scope
  const message = await prisma.appMessage.findFirst({ where: { id: messageId, sessionKey: scope.sessionKey }, select: { isDeleted: true, metadata: true } })
  if (!await mayReadMessageFile(message, scope.userId)) return NextResponse.json({ error: 'not_found' }, { status: 404 })
  const voice = readStoredVoiceMessage(message?.metadata)
  return voice ? voiceMessageResponse(voice.objectKey) : NextResponse.json({ error: 'not_found' }, { status: 404 })
}
