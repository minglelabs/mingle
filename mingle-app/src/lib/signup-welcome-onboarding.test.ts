import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockUserFindFirst,
  mockUserFindUnique,
  mockUserFollowUpsert,
  mockUserNotificationFindFirst,
  mockUserNotificationCreate,
  mockAppMessageUpsert,
  mockAppMessageContentUpsert,
  mockAppMessageContentUpdateMany,
  mockMemberUpdateMany,
  mockTransaction,
  mockFindOrCreateDirectConversationSession,
  mockMaterializePendingConversationInvitees,
  mockListChannelMemberUserIdsBySessionKey,
  mockNotifyConversationMessage,
  mockSendPushNotificationForUserNotification,
  mockSendPushNotificationForConversationMessage,
  mockEnsureHamzziAccount,
  mockAfter,
} = vi.hoisted(() => ({
  mockAfter: vi.fn(),
  mockEnsureHamzziAccount: vi.fn(),
  mockUserFindFirst: vi.fn(),
  mockUserFindUnique: vi.fn(),
  mockUserFollowUpsert: vi.fn(),
  mockUserNotificationFindFirst: vi.fn(),
  mockUserNotificationCreate: vi.fn(),
  mockAppMessageUpsert: vi.fn(),
  mockAppMessageContentUpsert: vi.fn(),
  mockAppMessageContentUpdateMany: vi.fn(),
  mockMemberUpdateMany: vi.fn(),
  mockTransaction: vi.fn(),
  mockFindOrCreateDirectConversationSession: vi.fn(),
  mockMaterializePendingConversationInvitees: vi.fn(),
  mockListChannelMemberUserIdsBySessionKey: vi.fn(),
  mockNotifyConversationMessage: vi.fn(),
  mockSendPushNotificationForUserNotification: vi.fn(),
  mockSendPushNotificationForConversationMessage: vi.fn(),
}));

const transactionClient = {
  userFollow: { upsert: mockUserFollowUpsert },
  userNotification: {
    findFirst: mockUserNotificationFindFirst,
    create: mockUserNotificationCreate,
  },
  appMessage: { upsert: mockAppMessageUpsert },
  appMessageContent: { upsert: mockAppMessageContentUpsert, updateMany: mockAppMessageContentUpdateMany },
  appConversationChannelMember: { updateMany: mockMemberUpdateMany },
};

vi.mock("next/server", () => ({ after: mockAfter }));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findFirst: mockUserFindFirst, findUnique: mockUserFindUnique },
    $transaction: mockTransaction,
  },
}));

vi.mock("@/lib/app-conversations", () => ({
  findOrCreateDirectConversationSession: mockFindOrCreateDirectConversationSession,
  materializePendingConversationInvitees: mockMaterializePendingConversationInvitees,
  listChannelMemberUserIdsBySessionKey: mockListChannelMemberUserIdsBySessionKey,
}));

vi.mock("@/lib/hamzzi", () => ({
  HAMZZI_USER_ID: "hamzzi_user",
  ensureHamzziAccount: mockEnsureHamzziAccount,
}));

vi.mock("@/server/conversation-realtime", () => ({
  notifyConversationMessage: mockNotifyConversationMessage,
}));

vi.mock("@/server/push-notifications", () => ({
  sendPushNotificationForUserNotification: mockSendPushNotificationForUserNotification,
  sendPushNotificationForConversationMessage: mockSendPushNotificationForConversationMessage,
}));

import {
  ensureSignupWelcomeOnboarding,
  ROYCE_USER_ID,
  ROYCE_WELCOME_MESSAGE,
  startSignupWelcomeOnboarding,
  waitForSignupWelcomeOnboarding,
} from "@/lib/signup-welcome-onboarding";
import { ROYCE_WELCOME_TRANSLATIONS } from "@/lib/royce-welcome-translations";
import { HAMZZI_WELCOME_MESSAGE, HAMZZI_WELCOME_TRANSLATIONS } from "@/lib/hamzzi-welcome-translations";
import { ensureHamzziWelcome } from "@/lib/signup-welcome-onboarding";

