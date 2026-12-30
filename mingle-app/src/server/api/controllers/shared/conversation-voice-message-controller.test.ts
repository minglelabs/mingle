import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { NextRequest } from 'next/server'
import { encodeVoiceWav } from '@/lib/voice-message'
const m = vi.hoisted(() => ({ session: vi.fn(), member: vi.fn(), blocked: vi.fn(), materialize: vi.fn(), members: vi.fn(), notify: vi.fn(), push: vi.fn(), inboxNotify: vi.fn(), after: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(), create: vi.fn(), put: vi.fn(), get: vi.fn(), remove: vi.fn(), transcribe: vi.fn(), replyTarget: vi.fn() }))
vi.mock('next/server', async importOriginal => ({ ...await importOriginal<typeof import('next/server')>(), after: m.after }))
vi.mock('@/server/push-notifications', () => ({ sendPushNotificationForConversationMessage: m.push }))
vi.mock('@/server/operator-inbox/notify', () => ({ notifyOperatorInboxActivity: m.inboxNotify }))
vi.mock('@/server/voice-message/transcribe-voice-message', () => ({ transcribeVoiceMessage: m.transcribe }))
vi.mock('@/server/message-reply-target', () => ({ resolveVerifiedMessageReplyReference: m.replyTarget }))
vi.mock('next-auth', () => ({ getServerSession: m.session }))
vi.mock('@/lib/auth-options', () => ({ getAuthOptions: () => ({}) }))
vi.mock('@/lib/prisma', () => ({ prisma: { appMessage: { findUnique: m.findUnique, findFirst: m.findFirst, create: m.create } } }))
vi.mock('@/lib/app-conversations', () => ({ getConversationSessionKeyForMember: m.member, isMessageSenderBlockedInConversation: m.blocked, materializePendingConversationInvitees: m.materialize, listChannelMemberUserIdsBySessionKey: m.members }))
vi.mock('@/server/conversation-image-storage', () => ({ putConversationImage: m.put, getConversationImage: m.get, deleteConversationImage: m.remove }))
vi.mock('@/server/conversation-realtime', () => ({ notifyConversationMessage: m.notify }))
import { postConversationVoiceMessage, readConversationVoiceMessage } from './conversation-voice-message-controller'

const wav = (seconds = 2) => encodeVoiceWav(new Int16Array(16_000 * seconds))
function upload(bytes: Uint8Array, replyToId?: string) {
  const data = new FormData(); data.set('file', new File([new Uint8Array(bytes)], 'voice.wav', { type: 'audio/wav' })); data.set('clientMessageId', 'voice-client-message')
  if (replyToId) data.set('replyToId', replyToId)
  return new NextRequest('http://localhost/api/conversations/room/voice-messages', { method: 'POST', body: data })
}
const stored = (bytes: Uint8Array) => ({ voiceMessage: { objectKey: 'conversation-voice/key.wav', sha256: createHash('sha256').update(bytes).digest('hex'), durationMs: 2000 } })

beforeEach(() => {
  vi.resetAllMocks()
  m.session.mockResolvedValue({ user: { id: 'alice' } }); m.member.mockResolvedValue('session'); m.blocked.mockResolvedValue(false)
  m.members.mockResolvedValue(['alice', 'bob']); m.findUnique.mockResolvedValue(null)
  m.create.mockImplementation(async ({ data }) => ({ id: 'db-voice', ...data, createdAt: new Date() }))
  m.put.mockResolvedValue(undefined); m.remove.mockResolvedValue(undefined)
})

