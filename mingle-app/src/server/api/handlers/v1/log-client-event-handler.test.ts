import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { __resetConversationMessagePushClaimsForTests } from "@/server/conversation-message-push";
import { NextRequest } from "next/server";

const {
  mockAppMessageUpsert,
  mockAppMessageFindUnique,
  mockOrderLock,
  mockReserveConversationVoiceOrder,
  mockAppMessageContentUpsert,
  mockAppEventLogFindFirst,
  mockCreateTrackedEventLog,
  mockEnsureTrackingContext,
  mockMaybeGenerateConversationTitleForSession,
  mockNotifyConversationMessage,
  mockSendPushNotificationForConversationMessage,
  mockNotifyOperatorInboxActivity,
  mockAfter,
  mockAfterCallbacks,
  mockMaterializePendingConversationInvitees,
  mockIsMessageSenderBlockedInConversation,
  mockListChannelMemberUserIdsBySessionKey,
  mockGetServerSession,
  mockResolveUserIdForTrackedWrite,
  mockMemberCount,
} = vi.hoisted(() => ({
  mockAppMessageUpsert: vi.fn(),
  mockAppMessageFindUnique: vi.fn(),
  mockOrderLock: vi.fn(),
  mockReserveConversationVoiceOrder: vi.fn(),
  mockAppMessageContentUpsert: vi.fn(),
  mockAppEventLogFindFirst: vi.fn(),
  mockCreateTrackedEventLog: vi.fn(),
  mockEnsureTrackingContext: vi.fn(),
  mockMaybeGenerateConversationTitleForSession: vi.fn(),
  mockNotifyConversationMessage: vi.fn(),
  mockSendPushNotificationForConversationMessage: vi.fn(),
  mockNotifyOperatorInboxActivity: vi.fn(),
  mockAfter: vi.fn(),
  mockAfterCallbacks: [] as Array<() => void | Promise<void>>,
  mockMaterializePendingConversationInvitees: vi.fn(),
  mockIsMessageSenderBlockedInConversation: vi.fn(),
  mockListChannelMemberUserIdsBySessionKey: vi.fn(),
  mockGetServerSession: vi.fn(),
  mockResolveUserIdForTrackedWrite: vi.fn(),
  mockMemberCount: vi.fn(),
}));

vi.mock("next-auth", () => ({
  getServerSession: mockGetServerSession,
}));

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return { ...actual, after: mockAfter };
});

vi.mock("@/lib/auth-options", () => ({
  getAuthOptions: () => ({}),
}));

vi.mock("@/lib/request-user-identity", () => ({
  resolveUserIdForTrackedWrite: mockResolveUserIdForTrackedWrite,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: (run: (tx: unknown) => unknown) => run({
      $queryRaw: mockOrderLock,
      appMessage: { upsert: mockAppMessageUpsert, findUnique: mockAppMessageFindUnique },
    }),
    appConversationChannelMember: { count: mockMemberCount },
    appMessage: {
      upsert: mockAppMessageUpsert,
    },
    appMessageContent: {
      upsert: mockAppMessageContentUpsert,
    },
    appEventLog: {
      findFirst: mockAppEventLogFindFirst,
    },
  },
}));

vi.mock("@/lib/app-analytics", () => ({
  createTrackedEventLog: mockCreateTrackedEventLog,
  ensureTrackingContext: mockEnsureTrackingContext,
  parseClientContext: () => ({}),
  sanitizeNonNegativeInt: (value: unknown) => {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
    return Math.trunc(value);
  },
}));

vi.mock("@/server/conversation-auto-title", () => ({
  maybeGenerateConversationTitleForSession: mockMaybeGenerateConversationTitleForSession,
}));

vi.mock("@/server/conversation-realtime", () => ({
  notifyConversationMessage: mockNotifyConversationMessage,
  reserveConversationVoiceOrder: mockReserveConversationVoiceOrder,
}));

vi.mock("@/server/push-notifications", () => ({
  sendPushNotificationForConversationMessage: mockSendPushNotificationForConversationMessage,
}));

vi.mock("@/server/operator-inbox/notify", () => ({
  notifyOperatorInboxActivity: mockNotifyOperatorInboxActivity,
}));

vi.mock("@/lib/app-conversations", () => ({
  materializePendingConversationInvitees: mockMaterializePendingConversationInvitees,
  isMessageSenderBlockedInConversation: mockIsMessageSenderBlockedInConversation,
  listChannelMemberUserIdsBySessionKey: mockListChannelMemberUserIdsBySessionKey,
}));

import { handleLogClientEventV1 } from "@/server/api/handlers/v1/log-client-event-handler";
import { mintVoiceOrderReceipt } from '@/lib/voice-order-receipt';

const runAfterCallbacks = () => Promise.all(mockAfterCallbacks.map((callback) => callback()));

