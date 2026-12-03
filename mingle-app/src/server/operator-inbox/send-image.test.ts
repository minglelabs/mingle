import sharp from 'sharp'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  findChannel: vi.fn(),
  findMessage: vi.fn(),
  createMessage: vi.fn(),
  members: vi.fn(),
  blocked: vi.fn(),
  put: vi.fn(),
  audit: vi.fn(),
  realtime: vi.fn(),
  push: vi.fn(),
  inbox: vi.fn(),
  markRead: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: {
    appConversationChannel: { findFirst: m.findChannel },
    appMessage: { findUnique: m.findMessage, create: m.createMessage },
  },
}))
vi.mock('@/lib/app-conversations', () => ({
  isMessageSenderBlockedInConversation: m.blocked,
  listChannelMemberUserIdsBySessionKey: vi.fn(async () => ['op', 'member']),
  listConversationMembersForUser: m.members,
  materializePendingConversationInvitees: vi.fn(async () => ['op', 'member']),
}))
vi.mock('@/server/conversation-image-storage', () => ({ putConversationImage: m.put, deleteConversationImage: vi.fn(async () => {}) }))
vi.mock('@/server/conversation-image-text', () => ({ isConversationImageTextEnabled: () => false, runConversationImageTextJob: vi.fn() }))
vi.mock('@/server/admin/audit', () => ({ writeAdminAudit: m.audit }))
vi.mock('@/server/conversation-realtime', () => ({ notifyConversationMessage: m.realtime }))
vi.mock('@/server/push-notifications', () => ({ sendPushNotificationForConversationMessage: m.push }))
vi.mock('@/server/operator-inbox/notify', () => ({ notifyOperatorInboxActivity: m.inbox }))
vi.mock('@/server/operator-inbox/send', () => ({
  OPERATOR_REPLY_SOURCE: 'operator_reply',
  markOperatorRoomRead: m.markRead,
  operatorReplyClientMessageId: (id: string) => `operator-reply-${id}`,
  OperatorSendError: class extends Error { constructor(readonly code: string) { super(code) } },
}))

import { sendOperatorImage } from './send-image'

const ctx = { adminUserId: 'admin' } as never
const operator = { id: 'op', isActive: true } as never

async function png() {
  return sharp({ create: { width: 40, height: 30, channels: 3, background: '#336699' } })
    .withMetadata({ exif: { IFD0: { Make: 'Camera' } } }).png().toBuffer()
}

describe('sendOperatorImage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    m.findChannel.mockResolvedValue({ id: 'room', sessionKey: 'sk' })
    m.members.mockResolvedValue([{ userId: 'op' }, { userId: 'member' }])
    m.blocked.mockResolvedValue(false)
    m.findMessage.mockResolvedValue(null)
    m.createMessage.mockResolvedValue({ id: 'msg', createdAt: new Date() })
    m.put.mockResolvedValue(undefined)
    m.realtime.mockResolvedValue(undefined)
    m.push.mockResolvedValue(undefined)
    m.inbox.mockResolvedValue(undefined)
  })

  it('stores the photo as a JPEG photo message of the operator and notifies the room', async () => {
    const result = await sendOperatorImage(ctx, { operator, conversationId: 'room', bytes: await png(), contentType: 'image/png', clientRequestId: 'request-1234' })
    expect(result).toEqual({ duplicate: false, messageId: 'msg', clientMessageId: 'operator-reply-request-1234' })
    const [objectKey, jpeg] = m.put.mock.calls[0]
    expect(objectKey).toMatch(/^conversation-images\/.+\.jpg$/)
    const meta = await sharp(jpeg).metadata()
    expect(meta.format).toBe('jpeg')
    expect(meta.exif).toBeUndefined()
    const data = m.createMessage.mock.calls[0][0].data
    expect(data.userId).toBe('op')
    expect(data.metadata.image).toMatchObject({ objectKey, width: 40, height: 30 })
    expect(data.contents.create.text).toBe('📷 Photo')
    expect(m.audit).toHaveBeenCalledWith(ctx, expect.objectContaining({ action: 'inbox.reply', targetId: 'msg' }))
    expect(m.push).toHaveBeenCalled()
    expect(m.inbox).toHaveBeenCalledWith(expect.objectContaining({ kind: 'photo' }))
  })

  it('refuses a file that is not an image before touching the database', async () => {
    await expect(sendOperatorImage(ctx, { operator, conversationId: 'room', bytes: Buffer.from('x'), contentType: 'text/plain', clientRequestId: 'request-1234' }))
      .rejects.toThrow('invalid_image')
    expect(m.findChannel).not.toHaveBeenCalled()
  })

  it('returns the stored photo for a retry with the same request id', async () => {
    const bytes = await png()
    const { createHash } = await import('node:crypto')
    m.findMessage.mockResolvedValue({ id: 'msg', userId: 'op', isDeleted: false, metadata: { image: { sha256: createHash('sha256').update(bytes).digest('hex') } } })
    const result = await sendOperatorImage(ctx, { operator, conversationId: 'room', bytes, contentType: 'image/png', clientRequestId: 'request-1234' })
    expect(result.duplicate).toBe(true)
    expect(m.put).not.toHaveBeenCalled()
  })
})