describe("signup welcome onboarding", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Hamzzi is off in the Royce tests; its own block below turns it on.
    mockEnsureHamzziAccount.mockResolvedValue(null);
    mockUserFindFirst.mockResolvedValue({ id: ROYCE_USER_ID });
    mockUserFindUnique.mockResolvedValue({ defaultConversationLanguages: ["ko", "en"] });
    mockTransaction.mockImplementation(async (callback: (tx: typeof transactionClient) => unknown) => (
      callback(transactionClient)
    ));
    mockUserFollowUpsert.mockResolvedValue({ id: "follow_1" });
    mockUserNotificationFindFirst.mockResolvedValue(null);
    mockUserNotificationCreate
      .mockResolvedValueOnce({ id: "notification_royce" })
      .mockResolvedValueOnce({ id: "notification_new_user" });
    mockFindOrCreateDirectConversationSession.mockResolvedValue({
      sessionKey: "session-welcome",
      reused: false,
    });
    mockMaterializePendingConversationInvitees.mockResolvedValue([
      "new_user",
      ROYCE_USER_ID,
    ]);
    mockListChannelMemberUserIdsBySessionKey.mockResolvedValue([
      "new_user",
      ROYCE_USER_ID,
    ]);
    mockAppMessageUpsert.mockResolvedValue({ id: "message_welcome" });
    mockAppMessageContentUpsert.mockResolvedValue({ id: "content_welcome" });
    mockMemberUpdateMany.mockResolvedValue({ count: 1 });
    mockAppMessageContentUpdateMany.mockResolvedValue({ count: 0 });
  });

  it("creates reciprocal follows, both follow notifications, and one unread welcome message", async () => {
    await ensureSignupWelcomeOnboarding({ userId: "new_user", locale: "ko" });

    expect(mockUserFollowUpsert).toHaveBeenCalledTimes(2);
    expect(mockUserFollowUpsert).toHaveBeenNthCalledWith(1, expect.objectContaining({
      where: {
        followerId_followingId: {
          followerId: "new_user",
          followingId: ROYCE_USER_ID,
        },
      },
    }));
    expect(mockUserFollowUpsert).toHaveBeenNthCalledWith(2, expect.objectContaining({
      where: {
        followerId_followingId: {
          followerId: ROYCE_USER_ID,
          followingId: "new_user",
        },
      },
    }));
    expect(mockUserNotificationCreate).toHaveBeenNthCalledWith(1, expect.objectContaining({
      data: {
        recipientId: ROYCE_USER_ID,
        actorId: "new_user",
        type: "follow",
      },
    }));
    expect(mockUserNotificationCreate).toHaveBeenNthCalledWith(2, expect.objectContaining({
      data: {
        recipientId: "new_user",
        actorId: ROYCE_USER_ID,
        type: "follow",
      },
    }));
    expect(mockSendPushNotificationForUserNotification).toHaveBeenCalledTimes(2);
    expect(mockFindOrCreateDirectConversationSession).toHaveBeenCalledWith({
      userId: "new_user",
      targetUserId: ROYCE_USER_ID,
      locale: "ko",
      preferredSessionKey: "mingle-welcome-royce-new_user",
    });
    expect(mockAppMessageUpsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({
        userId: ROYCE_USER_ID,
        sessionKey: "session-welcome",
        clientMessageId: "mingle-welcome-royce-v1",
        sourceLanguage: "en",
      }),
    }));
    expect(mockAppMessageContentUpsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({
        contentType: "SOURCE",
        language: "en",
        text: ROYCE_WELCOME_MESSAGE,
      }),
    }));
    // Only the room's own selected languages get a translation row — not
    // every language the hardcoded welcome copy has canned text for. "en" is
    // excluded since it's already the SOURCE row.
    const translationCalls = mockAppMessageContentUpsert.mock.calls.filter(
      ([args]) => args?.create?.contentType === "TRANSLATION_FINAL",
    );
    expect(translationCalls).toHaveLength(1);
    expect(translationCalls.map(([args]) => args.create.language)).toEqual(["ko"]);
    expect(mockAppMessageContentUpsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({
        contentType: "TRANSLATION_FINAL",
        language: "ko",
        text: ROYCE_WELCOME_TRANSLATIONS.ko,
        provider: "hardcoded",
        model: "royce-welcome-v2",
      }),
    }));
    expect(mockMemberUpdateMany).toHaveBeenCalledWith({
      where: {
        channel: { sessionKey: "session-welcome" },
        userId: "new_user",
        leftAt: null,
      },
      data: { lastReadAt: null },
    });
    expect(mockNotifyConversationMessage).toHaveBeenCalledWith(
      "session-welcome",
      ["new_user", ROYCE_USER_ID],
    );
    expect(mockSendPushNotificationForConversationMessage).toHaveBeenCalledWith(expect.objectContaining({
      messageId: "message_welcome",
      senderUserId: ROYCE_USER_ID,
      sourceText: ROYCE_WELCOME_MESSAGE,
    }));
  });

  it("does nothing for Royce himself or when the configured account is unavailable", async () => {
    await ensureSignupWelcomeOnboarding({ userId: ROYCE_USER_ID });
    expect(mockUserFindFirst).not.toHaveBeenCalled();

    mockUserFindFirst.mockResolvedValueOnce(null);
    await ensureSignupWelcomeOnboarding({ userId: "new_user" });
    expect(mockUserFollowUpsert).not.toHaveBeenCalled();
    expect(mockFindOrCreateDirectConversationSession).not.toHaveBeenCalled();
  });

  it("skips translation rows when the new user has no languages beyond the source", async () => {
    mockUserFindUnique.mockResolvedValueOnce({ defaultConversationLanguages: ["en"] });

    await ensureSignupWelcomeOnboarding({ userId: "new_user", locale: "en" });

    const translationCalls = mockAppMessageContentUpsert.mock.calls.filter(
      ([args]) => args?.create?.contentType === "TRANSLATION_FINAL",
    );
    expect(translationCalls).toHaveLength(0);
  });

  it("ignores Royce's own account preference and only translates into the new user's own languages", async () => {
    // Royce's mutual-follow lookup uses findFirst; this asserts the welcome
    // message's own findUnique call is keyed on the new user, not Royce, so
    // a real Royce-standin account's own defaultConversationLanguages (e.g.
    // during local testing) never leaks into someone else's welcome message.
    mockUserFindUnique.mockResolvedValueOnce({ defaultConversationLanguages: ["ko", "en"] });

    await ensureSignupWelcomeOnboarding({ userId: "new_user", locale: "ko" });

    expect(mockUserFindUnique).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "new_user" },
    }));
    const translationCalls = mockAppMessageContentUpsert.mock.calls.filter(
      ([args]) => args?.create?.contentType === "TRANSLATION_FINAL",
    );
    expect(translationCalls.map(([args]) => args.create.language)).toEqual(["ko"]);
  });

  it("retires a translation row for a language that's no longer selected (e.g. re-run after the user's language changes)", async () => {
    // Mirrors OAuth: the message already exists with a "ja" translation from
    // an earlier run; this run's target set no longer includes it.
    mockUserFindUnique.mockResolvedValueOnce({ defaultConversationLanguages: ["it", "en"] });

    await ensureSignupWelcomeOnboarding({ userId: "new_user", locale: "it" });

    expect(mockAppMessageContentUpdateMany).toHaveBeenCalledWith({
      where: {
        messageId: "message_welcome",
        contentType: "TRANSLATION_FINAL",
        isDeleted: false,
        language: { notIn: ["it"] },
      },
      data: { isDeleted: true },
    });
  });

  describe("Hamzzi", () => {
    beforeEach(() => {
      mockEnsureHamzziAccount.mockResolvedValue({ id: "hamzzi_user", isActive: true });
      mockUserFindFirst.mockResolvedValue(null); // Royce unavailable: isolate Hamzzi
    });

    it("sends Hamzzi's welcome after signup with mutual follows but no follow notifications", async () => {
      await ensureSignupWelcomeOnboarding({ userId: "new_user", locale: "ko" });

      expect(mockUserFollowUpsert).toHaveBeenCalledTimes(2);
      expect(mockUserFollowUpsert).toHaveBeenNthCalledWith(1, expect.objectContaining({
        create: { followerId: "new_user", followingId: "hamzzi_user" },
      }));
      expect(mockUserFollowUpsert).toHaveBeenNthCalledWith(2, expect.objectContaining({
        create: { followerId: "hamzzi_user", followingId: "new_user" },
      }));
      expect(mockUserNotificationCreate).not.toHaveBeenCalled();
      expect(mockFindOrCreateDirectConversationSession).toHaveBeenCalledWith(expect.objectContaining({
        targetUserId: "hamzzi_user",
        preferredSessionKey: "mingle-welcome-hamzzi-new_user",
      }));
      expect(mockAppMessageUpsert).toHaveBeenCalledWith(expect.objectContaining({
        create: expect.objectContaining({ userId: "hamzzi_user", clientMessageId: "mingle-welcome-hamzzi-v1" }),
      }));
      expect(mockAppMessageContentUpsert).toHaveBeenCalledWith(expect.objectContaining({
        create: expect.objectContaining({ contentType: "SOURCE", text: HAMZZI_WELCOME_MESSAGE }),
      }));
      expect(mockAppMessageContentUpsert).toHaveBeenCalledWith(expect.objectContaining({
        create: expect.objectContaining({
          contentType: "TRANSLATION_FINAL",
          language: "ko",
          text: HAMZZI_WELCOME_TRANSLATIONS.ko,
          model: "hamzzi-welcome-v1",
        }),
      }));
      expect(mockSendPushNotificationForConversationMessage).toHaveBeenCalledWith(expect.objectContaining({
        senderUserId: "hamzzi_user",
        sourceText: HAMZZI_WELCOME_MESSAGE,
      }));
    });

    it("backfills without a push", async () => {
      await expect(ensureHamzziWelcome({ userId: "old_user", push: false })).resolves.toBe(true);
      expect(mockAppMessageUpsert).toHaveBeenCalledTimes(1);
      expect(mockSendPushNotificationForConversationMessage).not.toHaveBeenCalled();
    });

    it("does nothing while Hamzzi is turned off", async () => {
      mockEnsureHamzziAccount.mockResolvedValue(null);
      await expect(ensureHamzziWelcome({ userId: "old_user", push: false })).resolves.toBe(false);
      expect(mockUserFollowUpsert).not.toHaveBeenCalled();
      expect(mockAppMessageUpsert).not.toHaveBeenCalled();
    });

    it("never welcomes Hamzzi itself", async () => {
      await ensureSignupWelcomeOnboarding({ userId: "hamzzi_user" });
      expect(mockEnsureHamzziAccount).not.toHaveBeenCalled();
    });
  });

  // Google and Apple sign-ins: 2 to 11 s of Google's page until 2026-12-24.
  describe("started without holding up the sign-in", () => {
    afterEach(() => vi.useRealTimers());

    const holdTheRoom = () => {
      let makeRoom = () => {};
      mockFindOrCreateDirectConversationSession.mockReturnValueOnce(new Promise((resolve) => {
        makeRoom = () => resolve({ sessionKey: "session-welcome", reused: false });
      }));
      return () => makeRoom();
    };

    it("goes on after the answer, and whoever waits for it gets a finished welcome", async () => {
      const makeRoom = holdTheRoom();
      startSignupWelcomeOnboarding({ userId: "new_user", locale: "en" });
      await vi.waitFor(() => expect(mockFindOrCreateDirectConversationSession).toHaveBeenCalled());
      expect(mockAppMessageUpsert).not.toHaveBeenCalled();
      // Handed to the server, which finishes it before it shuts down.
      expect(mockAfter).toHaveBeenCalledTimes(1);

      let waited = false;
      const waiting = waitForSignupWelcomeOnboarding("new_user").then(() => { waited = true; });
      await waitForSignupWelcomeOnboarding("somebody_else");
      expect(waited).toBe(false);

      makeRoom();
      await waiting;
      expect(mockAppMessageUpsert).toHaveBeenCalledTimes(1);
      await mockAfter.mock.calls[0][0]();

      // Nothing is left behind once it is done.
      const again = vi.fn();
      void waitForSignupWelcomeOnboarding("new_user").then(again);
      await Promise.resolve();
      await Promise.resolve();
      expect(again).toHaveBeenCalled();
    });

    it("runs outside a request too", async () => {
      mockAfter.mockImplementationOnce(() => { throw new Error("`after` was called outside a request scope"); });
      startSignupWelcomeOnboarding({ userId: "new_user" });
      await waitForSignupWelcomeOnboarding("new_user");
      expect(mockAppMessageUpsert).toHaveBeenCalledTimes(1);
    });

    it("holds nobody up for a welcome that is stuck", async () => {
      vi.useFakeTimers();
      const makeRoom = holdTheRoom();
      startSignupWelcomeOnboarding({ userId: "new_user" });
      const waited = vi.fn();
      const waiting = waitForSignupWelcomeOnboarding("new_user").then(waited);
      await vi.advanceTimersByTimeAsync(19_000);
      expect(waited).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1_000);
      await waiting;
      expect(waited).toHaveBeenCalled();
      vi.useRealTimers();
      makeRoom();
      await waitForSignupWelcomeOnboarding("new_user");
    });
  });
});