describe("handleLogClientEventV1", () => {
  afterEach(() => vi.unstubAllEnvs());
  beforeEach(() => {
    vi.clearAllMocks();
    __resetConversationMessagePushClaimsForTests();
    mockAfterCallbacks.length = 0;
    mockAfter.mockImplementation((callback: () => void | Promise<void>) => {
      mockAfterCallbacks.push(callback);
    });
    mockAppMessageFindUnique.mockResolvedValue(null);
    mockOrderLock.mockResolvedValue([{ locked: true }]);
    mockReserveConversationVoiceOrder.mockImplementation(async scope => mintVoiceOrderReceipt(scope));
    mockEnsureTrackingContext.mockReturnValue({
      externalUserId: "anon_device",
      sessionKey: "sess_123",
    });
    mockGetServerSession.mockResolvedValue(null);
    mockResolveUserIdForTrackedWrite.mockResolvedValue("user_123");
    mockAppMessageUpsert.mockResolvedValue({ id: "message_123", createdAt: new Date("2026-04-12T09:00:00.000Z") });
    mockAppMessageContentUpsert.mockResolvedValue({});
    mockAppEventLogFindFirst.mockResolvedValue(null);
    mockCreateTrackedEventLog.mockResolvedValue(undefined);
    mockMaybeGenerateConversationTitleForSession.mockResolvedValue(undefined);
    mockSendPushNotificationForConversationMessage.mockResolvedValue(undefined);
    mockMaterializePendingConversationInvitees.mockResolvedValue(undefined);
    mockIsMessageSenderBlockedInConversation.mockResolvedValue(false);
    mockListChannelMemberUserIdsBySessionKey.mockResolvedValue(["user_123"]);
    mockMemberCount.mockResolvedValue(2);
  });

  it("reserves voice order without creating a message, then stores the verified order separately", async () => {
    vi.stubEnv('MINGLE_REALTIME_SECRET', 'test-only');
    const request = (body: object) => new NextRequest('https://example.com/api/ios/v2.0.2/log/client-event', {
      method: 'POST', body: JSON.stringify({ sessionKey: 'sess_123', clientMessageId: 'voice_1', ...body }),
    });
    const started = await handleLogClientEventV1(request({ eventType: 'stt_turn_started', reserveOrder: true }));
    const { orderReceipt } = await started.json();
    expect(typeof orderReceipt).toBe('string');
    expect(mockAppMessageUpsert).not.toHaveBeenCalled();
    expect(mockNotifyConversationMessage).not.toHaveBeenCalled();
    await handleLogClientEventV1(request({ eventType: 'stt_turn_finalized', sourceText: 'hello',
      sourceLanguage: 'en', orderReceipt, translationPending: true }));
    const write = mockAppMessageUpsert.mock.calls[0][0];
    expect(write.create.metadata.orderStartedAtMs).toEqual(expect.any(Number));
    expect(write.create.createdAt).toBeUndefined();
    expect(write.update.createdAt).toBeUndefined();
    mockIsMessageSenderBlockedInConversation.mockResolvedValue(true);
    expect((await handleLogClientEventV1(request({ eventType: 'stt_turn_started', reserveOrder: true }))).status).toBe(403);
  });

  it.each([undefined, 1700000000000])('keeps persisted order for missing or different receipts on translation retries: %s', async savedOrder => {
    vi.stubEnv('MINGLE_REALTIME_SECRET', 'test-only');
    mockListChannelMemberUserIdsBySessionKey.mockResolvedValue(['user_123', 'user_456']);
    const createdAt = new Date('2026-04-12T09:00:00.000Z');
    mockAppMessageFindUnique.mockResolvedValue({ createdAt, metadata: savedOrder ? { orderStartedAtMs: savedOrder } : {} });
    mockAppMessageUpsert.mockImplementation(async args => ({ id: 'message_123', createdAt, metadata: args.update.metadata }));
    const receipt = mintVoiceOrderReceipt({ userId: 'user_123', sessionKey: 'sess_123', clientMessageId: 'voice_1' });
    for (const orderReceipt of [undefined, receipt]) {
      const response = await handleLogClientEventV1(new NextRequest('https://example.com/api/ios/v2.0.3/log/client-event', {
        method: 'POST', body: JSON.stringify({ sessionKey: 'sess_123', clientMessageId: 'voice_1', eventType: 'stt_turn_finalized',
          sourceText: 'hello', sourceLanguage: 'en', translations: { ko: '안녕' }, translationUpdate: true, orderReceipt }),
      }));
      expect(response.status).toBe(200);
      expect(mockAppMessageUpsert.mock.lastCall?.[0].update.metadata.orderStartedAtMs).toBe(savedOrder ?? createdAt.getTime());
      expect(mockNotifyConversationMessage.mock.lastCall?.[2].serverCreatedAtMs).toBe(savedOrder ?? createdAt.getTime());
    }
    expect(mockOrderLock).toHaveBeenCalledTimes(2);
    expect(mockOrderLock.mock.invocationCallOrder[0]).toBeLessThan(mockAppMessageFindUnique.mock.invocationCallOrder[0]);
    expect(mockAppMessageFindUnique.mock.invocationCallOrder[0]).toBeLessThan(mockAppMessageUpsert.mock.invocationCallOrder[0]);
  });

  it('resolves a live reservation when finalization beats the first socket echo', async () => {
    vi.stubEnv('MINGLE_REALTIME_SECRET', 'test-only');
    const order = Date.now() - 12000;
    mockReserveConversationVoiceOrder.mockResolvedValue(mintVoiceOrderReceipt({ userId: 'user_123', sessionKey: 'sess_123', clientMessageId: 'voice_1' }, order));
    await handleLogClientEventV1(new NextRequest('https://example.com/api/ios/v2.0.3/log/client-event', {
      method: 'POST', body: JSON.stringify({ sessionKey: 'sess_123', clientMessageId: 'voice_1', eventType: 'stt_turn_finalized',
        sourceText: 'hello', sourceLanguage: 'en', translationPending: true }),
    }));
    expect(mockAppMessageUpsert.mock.lastCall?.[0].create.metadata.orderStartedAtMs).toBe(order);
  });

  it("publishes translations and leaves the AI title for after the response", async () => {
    await handleLogClientEventV1(new NextRequest('https://example.com/api/ios/v2.0.2/log/client-event', {
      method: 'POST', body: JSON.stringify({ sessionKey: 'sess_123', clientMessageId: 'voice_1',
        eventType: 'stt_turn_finalized', sourceText: 'hello', sourceLanguage: 'en',
        translations: { ko: '안녕' }, translationUpdate: true }),
    }));
    expect(mockNotifyConversationMessage).toHaveBeenCalledOnce();
    expect(mockMaybeGenerateConversationTitleForSession).not.toHaveBeenCalled();
    await runAfterCallbacks();
    expect(mockNotifyConversationMessage.mock.invocationCallOrder[0]).toBeLessThan(mockMaybeGenerateConversationTitleForSession.mock.invocationCallOrder[0]);
  });

  it("keeps historical solo attribution when a room now has multiple retained members", async () => {
    mockListChannelMemberUserIdsBySessionKey.mockResolvedValue(["user_123", "user_456"]);
    mockMemberCount.mockResolvedValue(1);
    await handleLogClientEventV1(new NextRequest('https://example.com/api/ios/v2.0.2/log/client-event', {
      method: 'POST', body: JSON.stringify({ sessionKey: 'sess_123', clientMessageId: 'voice_1',
        eventType: 'stt_turn_finalized', sourceText: 'hello', sourceLanguage: 'en', translationUpdate: true }),
    }));
    expect(mockMemberCount).toHaveBeenCalledWith({ where: {
      channel: { sessionKey: 'sess_123' }, joinedAt: { lte: new Date('2026-04-12T09:00:00.000Z') },
      OR: [{ leftAt: null }, { leftAt: { gt: new Date('2026-04-12T09:00:00.000Z') } }],
    } });
    expect(mockNotifyConversationMessage).toHaveBeenCalledWith('sess_123', ['user_123', 'user_456']);
  });

  it("acknowledges the original without waiting for title AI while translation is pending", async () => {
    const response = await handleLogClientEventV1(new NextRequest("https://example.com/api/ios/v2.0.1/log/client-event", {
      method: "POST", body: JSON.stringify({ eventType: "stt_turn_finalized", sessionKey: "sess_123", clientMessageId: "durable_1", sourceLanguage: "ko", sourceText: "안녕하세요", translationPending: true }),
    }));
    expect(response.status).toBe(200);
    expect(mockAppMessageUpsert).toHaveBeenCalledOnce();
    expect(mockAppMessageContentUpsert).toHaveBeenCalledOnce();
    expect(mockMaybeGenerateConversationTitleForSession).not.toHaveBeenCalled();
    expect(mockMaterializePendingConversationInvitees).toHaveBeenCalledOnce();
    expect(mockNotifyConversationMessage).toHaveBeenCalledOnce();
    // The push waits for the translation (see the next test).
    expect(mockSendPushNotificationForConversationMessage).not.toHaveBeenCalled();
  });

  it("sends the push once, translated, from the translation update of a pending original", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-12T09:00:02.000Z"));
    try {
      await handleLogClientEventV1(new NextRequest("https://example.com/api/ios/v2.1.1/log/client-event", {
        method: "POST", body: JSON.stringify({ eventType: "stt_turn_finalized", sessionKey: "sess_123", clientMessageId: "durable_push", sourceLanguage: "ko", sourceText: "안녕하세요", translationPending: true }),
      }));
      expect(mockSendPushNotificationForConversationMessage).not.toHaveBeenCalled();

      mockAppMessageFindUnique.mockResolvedValue({ createdAt: new Date("2026-04-12T09:00:00.000Z"), metadata: {} });
      await handleLogClientEventV1(new NextRequest("https://example.com/api/ios/v2.1.1/log/client-event", {
        method: "POST", body: JSON.stringify({ eventType: "stt_turn_finalized", sessionKey: "sess_123", clientMessageId: "durable_push", sourceLanguage: "ko", sourceText: "안녕하세요", translations: { en: "Hello" }, translationUpdate: true }),
      }));
      expect(mockSendPushNotificationForConversationMessage).toHaveBeenCalledOnce();
      expect(mockSendPushNotificationForConversationMessage).toHaveBeenCalledWith(expect.objectContaining({
        sourceText: "안녕하세요", sourceLanguage: "ko", translations: { en: "Hello" },
      }));

      // The original's fallback finds the push already sent.
      const pending = Promise.all(mockAfterCallbacks.map((callback) => callback()));
      await vi.runAllTimersAsync();
      await pending;
      expect(mockSendPushNotificationForConversationMessage).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("persists waiting translation targets with the source and retains them for its final update", async () => {
    mockListChannelMemberUserIdsBySessionKey.mockResolvedValue(["user_123", "user_456"]);
    const sourceResponse = await handleLogClientEventV1(new NextRequest("https://example.com/api/ios/v2.0.3/log/client-event", {
      method: "POST",
      body: JSON.stringify({
        eventType: "stt_turn_finalized",
        sessionKey: "sess_123",
        clientMessageId: "waiting_targets",
        sourceLanguage: "en",
        sourceText: "hello",
        targetLanguages: ["ko", "ja", "ko", "<script>"],
        translationPending: true,
      }),
    }));

    expect(sourceResponse.status).toBe(200);
    expect(mockAppMessageUpsert.mock.calls[0][0].create.metadata).toMatchObject({
      translationLanguages: [],
      translationTargetLanguages: ["ko", "ja"],
    });
    expect(mockNotifyConversationMessage).toHaveBeenLastCalledWith("sess_123", ["user_123", "user_456"], expect.objectContaining({
      targetLanguages: ["ko", "ja"],
      translations: {},
      translationFinalized: {},
    }));

    mockAppMessageFindUnique.mockResolvedValue({
      createdAt: new Date("2026-04-12T09:00:00.000Z"),
      metadata: { translationTargetLanguages: ["ko", "ja"] },
    });
    mockAppMessageUpsert.mockClear();
    mockNotifyConversationMessage.mockClear();

    const translatedResponse = await handleLogClientEventV1(new NextRequest("https://example.com/api/ios/v2.0.3/log/client-event", {
      method: "POST",
      body: JSON.stringify({
        eventType: "stt_turn_finalized",
        sessionKey: "sess_123",
        clientMessageId: "waiting_targets",
        sourceLanguage: "en",
        sourceText: "hello",
        translations: { ko: "안녕하세요" },
        translationUpdate: true,
      }),
    }));

    expect(translatedResponse.status).toBe(200);
    expect(mockAppMessageUpsert.mock.calls[0][0].update.metadata.translationTargetLanguages).toEqual(["ko", "ja"]);
    expect(mockNotifyConversationMessage).toHaveBeenLastCalledWith("sess_123", ["user_123", "user_456"], expect.objectContaining({
      targetLanguages: ["ko", "ja"],
      translations: { ko: "안녕하세요" },
    }));
  });

  // Mixed-language speech keeps a same-language row (a fully Korean `ko`
  // rendering of a `ko` original with Japanese in it) only while its flags
  // survive. They come from the finalize translation, so they are stored with
  // the translations and read back by history, share and the realtime frame.
  const mixedSourceText = "イザナと 일본어로 잘 인식되는 소니옥스야";
  const mixedTranslationUpdate = (overrides: Record<string, unknown> = {}) => new NextRequest(
    "https://example.com/api/ios/v2.1.0/log/client-event",
    {
      method: "POST",
      body: JSON.stringify({
        eventType: "stt_turn_finalized", sessionKey: "sess_123", clientMessageId: "mixed_1",
        sourceLanguage: "ko", sourceText: mixedSourceText, targetLanguages: ["ko", "en"],
        translations: { ko: "이자나랑 일본어로 잘 인식되는 소니옥스야", ja: "イザナと日本語でよく認識されるソニオックスだよ", en: "Soniox recognizes Izana well." },
        sourceLanguagesMixed: true, sourceTextHasForeignScript: false, translationUpdate: true,
        ...overrides,
      }),
    },
  );

  it("stores the mixed-language flags with the translation result and publishes them", async () => {
    mockListChannelMemberUserIdsBySessionKey.mockResolvedValue(["user_123", "user_456"]);
    mockAppMessageUpsert.mockImplementation(async args => ({
      id: "message_123", createdAt: new Date("2026-04-12T09:00:00.000Z"), metadata: args.update.metadata,
    }));

    const response = await handleLogClientEventV1(mixedTranslationUpdate());

    expect(response.status).toBe(200);
    const write = mockAppMessageUpsert.mock.calls[0][0];
    for (const metadata of [write.create.metadata, write.update.metadata]) {
      expect(metadata.sourceLanguagesMixed).toBe(true);
      // A false flag is simply absent, as on the client.
      expect(metadata).not.toHaveProperty("sourceTextHasForeignScript");
    }
    const contents = mockAppMessageContentUpsert.mock.calls.map(([args]) => args.create);
    expect(contents).toContainEqual(expect.objectContaining({ contentType: "TRANSLATION_FINAL", language: "ko" }));
    const committed = mockNotifyConversationMessage.mock.calls[0][2];
    expect(committed).toMatchObject({ id: "mixed_1", originalLang: "ko", sourceLanguagesMixed: true });
    expect(committed).not.toHaveProperty("sourceTextHasForeignScript");
  });

  it("keeps stored mixed-language flags on a source-only rewrite and lets a new translation result replace them", async () => {
    mockListChannelMemberUserIdsBySessionKey.mockResolvedValue(["user_123", "user_456"]);
    mockAppMessageFindUnique.mockResolvedValue({
      createdAt: new Date("2026-04-12T09:00:00.000Z"),
      metadata: { translationTargetLanguages: ["ko", "ja", "en"], sourceTextHasForeignScript: true },
    });
    mockAppMessageUpsert.mockImplementation(async args => ({
      id: "message_123", createdAt: new Date("2026-04-12T09:00:00.000Z"), metadata: args.update.metadata,
    }));

    // A replayed source delivery carries no translation result.
    await handleLogClientEventV1(mixedTranslationUpdate({
      translations: undefined, sourceLanguagesMixed: undefined, sourceTextHasForeignScript: undefined,
      translationUpdate: undefined, translationPending: true,
    }));
    expect(mockAppMessageUpsert.mock.lastCall?.[0].update.metadata.sourceTextHasForeignScript).toBe(true);
    expect(mockNotifyConversationMessage.mock.lastCall?.[2]).toMatchObject({ sourceTextHasForeignScript: true });

    // A translation result is authoritative for its own flags, including a
    // client that predates them.
    await handleLogClientEventV1(mixedTranslationUpdate({ sourceLanguagesMixed: undefined, sourceTextHasForeignScript: undefined }));
    expect(mockAppMessageUpsert.mock.lastCall?.[0].update.metadata).not.toHaveProperty("sourceTextHasForeignScript");
    expect(mockAppMessageUpsert.mock.lastCall?.[0].update.metadata).not.toHaveProperty("sourceLanguagesMixed");
    expect(mockNotifyConversationMessage.mock.lastCall?.[2]).not.toHaveProperty("sourceTextHasForeignScript");
  });

  it("patches translations and refreshes the room without sending a second push", async () => {
    const response = await handleLogClientEventV1(new NextRequest("https://example.com/api/ios/v2.0.1/log/client-event", {
      method: "POST", body: JSON.stringify({ eventType: "stt_turn_finalized", sessionKey: "sess_123", clientMessageId: "durable_1", sourceLanguage: "ko", sourceText: "안녕하세요", translations: { en: "Hello" }, translationUpdate: true }),
    }));
    expect(response.status).toBe(200);
    expect(mockAppMessageUpsert.mock.calls[0][0].where).toEqual({ sessionKey_clientMessageId: { sessionKey: "sess_123", clientMessageId: "durable_1" } });
    expect(mockAppMessageContentUpsert).toHaveBeenCalledTimes(2);
    await runAfterCallbacks();
    expect(mockMaybeGenerateConversationTitleForSession).toHaveBeenCalledOnce();
    expect(mockMaterializePendingConversationInvitees).not.toHaveBeenCalled();
    expect(mockNotifyConversationMessage).toHaveBeenCalledOnce();
    expect(mockSendPushNotificationForConversationMessage).not.toHaveBeenCalled();
    expect(mockCreateTrackedEventLog).toHaveBeenCalledWith(expect.objectContaining({ skipAnalyticsCapture: true }));
  });

  it.each([
    "ios/v2.0.0", "ios/v2.0.1", "ios/v2.0.2", "ios/v2.0.3", "ios/v2.0.4", "ios/v2.1.0", "ios/v2.1.1",
    "android/v2.0.0", "android/v2.0.1", "android/v2.0.4", "android/v2.1.0", "android/v2.1.1",
  ])("accepts the pre-local-first finalized payload without new flags: %s", async namespace => {
    const response = await handleLogClientEventV1(new NextRequest(`https://example.com/api/${namespace}/log/client-event`, {
      method: "POST",
      body: JSON.stringify({
        eventType: "stt_turn_finalized", sessionKey: "sess_123", clientMessageId: "old_client_1",
        sourceLanguage: "ko", sourceText: "안녕하세요", translations: { en: "Hello" },
      }),
    }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(mockAppMessageUpsert).toHaveBeenCalledOnce();
    expect(mockAppMessageContentUpsert).toHaveBeenCalledTimes(2);
    await runAfterCallbacks();
    expect(mockMaybeGenerateConversationTitleForSession).toHaveBeenCalledOnce();
    expect(mockMaterializePendingConversationInvitees).toHaveBeenCalledOnce();
    expect(mockNotifyConversationMessage).toHaveBeenCalledOnce();
    expect(mockSendPushNotificationForConversationMessage).toHaveBeenCalledOnce();
    expect(mockCreateTrackedEventLog).not.toHaveBeenCalledWith(expect.objectContaining({ skipAnalyticsCapture: true }));
  });

  it("stores both Chinese variants with canonical codes and publishes the display text", async () => {
    mockListChannelMemberUserIdsBySessionKey.mockResolvedValue(["user_123", "user_456"]);
    const response = await handleLogClientEventV1(new NextRequest("https://example.com/api/ios/v2.1.0/log/client-event", {
      method: "POST",
      body: JSON.stringify({
        eventType: "stt_turn_finalized", sessionKey: "sess_123", clientMessageId: "zh_1",
        sourceLanguage: "zh", sourceText: "这个问题很难",
        targetLanguages: ["zh-TW", "ko"], translations: { ko: "이 문제는 어렵다" },
      }),
    }));
    expect(response.status).toBe(200);

    const upsert = mockAppMessageUpsert.mock.calls[0][0];
    expect(upsert.create.sourceLanguage).toBe("zh-TW");
    expect(upsert.create.metadata.translationTargetLanguages).toEqual(["zh-TW", "ko"]);
    const contents = mockAppMessageContentUpsert.mock.calls.map(([args]) => args.create);
    // The source text is stored exactly as recognized.
    expect(contents).toContainEqual(expect.objectContaining({ contentType: "SOURCE", language: "zh-TW", text: "这个问题很难" }));
    expect(contents).toContainEqual(expect.objectContaining({ contentType: "TRANSLATION_FINAL", language: "ko" }));
    expect(contents.some((content) => content.language === "zh")).toBe(false);

    const payload = mockNotifyConversationMessage.mock.calls[0][2];
    expect(payload.originalLang).toBe("zh-TW");
    expect(payload.originalText).toBe("这个问题很难");
    expect(payload.originalDisplayText).toBe("這個問題很難");
    expect(payload.targetLanguages).toEqual(["zh-TW", "ko"]);
  });

  it("keeps zh-CN and zh-TW translations of a non-Chinese source apart", async () => {
    mockListChannelMemberUserIdsBySessionKey.mockResolvedValue(["user_123", "user_456"]);
    await handleLogClientEventV1(new NextRequest("https://example.com/api/ios/v2.1.0/log/client-event", {
      method: "POST",
      body: JSON.stringify({
        eventType: "stt_turn_finalized", sessionKey: "sess_123", clientMessageId: "ko_1",
        sourceLanguage: "ko", sourceText: "이 문제는 어렵다",
        targetLanguages: ["zh-CN", "zh-TW"], translations: { "zh-CN": "这个问题很难", "zh-TW": "這個問題很難" },
      }),
    }));
    const contents = mockAppMessageContentUpsert.mock.calls.map(([args]) => args.create);
    expect(contents.filter((content) => content.contentType === "TRANSLATION_FINAL").map((content) => [content.language, content.text]))
      .toEqual([["zh-CN", "这个问题很难"], ["zh-TW", "這個問題很難"]]);
    const payload = mockNotifyConversationMessage.mock.calls[0][2];
    expect(payload.originalLang).toBe("ko");
    expect(payload.originalDisplayText).toBeUndefined();
    expect(payload.translations).toEqual({ "zh-CN": "这个问题很难", "zh-TW": "這個問題很難" });
  });

  it("persists translation model and infrastructure provider for finalized turns", async () => {
    const request = new NextRequest("https://example.com/api/ios/v1.0.6/log/client-event", {
      method: "POST",
      body: JSON.stringify({
        eventType: "stt_turn_finalized",
        sessionKey: "sess_123",
        clientMessageId: "client_message_123",
        sourceLanguage: "ko",
        sourceText: "안녕하세요",
        provider: "qwen",
        infrastructureProvider: "openrouter",
        model: "qwen/qwen3.5-9b",
        translationPromptTokens: 321,
        translationCompletionTokens: 123,
        translationTotalTokens: 444,
        translations: {
          en: "Hello",
          ja: "こんにちは",
        },
      }),
    });

    const response = await handleLogClientEventV1(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({ ok: true });
    expect(mockAppMessageUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          translationProvider: "openrouter",
          translationModel: "qwen/qwen3.5-9b",
          translationPromptTokens: 321,
          translationCompletionTokens: 123,
          translationTotalTokens: 444,
        }),
        update: expect.objectContaining({
          translationProvider: "openrouter",
          translationModel: "qwen/qwen3.5-9b",
          translationPromptTokens: 321,
          translationCompletionTokens: 123,
          translationTotalTokens: 444,
        }),
      }),
    );
    expect(mockAppMessageContentUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          contentType: "SOURCE",
          provider: "openrouter",
          model: "qwen/qwen3.5-9b",
        }),
      }),
    );
    expect(mockAppMessageContentUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          contentType: "TRANSLATION_FINAL",
          language: "en",
          provider: "openrouter",
          model: "qwen/qwen3.5-9b",
        }),
      }),
    );
    expect(mockAppMessageContentUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          contentType: "TRANSLATION_FINAL",
          language: "ja",
          provider: "openrouter",
          model: "qwen/qwen3.5-9b",
        }),
      }),
    );
    await runAfterCallbacks();
    expect(mockMaybeGenerateConversationTitleForSession).toHaveBeenCalledWith({
      sessionKey: "sess_123",
    });
    // Materializes any pending invitee into a real member before the
    // realtime notify, so a freshly-materialized member's own push actually
    // reaches them for this first message. Passes the message's own
    // createdAt through so that very message is already bubble-attributed
    // as multi-member (see materializePendingConversationInvitees's
    // joinedAt doc comment).
    expect(mockMaterializePendingConversationInvitees).toHaveBeenCalledWith(
      "sess_123",
      new Date("2026-04-12T09:00:00.000Z"),
    );
    expect(mockNotifyConversationMessage).toHaveBeenCalledWith("sess_123", ["user_123"]);
    expect(mockSendPushNotificationForConversationMessage).toHaveBeenCalledWith(expect.objectContaining({
      messageId: "message_123",
      sessionKey: "sess_123",
      sourceText: "안녕하세요",
      senderUserId: "user_123",
      memberUserIds: ["user_123"],
    }));
  });

  it("records hydration order diagnostics without creating another conversation message", async () => {
    const metadata = {
      conversationId: "conversation_123",
      trigger: "push",
      utteranceId: "u-1700000000004-4",
      localCreatedAtMs: 1700000000004,
      serverCreatedAtMs: 1700000001000,
      timestampDeltaMs: 996,
      crossedUtteranceCount: 1,
      crossedUtteranceIds: ["u-1700000000005-5"],
      crossedLiveUtteranceIds: ["u-1700000000005-5"],
      localTimestampPreserved: true,
    };
    const request = new NextRequest("https://example.com/api/ios/v2.0.0/log/client-event", {
      method: "POST",
      body: JSON.stringify({
        eventType: "conversation_hydration_order_preserved",
        sessionKey: "sess_123",
        metadata,
      }),
    });

    const response = await handleLogClientEventV1(request);

    expect(response.status).toBe(200);
    expect(mockAppMessageUpsert).not.toHaveBeenCalled();
    expect(mockAppMessageContentUpsert).not.toHaveBeenCalled();
    expect(mockNotifyConversationMessage).not.toHaveBeenCalled();
    expect(mockCreateTrackedEventLog).toHaveBeenCalledWith(expect.objectContaining({
      eventType: "conversation_hydration_order_preserved",
      messageId: null,
      metadata: {
        clientMetadata: metadata,
      },
    }));
  });

  it("notifies every real member's list topic, not just the room's own sessionKey", async () => {
    mockListChannelMemberUserIdsBySessionKey.mockResolvedValue(["user_123", "user_456"]);

    const request = new NextRequest("https://example.com/api/ios/v1.0.6/log/client-event", {
      method: "POST",
      body: JSON.stringify({
        eventType: "stt_turn_finalized",
        sessionKey: "sess_123",
        clientMessageId: "client_message_multi",
        sourceLanguage: "ko",
        sourceText: "안녕하세요",
        translations: {},
      }),
    });

    const response = await handleLogClientEventV1(request);
    expect(response.status).toBe(200);
    expect(mockListChannelMemberUserIdsBySessionKey).toHaveBeenCalledWith("sess_123");
    expect(mockNotifyConversationMessage).toHaveBeenCalledWith("sess_123", ["user_123", "user_456"], expect.objectContaining({
      id: "client_message_multi", originalText: "안녕하세요", speakerUserId: "user_123", serverMessageId: "message_123",
    }));
    expect(mockSendPushNotificationForConversationMessage).toHaveBeenCalledWith(expect.objectContaining({
      messageId: "message_123",
      sessionKey: "sess_123",
      sourceText: "안녕하세요",
      senderUserId: "user_123",
      memberUserIds: ["user_123", "user_456"],
    }));
  });

  it("schedules the operator inbox notify after the push without delaying the response", async () => {
    mockListChannelMemberUserIdsBySessionKey.mockResolvedValue(["user_123", "op_1"]);
    let releaseNotify: (() => void) | undefined;
    mockNotifyOperatorInboxActivity.mockImplementationOnce(() => new Promise<void>((resolve) => {
      releaseNotify = resolve;
    }));
    const response = await handleLogClientEventV1(new NextRequest("https://example.com/api/ios/v2.1.0/log/client-event", {
      method: "POST",
      body: JSON.stringify({
        eventType: "stt_turn_finalized", sessionKey: "sess_123", clientMessageId: "client_inbox_1",
        sourceLanguage: "ko", sourceText: "안녕하세요", translations: { pt: "Olá" },
      }),
    }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    // The AI title runs first, then the operator inbox notify.
    expect(mockAfter).toHaveBeenCalledTimes(2);
    expect(mockAfterCallbacks).toHaveLength(2);
    expect(mockNotifyOperatorInboxActivity).not.toHaveBeenCalled();

    const afterCallback = mockAfterCallbacks[1];
    expect(afterCallback).toBeDefined();
    const callbackResult = afterCallback?.();
    expect(mockNotifyOperatorInboxActivity).toHaveBeenCalledOnce();
    expect(mockNotifyOperatorInboxActivity).toHaveBeenCalledWith({
      sessionKey: "sess_123",
      senderUserId: "user_123",
      memberUserIds: ["user_123", "op_1"],
      messageId: "message_123",
      preview: "안녕하세요",
      kind: "text",
    });
    expect(mockSendPushNotificationForConversationMessage.mock.invocationCallOrder[0])
      .toBeLessThan(mockNotifyOperatorInboxActivity.mock.invocationCallOrder[0]);
    releaseNotify?.();
    await callbackResult;
  });

  it("does not report a translation update to the operator inbox", async () => {
    const response = await handleLogClientEventV1(new NextRequest("https://example.com/api/ios/v2.1.0/log/client-event", {
      method: "POST",
      body: JSON.stringify({
        eventType: "stt_turn_finalized", sessionKey: "sess_123", clientMessageId: "client_inbox_2",
        sourceLanguage: "ko", sourceText: "안녕하세요", translations: { en: "Hello" }, translationUpdate: true,
      }),
    }));
    expect(response.status).toBe(200);
    await runAfterCallbacks();
    expect(mockNotifyOperatorInboxActivity).not.toHaveBeenCalled();
  });

  it("keeps the send successful when the operator inbox notify rejects", async () => {
    mockNotifyOperatorInboxActivity.mockRejectedValueOnce(new Error("inbox_unavailable"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const response = await handleLogClientEventV1(new NextRequest("https://example.com/api/ios/v2.1.0/log/client-event", {
        method: "POST",
        body: JSON.stringify({
          eventType: "stt_turn_finalized", sessionKey: "sess_123", clientMessageId: "client_inbox_3",
          sourceLanguage: "ko", sourceText: "안녕하세요", translations: { en: "Hello" },
        }),
      }));
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ ok: true });
      expect(mockSendPushNotificationForConversationMessage).toHaveBeenCalledOnce();
      expect(mockAfter).toHaveBeenCalledTimes(2);
      expect(mockNotifyOperatorInboxActivity).not.toHaveBeenCalled();
      expect(mockCreateTrackedEventLog).toHaveBeenCalledOnce();
      const afterCallback = mockAfterCallbacks[1];
      expect(afterCallback).toBeDefined();
      await afterCallback?.();
      expect(mockNotifyOperatorInboxActivity).toHaveBeenCalledOnce();
      expect(error).toHaveBeenCalledWith("Operator inbox notify failed:", expect.any(Error));
    } finally {
      error.mockRestore();
    }
  });

  it("uses the committed first-message membership set for realtime and push fan-out", async () => {
    mockMaterializePendingConversationInvitees.mockResolvedValue(["user_123", "user_456"]);
    mockListChannelMemberUserIdsBySessionKey.mockResolvedValue(["user_123"]);

    const request = new NextRequest("https://example.com/api/ios/v1.0.6/log/client-event", {
      method: "POST",
      body: JSON.stringify({
        eventType: "stt_turn_finalized",
        sessionKey: "sess_123",
        clientMessageId: "client_message_committed_members",
        sourceLanguage: "ko",
        sourceText: "안녕하세요",
        translations: {},
      }),
    });

    const response = await handleLogClientEventV1(request);

    expect(response.status).toBe(200);
    expect(mockListChannelMemberUserIdsBySessionKey).not.toHaveBeenCalled();
    expect(mockNotifyConversationMessage).toHaveBeenCalledWith("sess_123", ["user_123", "user_456"], expect.objectContaining({
      speakerUserId: "user_123", serverMessageId: "message_123",
    }));
    expect(mockSendPushNotificationForConversationMessage).toHaveBeenCalledWith(expect.objectContaining({
      messageId: "message_123",
      sessionKey: "sess_123",
      sourceText: "안녕하세요",
      senderUserId: "user_123",
      memberUserIds: ["user_123", "user_456"],
    }));
  });

  it("still notifies the room even when fetching member ids for the list fan-out fails", async () => {
    mockListChannelMemberUserIdsBySessionKey.mockRejectedValue(new Error("db_unavailable"));

    const request = new NextRequest("https://example.com/api/ios/v1.0.6/log/client-event", {
      method: "POST",
      body: JSON.stringify({
        eventType: "stt_turn_finalized",
        sessionKey: "sess_123",
        clientMessageId: "client_message_member_lookup_failure",
        sourceLanguage: "ko",
        sourceText: "안녕하세요",
        translations: {},
      }),
    });

    const response = await handleLogClientEventV1(request);
    expect(response.status).toBe(200);
    expect(mockNotifyConversationMessage).toHaveBeenCalledWith("sess_123", []);
  });

  it("still persists the message and notifies even if materializing pending invitees fails", async () => {
    mockMaterializePendingConversationInvitees.mockRejectedValue(new Error("db_unavailable"));

    const request = new NextRequest("https://example.com/api/ios/v1.0.6/log/client-event", {
      method: "POST",
      body: JSON.stringify({
        eventType: "stt_turn_finalized",
        sessionKey: "sess_123",
        clientMessageId: "client_message_789",
        sourceLanguage: "ko",
        sourceText: "안녕하세요",
        translations: {},
      }),
    });

    const response = await handleLogClientEventV1(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({ ok: true });
    expect(mockAppMessageUpsert).toHaveBeenCalled();
    expect(mockNotifyConversationMessage).toHaveBeenCalledWith("sess_123", ["user_123"]);
  });

  it("does not persist or notify a finalized turn when the sender is blocked or not a member", async () => {
    mockIsMessageSenderBlockedInConversation.mockResolvedValue(true);

    const request = new NextRequest("https://example.com/api/ios/v1.0.6/log/client-event", {
      method: "POST",
      body: JSON.stringify({
        eventType: "stt_turn_finalized",
        sessionKey: "sess_123",
        clientMessageId: "client_message_blocked",
        sourceLanguage: "ko",
        sourceText: "안녕하세요",
        translations: {},
      }),
    });

    const response = await handleLogClientEventV1(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({ ok: true });
    expect(mockAppMessageUpsert).not.toHaveBeenCalled();
    expect(mockAppMessageContentUpsert).not.toHaveBeenCalled();
    expect(mockMaterializePendingConversationInvitees).not.toHaveBeenCalled();
    expect(mockNotifyConversationMessage).not.toHaveBeenCalled();
  });

  it("drops implausible client durations and records an anomaly", async () => {
    const request = new NextRequest("https://example.com/api/ios/v1.0.11/log/client-event", {
      method: "POST",
      body: JSON.stringify({
        eventType: "stt_turn_finalized",
        sessionKey: "sess_123",
        clientMessageId: "u-1787436329897-118",
        sourceLanguage: "en",
        sourceText: "hello",
        sttDurationMs: 96241201,
        totalDurationMs: 96242889,
      }),
    });

    const response = await handleLogClientEventV1(request);

    expect(response.status).toBe(200);
    expect(mockAppMessageUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          sttDurationMs: null,
          totalDurationMs: null,
          metadata: expect.objectContaining({
            durationAnomaly: true,
            durationAnomalyFields: ["sttDurationMs", "totalDurationMs"],
          }),
        }),
        update: expect.objectContaining({
          sttDurationMs: null,
          totalDurationMs: null,
        }),
      }),
    );
    expect(mockCreateTrackedEventLog).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({
          durationAnomaly: true,
          durationAnomalyFields: ["sttDurationMs", "totalDurationMs"],
        }),
      }),
    );
  });

  it("does not resurrect a message its sender already unsent", async () => {
    mockAppMessageFindUnique.mockResolvedValue({ createdAt: new Date(), metadata: { recalledAtMs: 1700000001000 } });

    const response = await handleLogClientEventV1(new NextRequest("https://example.com/api/ios/v1.0.11/log/client-event", {
      method: "POST",
      body: JSON.stringify({
        eventType: "stt_turn_finalized",
        sessionKey: "sess_123",
        clientMessageId: "u-1700000000000-1",
        sourceLanguage: "ko",
        sourceText: "안녕하세요",
        translations: { en: "Hello" },
      }),
    }));

    expect(response.status).toBe(200);
    expect(mockAppMessageUpsert).not.toHaveBeenCalled();
    expect(mockAppMessageContentUpsert).not.toHaveBeenCalled();
    expect(mockNotifyConversationMessage).not.toHaveBeenCalled();
  });

  it("ignores stale finalized turns after the conversation was cleared", async () => {
    mockAppEventLogFindFirst.mockResolvedValue({
      createdAt: new Date("2026-04-09T00:00:00.000Z"),
      metadata: {
        clientClearedAtMs: 1700000000500,
      },
    });

    const request = new NextRequest("https://example.com/api/ios/v1.0.11/log/client-event", {
      method: "POST",
      body: JSON.stringify({
        eventType: "stt_turn_finalized",
        sessionKey: "sess_123",
        clientMessageId: "u-1700000000000-1",
        sourceLanguage: "ko",
        sourceText: "안녕하세요",
        translations: {
          en: "Hello",
        },
      }),
    });

    const response = await handleLogClientEventV1(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({ ok: true });
    expect(mockAppMessageUpsert).not.toHaveBeenCalled();
    expect(mockAppMessageContentUpsert).not.toHaveBeenCalled();
    expect(mockCreateTrackedEventLog).toHaveBeenCalledWith(
      expect.objectContaining({
        messageId: null,
      }),
    );
    expect(mockNotifyConversationMessage).not.toHaveBeenCalled();
  });

  it("attributes a finalized turn to the canonical account resolver", async () => {
    const session = { user: { id: "user_session_real" } };
    mockGetServerSession.mockResolvedValue(session);
    mockResolveUserIdForTrackedWrite.mockResolvedValue("user_session_real");

    const request = new NextRequest("https://example.com/api/ios/v1.0.6/log/client-event", {
      method: "POST",
      body: JSON.stringify({
        eventType: "stt_turn_finalized",
        sessionKey: "sess_123",
        clientMessageId: "client_message_456",
        sourceLanguage: "ko",
        sourceText: "안녕하세요",
        translations: {},
      }),
    });

    const response = await handleLogClientEventV1(request);

    expect(response.status).toBe(200);
    expect(mockAppMessageUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          user: { connect: { id: "user_session_real" } },
        }),
        update: expect.objectContaining({
          user: { connect: { id: "user_session_real" } },
        }),
      }),
    );
    expect(mockCreateTrackedEventLog).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "user_session_real" }),
    );
    expect(mockResolveUserIdForTrackedWrite).toHaveBeenCalledWith(expect.objectContaining({
      request,
      session,
      tracking: expect.objectContaining({
        externalUserId: "anon_device",
        sessionKey: "sess_123",
      }),
    }));
  });

  it("rejects a current write when no canonical account can be resolved", async () => {
    mockResolveUserIdForTrackedWrite.mockResolvedValue("");
    const request = new NextRequest("https://example.com/api/ios/v2.0.0/log/client-event", {
      method: "POST",
      body: JSON.stringify({
        eventType: "stt_turn_finalized",
        sessionKey: "sess_123",
        clientMessageId: "client_message_unauthenticated",
        sourceLanguage: "ko",
        sourceText: "안녕하세요",
        translations: {},
      }),
    });

    const response = await handleLogClientEventV1(request);

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: "authenticated_user_required" });
    expect(mockAppMessageUpsert).not.toHaveBeenCalled();
    expect(mockCreateTrackedEventLog).not.toHaveBeenCalled();
  });

  it("adds no speakerBadge to the live committed utterance of an operator sender", async () => {
    mockListChannelMemberUserIdsBySessionKey.mockResolvedValue(["user_123", "user_456"]);
    mockAppMessageUpsert.mockResolvedValue({
      id: "message_123",
      createdAt: new Date("2026-04-12T09:00:00.000Z"),
      user: { name: "Mina", image: "https://img.example/mina.jpg", isOfficial: false, isOperator: true },
    });

    const response = await handleLogClientEventV1(new NextRequest("https://example.com/api/ios/v2.2.0/log/client-event", {
      method: "POST",
      body: JSON.stringify({
        eventType: "stt_turn_finalized", sessionKey: "sess_123", clientMessageId: "client_badge_1",
        sourceLanguage: "pt", sourceText: "Olá", translations: {},
      }),
    }));

    expect(response.status).toBe(200);
    // The sender's columns the write reads back: name and photo, the two badge
    // flags, and (since the nationality flag on the live bubble, 2026-12-11)
    // what the sender's country is worked out from.
    expect(mockAppMessageUpsert).toHaveBeenCalledWith(expect.objectContaining({
      select: expect.objectContaining({
        user: { select: { name: true, image: true, isOfficial: true, isOperator: true, nationalityCountry: true, primaryLanguages: true } },
      }),
    }));
    expect(mockNotifyConversationMessage).toHaveBeenCalledWith("sess_123", ["user_123", "user_456"], expect.objectContaining({
      id: "client_badge_1", speakerName: "Mina",
    }));
    expect(mockNotifyConversationMessage.mock.calls[0]?.[2]).not.toHaveProperty("speakerBadge");
  });

  it("puts the sender's country on the live committed utterance: the stored nationality, else the first language's", async () => {
    const send = async (clientMessageId: string, user: Record<string, unknown>) => {
      mockNotifyConversationMessage.mockClear();
      mockListChannelMemberUserIdsBySessionKey.mockResolvedValue(["user_123", "user_456"]);
      mockAppMessageUpsert.mockResolvedValue({
        id: `message_${clientMessageId}`,
        createdAt: new Date("2026-04-12T09:00:00.000Z"),
        user: { name: "Mina", image: null, isOfficial: false, isOperator: false, ...user },
      });
      const response = await handleLogClientEventV1(new NextRequest("https://example.com/api/ios/v2.2.0/log/client-event", {
        method: "POST",
        body: JSON.stringify({
          eventType: "stt_turn_finalized", sessionKey: "sess_123", clientMessageId,
          sourceLanguage: "pt", sourceText: "Olá", translations: {},
        }),
      }));
      expect(response.status).toBe(200);
      return mockNotifyConversationMessage.mock.calls[0]?.[2] as Record<string, unknown> | undefined;
    };

    // A Brazilian who writes Korean first: the flag is Brazil's, not Korea's.
    expect(await send("client_country_1", { nationalityCountry: "BR", primaryLanguages: ["ko"] })).toMatchObject({ speakerCountry: "BR" });
    // No nationality chosen yet: the country onboarding assumes for the first language.
    expect(await send("client_country_2", { nationalityCountry: null, primaryLanguages: ["ja", "en"] })).toMatchObject({ speakerCountry: "JP" });
    // Neither: no flag rather than a guess.
    expect(await send("client_country_3", { nationalityCountry: null, primaryLanguages: [] })).not.toHaveProperty("speakerCountry");
  });

  it("adds no speakerBadge for a sender without a badge", async () => {
    mockListChannelMemberUserIdsBySessionKey.mockResolvedValue(["user_123", "user_456"]);
    mockAppMessageUpsert.mockResolvedValue({
      id: "message_123",
      createdAt: new Date("2026-04-12T09:00:00.000Z"),
      user: { name: "Ana", image: null, isOfficial: false, isOperator: false },
    });

    await handleLogClientEventV1(new NextRequest("https://example.com/api/ios/v2.2.0/log/client-event", {
      method: "POST",
      body: JSON.stringify({
        eventType: "stt_turn_finalized", sessionKey: "sess_123", clientMessageId: "client_badge_2",
        sourceLanguage: "ko", sourceText: "안녕하세요", translations: {},
      }),
    }));

    const utterance = mockNotifyConversationMessage.mock.calls[0]?.[2] as Record<string, unknown>;
    expect(utterance).toMatchObject({ id: "client_badge_2", speakerName: "Ana" });
    expect(utterance).not.toHaveProperty("speakerBadge");
  });
});
