import { generateKeyPairSync } from 'node:crypto'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { LEGAL_DOCUMENT_LOCALES } from '@/i18n/config'

const m = vi.hoisted(() => ({
  userFindMany: vi.fn(), userFindUnique: vi.fn(),
  notificationFindUnique: vi.fn(),
  channelFindUnique: vi.fn(),
  tokenDeleteMany: vi.fn(),
  messageFindUnique: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findMany: m.userFindMany, findUnique: m.userFindUnique },
    userNotification: { findUnique: m.notificationFindUnique },
    appConversationChannel: { findUnique: m.channelFindUnique },
    userPushToken: { deleteMany: m.tokenDeleteMany },
    appMessage: { findUnique: m.messageFindUnique },
  },
}))

import {
  pickMessagePushText,
  buildApnsPayload,
  resolvePushCopy,
  resolvePushPhotoFields,
  conversationMessageCollapseKey,
  sendPushNotificationForConversationMessage,
  sendPushNotificationForRecalledConversationMessage,
  sendPushNotificationForUserNotification,
  sendPushNotificationForVoiceCallStarted,
  sendPushToUsers,
  type PushMessage,
} from './push-notifications'

const FCM_SEND_URL = 'https://fcm.googleapis.com/v1/projects/test-project/messages:send'
const deadTokens = new Set<string>()
async function fakeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = String(input)
  if (url === 'https://oauth2.googleapis.com/token') {
    return new Response(JSON.stringify({ access_token: 'test-access-token', expires_in: 3600 }), { status: 200 })
  }
  if (url === FCM_SEND_URL) {
    const body = JSON.parse(String(init?.body)) as { message: { token: string } }
    return deadTokens.has(body.message.token)
      ? new Response('{"error":{"status":"NOT_FOUND","details":["UNREGISTERED"]}}', { status: 404 })
      : new Response('{}', { status: 200 })
  }
  throw new Error(`unexpected fetch: ${url}`)
}
const fetchMock = vi.fn(fakeFetch)

type SentFcmMessage = {
  token: string
  notification: { title: string; body: string }
  data: Record<string, string>
  android: { notification: { channel_id: string; sound?: string; tag?: string } }
}

function sentMessages(): SentFcmMessage[] {
  return fetchMock.mock.calls
    .filter(([input]) => String(input) === FCM_SEND_URL)
    .map(([, init]) => (JSON.parse(String(init?.body)) as { message: SentFcmMessage }).message)
    .sort((left, right) => left.token.localeCompare(right.token))
}

function sentBodyByToken(): Record<string, string> {
  return Object.fromEntries(sentMessages().map((message) => [message.token, message.notification.body]))
}

function androidToken(id: string) {
  return { id, platform: 'android', token: `fcm-${id}`, environment: 'production' }
}

function message(overrides: Partial<PushMessage>): PushMessage {
  return {
    notificationId: 'n1',
    type: 'conversation_message',
    actorId: 'actor_1',
    actorLabel: 'Ada',
    recipientLanguage: 'en',
    messagePreview: 'hi',
    ...overrides,
  }
}

let fcmPrivateKey = ''

beforeAll(() => {
  // A throwaway key: FCM calls are intercepted by the fetch mock, but the
  // OAuth assertion is still signed for real.
  fcmPrivateKey = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  }).privateKey
})