describe('voice messages', () => {
  it.each([['anonymous', 401], ['nonmember', 404], ['blocked', 403]])('refuses %s before storing anything', async (who, status) => {
    if (who === 'anonymous') m.session.mockResolvedValue(null)
    if (who === 'nonmember') m.member.mockResolvedValue(null)
    if (who === 'blocked') m.blocked.mockResolvedValue(true)
    expect((await postConversationVoiceMessage(upload(wav()), 'room')).status).toBe(status)
    expect(m.put).not.toHaveBeenCalled()
  })

  it('stores the recording and one message, then tells the others in their own language', async () => {
    const response = await postConversationVoiceMessage(upload(wav()), 'room')
    expect(response.status).toBe(201)
    expect(await response.json()).toMatchObject({ messageId: 'db-voice', durationMs: 2000 })
    expect(m.put).toHaveBeenCalledWith(expect.stringMatching(/^conversation-voice\/[\w-]+\.wav$/), expect.any(Uint8Array), 'audio/wav')
    expect(m.create.mock.calls[0][0].data).toMatchObject({ userId: 'alice', sessionKey: 'session', metadata: { voiceMessage: { durationMs: 2000, transcript: 'pending' } }, contents: { create: { text: '🎤 Voice message' } } })
    expect(m.notify).toHaveBeenCalledWith('session', ['alice', 'bob'], undefined, { timeoutMs: 3000 })
    // The words are written down and the others told side by side: neither waits for the other.
    await Promise.all(m.after.mock.calls.map(([run]) => run()))
    expect(m.transcribe).toHaveBeenCalledWith({ messageId: 'db-voice', sessionKey: 'session', clientMessageId: 'voice-client-message', bytes: expect.any(Uint8Array) })
    expect(m.push).toHaveBeenCalledWith(expect.objectContaining({ messageId: 'db-voice', memberUserIds: ['alice', 'bob'], translations: expect.objectContaining({ ko: '🎤 음성 메시지' }) }))
    expect(m.inboxNotify).toHaveBeenCalledWith(expect.objectContaining({ kind: 'voice', preview: null }))
  })

  it('keeps the message it answers, and is sent all the same when that one is gone', async () => {
    const quote = { id: 'asked', text: 'where are you?', speakerUserId: 'bob' }
    m.replyTarget.mockResolvedValueOnce(quote)
    expect((await postConversationVoiceMessage(upload(wav(), 'asked'), 'room')).status).toBe(201)
    expect(m.replyTarget).toHaveBeenCalledWith({ sessionKey: 'session', raw: { id: 'asked' } })
    expect(m.create.mock.calls[0][0].data.metadata).toMatchObject({ replyTo: quote, voiceMessage: { transcript: 'pending' } })
    for (const answer of [() => m.replyTarget.mockResolvedValueOnce(null), () => m.replyTarget.mockRejectedValueOnce(new Error('db'))]) {
      m.create.mockClear(); answer()
      expect((await postConversationVoiceMessage(upload(wav(), 'gone'), 'room')).status).toBe(201)
      expect(m.create.mock.calls[0][0].data.metadata).not.toHaveProperty('replyTo')
    }
    m.replyTarget.mockClear()
    await postConversationVoiceMessage(upload(wav()), 'room')
    expect(m.replyTarget).not.toHaveBeenCalled()
  })

  it('refuses files that are not such a recording, or shorter than a second', async () => {
    expect((await postConversationVoiceMessage(upload(new TextEncoder().encode('not audio at all, only some text that is long enough')), 'room')).status).toBe(400)
    expect((await postConversationVoiceMessage(upload(wav(0.5)), 'room')).status).toBe(400)
    expect(m.put).not.toHaveBeenCalled()
  })

  it('never sends a retried recording twice', async () => {
    const bytes = wav()
    m.findUnique.mockResolvedValue({ id: 'db-voice', userId: 'alice', createdAt: new Date(), metadata: stored(bytes) })
    expect((await postConversationVoiceMessage(upload(bytes), 'room')).status).toBe(201)
    expect(m.put).not.toHaveBeenCalled(); expect(m.create).not.toHaveBeenCalled(); expect(m.after).not.toHaveBeenCalled()
  })

  it('plays for members only', async () => {
    m.findFirst.mockResolvedValue({ metadata: stored(wav()) }); m.get.mockResolvedValue(wav())
    const response = await readConversationVoiceMessage('room', 'db-voice')
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('audio/wav')
    m.member.mockResolvedValue(null)
    expect((await readConversationVoiceMessage('room', 'db-voice')).status).toBe(404)
    m.member.mockResolvedValue('session'); m.findFirst.mockResolvedValue({ metadata: { image: {} } })
    expect((await readConversationVoiceMessage('room', 'db-voice')).status).toBe(404)
  })
})
