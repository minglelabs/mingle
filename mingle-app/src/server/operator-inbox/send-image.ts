import { createHash, randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { prisma } from '@/lib/prisma'
import {
  isMessageSenderBlockedInConversation,
  listChannelMemberUserIdsBySessionKey,
  listConversationMembersForUser,
  materializePendingConversationInvitees,
} from '@/lib/app-conversations'
import { CONVERSATION_IMAGE_MAX_BYTES } from '@/lib/conversation-image'
import { writeAdminAudit } from '@/server/admin/audit'
import type { AdminContext } from '@/server/admin/guard'
import { deleteConversationImage, putConversationImage } from '@/server/conversation-image-storage'
import { isConversationImageTextEnabled, runConversationImageTextJob } from '@/server/conversation-image-text'
import { notifyConversationMessage } from '@/server/conversation-realtime'
import { notifyOperatorInboxActivity } from '@/server/operator-inbox/notify'
import { markOperatorRoomRead, OPERATOR_REPLY_SOURCE, OperatorSendError, operatorReplyClientMessageId } from '@/server/operator-inbox/send'
import type { OperatorAccountRecord } from '@/server/operators/operator-guard'
import { sendPushNotificationForConversationMessage } from '@/server/push-notifications'

/**
 * A photo sent from the admin inbox AS the room's operator account (or
 * Hamzzi), stored exactly like a member's photo message (owner, 2026-12-03):
 * the same R2 key space, `metadata.image`, '📷 Photo' SOURCE, push, realtime
 * and photo text job, so the app shows it like any other photo. Re-encoded to
 * JPEG, so no EXIF or other metadata leaves with it. Audited as `inbox.reply`.
 */
export const OPERATOR_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
const PHOTO_TEXT = '📷 Photo'

export type SendOperatorImageInput = {
  operator: OperatorAccountRecord
  conversationId: string
  bytes: Buffer
  contentType: string
  /** Client id of this photo; a retry with the same id never sends twice. */
  clientRequestId: string
}

export type SendOperatorImageResult = { duplicate: boolean; messageId: string; clientMessageId: string }

type StoredImageMetadata = { image?: { sha256?: unknown } } | null

export async function sendOperatorImage(ctx: AdminContext, input: SendOperatorImageInput): Promise<SendOperatorImageResult> {
  const { operator, bytes } = input
  if (!/^[A-Za-z0-9-]{8,64}$/.test(input.clientRequestId)) throw new OperatorSendError('invalid_request_id')
  if (!(OPERATOR_IMAGE_TYPES as readonly string[]).includes(input.contentType) || !bytes.length || bytes.length > CONVERSATION_IMAGE_MAX_BYTES) {
    throw new OperatorSendError('invalid_image')
  }
  if (!operator.isActive) throw new OperatorSendError('operator_inactive')

  const channel = await prisma.appConversationChannel.findFirst({
    where: { id: input.conversationId, OR: [{ isDeleted: false }, { isDeleted: null }] },
    select: { id: true, sessionKey: true },
  })
  if (!channel) throw new OperatorSendError('conversation_not_found')
  const members = await listConversationMembersForUser({ conversationId: channel.id, userId: operator.id })
  if (!members) throw new OperatorSendError('not_member')
  if (await isMessageSenderBlockedInConversation({ sessionKey: channel.sessionKey, userId: operator.id })) {
    throw new OperatorSendError('blocked')
  }
  if (!members.some((member) => member.userId !== operator.id)) throw new OperatorSendError('no_recipients')
  await markOperatorRoomRead(channel, operator.id)

  const clientMessageId = operatorReplyClientMessageId(input.clientRequestId)
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  const identity = { sessionKey_clientMessageId: { sessionKey: channel.sessionKey, clientMessageId } }
  const existing = await prisma.appMessage.findUnique({ where: identity, select: { id: true, userId: true, isDeleted: true, metadata: true } })
  if (existing) {
    if (existing.userId !== operator.id || existing.isDeleted || (existing.metadata as StoredImageMetadata)?.image?.sha256 !== sha256) {
      throw new OperatorSendError('message_conflict')
    }
    return { duplicate: true, messageId: existing.id, clientMessageId }
  }

  let image: { data: Buffer; info: sharp.OutputInfo }
  try {
    const input = sharp(bytes, { limitInputPixels: 80_000_000, animated: false })
    const info = await input.metadata()
    if (!['jpeg', 'png', 'webp'].includes(info.format ?? '')) throw new Error('unsupported_image')
    image = await input.rotate()
      .resize({ width: 2048, height: 2048, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 85 })
      .toBuffer({ resolveWithObject: true })
  } catch {
    throw new OperatorSendError('invalid_image')
  }
  const objectKey = `conversation-images/${randomUUID()}.jpg`
  try {
    await putConversationImage(objectKey, image.data)
  } catch (error) {
    throw new OperatorSendError('image_upload_failed', { cause: error })
  }

  let message: { id: string; createdAt: Date }
  try {
    message = await prisma.appMessage.create({
      data: {
        userId: operator.id,
        sessionKey: channel.sessionKey,
        clientMessageId,
        isDeleted: false,
        sourceLanguage: 'en',
        metadata: {
          source: OPERATOR_REPLY_SOURCE,
          clientMessageId,
          image: { objectKey, sha256, width: image.info.width, height: image.info.height },
        },
        contents: { create: { contentType: 'SOURCE', language: 'en', text: PHOTO_TEXT } },
      },
      select: { id: true, createdAt: true },
    })
  } catch (error) {
    await deleteConversationImage(objectKey).catch(() => {})
    // A concurrent retry with the same id may have committed the same photo.
    const raced = await prisma.appMessage.findUnique({ where: identity, select: { id: true, userId: true, metadata: true } })
    if (raced && raced.userId === operator.id && (raced.metadata as StoredImageMetadata)?.image?.sha256 === sha256) {
      return { duplicate: true, messageId: raced.id, clientMessageId }
    }
    throw error
  }

  await writeAdminAudit(ctx, {
    action: 'inbox.reply',
    operatorUserId: operator.id,
    targetType: 'message',
    targetId: message.id,
    metadata: { conversationId: channel.id, clientMessageId, kind: 'photo' },
  })

  // Delivery is best effort: none of it can turn a stored photo into a failed send.
  let memberUserIds: string[] = []
  try {
    memberUserIds = await materializePendingConversationInvitees(channel.sessionKey, message.createdAt)
      ?? await listChannelMemberUserIdsBySessionKey(channel.sessionKey)
  } catch {
    memberUserIds = await listChannelMemberUserIdsBySessionKey(channel.sessionKey).catch(() => [])
  }
  await notifyConversationMessage(channel.sessionKey, memberUserIds, undefined, { timeoutMs: 3000 }).catch(() => {})
  await sendPushNotificationForConversationMessage({
    messageId: message.id, sessionKey: channel.sessionKey, senderUserId: operator.id, sourceText: PHOTO_TEXT, memberUserIds,
  }).catch((error) => console.error('[operator-inbox] photo_push_failed', error instanceof Error ? error.name : 'unknown'))
  await notifyOperatorInboxActivity({
    sessionKey: channel.sessionKey, conversationId: channel.id, senderUserId: operator.id,
    memberUserIds, messageId: message.id, preview: null, kind: 'photo',
  }).catch(() => {})
  // Text in the photo, translated for the room (no coins: staff sent it).
  if (isConversationImageTextEnabled()) {
    void runConversationImageTextJob({
      messageId: message.id, sessionKey: channel.sessionKey, imageSha256: sha256, objectKey, jpeg: image.data, billedUserId: null,
    }).catch((error) => console.error('[operator-inbox] photo_text_failed', error instanceof Error ? error.name : 'unknown'))
  }
  return { duplicate: false, messageId: message.id, clientMessageId }
}