beforeEach(() => {
  vi.resetAllMocks()
  deadTokens.clear()
  fetchMock.mockImplementation(fakeFetch)
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('APNS_TEAM_ID', '')
  vi.stubEnv('FCM_PROJECT_ID', 'test-project')
  vi.stubEnv('FCM_CLIENT_EMAIL', 'push@test-project.iam.gserviceaccount.com')
  vi.stubEnv('FCM_PRIVATE_KEY', fcmPrivateKey)
  m.channelFindUnique.mockResolvedValue({ id: 'chan_1' })
  m.tokenDeleteMany.mockResolvedValue({ count: 0 })
  m.messageFindUnique.mockResolvedValue({ isDeleted: false })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('resolvePushCopy: fallbacks', () => {
  const base = { notificationId: 'n', actorId: '', actorLabel: '' }
  it('names an unnamed sender and the generic notification in the recipient language', () => {
    expect(resolvePushCopy({ ...base, type: 'something_new', recipientLanguage: 'ko' })).toEqual({ title: 'HashChat', body: '새 알림이 있어요.' })
    expect(resolvePushCopy({ ...base, type: 'something_new', recipientLanguage: 'xx' })).toEqual({ title: 'HashChat', body: 'You have a new notification.' })
    expect(resolvePushCopy({ ...base, type: 'voice_call_started', recipientLanguage: 'de' }).body).toContain('Jemand')
  })

  it('tells the host of the always-open room that a guest came in, not that a voice talk started', () => {
    const push = { ...base, type: 'voice_call_started', actorLabel: 'Ada' }
    expect(resolvePushCopy({ ...push, ownRoomVisit: true, recipientLanguage: 'ko' })).toEqual({ title: '내 보이스룸', body: 'Ada님이 들어왔어요' })
    for (const locale of LEGAL_DOCUMENT_LOCALES) {
      expect(resolvePushCopy({ ...push, ownRoomVisit: true, recipientLanguage: locale }).body, locale).toContain('Ada')
      expect(resolvePushCopy({ ...push, ownRoomVisit: true, recipientLanguage: locale }), locale).not.toEqual(resolvePushCopy({ ...push, recipientLanguage: locale }))
    }
  })
})

describe('resolvePushCopy: conversation_message', () => {
  it('has a translated title in every one of the 15 primary UI languages', () => {
    const titles = new Set<string>()
    for (const locale of LEGAL_DOCUMENT_LOCALES) {
      const copy = resolvePushCopy(message({ recipientLanguage: locale }))
      expect(copy.title.trim(), locale).not.toBe('')
      expect(copy.body, locale).toContain('Ada')
      expect(copy.body, locale).toContain('hi')
      titles.add(copy.title)
    }
    expect(titles.size).toBe(15)
  })

  it('covers it, ru, ar, hi, th and vi (previously English)', () => {
    const english = resolvePushCopy(message({ recipientLanguage: 'en' })).title
    for (const language of ['it', 'ru', 'ar', 'hi', 'th', 'vi']) {
      expect(resolvePushCopy(message({ recipientLanguage: language })).title, language).not.toBe(english)
    }
  })

  it('keeps the existing per-language formats', () => {
    expect(resolvePushCopy(message({ recipientLanguage: 'ko' }))).toEqual({ title: '새 메시지', body: 'Ada님: hi' })
    expect(resolvePushCopy(message({ recipientLanguage: 'ja' }))).toEqual({ title: '新しいメッセージ', body: 'Adaさん: hi' })
    expect(resolvePushCopy(message({ recipientLanguage: 'zh-cn' }))).toEqual({ title: '新消息', body: 'Ada：hi' })
    expect(resolvePushCopy(message({ recipientLanguage: 'zh-TW' }))).toEqual({ title: '新訊息', body: 'Ada：hi' })
    expect(resolvePushCopy(message({ recipientLanguage: 'fr' }))).toEqual({ title: 'Nouveau message', body: 'Ada : hi' })
    expect(resolvePushCopy(message({ recipientLanguage: 'en' }))).toEqual({ title: 'New message', body: 'Ada: hi' })
  })

  it('resolves region tags and falls back to English for an unknown language', () => {
    expect(resolvePushCopy(message({ recipientLanguage: 'ko-KR' })).title).toBe('새 메시지')
    expect(resolvePushCopy(message({ recipientLanguage: 'pt-BR' })).title).toBe('Nova mensagem')
    expect(resolvePushCopy(message({ recipientLanguage: 'xx' })).title).toBe('New message')
  })

  it('collapses whitespace in the preview and never sends an empty one', () => {
    expect(resolvePushCopy(message({ messagePreview: '  a \n b ' })).body).toBe('Ada: a b')
    expect(resolvePushCopy(message({ messagePreview: '   ' })).body).toBe('Ada: …')
  })
})

describe('resolvePushCopy: operator_inbox_message (placeholder copy)', () => {
  it('uses the Korean title for Korean staff and English otherwise', () => {
    expect(resolvePushCopy(message({ type: 'operator_inbox_message', recipientLanguage: 'ko', messagePreview: 'hello' })))
      .toEqual({ title: '운영 계정 새 메시지', body: 'Ada: hello' })
    expect(resolvePushCopy(message({ type: 'operator_inbox_message', recipientLanguage: 'ja', messagePreview: 'hello' })))
      .toEqual({ title: 'New message for a HashChat-run account', body: 'Ada: hello' })
  })
})

describe('sendPushNotificationForConversationMessage', () => {
  function roomWith(sender: Record<string, unknown>) {
    m.userFindMany.mockResolvedValue([
      { id: 'sender', name: 'Mina', handle: 'mina', isOfficial: false, isOperator: false, language: 'en', pageLanguage: null, pushTokens: [], ...sender },
      { id: 'ko_user', name: 'Jiwoo', handle: 'jiwoo', isOfficial: false, isOperator: false, language: 'ko-KR', pageLanguage: 'ko', pushTokens: [androidToken('ko')] },
      { id: 'en_user', name: 'Ann', handle: 'ann', isOfficial: false, isOperator: false, language: 'en', pageLanguage: null, pushTokens: [androidToken('en')] },
    ])
  }

  async function send() {
    await sendPushNotificationForConversationMessage({
      messageId: 'msg_1',
      sessionKey: 'sess_1',
      sourceText: '안녕',
      senderUserId: 'sender',
      memberUserIds: ['sender', 'ko_user', 'en_user'],
    })
  }

  it('shows an operator sender like a regular one, in each recipient\'s own language', async () => {
    roomWith({ isOperator: true })
    await send()
    expect(m.userFindMany).toHaveBeenCalledWith(expect.objectContaining({
      select: expect.objectContaining({ isOfficial: true, isOperator: true }),
    }))
    expect(sentBodyByToken()).toEqual({
      'fcm-ko': 'Mina님: 안녕',
      'fcm-en': 'Mina: 안녕',
    })
    const [first] = sentMessages()
    expect(first.data).toMatchObject({ type: 'conversation_message', conversationId: 'chan_1', notificationId: 'msg_1' })
  })

  it('labels an official sender as official', async () => {
    roomWith({ isOfficial: true })
    await send()
    expect(sentBodyByToken()).toEqual({ 'fcm-ko': 'Mina (공식)님: 안녕', 'fcm-en': 'Mina (Official): 안녕' })
  })

  it('leaves a regular sender\'s name unchanged', async () => {
    roomWith({})
    await send()
    expect(sentBodyByToken()).toEqual({ 'fcm-ko': 'Mina님: 안녕', 'fcm-en': 'Mina: 안녕' })
  })

  it('still deletes a dead token', async () => {
    roomWith({ isOperator: true })
    deadTokens.add('fcm-en')
    await send()
    expect(m.tokenDeleteMany).toHaveBeenCalledWith({ where: { id: { in: ['en'] } } })
  })

  it('tags the push so a later rewrite can replace it', async () => {
    roomWith({})
    await send()
    expect(sentMessages().map((sent) => sent.android.notification)).toEqual([
      expect.objectContaining({ tag: 'msg-msg_1', channel_id: 'mingle_notifications', sound: 'default' }),
      expect.objectContaining({ tag: 'msg-msg_1', channel_id: 'mingle_notifications', sound: 'default' }),
    ])
  })

  it('sends nothing for a message unsent before its push went out', async () => {
    roomWith({})
    m.messageFindUnique.mockResolvedValue({ isDeleted: true })
    await send()
    expect(sentMessages()).toEqual([])
  })

  // Owner, 2026-12-25: "다른 유저에는 알리면 안 되지". A left room keeps the
  // membership row, and its messages went on reaching the people who left.
  it('is not sent to someone who left the room', async () => {
    roomWith({})
    m.channelFindUnique.mockResolvedValue({ id: 'chan_1', members: [{ userId: 'en_user', leftAt: new Date('2026-12-25T00:00:00Z') }] })
    await send()
    expect(Object.keys(sentBodyByToken())).toEqual(['fcm-ko'])
  })

  it('tells of a voice talk only the people still in the room', async () => {
    m.userFindUnique.mockResolvedValue({ name: 'Mina', handle: 'mina', isOfficial: false, isOperator: false })
    roomWith({})
    m.channelFindUnique.mockResolvedValue({ members: [{ userId: 'en_user', leftAt: new Date('2026-12-25T00:00:00Z') }] })
    const ring = () => sendPushNotificationForVoiceCallStarted({ channelId: 'chan_1', callId: 'call_1', starterUserId: 'sender', memberUserIds: ['sender', 'ko_user', 'en_user'] })
    await ring()
    expect(m.userFindMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: { in: ['ko_user'] } }) }))
    m.userFindMany.mockClear()
    m.channelFindUnique.mockResolvedValue({ members: ['ko_user', 'en_user'].map((userId) => ({ userId, leftAt: new Date('2026-12-25T00:00:00Z') })) })
    await ring()
    expect(m.userFindMany).not.toHaveBeenCalled()
    // Royce hears of a guest in Royce's own room whatever that room's member list says.
    await sendPushNotificationForVoiceCallStarted({ channelId: 'chan_1', callId: 'call_1', starterUserId: 'sender', memberUserIds: ['ko_user'], evenIfLeft: true })
    expect(m.userFindMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: { in: ['ko_user'] } }) }))
  })

  describe('after the sender unsends the message', () => {
    const sentAt = new Date('2026-11-10T00:00:00Z')

    async function recall() {
      await sendPushNotificationForRecalledConversationMessage({
        messageId: 'msg_1',
        messageCreatedAt: sentAt,
        sessionKey: 'sess_1',
        senderUserId: 'sender',
        memberUserIds: ['sender', 'ko_user', 'en_user'],
      })
    }

    it('silently rewrites the delivered push into the deleted placeholder', async () => {
      roomWith({})
      m.channelFindUnique.mockResolvedValue({ id: 'chan_1', members: [
        { userId: 'ko_user', lastReadAt: null },
        { userId: 'en_user', lastReadAt: new Date(sentAt.getTime() - 1000) },
      ] })
      await recall()
      expect(sentBodyByToken()).toEqual({
        'fcm-ko': 'Mina님: 삭제된 메시지입니다',
        'fcm-en': 'Mina: This message was deleted',
      })
      for (const sent of sentMessages()) {
        expect(sent.android.notification).toMatchObject({ tag: 'msg-msg_1', channel_id: 'mingle_silent_updates' })
        expect(sent.android.notification.sound).toBeUndefined()
        expect(sent.data).toMatchObject({ type: 'conversation_message', recalled: '1', conversationId: 'chan_1' })
      }
    })

    it('skips a member who already opened the room after the message', async () => {
      roomWith({})
      m.channelFindUnique.mockResolvedValue({ id: 'chan_1', members: [
        { userId: 'ko_user', lastReadAt: new Date(sentAt.getTime() + 1000) },
        { userId: 'en_user', lastReadAt: null },
      ] })
      await recall()
      expect(Object.keys(sentBodyByToken())).toEqual(['fcm-en'])
    })

    it('reaches someone who left after the message, not someone who had left before it', async () => {
      roomWith({})
      m.channelFindUnique.mockResolvedValue({ id: 'chan_1', members: [
        { userId: 'ko_user', lastReadAt: null, leftAt: new Date(sentAt.getTime() + 1000) },
        { userId: 'en_user', lastReadAt: null, leftAt: new Date(sentAt.getTime() - 1000) },
      ] })
      await recall()
      expect(Object.keys(sentBodyByToken())).toEqual(['fcm-ko'])
    })
  })
})

describe('conversationMessageCollapseKey', () => {
  it('stays within the 64-byte APNs limit for any id', () => {
    expect(conversationMessageCollapseKey('cm1abc')).toBe('msg-cm1abc')
    const long = conversationMessageCollapseKey('x'.repeat(300))
    expect(long).toMatch(/^msg-[0-9a-f]{40}$/)
    expect(conversationMessageCollapseKey('메시지')).toMatch(/^msg-[0-9a-f]{40}$/)
  })
})

describe('sendPushNotificationForUserNotification', () => {
  it('shows an operator actor like a regular one in the recipient\'s language', async () => {
    m.notificationFindUnique.mockResolvedValue({
      id: 'notif_1',
      type: 'follow',
      postId: null,
      commentId: null,
      recipient: { language: null, pageLanguage: 'ko', pushTokens: [androidToken('ko')] },
      actor: { id: 'op_1', handle: 'mina', name: 'Mina', isOfficial: false, isOperator: true },
    })
    await sendPushNotificationForUserNotification('notif_1')
    expect(m.notificationFindUnique.mock.calls[0][0].select.actor.select).toMatchObject({ isOfficial: true, isOperator: true })
    expect(sentMessages()).toHaveLength(1)
    expect(sentMessages()[0].notification).toEqual({ title: '새 팔로워', body: 'Mina님이 회원님을 팔로우했습니다.' })
  })
})

describe('sendPushToUsers', () => {
  it('builds one message per recipient with a device and sends it to each device', async () => {
    m.userFindMany.mockResolvedValue([
      { id: 'staff_ko', language: 'en', pageLanguage: 'ko', pushTokens: [androidToken('a'), androidToken('b')] },
      { id: 'staff_en', language: null, pageLanguage: null, pushTokens: [androidToken('c')] },
      { id: 'no_device', language: 'ko', pageLanguage: null, pushTokens: [] },
    ])
    const build = vi.fn(({ userId, language }: { userId: string; language: string }) => message({
      type: 'operator_inbox_message',
      notificationId: `alert-${userId}`,
      recipientLanguage: language,
      messagePreview: 'hello',
      navigationUrl: '/admin/inbox/conv_1',
    }))
    await sendPushToUsers(['staff_ko', 'staff_en', 'no_device', 'staff_ko', ''], build)

    expect(m.userFindMany.mock.calls[0][0].where).toEqual({ id: { in: ['staff_ko', 'staff_en', 'no_device'] } })
    expect(build.mock.calls.map(([recipient]) => recipient)).toEqual([
      { userId: 'staff_ko', language: 'ko' },
      { userId: 'staff_en', language: 'en' },
    ])
    expect(sentMessages().map((sent) => [sent.token, sent.notification.title, sent.data.url])).toEqual([
      ['fcm-a', '운영 계정 새 메시지', '/admin/inbox/conv_1'],
      ['fcm-b', '운영 계정 새 메시지', '/admin/inbox/conv_1'],
      ['fcm-c', 'New message for a HashChat-run account', '/admin/inbox/conv_1'],
    ])
    expect(m.tokenDeleteMany).not.toHaveBeenCalled()
  })

  it('skips recipients the builder returns null for and deletes dead tokens', async () => {
    m.userFindMany.mockResolvedValue([
      { id: 'skip', language: 'en', pageLanguage: null, pushTokens: [androidToken('s')] },
      { id: 'keep', language: 'en', pageLanguage: null, pushTokens: [androidToken('dead'), androidToken('live')] },
    ])
    deadTokens.add('fcm-dead')
    await sendPushToUsers(['skip', 'keep'], async ({ userId }) => (userId === 'skip' ? null : message({ type: 'operator_inbox_message' })))
    expect(sentMessages().map((sent) => sent.token)).toEqual(['fcm-dead', 'fcm-live'])
    expect(m.tokenDeleteMany).toHaveBeenCalledWith({ where: { id: { in: ['dead'] } } })
  })

  it('does nothing without push credentials or recipients', async () => {
    vi.stubEnv('FCM_PROJECT_ID', '')
    const build = vi.fn()
    await sendPushToUsers(['staff_ko'], build)
    vi.stubEnv('FCM_PROJECT_ID', 'test-project')
    await sendPushToUsers([], build)
    expect(m.userFindMany).not.toHaveBeenCalled()
    expect(build).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('pickMessagePushText', () => {
  const base = { sourceText: '안녕', sourceLanguage: 'ko', translations: { en: 'Hello', 'zh-CN': '你好' } }

  it('shows the translation into the recipient\'s language', () => {
    expect(pickMessagePushText({ ...base, recipientLanguage: 'en' })).toBe('Hello')
    expect(pickMessagePushText({ ...base, recipientLanguage: 'en-US' })).toBe('Hello')
    expect(pickMessagePushText({ ...base, recipientLanguage: 'zh-CN' })).toBe('你好')
  })

  it('shows the original to a recipient who speaks it or has no translation yet', () => {
    expect(pickMessagePushText({ ...base, recipientLanguage: 'ko' })).toBe('안녕')
    expect(pickMessagePushText({ ...base, recipientLanguage: 'ja' })).toBe('안녕')
    expect(pickMessagePushText({ sourceText: '안녕', recipientLanguage: 'en' })).toBe('안녕')
  })
})

describe("voice_call_started push copy", () => {
  it("names the starter in the recipient's language", async () => {
    const { resolvePushCopy: resolve } = await import("./push-notifications");
    const base = { notificationId: "call-1", type: "voice_call_started", actorId: "u1", actorLabel: "Mina" };
    expect(resolve({ ...base, recipientLanguage: "ko" })).toEqual({ title: "보이스톡", body: "Mina님이 보이스톡을 시작했어요" });
    expect(resolve({ ...base, recipientLanguage: "en" })).toEqual({ title: "Voice talk", body: "Mina started a voice talk" });
    expect(resolve({ ...base, recipientLanguage: "xx" }).title).toBe("Voice talk");
  });
});

describe("join request push copy", () => {
  it("names the person and the room", async () => {
    const { resolvePushCopy: resolve } = await import("./push-notifications");
    const base = { notificationId: "r1:request", actorId: "u1", actorLabel: "Mina", messagePreview: "Tokyo trip" };
    expect(resolve({ ...base, type: "conversation_join_request", recipientLanguage: "ko" }))
      .toEqual({ title: "참여 요청", body: "Mina님이 'Tokyo trip' 방에 참여를 요청했어요" });
    expect(resolve({ ...base, type: "conversation_join_accepted", recipientLanguage: "en" }))
      .toEqual({ title: "Request accepted", body: "You can now enter 'Tokyo trip'" });
  });
});

describe('reply reminder copy', () => {
  it('says who is waiting, in every primary language', () => {
    for (const locale of LEGAL_DOCUMENT_LOCALES) {
      const copy = resolvePushCopy({ notificationId: 'm', type: 'conversation_message', actorId: 'a', actorLabel: 'Mina', recipientLanguage: locale, messagePreview: 'hi', reminder: true })
      expect(copy.title).toContain('Mina')
      expect(copy.body).toBe('hi')
    }
  })
})

describe('the person\'s photo on a push', () => {
  const image = 'https://pub-1.r2.dev/profiles/a.jpg'

  it('sends a chat message with the photo, the name as its title and the message alone below', () => {
    expect(resolvePushPhotoFields(message({ actorImage: image, messagePreview: ' hi\nthere ' })))
      .toEqual({ actorImage: image, photoTitle: 'Ada', photoBody: 'hi there' })
  })

  it('keeps the usual words for every other push, and for a reminder', () => {
    expect(resolvePushPhotoFields(message({ type: 'follow', actorImage: image }))).toEqual({ actorImage: image })
    expect(resolvePushPhotoFields(message({ reminder: true, actorImage: image }))).toEqual({ actorImage: image })
  })

  it('leaves the photo out when there is none, it is not a web address, or the message was unsent', () => {
    for (const actorImage of [undefined, null, '', 'data:image/png;base64,AAAA', 'http://x.test/a.jpg', `https://x.test/${'a'.repeat(600)}`]) {
      expect(resolvePushPhotoFields(message({ actorImage }))).toEqual({})
    }
    expect(resolvePushPhotoFields(message({ recalled: true, actorImage: image }))).toEqual({})
  })

  it('asks iOS to run the extension only for a push with a photo, and keeps the plain text for older apps', () => {
    const withPhoto = JSON.parse(buildApnsPayload(message({ actorImage: image })))
    expect(withPhoto.aps).toEqual({ alert: { title: 'New message', body: 'Ada: hi' }, sound: 'default', badge: 1, 'mutable-content': 1 })
    expect(withPhoto).toMatchObject({ actorImage: image, photoTitle: 'Ada', photoBody: 'hi' })
    const plain = JSON.parse(buildApnsPayload(message({})))
    expect(plain.aps).not.toHaveProperty('mutable-content')
    expect(plain).not.toHaveProperty('actorImage')
  })

  it('fits the longest message into the 4 KB APNs allows', () => {
    const payload = buildApnsPayload(message({
      actorImage: `https://x.test/${'a'.repeat(490)}`, actorLabel: '가'.repeat(60), messagePreview: 'ก'.repeat(240),
      sessionKey: 's'.repeat(80), conversationId: 'c'.repeat(30), navigationUrl: `/ko/conversations?conversation=${'c'.repeat(30)}`,
    }))
    expect(Buffer.byteLength(payload)).toBeLessThan(4096)
  })
})
