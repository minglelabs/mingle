import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

const {
  mockFindConversationMany,
  mockFindConversationFirst,
  mockUpdateConversation,
  mockUpdateManyConversation,
  mockCreateConversation,
  mockAppMessageFindMany,
  mockAppMessageCount,
  mockAppMessageGroupBy,
  mockAppMessageContentFindMany,
  mockQueryRaw,
  mockAppEventLogFindFirst,
  mockChannelMemberFindMany,
  mockChannelMemberCreateMany,
  mockChannelMemberUpdate,
  mockChannelMemberUpdateMany,
  mockChannelMemberCount,
  mockChannelInviteFindMany,
  mockChannelInviteCreateMany,
  mockFindConversationUniqueOrThrow,
  mockFindConversationUnique,
  mockUserFindUnique,
  mockUserFindMany,
  mockUserUpdate,
  mockUserBlockFindFirst,
  mockUserBlockFindMany,
} = vi.hoisted(() => ({
  mockFindConversationMany: vi.fn(),
  mockFindConversationFirst: vi.fn(),
  mockUpdateConversation: vi.fn(),
  mockUpdateManyConversation: vi.fn(),
  mockCreateConversation: vi.fn(),
  mockAppMessageFindMany: vi.fn(),
  mockAppMessageCount: vi.fn(),
  mockAppMessageGroupBy: vi.fn(),
  mockAppMessageContentFindMany: vi.fn(),
  mockQueryRaw: vi.fn(),
  mockAppEventLogFindFirst: vi.fn(),
  mockChannelMemberFindMany: vi.fn(),
  mockChannelMemberCreateMany: vi.fn(),
  mockChannelMemberUpdate: vi.fn(),
  mockChannelMemberUpdateMany: vi.fn(),
  mockChannelMemberCount: vi.fn(),
  mockChannelInviteFindMany: vi.fn(),
  mockChannelInviteCreateMany: vi.fn(),
  mockFindConversationUniqueOrThrow: vi.fn(),
  mockFindConversationUnique: vi.fn(),
  mockUserFindUnique: vi.fn(),
  mockUserFindMany: vi.fn(),
  mockUserUpdate: vi.fn(),
  mockUserBlockFindFirst: vi.fn(),
  mockUserBlockFindMany: vi.fn(),
}));

vi.mock("@/lib/prisma", () => {
  const prisma = {
    appConversationChannel: {
      findMany: mockFindConversationMany,
      findFirst: mockFindConversationFirst,
      findUnique: mockFindConversationUnique,
      findUniqueOrThrow: mockFindConversationUniqueOrThrow,
      update: mockUpdateConversation,
      updateMany: mockUpdateManyConversation,
      create: mockCreateConversation,
    },
    appConversationChannelMember: {
      findMany: mockChannelMemberFindMany,
      createMany: mockChannelMemberCreateMany,
      update: mockChannelMemberUpdate,
      updateMany: mockChannelMemberUpdateMany,
      count: mockChannelMemberCount,
    },
    appConversationChannelInvite: {
      findMany: mockChannelInviteFindMany,
      createMany: mockChannelInviteCreateMany,
      deleteMany: vi.fn(async () => ({ count: 0 })),
    },
    appVoiceCallParticipant: {
      findMany: vi.fn(async () => [{ userId: "in-talk" }]),
    },
    user: {
      findUnique: mockUserFindUnique,
      findMany: mockUserFindMany,
      update: mockUserUpdate,
      count: vi.fn(async (args: { where: { id: { in: string[] } } }) => args.where.id.in.length),
    },
    userBlock: {
      findFirst: mockUserBlockFindFirst,
      findMany: mockUserBlockFindMany,
    },
    appMessage: {
      findMany: mockAppMessageFindMany,
      count: mockAppMessageCount,
      groupBy: mockAppMessageGroupBy,
    },
    appMessageContent: {
      findMany: mockAppMessageContentFindMany,
    },
    appEventLog: {
      findFirst: mockAppEventLogFindFirst,
    },
    $transaction: vi.fn(async (arg: unknown) => {
      if (typeof arg === "function") {
        return (arg as (tx: typeof prisma) => Promise<unknown>)(prisma);
      }
      return Promise.all(arg as Promise<unknown>[]);
    }),
    $queryRaw: mockQueryRaw,
  };
  return { prisma };
});

// Pass-through spy: lets tests assert what the list-preview mapping feeds the
// zh-CN/zh-TW normalizer without changing its behavior.
vi.mock("@/server/chinese-script-conversion", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/chinese-script-conversion")>();
  return { ...actual, normalizeChineseContent: vi.fn(actual.normalizeChineseContent) };
});

vi.mock("@/lib/stt-languages", () => ({
  sanitizeSttLanguageSelection: (value: unknown) => Array.isArray(value) ? value : [],
  deriveDefaultSttLanguagesForLocale: (locale: string) => [locale || "en"],
}));

vi.mock("@/i18n/conversations", () => ({
  formatLocalizedConversationTitle: (sequenceNumber: number, locale: string) => `${locale}:${sequenceNumber}`,
}));

import { normalizeChineseContent } from "@/server/chinese-script-conversion";
import {
  CONVERSATION_HYDRATION_MESSAGE_LIMIT,
  createConversationChannelForUser,
  deleteConversationChannel,
  findExistingConversationWithExactMembers,
  findOrCreateDirectConversation,
  findOrCreateDirectConversationSession,
  getConversationHydrationStateForShare,
  getConversationHydrationStateForUser,
  getConversationSessionKeyForMember,
  inviteMembersToConversationChannel,
  isMessageSenderBlockedInConversation,
  joinConversationChannelViaShareToken,
  leaveConversationChannel,
  listChannelMemberUserIdsBySessionKey,
  listConversationChannelsForExternalUserId,
  listConversationMembersForUser,
  listConversationChannelsForUser,
  listRecentConversationChannelsForUser,
  listConversationTranslationLanguagesBySessionKey,
  markConversationChannelRead,
  materializePendingConversationInvitees,
  refreshConversationShareSnapshot,
  setConversationShareEnabled,
  updateConversationChannelDefaultDisplayLanguage,
  updateConversationChannelSelectedLanguages,
  updateConversationChannelStatus,
  updateConversationChannelTitle,
} from "@/lib/app-conversations";

type LatestMessageFixture = {
  id?: string;
  sessionKey: string;
  createdAt: Date;
  sourceLanguage: string;
  metadata: Prisma.JsonValue | null;
  contents?: Array<{ contentType: string; language: string; text: string }>;
};

function readRawSqlText(query: unknown): string {
  const sql = query as { sql?: string; strings?: readonly string[] } | undefined;
  return sql?.sql ?? sql?.strings?.join("?") ?? "";
}

function isLatestMessageQuery(query: unknown): boolean {
  return readRawSqlText(query).includes("AS latest");
}

function isMessageCountQuery(query: unknown): boolean {
  return readRawSqlText(query).includes("AS counted");
}

// Routes the latest-message LATERAL query to `messages` (filtered by the bound
// session-key array, like the real SQL), the message counts to `countRows` and
// every other $queryRaw (unread counts) to `otherRows`. Contents are served by
// appMessageContent.findMany.
function mockLatestMessages(messages: LatestMessageFixture[], otherRows: unknown[] = [], countRows: unknown[] = []) {
  const withIds = messages.map((message, index) => ({
    ...message,
    id: message.id ?? `latest-msg-${index}`,
  }));
  mockQueryRaw.mockImplementation(async (query: unknown) => {
    if (isMessageCountQuery(query)) return countRows;
    if (!isLatestMessageQuery(query)) return otherRows;
    const boundKeys = (query as { values: unknown[] }).values[0] as string[];
    return withIds
      .filter((message) => boundKeys.includes(message.sessionKey))
      .map((message) => ({
        sessionKey: message.sessionKey,
        id: message.id,
        createdAt: message.createdAt,
        sourceLanguage: message.sourceLanguage,
        metadata: message.metadata,
      }));
  });
  mockAppMessageContentFindMany.mockImplementation(async (args: { where: { messageId: { in: string[] } } }) =>
    withIds
      .filter((message) => args.where.messageId.in.includes(message.id))
      .flatMap((message) => (message.contents ?? []).map((content) => ({ messageId: message.id, ...content }))),
  );
}

function latestMessageQueryCalls() {
  return mockQueryRaw.mock.calls.filter(([query]) => isLatestMessageQuery(query));
}

describe("app-conversations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAppMessageFindMany.mockReset();
    mockQueryRaw.mockReset();
    mockAppMessageContentFindMany.mockReset();
    mockAppMessageFindMany.mockResolvedValue([]);
    mockAppMessageGroupBy.mockResolvedValue([]);
    mockQueryRaw.mockResolvedValue([]);
    mockAppMessageContentFindMany.mockResolvedValue([]);
    mockUpdateManyConversation.mockResolvedValue({ count: 0 });
    mockChannelMemberFindMany.mockResolvedValue([]);
    mockChannelMemberCreateMany.mockResolvedValue({ count: 0 });
    mockChannelMemberUpdateMany.mockResolvedValue({ count: 0 });
    mockChannelInviteFindMany.mockResolvedValue([]);
    mockChannelInviteCreateMany.mockResolvedValue({ count: 0 });
    mockUserFindUnique.mockResolvedValue(null);
    mockUserFindMany.mockResolvedValue([]);
    mockUserUpdate.mockResolvedValue({});
    mockUserBlockFindFirst.mockResolvedValue(null);
    mockUserBlockFindMany.mockResolvedValue([]);
  });

  it("treats isDeleted = null as visible when listing conversations", async () => {
    mockFindConversationMany.mockResolvedValue([]);
    mockAppMessageFindMany.mockResolvedValue([]);

    await listConversationChannelsForUser("user-1");

    expect(mockFindConversationMany).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        members: { some: { userId: "user-1", leftAt: null } },
        OR: [
          { isDeleted: false },
          { isDeleted: null },
        ],
        isDuoCall: false,
      },
    }));
  });

  it("cannot list, read, or update a channel the user isn't a member of", async () => {
    mockFindConversationMany.mockResolvedValue([]);
    mockFindConversationFirst.mockResolvedValue(null);

    const listed = await listConversationChannelsForUser("stranger");
    expect(listed).toEqual([]);

    const hydrated = await getConversationHydrationStateForUser({
      conversationId: "conv-a",
      userId: "stranger",
    });
    expect(hydrated).toBeNull();

    const updated = await updateConversationChannelTitle({
      conversationId: "conv-a",
      userId: "stranger",
      title: "New title",
    });
    expect(updated).toBeNull();
    expect(mockFindConversationFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        id: "conv-a",
        members: { some: { userId: "stranger", leftAt: null } },
      }),
    }));
  });

  it("preserves aggregate reads, membership and canonical message order during hydration", async () => {
    const time = new Date("2026-04-12T10:00:00Z");
    mockFindConversationFirst.mockResolvedValue({
      id: "conv-dm", sequenceNumber: 1, title: "Room", status: "active", sessionKey: "session-dm",
      selectedLanguages: ["en"], speechLanguages: ["en"], translationLanguagesLinked: true,
      pendingInviteeUserIds: [], createdAt: time, updatedAt: time, pausedAt: null,
    });
    mockChannelMemberFindMany.mockResolvedValue([
      { channelId: "conv-dm", userId: "user-1", selectedLanguages: [], user: { name: "Alice" } },
      { channelId: "conv-dm", userId: "user-2", selectedLanguages: [], user: { name: "Bob" } },
    ]);
    mockAppMessageFindMany.mockResolvedValue([{
      id: "db-message", clientMessageId: "local-message", sourceLanguage: "en", userId: "user-2",
      createdAt: time, metadata: {
        orderStartedAtMs: time.getTime() - 60000,
        translationTargetLanguages: ["ko", "ja"],
      }, contents: [{ contentType: "SOURCE", language: "en", text: "Hello" }],
    }]);
    const state = await getConversationHydrationStateForUser({ conversationId: "conv-dm", userId: "user-1" });
    expect(mockAppEventLogFindFirst).toHaveBeenCalled();
    expect(mockAppMessageCount).toHaveBeenCalled();
    expect(state?.utterances[0]).toMatchObject({
      serverCreatedAtMs: time.getTime() - 60000,
      createdAtMs: time.getTime(),
      serverMessageId: "db-message",
      speakerUserId: "user-2",
      targetLanguages: ["ko", "ja"],
    });
    expect(state?.oldestMessageCursor).toEqual({ createdAtMs: time.getTime(), messageId: "db-message" });
    expect(mockFindConversationFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ members: { some: { userId: "user-1", leftAt: null } } }) }));
    mockFindConversationFirst.mockResolvedValue(null);
    mockAppMessageFindMany.mockClear();
    expect(await getConversationHydrationStateForUser({ conversationId: "conv-dm", userId: "stranger" })).toBeNull();
    expect(mockAppMessageFindMany).not.toHaveBeenCalled();
  });

  it("resolves a 2-person room's title to the other member's name, per viewer", async () => {
    mockFindConversationFirst.mockResolvedValue({
      id: "conv-dm",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "active",
      sessionKey: "session-dm",
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
    });
    mockAppEventLogFindFirst.mockResolvedValue(null);
    mockAppMessageCount.mockResolvedValue(0);
    mockAppMessageFindMany.mockResolvedValue([]);
    mockChannelMemberFindMany.mockResolvedValue([
      { channelId: "conv-dm", userId: "user-1", selectedLanguages: [], user: { name: "Alice", handle: "alice" } },
      { channelId: "conv-dm", userId: "user-2", selectedLanguages: [], user: { name: "Bob", handle: "bob" } },
    ]);

    const state = await getConversationHydrationStateForUser({
      conversationId: "conv-dm",
      userId: "user-1",
    });

    expect(state?.conversation.title).toBe("Bob");
  });

  it("treats a room with a pending (not-yet-materialized) invitee as multi-member, before they ever send a message", async () => {
    // Regression: a fresh "message this person" room has only the owner as a
    // real member until the invitee's first-message materialization (see
    // pendingInviteeUserIds). Without effective-member-count awareness, the
    // title, isMultiMember flag, and language union/attribution would all
    // incorrectly behave like a solo room for that whole window, flipping to
    // correct only once the invitee is materialized or the viewer reopens
    // the room — reported as a live bug (bubble alignment + title flicker).
    mockFindConversationFirst.mockResolvedValue({
      id: "conv-pending-dm",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "paused",
      sessionKey: "session-pending-dm",
      selectedLanguages: ["ko", "en"],
      speechLanguages: ["ko", "en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: ["user-2"],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: new Date("2026-04-12T08:00:00.000Z"),
    });
    mockAppEventLogFindFirst.mockResolvedValue(null);
    mockAppMessageCount.mockResolvedValue(0);
    mockAppMessageFindMany.mockResolvedValue([]);
    // Only the owner has a real membership row — the invitee is still pending.
    mockChannelMemberFindMany.mockResolvedValue([
      { channelId: "conv-pending-dm", userId: "user-1", selectedLanguages: ["ko", "en"], user: { name: "Alice", handle: "alice" } },
    ]);
    mockUserFindMany.mockResolvedValue([
      { id: "user-2", name: "Bob", handle: "bob", defaultConversationLanguages: ["ja"] },
    ]);

    const state = await getConversationHydrationStateForUser({
      conversationId: "conv-pending-dm",
      userId: "user-1",
    });

    expect(mockUserFindMany).toHaveBeenCalledWith({
      where: { id: { in: ["user-2"] } },
      select: {
        id: true,
        name: true,
        handle: true,
        image: true,
        imageCropScale: true,
        imageCropX: true,
        imageCropY: true,
        defaultConversationLanguages: true,
        defaultDisplayLanguage: true,
        nationality: true,
        nationalityCountry: true,
        primaryLanguages: true,
        isOfficial: true,
        isOperator: true,
      },
    });
    expect(state?.conversation.title).toBe("Bob");
    expect(state?.conversation.isMultiMember).toBe(true);
    expect(state?.conversation.selectedLanguages).toEqual(["ko", "en", "ja"]);
    expect(state?.conversation.selectedLanguagesAttribution).toEqual({
      ko: ["user-1"],
      en: ["user-1"],
      ja: ["user-2"],
    });
  });

  it("resolves a 3+ person room's title to a comma-joined list of every other member's name", async () => {
    mockFindConversationFirst.mockResolvedValue({
      id: "conv-group",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "active",
      sessionKey: "session-group",
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
    });
    mockAppEventLogFindFirst.mockResolvedValue(null);
    mockAppMessageCount.mockResolvedValue(0);
    mockAppMessageFindMany.mockResolvedValue([]);
    mockChannelMemberFindMany.mockResolvedValue([
      { channelId: "conv-group", userId: "user-1", selectedLanguages: [], user: { name: "Alice", handle: "alice" } },
      { channelId: "conv-group", userId: "user-2", selectedLanguages: [], user: { name: "Bob", handle: "bob" } },
      { channelId: "conv-group", userId: "user-3", selectedLanguages: [], user: { name: "Carol", handle: "carol" } },
    ]);

    const state = await getConversationHydrationStateForUser({
      conversationId: "conv-group",
      userId: "user-1",
    });

    expect(state?.conversation.title).toBe("Bob, Carol");
  });

  // Owner, 2026-12-30: "상대가 나가도 conversation 1 이런 식으로 대화방 이름 바꾸지 말아줘".
  it("keeps the other person's name on a 2-person room after they left", async () => {
    mockFindConversationFirst.mockResolvedValue({
      id: "conv-dm",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "active",
      sessionKey: "session-dm",
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
      userEditedTitleAt: null,
    });
    mockAppEventLogFindFirst.mockResolvedValue(null);
    mockAppMessageCount.mockResolvedValue(0);
    mockAppMessageFindMany.mockResolvedValue([]);
    mockChannelMemberFindMany.mockResolvedValue([
      { channelId: "conv-dm", userId: "user-1", selectedLanguages: [], user: { name: "Alice", handle: "alice" } },
      {
        channelId: "conv-dm",
        userId: "user-2",
        selectedLanguages: [],
        leftAt: new Date("2026-04-13T00:00:00.000Z"),
        user: { name: "Bob", handle: "bob" },
      },
    ]);

    const state = await getConversationHydrationStateForUser({
      conversationId: "conv-dm",
      userId: "user-1",
    });

    // isMultiMember reflects ACTIVE membership (see its doc comment in
    // getConversationHydrationStateForUser) — once the only other member
    // leaves, the room is functionally solo again: bubble rendering and menu
    // action revert to solo behavior. Its name does not change.
    expect(state?.conversation.isMultiMember).toBe(false);
    expect(state?.conversation.otherMembers).toEqual([]);
    expect(state?.conversation.title).toBe("Bob");
  });

  it("keeps the name of whoever left last once everybody else has gone from a group", async () => {
    mockFindConversationFirst.mockResolvedValue({
      id: "conv-group",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "active",
      sessionKey: "session-group",
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
      userEditedTitleAt: null,
    });
    mockAppEventLogFindFirst.mockResolvedValue(null);
    mockAppMessageCount.mockResolvedValue(0);
    mockAppMessageFindMany.mockResolvedValue([]);
    const alice = { channelId: "conv-group", userId: "user-1", selectedLanguages: [], user: { name: "Alice", handle: "alice" } };
    const left = (userId: string, name: string | null, handle: string | null, day: string) => ({
      channelId: "conv-group", userId, selectedLanguages: [], leftAt: new Date(`2026-04-${day}T00:00:00.000Z`), user: { name, handle },
    });
    const titleWith = async (...others: ReturnType<typeof left>[]) => {
      mockChannelMemberFindMany.mockResolvedValue([alice, ...others]);
      return (await getConversationHydrationStateForUser({ conversationId: "conv-group", userId: "user-1" }))?.conversation.title;
    };

    expect(await titleWith(left("user-2", "Bob", "bob", "15"), left("user-3", "Carol", "carol", "13"))).toBe("Bob");
    expect(await titleWith(left("user-2", "Bob", "bob", "13"), left("user-3", "Carol", "carol", "15"))).toBe("Carol");
    expect(await titleWith(left("user-2", "Bob", "bob", "15"), left("user-3", "Carol", "carol", "15"))).toBe("Bob, Carol");
    // No name: the handle, and only without either the stored title.
    expect(await titleWith(left("user-2", null, "bob", "15"))).toBe("bob");
    expect(await titleWith(left("user-2", null, null, "15"))).toBe("Conversation (1)");
  });

  it("drops a departed member from a 3+ person room's title immediately", async () => {
    mockFindConversationFirst.mockResolvedValue({
      id: "conv-group",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "active",
      sessionKey: "session-group",
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
      userEditedTitleAt: null,
    });
    mockAppEventLogFindFirst.mockResolvedValue(null);
    mockAppMessageCount.mockResolvedValue(0);
    mockAppMessageFindMany.mockResolvedValue([]);
    mockChannelMemberFindMany.mockResolvedValue([
      { channelId: "conv-group", userId: "user-1", selectedLanguages: [], user: { name: "Alice", handle: "alice" } },
      {
        channelId: "conv-group",
        userId: "user-2",
        selectedLanguages: [],
        leftAt: new Date("2026-04-13T00:00:00.000Z"),
        user: { name: "Bob", handle: "bob" },
      },
      { channelId: "conv-group", userId: "user-3", selectedLanguages: [], user: { name: "Carol", handle: "carol" } },
    ]);

    const state = await getConversationHydrationStateForUser({
      conversationId: "conv-group",
      userId: "user-1",
    });

    expect(state?.conversation.title).toBe("Carol");
    expect(state?.conversation.otherMembers.map((member) => member.userId)).toEqual(["user-3"]);
  });

  it("keeps a manually renamed room's title even after its named member leaves", async () => {
    mockFindConversationFirst.mockResolvedValue({
      id: "conv-dm",
      sequenceNumber: 1,
      title: "Team Lunch",
      status: "active",
      sessionKey: "session-dm",
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
      userEditedTitleAt: new Date("2026-04-12T09:00:00.000Z"),
    });
    mockAppEventLogFindFirst.mockResolvedValue(null);
    mockAppMessageCount.mockResolvedValue(0);
    mockAppMessageFindMany.mockResolvedValue([]);
    mockChannelMemberFindMany.mockResolvedValue([
      { channelId: "conv-dm", userId: "user-1", selectedLanguages: [], user: { name: "Alice", handle: "alice" } },
      { channelId: "conv-dm", userId: "user-2", selectedLanguages: [], user: { name: "Bob", handle: "bob" } },
    ]);

    const state = await getConversationHydrationStateForUser({
      conversationId: "conv-dm",
      userId: "user-1",
    });

    expect(state?.conversation.title).toBe("Team Lunch");
  });

  it("resolves inviteNotices for both a materialized invitee and one still pending", async () => {
    mockFindConversationFirst.mockResolvedValue({
      id: "conv-group",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "active",
      sessionKey: "session-group",
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: ["user-3"],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
      userEditedTitleAt: null,
    });
    mockAppEventLogFindFirst.mockResolvedValue(null);
    mockAppMessageCount.mockResolvedValue(0);
    mockAppMessageFindMany.mockResolvedValue([]);
    mockChannelMemberFindMany.mockResolvedValue([
      { channelId: "conv-group", userId: "user-1", selectedLanguages: [], user: { name: "Alice", handle: "alice" } },
      { channelId: "conv-group", userId: "user-2", selectedLanguages: [], user: { name: "Bob", handle: "bob" } },
    ]);
    mockUserFindMany.mockResolvedValue([
      {
        id: "user-3",
        name: "Carol",
        handle: "carol",
        image: null,
        imageCropScale: null,
        imageCropX: null,
        imageCropY: null,
        defaultConversationLanguages: ["en"],
      },
    ]);
    mockChannelInviteFindMany.mockResolvedValue([
      { inviteeUserId: "user-2", invitedByUserId: "user-1", createdAt: new Date("2026-04-12T09:00:00.000Z") },
      { inviteeUserId: "user-3", invitedByUserId: "user-1", createdAt: new Date("2026-04-12T10:00:00.000Z") },
    ]);

    const state = await getConversationHydrationStateForUser({
      conversationId: "conv-group",
      userId: "user-1",
    });

    expect(state?.inviteNotices).toEqual([
      {
        inviteeUserId: "user-2",
        inviteeName: "Bob",
        inviteeHandle: "bob",
        invitedByUserId: "user-1",
        invitedByName: "Alice",
        invitedByHandle: "alice",
        invitedAtMs: new Date("2026-04-12T09:00:00.000Z").getTime(),
      },
      {
        inviteeUserId: "user-3",
        inviteeName: "Carol",
        inviteeHandle: "carol",
        invitedByUserId: "user-1",
        invitedByName: "Alice",
        invitedByHandle: "alice",
        invitedAtMs: new Date("2026-04-12T10:00:00.000Z").getTime(),
      },
    ]);
  });

  it("pauses every other SOLO room the caller is a member of, not just ones they own", async () => {
    mockFindConversationFirst.mockResolvedValue({ id: "conv-a" });
    // 1st findMany call: conv-a's own members (target is solo).
    // 2nd findMany call (inside the transaction): the caller's OTHER rooms.
    mockChannelMemberFindMany
      .mockResolvedValueOnce([{ channelId: "conv-a", userId: "user-1", user: {} }])
      .mockResolvedValueOnce([
        { channelId: "conv-b", status: "active", channel: { status: "active", _count: { members: 1 } } },
      ]);
    mockUpdateConversation.mockResolvedValue({
      id: "conv-a",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "active",
      sessionKey: "session-a",
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
    });

    await updateConversationChannelStatus({
      conversationId: "conv-a",
      userId: "user-1",
      status: "active",
    });

    expect(mockUpdateManyConversation).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: { in: ["conv-b"] } },
      data: expect.objectContaining({ status: "paused" }),
    }));
    expect(mockChannelMemberUpdateMany).not.toHaveBeenCalled();
  });

  it("pauses only the caller's own membership in another SHARED room, leaving other members untouched", async () => {
    mockFindConversationFirst.mockResolvedValue({ id: "conv-a" });
    mockChannelMemberFindMany
      .mockResolvedValueOnce([{ channelId: "conv-a", userId: "user-1", user: {} }])
      .mockResolvedValueOnce([
        {
          channelId: "conv-shared",
          status: "active",
          channel: { status: "active", _count: { members: 2 } },
        },
      ]);
    mockUpdateConversation.mockResolvedValue({
      id: "conv-a",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "active",
      sessionKey: "session-a",
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
    });

    await updateConversationChannelStatus({
      conversationId: "conv-a",
      userId: "user-1",
      status: "active",
    });

    expect(mockChannelMemberUpdateMany).toHaveBeenCalledWith({
      where: { userId: "user-1", channelId: { in: ["conv-shared"] } },
      data: expect.objectContaining({ status: "paused" }),
    });
    expect(mockUpdateManyConversation).not.toHaveBeenCalled();
  });

  it("treats another room with a pending invitee as shared when enforcing one active room", async () => {
    mockFindConversationFirst.mockResolvedValue({
      id: "conv-a",
      pendingInviteeUserIds: [],
    });
    mockChannelMemberFindMany
      .mockResolvedValueOnce([{ channelId: "conv-a", userId: "user-1", user: {} }])
      .mockResolvedValueOnce([
        {
          channelId: "conv-pending",
          status: "active",
          channel: {
            status: "active",
            pendingInviteeUserIds: ["user-2"],
            _count: { members: 1 },
          },
        },
      ]);
    mockUpdateConversation.mockResolvedValue({
      id: "conv-a",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "active",
      sessionKey: "session-a",
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
    });
    mockAppMessageFindMany.mockResolvedValue([]);

    await updateConversationChannelStatus({
      conversationId: "conv-a",
      userId: "user-1",
      status: "active",
    });

    expect(mockChannelMemberUpdateMany).toHaveBeenCalledWith({
      where: { userId: "user-1", channelId: { in: ["conv-pending"] } },
      data: expect.objectContaining({ status: "paused" }),
    });
    expect(mockUpdateManyConversation).not.toHaveBeenCalled();
  });

  it("writes a shared room's own status/pausedAt to the caller's membership row, not the channel", async () => {
    mockFindConversationFirst.mockResolvedValue({ id: "conv-dm" });
    mockChannelMemberFindMany.mockResolvedValueOnce([
      { channelId: "conv-dm", userId: "user-1", user: {} },
      { channelId: "conv-dm", userId: "user-2", user: {} },
    ]);
    mockFindConversationUniqueOrThrow.mockResolvedValue({
      id: "conv-dm",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "active",
      sessionKey: "session-dm",
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
    });

    await updateConversationChannelStatus({
      conversationId: "conv-dm",
      userId: "user-1",
      status: "paused",
    });

    expect(mockChannelMemberUpdate).toHaveBeenCalledWith({
      where: { channelId_userId: { channelId: "conv-dm", userId: "user-1" } },
      data: expect.objectContaining({ status: "paused" }),
    });
    expect(mockUpdateConversation).not.toHaveBeenCalled();
  });

  it("treats a room with pending invitees as shared when updating the owner's status", async () => {
    mockFindConversationFirst.mockResolvedValue({
      id: "conv-pending",
      pendingInviteeUserIds: ["user-2"],
    });
    mockChannelMemberFindMany.mockResolvedValue([
      {
        channelId: "conv-pending",
        userId: "user-1",
        status: "active",
        selectedLanguages: ["en"],
        user: {},
      },
    ]);
    mockFindConversationUniqueOrThrow.mockResolvedValue({
      id: "conv-pending",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "active",
      sessionKey: "session-pending",
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: ["user-2"],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
    });
    mockAppMessageFindMany.mockResolvedValue([]);

    await updateConversationChannelStatus({
      conversationId: "conv-pending",
      userId: "user-1",
      status: "paused",
    });

    expect(mockChannelMemberUpdate).toHaveBeenCalledWith({
      where: { channelId_userId: { channelId: "conv-pending", userId: "user-1" } },
      data: expect.objectContaining({ status: "paused" }),
    });
    expect(mockUpdateConversation).not.toHaveBeenCalled();
  });

  it("writes a multi-member room's display language to the caller's own membership row", async () => {
    mockFindConversationFirst.mockResolvedValue({ id: "conv-dm", selectedLanguages: ["en", "ko"] });
    mockChannelMemberFindMany.mockResolvedValue([
      { channelId: "conv-dm", userId: "user-1", displayLanguage: null, selectedLanguages: ["en", "ko"], user: { name: "Alice", handle: "alice" } },
      { channelId: "conv-dm", userId: "user-2", displayLanguage: null, selectedLanguages: [], user: { name: "Bob", handle: "bob" } },
    ]);
    mockFindConversationUniqueOrThrow.mockResolvedValue({
      id: "conv-dm",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "active",
      sessionKey: "session-dm",
      selectedLanguages: ["en", "ko"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      defaultDisplayLanguage: null,
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
    });

    await updateConversationChannelDefaultDisplayLanguage({
      conversationId: "conv-dm",
      userId: "user-1",
      defaultDisplayLanguage: "ko",
    });

    expect(mockChannelMemberUpdate).toHaveBeenCalledWith({
      where: { channelId_userId: { channelId: "conv-dm", userId: "user-1" } },
      data: { displayLanguage: "ko" },
    });
    expect(mockUserUpdate).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { defaultDisplayLanguage: "ko" },
    });
    expect(mockUpdateConversation).not.toHaveBeenCalled();
  });

  it("accepts a shared-room display language supplied by another member's selection", async () => {
    mockFindConversationFirst.mockResolvedValue({
      id: "conv-dm",
      selectedLanguages: ["en"],
      pendingInviteeUserIds: [],
    });
    mockChannelMemberFindMany.mockResolvedValue([
      {
        channelId: "conv-dm",
        userId: "user-1",
        displayLanguage: null,
        selectedLanguages: ["en"],
        user: { name: "Alice", handle: "alice" },
      },
      {
        channelId: "conv-dm",
        userId: "user-2",
        displayLanguage: null,
        selectedLanguages: ["ko"],
        user: { name: "Bob", handle: "bob" },
      },
    ]);
    mockFindConversationUniqueOrThrow.mockResolvedValue({
      id: "conv-dm",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "active",
      sessionKey: "session-dm",
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      defaultDisplayLanguage: null,
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
    });
    mockAppMessageFindMany.mockResolvedValue([]);

    await updateConversationChannelDefaultDisplayLanguage({
      conversationId: "conv-dm",
      userId: "user-1",
      defaultDisplayLanguage: "ko",
    });

    expect(mockChannelMemberUpdate).toHaveBeenCalledWith({
      where: { channelId_userId: { channelId: "conv-dm", userId: "user-1" } },
      data: { displayLanguage: "ko" },
    });
  });

  it("keeps writing the channel-wide display language for solo (1-member) rooms", async () => {
    mockFindConversationFirst.mockResolvedValue({ id: "conv-solo", selectedLanguages: ["en", "ko"] });
    mockChannelMemberFindMany.mockResolvedValue([
      { channelId: "conv-solo", userId: "user-1", displayLanguage: null, user: { name: "Alice", handle: "alice" } },
    ]);
    mockUpdateConversation.mockResolvedValue({
      id: "conv-solo",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "active",
      sessionKey: "session-solo",
      selectedLanguages: ["en", "ko"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      defaultDisplayLanguage: "ko",
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
    });

    await updateConversationChannelDefaultDisplayLanguage({
      conversationId: "conv-solo",
      userId: "user-1",
      defaultDisplayLanguage: "ko",
    });

    expect(mockUpdateConversation).toHaveBeenCalledWith(expect.objectContaining({
      data: { defaultDisplayLanguage: "ko" },
    }));
    expect(mockUserUpdate).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { defaultDisplayLanguage: "ko" },
    });
    expect(mockChannelMemberUpdate).not.toHaveBeenCalled();
  });

  it("writes a multi-member room's selected languages to the caller's own membership row, showing the union with attribution to other viewers", async () => {
    mockFindConversationFirst.mockResolvedValue({ id: "conv-dm" });
    mockChannelMemberFindMany
      // 1st call inside updateConversationChannelSelectedLanguages: decide multi-member.
      .mockResolvedValueOnce([
        { channelId: "conv-dm", userId: "user-1", selectedLanguages: ["en"], user: {} },
        { channelId: "conv-dm", userId: "user-2", selectedLanguages: ["ja"], user: {} },
      ])
      // 2nd call inside serializeConversationChannelWithPreview: resolve the union for the response.
      .mockResolvedValueOnce([
        { channelId: "conv-dm", userId: "user-1", selectedLanguages: ["ko", "en"], user: {} },
        { channelId: "conv-dm", userId: "user-2", selectedLanguages: ["ja"], user: {} },
      ]);
    mockUpdateConversation.mockResolvedValue({
      id: "conv-dm",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "active",
      sessionKey: "session-dm",
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
    });

    const result = await updateConversationChannelSelectedLanguages({
      conversationId: "conv-dm",
      userId: "user-1",
      selectedLanguages: ["ko", "en"],
    });

    expect(mockChannelMemberUpdate).toHaveBeenCalledWith({
      where: { channelId_userId: { channelId: "conv-dm", userId: "user-1" } },
      data: { selectedLanguages: ["ko", "en"] },
    });
    expect(mockUpdateConversation).toHaveBeenCalledWith(expect.objectContaining({
      data: { translationLanguagesLinked: false },
    }));
    // Own list is ["ko", "en"], the other member still holds "ja" — a member
    // deselecting a language elsewhere shouldn't remove it from the room's
    // shared picker while another member still wants it.
    expect(result?.selectedLanguages).toEqual(["ko", "en", "ja"]);
    expect(result?.selectedLanguagesAttribution).toEqual({
      ko: ["user-1"],
      en: ["user-1"],
      ja: ["user-2"],
    });
    // The caller's own list stays their own picks, not the union — this is
    // what the picker's add/remove decision and the next PATCH must read.
    expect(result?.viewerSelectedLanguages).toEqual(["ko", "en"]);
  });

  it("uses a member's persisted default instead of a stale channel-wide value when their room row is empty", async () => {
    // Regression: the channel-wide field ("ja") predates this member ever
    // opening the language screen. An empty per-room row must use the member's
    // persisted default (PT here), never revive the stale channel value.
    mockFindConversationFirst.mockResolvedValue({ id: "conv-dm" });
    mockChannelMemberFindMany
      .mockResolvedValueOnce([
        { channelId: "conv-dm", userId: "user-1", selectedLanguages: ["en"], user: {} },
        { channelId: "conv-dm", userId: "user-2", selectedLanguages: [], user: { defaultConversationLanguages: ["pt"] } },
      ])
      .mockResolvedValueOnce([
        { channelId: "conv-dm", userId: "user-1", selectedLanguages: ["ko", "en"], user: {} },
        { channelId: "conv-dm", userId: "user-2", selectedLanguages: [], user: { defaultConversationLanguages: ["pt"] } },
      ]);
    mockUpdateConversation.mockResolvedValue({
      id: "conv-dm",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "active",
      sessionKey: "session-dm",
      selectedLanguages: ["ja"],
      speechLanguages: ["ja"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
    });

    const result = await updateConversationChannelSelectedLanguages({
      conversationId: "conv-dm",
      userId: "user-1",
      selectedLanguages: ["ko", "en"],
    });

    expect(result?.selectedLanguages).toEqual(["ko", "en", "pt"]);
    expect(result?.selectedLanguagesAttribution).toEqual({
      ko: ["user-1"],
      en: ["user-1"],
      pt: ["user-2"],
    });
  });

  it("orders the union around each viewer's own picks first, not one shared room-wide order for everyone", async () => {
    // A Korean speaker (KO+EN) and a Japanese speaker (JA+EN) in the same
    // room: the Korean viewer should see "ko, en, ja" (their own picks
    // first), the Japanese viewer "ja, en, ko" — not the same join-order
    // sequence for both.
    const sharedMembers = [
      { channelId: "conv-dm", userId: "user-ko", selectedLanguages: ["ko", "en"], user: {} },
      { channelId: "conv-dm", userId: "user-ja", selectedLanguages: ["ja", "en"], user: {} },
    ];
    mockFindConversationFirst.mockResolvedValue({
      id: "conv-dm",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "active",
      sessionKey: "session-dm",
      selectedLanguages: ["ko", "en"],
      speechLanguages: ["ko", "en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
    });
    mockAppEventLogFindFirst.mockResolvedValue(null);
    mockAppMessageCount.mockResolvedValue(0);
    mockAppMessageFindMany.mockResolvedValue([]);
    mockChannelMemberFindMany.mockResolvedValueOnce(sharedMembers);

    const koState = await getConversationHydrationStateForUser({
      conversationId: "conv-dm",
      userId: "user-ko",
    });
    expect(koState?.conversation.selectedLanguages).toEqual(["ko", "en", "ja"]);

    mockChannelMemberFindMany.mockResolvedValueOnce(sharedMembers);
    const jaState = await getConversationHydrationStateForUser({
      conversationId: "conv-dm",
      userId: "user-ja",
    });
    expect(jaState?.conversation.selectedLanguages).toEqual(["ja", "en", "ko"]);
  });

  it("keeps writing the channel-wide selected languages for solo (1-member) rooms, with no attribution", async () => {
    mockFindConversationFirst.mockResolvedValue({ id: "conv-solo" });
    mockChannelMemberFindMany.mockResolvedValue([
      { channelId: "conv-solo", userId: "user-1", selectedLanguages: [], user: {} },
    ]);
    mockUpdateConversation.mockResolvedValue({
      id: "conv-solo",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "active",
      sessionKey: "session-solo",
      selectedLanguages: ["ko", "en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: false,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
    });

    const result = await updateConversationChannelSelectedLanguages({
      conversationId: "conv-solo",
      userId: "user-1",
      selectedLanguages: ["ko", "en"],
    });

    expect(mockUpdateConversation).toHaveBeenCalledWith({
      where: { id: "conv-solo" },
      data: { selectedLanguages: ["ko", "en"], translationLanguagesLinked: false },
      select: expect.anything(),
    });
    expect(mockChannelMemberUpdate).not.toHaveBeenCalled();
    expect(result?.selectedLanguages).toEqual(["ko", "en"]);
    expect(result?.selectedLanguagesAttribution).toEqual({});
    expect(result?.viewerSelectedLanguages).toEqual(["ko", "en"]);
  });

  it("resolves the internal viewer id and per-viewer title on the external-identity list path", async () => {
    mockUserFindUnique.mockResolvedValue({ id: "user-1" });
    mockFindConversationMany.mockResolvedValue([
      {
        id: "conv-dm",
        sequenceNumber: 1,
        title: "Conversation (1)",
        status: "active",
        sessionKey: "session-dm",
        selectedLanguages: ["en"],
        speechLanguages: ["en"],
        translationLanguagesLinked: true,
        pendingInviteeUserIds: [],
        createdAt: new Date("2026-04-12T08:00:00.000Z"),
        updatedAt: new Date("2026-04-12T08:00:00.000Z"),
        pausedAt: null,
      },
    ]);
    mockAppMessageFindMany.mockResolvedValue([]);
    mockChannelMemberFindMany.mockResolvedValue([
      { channelId: "conv-dm", userId: "user-1", displayLanguage: null, selectedLanguages: [], user: { name: "Alice", handle: "alice" } },
      { channelId: "conv-dm", userId: "user-2", displayLanguage: null, selectedLanguages: [], user: { name: "Bob", handle: "bob" } },
    ]);

    const conversations = await listConversationChannelsForExternalUserId("anon_local_storage_user");

    expect(mockUserFindUnique).toHaveBeenCalledWith({
      where: { externalUserId: "anon_local_storage_user" },
      select: { id: true },
    });
    expect(conversations[0]?.title).toBe("Bob");
  });

  it("can list conversations directly by the stable external user identity", async () => {
    mockFindConversationMany.mockResolvedValue([]);
    mockAppMessageFindMany.mockResolvedValue([]);

    await listConversationChannelsForExternalUserId(" anon_local_storage_user ");

    expect(mockFindConversationMany).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        members: {
          some: { user: { is: { externalUserId: "anon_local_storage_user" } } },
        },
        OR: [
          { isDeleted: false },
          { isDeleted: null },
        ],
        isDuoCall: false,
      },
    }));
  });

  it("can list conversation shells without scanning message tables", async () => {
    mockFindConversationMany.mockResolvedValue([
      {
        id: "conv-a",
        sequenceNumber: 1,
        title: "Conversation (1)",
        status: "paused",
        sessionKey: "session-a",
        selectedLanguages: ["en", "ko"],
        speechLanguages: ["en"],
        translationLanguagesLinked: true,
        pendingInviteeUserIds: [],
        createdAt: new Date("2026-04-12T09:00:00.000Z"),
        updatedAt: new Date("2026-04-12T12:00:00.000Z"),
        pausedAt: new Date("2026-04-12T12:00:00.000Z"),
      },
    ]);

    const conversations = await listConversationChannelsForUser("user-1", {
      includeMessageSummaries: false,
    });

    expect(conversations).toEqual([
      expect.objectContaining({
        id: "conv-a",
        latestMessagePreview: undefined,
        latestMessageAt: null,
      }),
    ]);
    expect(conversations[0]).not.toHaveProperty("messageCount");
    expect(mockAppMessageFindMany).not.toHaveBeenCalled();
    expect(mockAppMessageGroupBy).not.toHaveBeenCalled();
  });

  it("orders listed conversations by latest finalized message time instead of stale updatedAt", async () => {
    mockFindConversationMany.mockResolvedValue([
      {
        id: "conv-a",
        sequenceNumber: 1,
        title: "Conversation (1)",
        status: "paused",
        sessionKey: "session-a",
        selectedLanguages: ["en", "ko"],
        speechLanguages: ["en"],
        translationLanguagesLinked: true,
        pendingInviteeUserIds: [],
        createdAt: new Date("2026-04-12T09:00:00.000Z"),
        updatedAt: new Date("2026-04-12T12:00:00.000Z"),
        pausedAt: new Date("2026-04-12T12:00:00.000Z"),
      },
      {
        id: "conv-b",
        sequenceNumber: 2,
        title: "Conversation (2)",
        status: "paused",
        sessionKey: "session-b",
        selectedLanguages: ["en", "ko"],
        speechLanguages: ["en"],
        translationLanguagesLinked: true,
        pendingInviteeUserIds: [],
        createdAt: new Date("2026-04-12T08:00:00.000Z"),
        updatedAt: new Date("2026-04-12T10:00:00.000Z"),
        pausedAt: new Date("2026-04-12T10:00:00.000Z"),
      },
    ]);
    mockLatestMessages([
      {
        sessionKey: "session-a",
        createdAt: new Date("2026-04-12T09:30:00.000Z"),
        sourceLanguage: "en",
        metadata: null,
        contents: [{ contentType: "SOURCE", language: "en", text: "older message" }],
      },
      {
        sessionKey: "session-b",
        createdAt: new Date("2026-04-12T11:30:00.000Z"),
        sourceLanguage: "en",
        metadata: null,
        contents: [{ contentType: "SOURCE", language: "en", text: "newest message" }],
      },
    ], [], [
      { sessionKey: "session-a", messageCount: 37 },
      { sessionKey: "session-b", messageCount: 648 },
    ]);

    const conversations = await listConversationChannelsForUser("user-1");

    expect(conversations.map((conversation) => conversation.id)).toEqual(["conv-b", "conv-a"]);
    expect(conversations[0]).toEqual(expect.objectContaining({
      latestMessagePreview: "newest message",
      latestMessageAt: "2026-04-12T11:30:00.000Z",
      messageCount: 648,
    }));
    expect(conversations[1]).toEqual(expect.objectContaining({
      messageCount: 37,
    }));
    const countQuery = mockQueryRaw.mock.calls.map(([query]) => query).find(isMessageCountQuery);
    expect((countQuery as { values: unknown[] }).values).toEqual([["session-a", "session-b"]]);
    const countSql = readRawSqlText(countQuery);
    expect(countSql).toContain("(m.is_deleted = false OR m.is_deleted IS NULL)");
    // Call captions are not counted.
    expect(countSql).toContain("(m.metadata ->> 'voiceCaption') IS NULL");
  });

  it("shows the viewer's own display-language translation in the list preview, not the speaker's original language", async () => {
    mockFindConversationMany.mockResolvedValue([{
      id: "conv-dm",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "active",
      sessionKey: "session-dm",
      selectedLanguages: ["it", "ko"],
      speechLanguages: ["it"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      defaultDisplayLanguage: null,
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
    }]);
    mockChannelMemberFindMany.mockResolvedValue([
      { channelId: "conv-dm", userId: "user-1", displayLanguage: "ko", selectedLanguages: ["it", "ko"], user: { name: "Alice", handle: "alice" } },
      { channelId: "conv-dm", userId: "user-2", displayLanguage: "it", selectedLanguages: ["it", "ko"], user: { name: "Bob", handle: "bob" } },
    ]);
    mockLatestMessages([
      {
        sessionKey: "session-dm",
        createdAt: new Date("2026-04-12T09:30:00.000Z"),
        sourceLanguage: "it",
        metadata: null,
        contents: [
          { contentType: "SOURCE", language: "it", text: "Ciao" },
          { contentType: "TRANSLATION_FINAL", language: "ko", text: "안녕" },
        ],
      },
    ]);

    const conversations = await listConversationChannelsForUser("user-1");

    expect(conversations[0]).toEqual(expect.objectContaining({
      latestMessagePreview: "안녕",
    }));
  });

  describe("latest message summaries (one row per room via LATERAL LIMIT 1)", () => {
    const listRecord = (id: string, sessionKey: string, sequenceNumber: number) => ({
      id,
      sequenceNumber,
      title: `Conversation (${sequenceNumber})`,
      status: "paused",
      sessionKey,
      selectedLanguages: ["en", "ko"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      defaultDisplayLanguage: null,
      createdAt: new Date(`2026-04-1${sequenceNumber}T08:00:00.000Z`),
      updatedAt: new Date(`2026-04-1${sequenceNumber}T08:00:00.000Z`),
      pausedAt: null,
    });

    it("maps preview, translations and speaker identity for several rooms and leaves empty rooms blank", async () => {
      mockFindConversationMany.mockResolvedValue([
        listRecord("conv-a", "session-a", 1),
        listRecord("conv-b", "session-b", 2),
        listRecord("conv-c", "session-c", 3),
      ]);
      mockChannelMemberFindMany.mockResolvedValue([
        { channelId: "conv-a", userId: "user-1", displayLanguage: "ko", selectedLanguages: ["en", "ko"], user: { name: "Viewer", handle: "viewer" } },
        { channelId: "conv-a", userId: "user-2", displayLanguage: "en", selectedLanguages: ["en", "ko"], user: { name: "Alice", handle: "alice" } },
      ]);
      mockLatestMessages([
        {
          id: "msg-a",
          sessionKey: "session-a",
          createdAt: new Date("2026-05-01T10:00:00.000Z"),
          sourceLanguage: "en",
          metadata: {
            speaker: "top-level-ignored",
            clientMetadata: { speaker: "Alice" },
          },
          contents: [
            { contentType: "SOURCE", language: "en", text: "Hello   there" },
            { contentType: "TRANSLATION_FINAL", language: "ko", text: "안녕  하세요" },
          ],
        },
        {
          id: "msg-b",
          sessionKey: "session-b",
          createdAt: new Date("2026-05-02T10:00:00.000Z"),
          sourceLanguage: "en",
          metadata: { speaker: "Bob" },
          contents: [{ contentType: "SOURCE", language: "en", text: "Second room" }],
        },
      ]);

      const conversations = await listConversationChannelsForUser("user-1");
      const byId = new Map(conversations.map((conversation) => [conversation.id, conversation]));

      expect(byId.get("conv-a")).toEqual(expect.objectContaining({
        latestMessagePreview: "안녕 하세요",
        latestMessageAt: "2026-05-01T10:00:00.000Z",
      }));
      expect(byId.get("conv-b")).toEqual(expect.objectContaining({
        latestMessagePreview: "Second room",
        latestMessageAt: "2026-05-02T10:00:00.000Z",
      }));
      expect(byId.get("conv-c")).toEqual(expect.objectContaining({
        latestMessageAt: null,
      }));
      expect(byId.get("conv-c")?.latestMessagePreview ?? "").toBe("");

      // Exactly one bounded latest-message query for all rooms, with the
      // visibility predicate, deterministic tie-break and full metadata.
      const calls = latestMessageQueryCalls();
      expect(calls).toHaveLength(1);
      expect((calls[0][0] as { values: unknown[] }).values[0]).toEqual(["session-a", "session-b", "session-c"]);
      const sqlText = readRawSqlText(calls[0][0]).replace(/\s+/g, " ");
      expect(sqlText).toContain("FROM app.app_messages AS m");
      expect(sqlText).toContain("(m.is_deleted = false OR m.is_deleted IS NULL)");
      expect(sqlText).toContain("ORDER BY m.created_at DESC, m.id DESC LIMIT 1");
      expect(sqlText).toContain("m.metadata");
      expect(mockAppMessageFindMany).not.toHaveBeenCalledWith(expect.objectContaining({
        distinct: expect.anything(),
      }));

      // One contents query for the returned message ids only.
      expect(mockAppMessageContentFindMany).toHaveBeenCalledTimes(1);
      expect(mockAppMessageContentFindMany).toHaveBeenCalledWith({
        where: {
          messageId: { in: ["msg-a", "msg-b"] },
          OR: [
            { isDeleted: false },
            { isDeleted: null },
          ],
        },
        orderBy: { createdAt: "asc" },
        select: {
          messageId: true,
          contentType: true,
          language: true,
          text: true,
        },
      });
    });

    it("still feeds clientMetadata.reason and translationTargetLanguages to the Chinese normalizer", async () => {
      mockFindConversationMany.mockResolvedValue([listRecord("conv-zh", "session-zh", 1)]);
      mockLatestMessages([
        {
          id: "msg-zh",
          sessionKey: "session-zh",
          createdAt: new Date("2026-05-01T10:00:00.000Z"),
          sourceLanguage: "zh",
          metadata: {
            translationTargetLanguages: ["zh-TW", "en"],
            clientMetadata: { reason: "manual_text_input" },
          },
          contents: [
            { contentType: "SOURCE", language: "zh", text: "我們" },
            { contentType: "TRANSLATION_FINAL", language: "en", text: "We" },
          ],
        },
      ]);

      await listConversationChannelsForUser("user-1");

      expect(vi.mocked(normalizeChineseContent)).toHaveBeenCalledWith(expect.objectContaining({
        sourceLanguage: "zh",
        sourceText: "我們",
        translations: { en: "We" },
        targetLanguages: ["zh-TW", "en"],
        candidates: ["zh-TW", "en"],
        sourceScriptIsEvidence: true,
      }));
    });

    it("runs no latest-message or contents query when there are no rooms", async () => {
      mockFindConversationMany.mockResolvedValue([]);
      mockLatestMessages([]);

      const conversations = await listConversationChannelsForUser("user-1");

      expect(conversations).toEqual([]);
      expect(latestMessageQueryCalls()).toHaveLength(0);
      expect(mockAppMessageContentFindMany).not.toHaveBeenCalled();
    });

    it("skips the contents query when no requested room has a visible message", async () => {
      mockFindConversationMany.mockResolvedValue([listRecord("conv-empty", "session-empty", 1)]);
      mockLatestMessages([]);

      const conversations = await listConversationChannelsForUser("user-1");

      expect(conversations[0]).toEqual(expect.objectContaining({ id: "conv-empty", latestMessageAt: null }));
      expect(latestMessageQueryCalls()).toHaveLength(1);
      expect(mockAppMessageContentFindMany).not.toHaveBeenCalled();
    });
  });

  it("includes the unread message count returned for each viewer membership", async () => {
    mockFindConversationMany.mockResolvedValue([{
      id: "conv-a",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "active",
      sessionKey: "session-a",
      selectedLanguages: ["en", "ko"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T09:00:00.000Z"),
      updatedAt: new Date("2026-04-12T12:00:00.000Z"),
      pausedAt: null,
    }]);
    mockLatestMessages([], [{ channelId: "conv-a", unreadCount: 3 }]);

    const conversations = await listConversationChannelsForUser("user-1");

    expect(conversations[0]).toEqual(expect.objectContaining({
      id: "conv-a",
      unreadMessageCount: 3,
    }));
    // Unread counts, message counts and latest messages: one query each.
    expect(mockQueryRaw).toHaveBeenCalledTimes(3);
    expect(latestMessageQueryCalls()).toHaveLength(1);
  });

  it("sends the rooms with the latest messages first, and says there are more", async () => {
    const rooms = ["quiet", "new-room", "busy"].map((id, index) => ({
      id, sequenceNumber: index + 1, title: id, status: "paused", sessionKey: `session-${id}`, selectedLanguages: ["en"], speechLanguages: ["en"],
      translationLanguagesLinked: true, pendingInviteeUserIds: [], pausedAt: null,
      createdAt: new Date(id === "new-room" ? "2026-04-13T09:00:00.000Z" : "2026-04-01T09:00:00.000Z"),
      updatedAt: new Date("2026-04-12T12:00:00.000Z"),
    }));
    mockFindConversationMany.mockImplementation(async (args: { where: { id?: { in: string[] } } }) => (
      rooms.filter((room) => !args.where.id || args.where.id.in.includes(room.id))
    ));
    // The database orders the rooms, takes the first ones and says how many there are.
    mockQueryRaw.mockResolvedValueOnce([
      { id: "busy", sessionKey: "session-busy", total: 3n },
      { id: "new-room", sessionKey: "session-new-room", total: 3n },
    ]);
    const recent = await listRecentConversationChannelsForUser("user-1", 2);
    expect(recent.partial).toBe(true);
    expect(recent.conversations.map((room) => room.id).sort()).toEqual(["busy", "new-room"]);
    const query = mockQueryRaw.mock.calls[0][0] as { values: unknown[] };
    expect(query.values).toEqual(["user-1", 2]);
    expect(readRawSqlText(query)).toContain("ORDER BY COALESCE(recent.created_at, channel.created_at) DESC");

    mockQueryRaw.mockResolvedValueOnce(rooms.map((room) => ({ id: room.id, sessionKey: room.sessionKey, total: 3n })));
    await expect(listRecentConversationChannelsForUser("user-1", 3)).resolves.toMatchObject({ partial: false });
  });

  it("asks nothing more for a member without rooms", async () => {
    mockQueryRaw.mockResolvedValueOnce([]);
    await expect(listRecentConversationChannelsForUser("user-1")).resolves.toEqual({ conversations: [], partial: false });
    expect(mockQueryRaw).toHaveBeenCalledTimes(1);
    expect(mockFindConversationMany).not.toHaveBeenCalled();
  });

  // 2026-12-29: each question to the database is several trips over the network,
  // and the list asked them one after another. With the rooms known, all are out
  // before the first answer is in.
  it("reads everything about the latest rooms at once", async () => {
    mockQueryRaw.mockResolvedValueOnce([{ id: "busy", sessionKey: "session-busy", total: 1n }]);
    let answer: () => void = () => undefined;
    const held = new Promise<never[]>((resolve) => { answer = () => resolve([]); });
    mockFindConversationMany.mockReturnValue(held);
    mockChannelMemberFindMany.mockReturnValue(held);
    mockUserBlockFindMany.mockReturnValue(held);
    mockQueryRaw.mockReturnValue(held);
    const list = listRecentConversationChannelsForUser("user-1");
    await vi.waitFor(() => expect(mockFindConversationMany).toHaveBeenCalledTimes(1));
    expect(mockChannelMemberFindMany).toHaveBeenCalledTimes(1);
    expect(mockUserBlockFindMany).toHaveBeenCalledWith({
      where: { OR: [{ blockerId: "user-1" }, { blockedId: "user-1" }] },
      select: { blockerId: true, blockedId: true },
    });
    // The rooms themselves, then the latest messages, the counts and the unread ones.
    expect(mockQueryRaw).toHaveBeenCalledTimes(4);
    answer();
    await expect(list).resolves.toEqual({ conversations: [], partial: false });
  });

  // 2026-12-24: a member of 643 rooms waited 7 s for the list, and with it for
  // every page of the app. The planner had turned "messages of these rooms" into
  // a read of the whole messages table. Each room must be looked up by itself.
  it("reads messages room by room, so the number of rooms cannot turn into a read of the whole table", async () => {
    const rooms = Array.from({ length: 700 }, (_, index) => ({
      id: `conv-${index}`,
      sequenceNumber: index + 1,
      title: `Conversation (${index + 1})`,
      status: "paused",
      sessionKey: `session-${index}`,
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T09:00:00.000Z"),
      updatedAt: new Date("2026-04-12T12:00:00.000Z"),
      pausedAt: null,
    }));
    mockFindConversationMany.mockResolvedValue(rooms);
    mockLatestMessages([]);

    await expect(listConversationChannelsForUser("user-1")).resolves.toHaveLength(700);

    expect(mockAppMessageGroupBy).not.toHaveBeenCalled();
    expect(mockAppMessageFindMany).not.toHaveBeenCalled();
    const messageQueries = mockQueryRaw.mock.calls
      .map(([query]) => query)
      .filter((query) => readRawSqlText(query).includes("app.app_messages"));
    expect(messageQueries).toHaveLength(3);
    for (const query of messageQueries) {
      const sql = readRawSqlText(query);
      expect(sql).toContain("CROSS JOIN LATERAL");
      expect(sql).not.toMatch(/session_key\s+(IN|= ANY)/i);
      // The rooms are one array parameter, not one parameter per room.
      expect((query as { values: unknown[] }).values.length).toBeLessThanOrEqual(2);
    }
  });

  it("hydrates only the latest visible message batch in chronological order", async () => {
    mockFindConversationFirst.mockResolvedValue({
      id: "conv-a",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "paused",
      sessionKey: "session-a",
      selectedLanguages: ["en", "ko"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T12:00:00.000Z"),
      pausedAt: new Date("2026-04-12T12:00:00.000Z"),
    });
    mockAppEventLogFindFirst.mockResolvedValue({ usageSec: 42 });
    mockAppMessageCount.mockResolvedValue(250);
    mockAppMessageFindMany.mockResolvedValue([
      {
        id: "msg-new",
        clientMessageId: "u-new",
        sourceLanguage: "en",
        createdAt: new Date("2026-04-12T10:00:00.000Z"),
        metadata: { speaker: "1" },
        contents: [
          { contentType: "SOURCE", language: "en", text: "new source" },
          { contentType: "TRANSLATION_FINAL", language: "ko", text: "새 번역" },
        ],
      },
      {
        id: "msg-old",
        clientMessageId: "u-old",
        sourceLanguage: "en",
        createdAt: new Date("2026-04-12T09:00:00.000Z"),
        contents: [
          { contentType: "SOURCE", language: "en", text: "old source" },
          { contentType: "TRANSLATION_FINAL", language: "ko", text: "이전 번역" },
        ],
      },
    ]);

    const state = await getConversationHydrationStateForUser({
      conversationId: "conv-a",
      userId: "user-1",
    });

    expect(mockAppEventLogFindFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        sessionKey: "session-a",
        usageSec: { not: null },
      },
      orderBy: { createdAt: "desc" },
    }));
    // This viewer's captions and everyone's ordinary messages.
    const captionVisible = {
      OR: [
        { metadata: { path: ["voiceCaption"], equals: Prisma.AnyNull } },
        { metadata: { path: ["voiceCaption", "viewers"], array_contains: ["user-1"] } },
      ],
    };
    expect(mockAppMessageFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        AND: [
          {
            sessionKey: "session-a",
            OR: [
              { isDeleted: false },
              { isDeleted: null },
              { isDeleted: true, metadata: { path: ['recalledAtMs'], gt: 0 } },
            ],
          },
          captionVisible,
        ],
      },
      orderBy: [
        { createdAt: "desc" },
        { id: "desc" },
      ],
      take: CONVERSATION_HYDRATION_MESSAGE_LIMIT + 1,
      select: expect.objectContaining({
        metadata: true,
        contents: expect.objectContaining({
          where: {
            OR: [
              { isDeleted: false },
              { isDeleted: null },
            ],
          },
        }),
      }),
    }));
    expect(mockAppMessageCount).toHaveBeenCalledWith({
      where: {
        sessionKey: "session-a",
        OR: [
          { isDeleted: false },
          { isDeleted: null },
        ],
        AND: [captionVisible],
      },
    });
    expect(state?.usageSec).toBe(42);
    expect(state?.messageCount).toBe(250);
    expect(state?.utterances.map((utterance) => utterance.id)).toEqual(["u-old", "u-new"]);
    expect(state?.utterances[0]?.translations).toEqual({ ko: "이전 번역" });
    expect(state?.utterances[0]?.speaker).toBeNull();
    expect(state?.utterances[1]?.speaker).toBe("1");
    expect(state?.hasMoreUtterances).toBe(false);
    expect(state?.oldestMessageCursor).toEqual({
      createdAtMs: new Date("2026-04-12T09:00:00.000Z").getTime(),
      messageId: "msg-old",
    });
    // Regression coverage: this endpoint used to leave latestMessagePreview
    // (and friends) unset entirely, which meant the realtime single-conversation
    // refetch silently never updated the conversation list's preview — see
    // resolveLatestMessagePreviewForViewer's usage below.
    expect(state?.conversation.latestMessagePreview).toBe("new source");
    expect(state?.conversation.latestMessageAt).toBe(new Date("2026-04-12T10:00:00.000Z").toISOString());
  });

  it("shows the viewer's own display-language translation as the hydrated conversation's latest message preview", async () => {
    mockFindConversationFirst.mockResolvedValue({
      id: "conv-dm",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "active",
      sessionKey: "session-dm",
      selectedLanguages: ["it", "ko"],
      speechLanguages: ["it"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      defaultDisplayLanguage: null,
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
    });
    mockChannelMemberFindMany.mockResolvedValue([
      { channelId: "conv-dm", userId: "user-1", displayLanguage: "ko", selectedLanguages: ["it", "ko"], user: { name: "Alice", handle: "alice" } },
      { channelId: "conv-dm", userId: "user-2", displayLanguage: "it", selectedLanguages: ["it", "ko"], user: { name: "Bob", handle: "bob" } },
    ]);
    mockAppEventLogFindFirst.mockResolvedValue(null);
    mockAppMessageCount.mockResolvedValue(1);
    mockAppMessageFindMany.mockResolvedValue([
      {
        id: "msg-it",
        clientMessageId: "u-it",
        sourceLanguage: "it",
        createdAt: new Date("2026-04-12T09:30:00.000Z"),
        metadata: null,
        contents: [
          { contentType: "SOURCE", language: "it", text: "Ciao" },
          { contentType: "TRANSLATION_FINAL", language: "ko", text: "안녕" },
        ],
      },
    ]);

    const state = await getConversationHydrationStateForUser({
      conversationId: "conv-dm",
      userId: "user-1",
    });

    expect(state?.conversation.latestMessagePreview).toBe("안녕");
  });

  it("repairs legacy Chinese rows stored as a collapsed zh on hydration", async () => {
    mockFindConversationFirst.mockResolvedValue({
      id: "conv-zh",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "active",
      sessionKey: "session-zh",
      selectedLanguages: ["zh-TW", "ko"],
      speechLanguages: ["zh-TW"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      defaultDisplayLanguage: null,
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
    });
    mockChannelMemberFindMany.mockResolvedValue([
      { channelId: "conv-zh", userId: "user-1", displayLanguage: "zh-TW", selectedLanguages: ["zh-TW", "ko"], user: { name: "Alice", handle: "alice" } },
      { channelId: "conv-zh", userId: "user-2", displayLanguage: "ko", selectedLanguages: ["zh-TW", "ko"], user: { name: "Bob", handle: "bob" } },
    ]);
    mockAppEventLogFindFirst.mockResolvedValue(null);
    mockAppMessageCount.mockResolvedValue(2);
    mockAppMessageFindMany.mockResolvedValue([
      {
        id: "msg-ko",
        clientMessageId: "u-ko",
        sourceLanguage: "ko",
        createdAt: new Date("2026-04-12T09:40:00.000Z"),
        metadata: { translationTargetLanguages: ["zh-TW", "zh"] },
        contents: [
          { contentType: "SOURCE", language: "ko", text: "이 문제는 어렵다" },
          { contentType: "TRANSLATION_FINAL", language: "zh", text: "這個問題很難" },
        ],
      },
      {
        id: "msg-zh",
        clientMessageId: "u-zh",
        sourceLanguage: "zh",
        createdAt: new Date("2026-04-12T09:30:00.000Z"),
        metadata: { translationTargetLanguages: ["zh-TW", "ko", "zh"] },
        contents: [
          { contentType: "SOURCE", language: "zh", text: "这个问题很难" },
          { contentType: "TRANSLATION_FINAL", language: "zh", text: "這個問題很難" },
          { contentType: "TRANSLATION_FINAL", language: "ko", text: "이 문제는 어렵다" },
        ],
      },
    ]);

    const state = await getConversationHydrationStateForUser({
      conversationId: "conv-zh",
      userId: "user-1",
    });

    const [zhMessage, koMessage] = state?.utterances ?? [];
    expect(zhMessage?.originalLang).toBe("zh-TW");
    // The stored source text stays the identity; its display text is Traditional.
    expect(zhMessage?.originalText).toBe("这个问题很难");
    expect(zhMessage?.originalDisplayText).toBe("這個問題很難");
    expect(zhMessage?.translations).toEqual({ "zh-TW": "這個問題很難", ko: "이 문제는 어렵다" });
    expect(zhMessage?.targetLanguages).toEqual(["zh-TW", "ko"]);
    expect(zhMessage?.translationFinalized).toEqual({ "zh-TW": true, ko: true });

    expect(koMessage?.originalLang).toBe("ko");
    expect(koMessage?.originalDisplayText).toBeUndefined();
    expect(koMessage?.translations).toEqual({ "zh-TW": "這個問題很難" });
    expect(koMessage?.targetLanguages).toEqual(["zh-TW"]);

    // The zh-TW viewer's list preview finds the repaired translation.
    expect(state?.conversation.latestMessagePreview).toBe("這個問題很難");
  });

  it("returns the mixed-language flags stored with a message so its same-language row survives a reload", async () => {
    mockFindConversationFirst.mockResolvedValue({
      id: "conv-mixed",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "active",
      sessionKey: "session-mixed",
      selectedLanguages: ["ko", "ja", "en"],
      speechLanguages: ["ko"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      defaultDisplayLanguage: null,
      createdAt: new Date("2026-09-30T08:00:00.000Z"),
      updatedAt: new Date("2026-09-30T08:00:00.000Z"),
      pausedAt: null,
    });
    mockChannelMemberFindMany.mockResolvedValue([
      { channelId: "conv-mixed", userId: "user-1", displayLanguage: "ko", selectedLanguages: ["ko", "ja", "en"], user: { name: "Alice", handle: "alice" } },
    ]);
    mockAppEventLogFindFirst.mockResolvedValue(null);
    mockAppMessageCount.mockResolvedValue(3);
    const message = (id: string, minute: number, metadata: Prisma.JsonObject, sourceText: string, koText: string) => ({
      id: `msg-${id}`,
      clientMessageId: `u-${id}`,
      sourceLanguage: "ko",
      createdAt: new Date(`2026-09-30T09:${minute}:00.000Z`),
      metadata: { translationTargetLanguages: ["ko", "ja", "en"], ...metadata },
      contents: [
        { contentType: "SOURCE", language: "ko", text: sourceText },
        { contentType: "TRANSLATION_FINAL", language: "ko", text: koText },
        { contentType: "TRANSLATION_FINAL", language: "ja", text: "日本語" },
        { contentType: "TRANSLATION_FINAL", language: "en", text: "English" },
      ],
    });
    // Newest first, as the query returns them.
    mockAppMessageFindMany.mockResolvedValue([
      message("plain", 30, { sourceLanguagesMixed: "true" }, "안녕하세요", "안녕하세요"),
      message("hanja", 20, { sourceLanguagesMixed: false, sourceTextHasForeignScript: true }, "我爱你 라고 말했어", "사랑해 라고 말했어"),
      message("mixed", 10, { sourceLanguagesMixed: true }, "イザナと 일본어로 잘 인식되는 소니옥스야", "이자나랑 일본어로 잘 인식되는 소니옥스야"),
    ]);

    const state = await getConversationHydrationStateForUser({ conversationId: "conv-mixed", userId: "user-1" });

    const [mixed, hanja, plain] = state?.utterances ?? [];
    expect(mixed?.id).toBe("u-mixed");
    expect(mixed?.sourceLanguagesMixed).toBe(true);
    expect(mixed).not.toHaveProperty("sourceTextHasForeignScript");
    expect(mixed?.translations.ko).toBe("이자나랑 일본어로 잘 인식되는 소니옥스야");
    expect(hanja?.sourceTextHasForeignScript).toBe(true);
    expect(hanja).not.toHaveProperty("sourceLanguagesMixed");
    // Only a literal true counts; an ordinary message stays flagless.
    expect(plain?.id).toBe("u-plain");
    expect(plain).not.toHaveProperty("sourceLanguagesMixed");
    expect(plain).not.toHaveProperty("sourceTextHasForeignScript");
  });

  it("populates speakerImage from membership only once the room has 2+ real members", async () => {
    mockFindConversationFirst.mockResolvedValue({
      id: "conv-group",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "active",
      sessionKey: "session-group",
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
    });
    mockAppEventLogFindFirst.mockResolvedValue(null);
    mockAppMessageCount.mockResolvedValue(0);
    mockAppMessageFindMany.mockResolvedValue([
      {
        id: "msg-1",
        clientMessageId: "u-1",
        sourceLanguage: "en",
        createdAt: new Date("2026-04-12T09:00:00.000Z"),
        userId: "user-2",
        contents: [{ contentType: "SOURCE", language: "en", text: "hi" }],
      },
    ]);
    mockChannelMemberFindMany.mockResolvedValue([
      { channelId: "conv-group", userId: "user-1", selectedLanguages: [], user: { name: "Alice", handle: "alice", image: null } },
      { channelId: "conv-group", userId: "user-2", selectedLanguages: [], user: { name: "Bob", handle: "bob", image: "https://cdn/bob.jpg" } },
    ]);

    const state = await getConversationHydrationStateForUser({
      conversationId: "conv-group",
      userId: "user-1",
    });

    expect(state?.utterances[0]?.speakerImage).toBe("https://cdn/bob.jpg");
    expect(state?.utterances[0]?.speakerUserId).toBe("user-2");
    expect(state?.utterances[0]?.speakerName).toBe("Bob");
    expect(state?.conversation.isMultiMember).toBe(true);
  });

  it("flags a 2-person room as blocked and hides the counterpart's photo, but keeps speakerUserId for bubble alignment", async () => {
    mockFindConversationFirst.mockResolvedValue({
      id: "conv-blocked",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "active",
      sessionKey: "session-blocked",
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
    });
    mockAppEventLogFindFirst.mockResolvedValue(null);
    mockAppMessageCount.mockResolvedValue(0);
    mockAppMessageFindMany.mockResolvedValue([
      {
        id: "msg-1",
        clientMessageId: "u-1",
        sourceLanguage: "en",
        createdAt: new Date("2026-04-12T09:00:00.000Z"),
        userId: "user-2",
        contents: [{ contentType: "SOURCE", language: "en", text: "hi" }],
      },
    ]);
    mockChannelMemberFindMany.mockResolvedValue([
      { channelId: "conv-blocked", userId: "user-1", selectedLanguages: [], user: { name: "Alice", handle: "alice", image: null } },
      { channelId: "conv-blocked", userId: "user-2", selectedLanguages: [], user: { name: "Bob", handle: "bob", image: "https://cdn/bob.jpg" } },
    ]);
    // Blocked in either direction should hide the room the same way — here
    // the OTHER member blocked the viewer, not the other way around.
    mockUserBlockFindMany.mockResolvedValue([{ blockerId: "user-2", blockedId: "user-1" }]);

    const state = await getConversationHydrationStateForUser({
      conversationId: "conv-blocked",
      userId: "user-1",
    });

    expect(state?.conversation.isBlockedCounterpart).toBe(true);
    expect(state?.utterances[0]?.speakerUserId).toBe("user-2");
    expect(state?.utterances[0]?.speakerImage).toBeNull();
  });

  it("says whose a message is in a room of one too", async () => {
    mockFindConversationFirst.mockResolvedValue({
      id: "conv-solo",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "active",
      sessionKey: "session-solo",
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
    });
    mockAppEventLogFindFirst.mockResolvedValue(null);
    mockAppMessageCount.mockResolvedValue(0);
    mockAppMessageFindMany.mockResolvedValue([
      {
        id: "msg-1",
        clientMessageId: "u-1",
        sourceLanguage: "en",
        createdAt: new Date("2026-04-12T09:00:00.000Z"),
        userId: "user-1",
        contents: [{ contentType: "SOURCE", language: "en", text: "hi" }],
      },
    ]);
    mockChannelMemberFindMany.mockResolvedValue([
      { channelId: "conv-solo", userId: "user-1", user: { name: "Alice", handle: "alice", image: "https://cdn/alice.jpg" } },
    ]);

    const state = await getConversationHydrationStateForUser({
      conversationId: "conv-solo",
      userId: "user-1",
    });

    expect(state?.utterances[0]).toMatchObject({ speakerUserId: "user-1", speakerName: "Alice", speakerImage: "https://cdn/alice.jpg", sentByViewer: true });
    expect(state?.conversation.isMultiMember).toBe(false);
    // The chat list shows the viewer's own photo on it.
    expect(state?.conversation.otherMembers).toEqual([]);
    expect(state?.conversation.viewerMember).toMatchObject({ userId: "user-1", image: "https://cdn/alice.jpg" });
  });

  it("shows no photo of the viewer on a room the other person left", async () => {
    mockFindConversationFirst.mockResolvedValue({
      id: "conv-solo",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "active",
      sessionKey: "session-solo",
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
    });
    mockAppEventLogFindFirst.mockResolvedValue(null);
    mockAppMessageCount.mockResolvedValue(0);
    mockAppMessageFindMany.mockResolvedValue([
      {
        id: "msg-1",
        clientMessageId: "u-1",
        sourceLanguage: "en",
        createdAt: new Date("2026-04-12T09:00:00.000Z"),
        userId: "user-1",
        contents: [{ contentType: "SOURCE", language: "en", text: "hi" }],
      },
    ]);
    mockChannelMemberFindMany.mockResolvedValue([
      { channelId: "conv-solo", userId: "user-1", user: { name: "Alice", handle: "alice", image: "https://cdn/alice.jpg" } },
      { channelId: "conv-solo", userId: "user-2", leftAt: new Date("2026-04-12T10:00:00.000Z"), user: { name: "Bob", handle: "bob", image: "https://cdn/bob.jpg" } },
    ]);

    const state = await getConversationHydrationStateForUser({
      conversationId: "conv-solo",
      userId: "user-1",
    });

    expect(state?.conversation.otherMembers).toEqual([]);
    expect(state?.conversation.viewerMember).toBeUndefined();
  });

  it("marks the room multi-member the moment someone is invited", async () => {
    mockFindConversationFirst.mockResolvedValue({
      id: "conv-solo",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "active",
      sessionKey: "session-solo",
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: ["user-2"],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
    });
    mockAppEventLogFindFirst.mockResolvedValue(null);
    mockAppMessageCount.mockResolvedValue(0);
    mockAppMessageFindMany.mockResolvedValue([
      {
        id: "msg-1",
        clientMessageId: "u-1",
        sourceLanguage: "en",
        createdAt: new Date("2026-04-12T09:00:00.000Z"),
        userId: "user-1",
        contents: [{ contentType: "SOURCE", language: "en", text: "hi, invited you!" }],
      },
    ]);
    mockChannelMemberFindMany.mockResolvedValue([
      { channelId: "conv-solo", userId: "user-1", user: { name: "Alice", handle: "alice", image: "https://cdn/alice.jpg" } },
    ]);
    mockUserFindMany.mockResolvedValue([
      { id: "user-2", name: "Bob", handle: "bob", image: null, imageCropScale: null, imageCropX: null, imageCropY: null, defaultConversationLanguages: ["en"] },
    ]);

    const state = await getConversationHydrationStateForUser({
      conversationId: "conv-solo",
      userId: "user-1",
    });

    expect(state?.conversation.isMultiMember).toBe(true);
    expect(state?.utterances[0]?.speakerUserId).toBe("user-1");
  });

  it("attributes every message to its sender, whoever was in the room when it was sent", async () => {
    mockFindConversationFirst.mockResolvedValue({
      id: "conv-a",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "active",
      sessionKey: "session-a",
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
    });
    mockAppEventLogFindFirst.mockResolvedValue(null);
    mockAppMessageCount.mockResolvedValue(0);
    mockAppMessageFindMany.mockResolvedValue([
      // Sent solo, before user-2 ever joined.
      {
        id: "msg-a",
        clientMessageId: "u-a",
        sourceLanguage: "en",
        createdAt: new Date("2026-04-12T09:00:00.000Z"),
        userId: "user-1",
        contents: [{ contentType: "SOURCE", language: "en", text: "before invite" }],
      },
      // Sent while user-2 was an active member.
      {
        id: "msg-b",
        clientMessageId: "u-b",
        sourceLanguage: "en",
        createdAt: new Date("2026-04-12T11:00:00.000Z"),
        userId: "user-1",
        contents: [{ contentType: "SOURCE", language: "en", text: "during shared room" }],
      },
      // Sent after user-2 left again.
      {
        id: "msg-c",
        clientMessageId: "u-c",
        sourceLanguage: "en",
        createdAt: new Date("2026-04-12T13:00:00.000Z"),
        userId: "user-1",
        contents: [{ contentType: "SOURCE", language: "en", text: "after they left" }],
      },
    ]);
    mockChannelMemberFindMany.mockResolvedValue([
      {
        channelId: "conv-a",
        userId: "user-1",
        joinedAt: new Date("2026-04-12T08:00:00.000Z"),
        leftAt: null,
        user: { name: "Alice", handle: "alice", image: "https://cdn/alice.jpg" },
      },
      {
        channelId: "conv-a",
        userId: "user-2",
        joinedAt: new Date("2026-04-12T10:00:00.000Z"),
        leftAt: new Date("2026-04-12T12:00:00.000Z"),
        user: { name: "Bob", handle: "bob", image: "https://cdn/bob.jpg" },
      },
    ]);

    const state = await getConversationHydrationStateForUser({
      conversationId: "conv-a",
      userId: "user-1",
    });

    const [msgA, msgB, msgC] = state?.utterances ?? [];
    for (const sent of [msgA, msgB, msgC]) {
      expect(sent?.speakerUserId).toBe("user-1");
      expect(sent?.speakerImage).toBe("https://cdn/alice.jpg");
    }
  });

  it("applies the before cursor when hydrating older server messages", async () => {
    mockFindConversationFirst.mockResolvedValue({
      id: "conv-a",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "paused",
      sessionKey: "session-a",
      selectedLanguages: ["en", "ko"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T12:00:00.000Z"),
      pausedAt: new Date("2026-04-12T12:00:00.000Z"),
    });
    mockAppEventLogFindFirst.mockResolvedValue(null);
    mockAppMessageCount.mockResolvedValue(101);
    mockAppMessageFindMany.mockResolvedValue(
      Array.from({ length: CONVERSATION_HYDRATION_MESSAGE_LIMIT + 1 }, (_, index) => ({
        id: `msg-${String(index).padStart(3, "0")}`,
        clientMessageId: `u-${index}`,
        sourceLanguage: "en",
        createdAt: new Date(1_712_916_000_000 - index),
        contents: [
          { contentType: "SOURCE", language: "en", text: `source ${index}` },
        ],
      })),
    );

    const beforeCreatedAtMs = new Date("2026-04-12T09:00:00.000Z").getTime();
    const state = await getConversationHydrationStateForUser({
      conversationId: "conv-a",
      userId: "user-1",
      before: {
        createdAtMs: beforeCreatedAtMs,
        messageId: "msg-cursor",
      },
    });

    expect(mockAppMessageFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        AND: [
          expect.objectContaining({
            sessionKey: "session-a",
            AND: [
              {
                OR: [
                  { createdAt: { lt: new Date(beforeCreatedAtMs) } },
                  {
                    createdAt: new Date(beforeCreatedAtMs),
                    id: { lt: "msg-cursor" },
                  },
                ],
              },
            ],
          }),
          expect.anything(),
        ],
      },
      take: CONVERSATION_HYDRATION_MESSAGE_LIMIT + 1,
    }));
    expect(state?.messageCount).toBe(101);
    expect(state?.hasMoreUtterances).toBe(true);
    expect(state?.utterances).toHaveLength(CONVERSATION_HYDRATION_MESSAGE_LIMIT);
    expect(state?.oldestMessageCursor).toEqual({
      createdAtMs: new Date(1_712_916_000_000 - (CONVERSATION_HYDRATION_MESSAGE_LIMIT - 1)).getTime(),
      messageId: "msg-099",
    });
  });

  it("marks deleted conversations as paused and soft-deleted", async () => {
    mockFindConversationFirst.mockResolvedValue({ id: "conv-delete" });
    mockUpdateConversation.mockResolvedValue({
      id: "conv-delete",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "paused",
      sessionKey: "session-delete",
      selectedLanguages: ["en", "ko"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T12:00:00.000Z"),
      pausedAt: new Date("2026-04-12T12:00:00.000Z"),
    });

    await deleteConversationChannel({
      conversationId: "conv-delete",
      userId: "user-1",
    });

    expect(mockFindConversationFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        id: "conv-delete",
        ownerUserId: "user-1",
        members: { some: { userId: "user-1", leftAt: null } },
        OR: [
          { isDeleted: false },
          { isDeleted: null },
        ],
      },
    }));
    expect(mockUpdateConversation).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        isDeleted: true,
        status: "paused",
        sequenceNumber: -1,
      }),
    }));
  });

  it("vacates the sequence number below the lowest existing one so it never collides with a future room", async () => {
    mockFindConversationFirst
      .mockResolvedValueOnce({ id: "conv-delete" })
      .mockResolvedValueOnce({ sequenceNumber: -4 });
    mockUpdateConversation.mockResolvedValue({
      id: "conv-delete",
      sequenceNumber: -5,
      title: "Conversation (1)",
      status: "paused",
      sessionKey: "session-delete",
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T12:00:00.000Z"),
      pausedAt: new Date("2026-04-12T12:00:00.000Z"),
    });

    await deleteConversationChannel({
      conversationId: "conv-delete",
      userId: "user-1",
    });

    expect(mockUpdateConversation).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ sequenceNumber: -5 }),
    }));
  });

  it("returns null from deleteConversationChannel once the owner has left their own shared room", async () => {
    // Once the owner leaves (see leaveConversationChannel below), their own
    // membership row's leftAt is no longer null, so the leftAt: null clause
    // added to deleteConversationChannel's existence check no longer
    // matches — nobody inherits delete-for-everyone.
    mockFindConversationFirst.mockResolvedValue(null);

    const result = await deleteConversationChannel({
      conversationId: "conv-group",
      userId: "user-1",
    });

    expect(result).toBeNull();
  });

  describe("inviteMembersToConversationChannel", () => {
    const soloRecord = {
      id: "conv-solo",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "paused",
      sessionKey: "session-solo",
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: ["user-2"],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: new Date("2026-04-12T08:00:00.000Z"),
      userEditedTitleAt: null,
    };

    it("adds a brand-new invitee to a solo room's pendingInviteeUserIds, going multi-member", async () => {
      mockFindConversationFirst.mockResolvedValue({ id: "conv-solo", pendingInviteeUserIds: [] });
      mockChannelMemberFindMany.mockResolvedValue([
        { channelId: "conv-solo", userId: "user-1", selectedLanguages: ["en"], user: { name: "Alice", handle: "alice" } },
      ]);
      mockUserFindMany.mockResolvedValue([
        { id: "user-2", name: "Bob", handle: "bob", image: null, imageCropScale: null, imageCropX: null, imageCropY: null, defaultConversationLanguages: ["en"] },
      ]);
      mockUpdateConversation.mockResolvedValue(soloRecord);

      const result = await inviteMembersToConversationChannel({
        conversationId: "conv-solo",
        userId: "user-1",
        inviteeUserIds: ["user-2"],
      });

      expect(mockUpdateConversation).toHaveBeenCalledWith({
        where: { id: "conv-solo" },
        data: { pendingInviteeUserIds: ["user-2"] },
        select: expect.anything(),
      });
      expect(result?.isMultiMember).toBe(true);
      // Written immediately (not deferred to materialization) so the "X
      // invited Y" timeline notice shows up right away.
      expect(mockChannelInviteCreateMany).toHaveBeenCalledWith({
        data: [{ channelId: "conv-solo", inviteeUserId: "user-2", invitedByUserId: "user-1" }],
        skipDuplicates: true,
      });
    });

    // Owner, 2026-12-30: "친구 초대하면 바로 초대돼?" A voice room sends an
    // invitation; the person is in it (and counted) once they come in.
    it("puts nobody into a voice room: only the invitation is written, for those not in its talk", async () => {
      mockFindConversationFirst.mockResolvedValue({ id: "voice", pendingInviteeUserIds: [], isPublic: true, isVoiceRoom: true });
      mockChannelMemberFindMany.mockResolvedValue([
        { channelId: "voice", userId: "user-1", selectedLanguages: ["en"], user: { name: "Alice", handle: "alice" } },
      ]);
      mockUserFindMany.mockResolvedValue([]);
      mockFindConversationUnique.mockResolvedValue({ ...soloRecord, id: "voice", pendingInviteeUserIds: [], isPublic: true, isVoiceRoom: true });

      const result = await inviteMembersToConversationChannel({ conversationId: "voice", userId: "user-1", inviteeUserIds: ["user-2", "in-talk"] });
      expect(result?.isVoiceRoom).toBe(true);
      expect(result?.isMultiMember).toBe(false);
      expect(mockUpdateConversation).not.toHaveBeenCalled();
      expect(mockChannelInviteCreateMany).toHaveBeenCalledWith({
        data: [{ channelId: "voice", inviteeUserId: "user-2", invitedByUserId: "user-1" }],
        skipDuplicates: true,
      });
      await expect(inviteMembersToConversationChannel({ conversationId: "voice", userId: "user-1", inviteeUserIds: ["in-talk"] })).rejects.toThrow("already_members");
    });

    it("dedupes against existing pending invitees and only appends the new ones", async () => {
      mockFindConversationFirst.mockResolvedValue({ id: "conv-solo", pendingInviteeUserIds: ["user-2"] });
      mockChannelMemberFindMany.mockResolvedValue([
        { channelId: "conv-solo", userId: "user-1", selectedLanguages: ["en"], user: { name: "Alice", handle: "alice" } },
      ]);
      mockUserFindMany.mockResolvedValue([
        { id: "user-3", name: "Carol", handle: "carol", image: null, imageCropScale: null, imageCropX: null, imageCropY: null, defaultConversationLanguages: ["en"] },
      ]);
      mockUpdateConversation.mockResolvedValue({ ...soloRecord, pendingInviteeUserIds: ["user-2", "user-3"] });

      await inviteMembersToConversationChannel({
        conversationId: "conv-solo",
        userId: "user-1",
        inviteeUserIds: ["user-2", "user-3"],
      });

      expect(mockUpdateConversation).toHaveBeenCalledWith(expect.objectContaining({
        data: { pendingInviteeUserIds: ["user-2", "user-3"] },
      }));
    });

    it("returns null for a caller who isn't an active member of the room", async () => {
      mockFindConversationFirst.mockResolvedValue(null);

      const result = await inviteMembersToConversationChannel({
        conversationId: "conv-solo",
        userId: "stranger",
        inviteeUserIds: ["user-2"],
      });

      expect(result).toBeNull();
      expect(mockUpdateConversation).not.toHaveBeenCalled();
    });

    it("throws already_members when every requested id is already a real or pending member", async () => {
      mockFindConversationFirst.mockResolvedValue({ id: "conv-solo", pendingInviteeUserIds: ["user-2"] });
      mockChannelMemberFindMany.mockResolvedValue([
        { channelId: "conv-solo", userId: "user-1", selectedLanguages: ["en"], user: { name: "Alice", handle: "alice" } },
      ]);

      await expect(inviteMembersToConversationChannel({
        conversationId: "conv-solo",
        userId: "user-1",
        inviteeUserIds: ["user-2"],
      })).rejects.toThrow("already_members");
      expect(mockUpdateConversation).not.toHaveBeenCalled();
    });

    it("throws too_many_invitees once the room would exceed MAX_CONVERSATION_MEMBERS", async () => {
      mockFindConversationFirst.mockResolvedValue({ id: "conv-solo", pendingInviteeUserIds: [] });
      mockChannelMemberFindMany.mockResolvedValue(
        Array.from({ length: 10 }, (_, index) => ({
          channelId: "conv-solo",
          userId: `user-${index + 1}`,
          selectedLanguages: ["en"],
          user: { name: `Member ${index + 1}`, handle: `member${index + 1}` },
        })),
      );

      await expect(inviteMembersToConversationChannel({
        conversationId: "conv-solo",
        userId: "user-1",
        inviteeUserIds: ["user-11"],
      })).rejects.toThrow("too_many_invitees");
      expect(mockUpdateConversation).not.toHaveBeenCalled();
    });

    it("throws target_user_blocked when a block exists between the caller and an invitee", async () => {
      mockFindConversationFirst.mockResolvedValue({ id: "conv-solo", pendingInviteeUserIds: [] });
      mockChannelMemberFindMany.mockResolvedValue([
        { channelId: "conv-solo", userId: "user-1", selectedLanguages: ["en"], user: { name: "Alice", handle: "alice" } },
      ]);
      mockUserBlockFindFirst.mockResolvedValue({ blockerId: "user-2" });

      await expect(inviteMembersToConversationChannel({
        conversationId: "conv-solo",
        userId: "user-1",
        inviteeUserIds: ["user-2"],
      })).rejects.toThrow("target_user_blocked");
      expect(mockUpdateConversation).not.toHaveBeenCalled();
    });
  });

  describe("joinConversationChannelViaShareToken", () => {
    const sharedRecord = {
      id: "conv-shared",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "active",
      sessionKey: "session-shared",
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
      userEditedTitleAt: null,
      shareToken: "token-abc",
      shareEnabled: true,
      sharedAt: new Date("2026-04-12T08:00:00.000Z"),
      ownerUserId: "user-1",
    };

    it("returns null when no enabled share matches the token", async () => {
      mockFindConversationFirst.mockResolvedValue(null);

      const result = await joinConversationChannelViaShareToken({
        shareToken: "token-missing",
        userId: "user-2",
      });

      expect(result).toBeNull();
      expect(mockChannelMemberCreateMany).not.toHaveBeenCalled();
    });

    it("no-ops and hands back the channel when the caller is the owner", async () => {
      mockFindConversationFirst.mockResolvedValue(sharedRecord);
      mockChannelMemberFindMany.mockResolvedValue([
        { channelId: "conv-shared", userId: "user-1", leftAt: null, role: "owner", selectedLanguages: ["en"], user: { name: "Alice", handle: "alice" } },
      ]);

      const result = await joinConversationChannelViaShareToken({
        shareToken: "token-abc",
        userId: "user-1",
      });

      // serializeConversationChannelWithPreview always does its own member
      // lookup for viewer-facing rendering — only the write path is skipped.
      expect(result).not.toBeNull();
      expect(mockChannelMemberCreateMany).not.toHaveBeenCalled();
      expect(mockChannelMemberUpdate).not.toHaveBeenCalled();
    });

    it("no-ops and hands back the channel when the caller is already an active member", async () => {
      mockFindConversationFirst.mockResolvedValue(sharedRecord);
      mockChannelMemberFindMany.mockResolvedValue([
        { channelId: "conv-shared", userId: "user-1", leftAt: null, role: "owner", selectedLanguages: ["en"], user: { name: "Alice", handle: "alice" } },
        { channelId: "conv-shared", userId: "user-2", leftAt: null, role: "member", selectedLanguages: ["en"], user: { name: "Bob", handle: "bob" } },
      ]);

      const result = await joinConversationChannelViaShareToken({
        shareToken: "token-abc",
        userId: "user-2",
      });

      expect(result).not.toBeNull();
      expect(mockChannelMemberCreateMany).not.toHaveBeenCalled();
      expect(mockChannelMemberUpdate).not.toHaveBeenCalled();
    });

    it("creates a new member row for a first-time joiner and returns the updated channel", async () => {
      mockFindConversationFirst.mockResolvedValue(sharedRecord);
      mockChannelMemberFindMany.mockResolvedValue([
        { channelId: "conv-shared", userId: "user-1", leftAt: null, role: "owner", selectedLanguages: ["en"], user: { name: "Alice", handle: "alice" } },
      ]);
      mockUserFindUnique.mockResolvedValue({
        defaultConversationLanguages: ["ko"],
        defaultDisplayLanguage: "ko",
      });
      mockFindConversationUniqueOrThrow.mockResolvedValue({ ...sharedRecord, pendingInviteeUserIds: [] });

      const result = await joinConversationChannelViaShareToken({
        shareToken: "token-abc",
        userId: "user-2",
      });

      expect(mockChannelMemberCreateMany).toHaveBeenCalledWith({
        data: [expect.objectContaining({
          channelId: "conv-shared",
          userId: "user-2",
          role: "member",
          selectedLanguages: ["ko"],
          displayLanguage: "ko",
        })],
        skipDuplicates: true,
      });
      expect(result).not.toBeNull();
    });

    it("restores a departed owner by clearing leftAt and preserving owner role", async () => {
      mockFindConversationFirst.mockResolvedValue(sharedRecord);
      const departedOwner = {
        channelId: "conv-shared",
        userId: "user-1",
        role: "owner",
        joinedAt: new Date("2026-04-12T08:00:00.000Z"),
        leftAt: new Date("2026-04-12T09:00:00.000Z"),
        selectedLanguages: ["en"],
        user: { name: "Alice", handle: "alice" },
      };
      mockChannelMemberFindMany.mockResolvedValue([departedOwner]);
      mockUserFindUnique.mockResolvedValue({
        defaultConversationLanguages: ["en"],
        defaultDisplayLanguage: "en",
      });
      mockFindConversationUniqueOrThrow.mockResolvedValue(sharedRecord);

      const result = await joinConversationChannelViaShareToken({
        shareToken: "token-abc",
        userId: "user-1",
      });

      expect(mockChannelMemberUpdate).toHaveBeenCalledWith({
        where: {
          channelId_userId: {
            channelId: "conv-shared",
            userId: "user-1",
          },
        },
        data: {
          leftAt: null,
          role: "owner",
        },
      });
      expect(mockChannelMemberCreateMany).not.toHaveBeenCalled();
      expect(result).not.toBeNull();
    });

    it("restores a departed member by clearing leftAt and preserving member role", async () => {
      mockFindConversationFirst.mockResolvedValue(sharedRecord);
      const activeOwner = {
        channelId: "conv-shared",
        userId: "user-1",
        role: "owner",
        joinedAt: new Date("2026-04-12T08:00:00.000Z"),
        leftAt: null,
        selectedLanguages: ["en"],
        user: { name: "Alice", handle: "alice" },
      };
      const departedMember = {
        channelId: "conv-shared",
        userId: "user-2",
        role: "member",
        joinedAt: new Date("2026-04-12T08:10:00.000Z"),
        leftAt: new Date("2026-04-12T09:00:00.000Z"),
        selectedLanguages: ["en"],
        user: { name: "Bob", handle: "bob" },
      };
      mockChannelMemberFindMany.mockResolvedValue([activeOwner, departedMember]);
      mockUserFindUnique.mockResolvedValue({
        defaultConversationLanguages: ["en"],
        defaultDisplayLanguage: "en",
      });
      mockFindConversationUniqueOrThrow.mockResolvedValue(sharedRecord);

      const result = await joinConversationChannelViaShareToken({
        shareToken: "token-abc",
        userId: "user-2",
      });

      expect(mockChannelMemberUpdate).toHaveBeenCalledWith({
        where: {
          channelId_userId: {
            channelId: "conv-shared",
            userId: "user-2",
          },
        },
        data: {
          leftAt: null,
          role: "member",
        },
      });
      expect(mockChannelMemberCreateMany).not.toHaveBeenCalled();
      expect(result).not.toBeNull();
    });

    it("throws room_full once the room is already at MAX_CONVERSATION_MEMBERS", async () => {
      mockFindConversationFirst.mockResolvedValue(sharedRecord);
      mockChannelMemberFindMany.mockResolvedValue(
        Array.from({ length: 10 }, (_, index) => ({
          channelId: "conv-shared",
          userId: `user-${index + 1}`,
          leftAt: null,
          selectedLanguages: ["en"],
          user: { name: `Member ${index + 1}`, handle: `member${index + 1}` },
        })),
      );

      await expect(joinConversationChannelViaShareToken({
        shareToken: "token-abc",
        userId: "user-99",
      })).rejects.toThrow("room_full");
      expect(mockChannelMemberCreateMany).not.toHaveBeenCalled();
    });

    it("rejects an outsider with room_full when active plus pending invitees reach MAX_CONVERSATION_MEMBERS", async () => {
      const pendingRecord = {
        ...sharedRecord,
        pendingInviteeUserIds: ["user-10"],
      };
      mockFindConversationFirst.mockResolvedValue(pendingRecord);
      // 9 active members + 1 pending invitee = 10 (full room)
      mockChannelMemberFindMany.mockResolvedValue(
        Array.from({ length: 9 }, (_, index) => ({
          channelId: "conv-shared",
          userId: `user-${index + 1}`,
          leftAt: null,
          selectedLanguages: ["en"],
          user: { name: `Member ${index + 1}`, handle: `member${index + 1}` },
        })),
      );

      await expect(joinConversationChannelViaShareToken({
        shareToken: "token-abc",
        userId: "user-99",
      })).rejects.toThrow("room_full");
      expect(mockChannelMemberCreateMany).not.toHaveBeenCalled();
      expect(mockChannelMemberUpdate).not.toHaveBeenCalled();
    });

    it("allows a pending invitee to join at capacity and removes them from pendingInviteeUserIds", async () => {
      const pendingRecord = {
        ...sharedRecord,
        pendingInviteeUserIds: ["user-10"],
      };
      mockFindConversationFirst.mockResolvedValue(pendingRecord);
      // 9 active members + 1 pending invitee (user-10) = 10 total
      mockChannelMemberFindMany.mockResolvedValue(
        Array.from({ length: 9 }, (_, index) => ({
          channelId: "conv-shared",
          userId: `user-${index + 1}`,
          leftAt: null,
          selectedLanguages: ["en"],
          user: { name: `Member ${index + 1}`, handle: `member${index + 1}` },
        })),
      );
      mockUserFindUnique.mockResolvedValue({
        defaultConversationLanguages: ["ja"],
        defaultDisplayLanguage: "ja",
      });
      mockFindConversationUniqueOrThrow.mockResolvedValue({
        ...pendingRecord,
        pendingInviteeUserIds: [],
      });

      const result = await joinConversationChannelViaShareToken({
        shareToken: "token-abc",
        userId: "user-10",
      });

      expect(mockUpdateConversation).toHaveBeenCalledWith({
        where: { id: "conv-shared" },
        data: {
          pendingInviteeUserIds: [],
        },
      });
      expect(mockChannelMemberCreateMany).toHaveBeenCalledWith({
        data: [expect.objectContaining({
          channelId: "conv-shared",
          userId: "user-10",
          role: "member",
          selectedLanguages: ["ja"],
          displayLanguage: "ja",
        })],
        skipDuplicates: true,
      });
      expect(result).not.toBeNull();
    });

    it("rejects with room_full when concurrent join reaches capacity before lock acquisition", async () => {
      mockFindConversationFirst.mockResolvedValue(sharedRecord);
      // Outer read sees only 9 active members (capacity looks available)
      mockChannelMemberFindMany.mockResolvedValueOnce(
        Array.from({ length: 9 }, (_, index) => ({
          channelId: "conv-shared",
          userId: `user-${index + 1}`,
          leftAt: null,
          selectedLanguages: ["en"],
          user: { name: `Member ${index + 1}`, handle: `member${index + 1}` },
        })),
      );
      mockUserFindUnique.mockResolvedValue({
        defaultConversationLanguages: ["ko"],
        defaultDisplayLanguage: "ko",
      });
      // Inside transaction under lock, concurrent join pushed active count to 10
      mockChannelMemberFindMany.mockResolvedValueOnce(
        Array.from({ length: 10 }, (_, index) => ({
          channelId: "conv-shared",
          userId: `user-${index + 1}`,
          leftAt: null,
          selectedLanguages: ["en"],
          user: { name: `Member ${index + 1}`, handle: `member${index + 1}` },
        })),
      );

      await expect(joinConversationChannelViaShareToken({
        shareToken: "token-abc",
        userId: "user-99",
      })).rejects.toThrow("room_full");
      expect(mockQueryRaw).toHaveBeenCalled();
      expect(mockChannelMemberCreateMany).not.toHaveBeenCalled();
    });

    it("throws target_user_blocked when a block exists between the joiner and the owner", async () => {
      mockFindConversationFirst.mockResolvedValue(sharedRecord);
      mockChannelMemberFindMany.mockResolvedValue([]);
      mockUserBlockFindFirst.mockResolvedValue({ blockerId: "user-1" });

      await expect(joinConversationChannelViaShareToken({
        shareToken: "token-abc",
        userId: "user-2",
      })).rejects.toThrow("target_user_blocked");
      expect(mockChannelMemberCreateMany).not.toHaveBeenCalled();
    });

    it("throws target_user_blocked when a block exists with a member admitted during the transaction", async () => {
      mockFindConversationFirst.mockResolvedValue(sharedRecord);
      // Outer read sees only user-1
      mockChannelMemberFindMany.mockResolvedValueOnce([
        { channelId: "conv-shared", userId: "user-1", leftAt: null, role: "owner", selectedLanguages: ["en"], user: { name: "Alice", handle: "alice" } },
      ]);
      mockUserFindUnique.mockResolvedValue({
        defaultConversationLanguages: ["ko"],
        defaultDisplayLanguage: "ko",
      });
      // Inside transaction, a concurrent join added user-3
      mockChannelMemberFindMany.mockResolvedValueOnce([
        { channelId: "conv-shared", userId: "user-1", leftAt: null, role: "owner", selectedLanguages: ["en"], user: { name: "Alice", handle: "alice" } },
        { channelId: "conv-shared", userId: "user-3", leftAt: null, role: "member", selectedLanguages: ["en"], user: { name: "Charlie", handle: "charlie" } },
      ]);
      mockUserBlockFindFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ blockerId: "user-3" });

      await expect(joinConversationChannelViaShareToken({
        shareToken: "token-abc",
        userId: "user-2",
      })).rejects.toThrow("target_user_blocked");
      expect(mockQueryRaw).toHaveBeenCalled();
      expect(mockUserBlockFindFirst).toHaveBeenCalledTimes(2);
      expect(mockUserBlockFindFirst).toHaveBeenLastCalledWith(expect.objectContaining({
        where: expect.objectContaining({
          OR: expect.arrayContaining([
            { blockerId: "user-2", blockedId: "user-3" },
            { blockerId: "user-3", blockedId: "user-2" },
          ]),
        }),
      }));
      expect(mockChannelMemberCreateMany).not.toHaveBeenCalled();
    });

    it("returns null when the channel is disabled or deleted before the transaction lock", async () => {
      // First read finds the channel
      mockFindConversationFirst.mockResolvedValueOnce(sharedRecord);
      mockChannelMemberFindMany.mockResolvedValue([
        { channelId: "conv-shared", userId: "user-1", leftAt: null, role: "owner", selectedLanguages: ["en"], user: { name: "Alice", handle: "alice" } },
      ]);
      mockUserFindUnique.mockResolvedValue({
        defaultConversationLanguages: ["ko"],
        defaultDisplayLanguage: "ko",
      });
      // Inside tx, freshChannel lookup returns null because channel was deleted/disabled
      mockFindConversationFirst.mockResolvedValueOnce(null);

      const result = await joinConversationChannelViaShareToken({
        shareToken: "token-abc",
        userId: "user-2",
      });

      expect(result).toBeNull();
      expect(mockChannelMemberCreateMany).not.toHaveBeenCalled();
    });
  });

  describe("leaveConversationChannel", () => {
    it("marks the caller's own membership row as left, without touching the channel, when other active members remain", async () => {
      mockFindConversationFirst.mockResolvedValueOnce({ id: "conv-group", ownerUserId: "user-1" });
      mockChannelMemberCount.mockResolvedValue(3);
      mockFindConversationUniqueOrThrow.mockResolvedValue({
        id: "conv-group",
        sequenceNumber: 2,
        title: "Conversation (2)",
        status: "active",
        sessionKey: "session-group",
        selectedLanguages: ["en"],
        speechLanguages: ["en"],
        translationLanguagesLinked: true,
        pendingInviteeUserIds: [],
        createdAt: new Date("2026-04-12T08:00:00.000Z"),
        updatedAt: new Date("2026-04-12T08:00:00.000Z"),
        pausedAt: null,
      });

      const result = await leaveConversationChannel({
        conversationId: "conv-group",
        userId: "user-2",
      });

      expect(result?.id).toBe("conv-group");
      expect(mockChannelMemberUpdate).toHaveBeenCalledWith({
        where: { channelId_userId: { channelId: "conv-group", userId: "user-2" } },
        data: { leftAt: expect.any(Date) },
      });
      expect(mockUpdateConversation).not.toHaveBeenCalled();
    });

    it("degenerates to a full delete when the last active member leaves", async () => {
      mockFindConversationFirst
        .mockResolvedValueOnce({ id: "conv-group", ownerUserId: "user-1" })
        .mockResolvedValueOnce({ sequenceNumber: 0 });
      mockChannelMemberCount.mockResolvedValue(1);
      mockUpdateConversation.mockResolvedValue({
        id: "conv-group",
        sequenceNumber: -1,
        title: "Conversation (2)",
        status: "paused",
        sessionKey: "session-group",
        selectedLanguages: ["en"],
        speechLanguages: ["en"],
        translationLanguagesLinked: true,
        pendingInviteeUserIds: [],
        createdAt: new Date("2026-04-12T08:00:00.000Z"),
        updatedAt: new Date("2026-04-12T08:00:00.000Z"),
        pausedAt: new Date("2026-04-12T12:00:00.000Z"),
      });

      const result = await leaveConversationChannel({
        conversationId: "conv-group",
        userId: "user-3",
      });

      expect(result?.status).toBe("paused");
      expect(mockUpdateConversation).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          isDeleted: true,
          status: "paused",
          sequenceNumber: -1,
        }),
      }));
    });

    it("frees the owner's own room-count slot when they leave a room others remain in", async () => {
      mockFindConversationFirst
        .mockResolvedValueOnce({ id: "conv-group", ownerUserId: "user-1" })
        .mockResolvedValueOnce({ sequenceNumber: 0 });
      mockChannelMemberCount.mockResolvedValue(3);
      mockFindConversationUniqueOrThrow.mockResolvedValue({
        id: "conv-group",
        sequenceNumber: -1,
        title: "Conversation (2)",
        status: "active",
        sessionKey: "session-group",
        selectedLanguages: ["en"],
        speechLanguages: ["en"],
        translationLanguagesLinked: true,
        pendingInviteeUserIds: [],
        createdAt: new Date("2026-04-12T08:00:00.000Z"),
        updatedAt: new Date("2026-04-12T08:00:00.000Z"),
        pausedAt: null,
      });

      const result = await leaveConversationChannel({
        conversationId: "conv-group",
        userId: "user-1",
      });

      expect(result?.sequenceNumber).toBe(-1);
      expect(mockUpdateConversation).toHaveBeenCalledWith(expect.objectContaining({
        data: { sequenceNumber: -1 },
      }));
      // The channel itself is never marked deleted for this case.
      expect(mockUpdateConversation).not.toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ isDeleted: true }),
      }));
    });

    it("returns null for a caller who isn't an active member of the room", async () => {
      mockFindConversationFirst.mockResolvedValue(null);

      const result = await leaveConversationChannel({
        conversationId: "conv-group",
        userId: "user-4",
      });

      expect(result).toBeNull();
      expect(mockChannelMemberUpdate).not.toHaveBeenCalled();
    });
  });

  it("ignores soft-deleted conversations when assigning the next sequence number", async () => {
    mockFindConversationFirst.mockResolvedValue(null);
    mockCreateConversation.mockResolvedValue({
      id: "conv-new",
      sequenceNumber: 1,
      title: "ko:1",
      status: "paused",
      sessionKey: "session-new",
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: new Date("2026-04-12T08:00:00.000Z"),
    });
    mockAppMessageFindMany.mockResolvedValue([]);

    await createConversationChannelForUser("user-1", { locale: "ko" });

    expect(mockFindConversationFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        ownerUserId: "user-1",
        OR: [
          { isDeleted: false },
          { isDeleted: null },
        ],
      },
    }));
    expect(mockCreateConversation).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ sequenceNumber: 1 }),
    }));
    expect(mockChannelMemberCreateMany).toHaveBeenCalledWith({
      data: [{
        channelId: "conv-new",
        userId: "user-1",
        role: "owner",
        status: "paused",
        pausedAt: new Date("2026-04-12T08:00:00.000Z"),
        selectedLanguages: ["ko"],
      }],
      skipDuplicates: true,
    });
  });

  it("records invitees as pending rather than real members when starting a room with other people", async () => {
    // No membership row, no visibility, nothing persisted about the invitee
    // until the owner's first message — see pendingInviteeUserIds' doc
    // comment and materializePendingConversationInvitees.
    mockFindConversationFirst.mockResolvedValue(null);
    mockCreateConversation.mockResolvedValue({
      id: "conv-new",
      sequenceNumber: 1,
      title: "ko:1",
      status: "paused",
      sessionKey: "session-new",
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: new Date("2026-04-12T08:00:00.000Z"),
    });
    mockAppMessageFindMany.mockResolvedValue([]);

    await createConversationChannelForUser("user-1", {
      locale: "ko",
      inviteeUserIds: ["user-2", "user-3", "user-1"],
    });

    expect(mockCreateConversation).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ pendingInviteeUserIds: ["user-2", "user-3"] }),
    }));
    expect(mockChannelMemberCreateMany).toHaveBeenCalledWith({
      data: [
        {
          channelId: "conv-new",
          userId: "user-1",
          role: "owner",
          status: "paused",
          pausedAt: new Date("2026-04-12T08:00:00.000Z"),
          selectedLanguages: ["ko"],
        },
      ],
      skipDuplicates: true,
    });
  });

  it("initializes a shared room from each participant's persisted conversation defaults", async () => {
    mockFindConversationFirst.mockResolvedValue(null);
    mockUserFindMany.mockResolvedValue([
      { id: "user-1", defaultConversationLanguages: ["ja", "en"] },
      { id: "user-2", name: "Bob", handle: "bob", defaultConversationLanguages: ["ko"] },
    ]);
    mockCreateConversation.mockResolvedValue({
      id: "conv-defaults",
      sequenceNumber: 1,
      title: "en:1",
      status: "paused",
      sessionKey: "session-defaults",
      selectedLanguages: ["ja", "en"],
      speechLanguages: ["ja", "en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: ["user-2"],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: new Date("2026-04-12T08:00:00.000Z"),
    });
    mockChannelMemberFindMany.mockResolvedValue([
      {
        channelId: "conv-defaults",
        userId: "user-1",
        selectedLanguages: ["ja", "en"],
        user: { name: "Alice", handle: "alice" },
      },
    ]);

    const result = await createConversationChannelForUser("user-1", {
      inviteeUserIds: ["user-2"],
    });

    expect(mockCreateConversation).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        selectedLanguages: ["ja", "en"],
        speechLanguages: ["ja", "en"],
        pendingInviteeUserIds: ["user-2"],
      }),
    }));
    expect(mockChannelMemberCreateMany).toHaveBeenCalledWith({
      data: [{
        channelId: "conv-defaults",
        userId: "user-1",
        role: "owner",
        status: "paused",
        pausedAt: new Date("2026-04-12T08:00:00.000Z"),
        selectedLanguages: ["ja", "en"],
      }],
      skipDuplicates: true,
    });
    expect(result.selectedLanguages).toEqual(["ja", "en", "ko"]);
    expect(result.selectedLanguagesAttribution).toEqual({
      ja: ["user-1"],
      en: ["user-1"],
      ko: ["user-2"],
    });
    expect(result.viewerSelectedLanguages).toEqual(["ja", "en"]);
  });

  it("initializes a new room from the owner's persisted default display language", async () => {
    mockFindConversationFirst.mockResolvedValue(null);
    mockUserFindMany.mockResolvedValue([
      {
        id: "user-1",
        defaultConversationLanguages: ["ko", "en"],
        defaultDisplayLanguage: "en",
      },
    ]);
    mockCreateConversation.mockResolvedValue({
      id: "conv-display-default",
      sequenceNumber: 1,
      title: "ko:1",
      status: "paused",
      sessionKey: "session-display-default",
      selectedLanguages: ["ko", "en"],
      speechLanguages: ["ko", "en"],
      translationLanguagesLinked: true,
      defaultDisplayLanguage: "en",
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: new Date("2026-04-12T08:00:00.000Z"),
    });
    mockChannelMemberFindMany.mockResolvedValue([
      {
        channelId: "conv-display-default",
        userId: "user-1",
        displayLanguage: "en",
        selectedLanguages: ["ko", "en"],
        user: { name: "Alice", handle: "alice", defaultDisplayLanguage: "en" },
      },
    ]);

    const result = await createConversationChannelForUser("user-1", {
      locale: "ko",
      selectedLanguages: ["ko", "en"],
      speechLanguages: ["ko", "en"],
    });

    expect(mockCreateConversation).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ defaultDisplayLanguage: "en" }),
    }));
    expect(mockChannelMemberCreateMany).toHaveBeenCalledWith({
      data: [{
        channelId: "conv-display-default",
        userId: "user-1",
        role: "owner",
        status: "paused",
        pausedAt: new Date("2026-04-12T08:00:00.000Z"),
        selectedLanguages: ["ko", "en"],
        displayLanguage: "en",
      }],
      skipDuplicates: true,
    });
    expect(result.defaultDisplayLanguage).toBe("en");
  });

  it("rejects starting a room with more than 10 total members", async () => {
    const inviteeUserIds = Array.from({ length: 10 }, (_, index) => `user-${index + 2}`);

    await expect(
      createConversationChannelForUser("user-1", { locale: "ko", inviteeUserIds }),
    ).rejects.toThrow("too_many_invitees");
    expect(mockCreateConversation).not.toHaveBeenCalled();
  });

  it("rejects inviting a user blocked in either direction", async () => {
    mockUserBlockFindFirst.mockResolvedValue({ blockerId: "user-2" });

    await expect(
      createConversationChannelForUser("user-1", { locale: "ko", inviteeUserIds: ["user-2"] }),
    ).rejects.toThrow("target_user_blocked");
    expect(mockCreateConversation).not.toHaveBeenCalled();
  });

  it("vacates a stale soft-deleted row that still occupies the next sequence number", async () => {
    mockFindConversationFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ sequenceNumber: 1 });
    mockCreateConversation.mockResolvedValue({
      id: "conv-new",
      sequenceNumber: 1,
      title: "ko:1",
      status: "paused",
      sessionKey: "session-new",
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: new Date("2026-04-12T08:00:00.000Z"),
    });
    mockAppMessageFindMany.mockResolvedValue([]);

    await createConversationChannelForUser("user-1", { locale: "ko" });

    expect(mockUpdateManyConversation).toHaveBeenCalledWith({
      where: { ownerUserId: "user-1", sequenceNumber: 1, isDeleted: true },
      data: { sequenceNumber: 0 },
    });
    expect(mockCreateConversation).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ sequenceNumber: 1 }),
    }));
  });

  describe("getConversationSessionKeyForMember", () => {
    it("returns the sessionKey for a real member", async () => {
      mockFindConversationFirst.mockResolvedValue({ sessionKey: "session-a" });

      const sessionKey = await getConversationSessionKeyForMember({
        conversationId: "conv-a",
        userId: "user-1",
      });

      expect(sessionKey).toBe("session-a");
      expect(mockFindConversationFirst).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({
          id: "conv-a",
          members: { some: { userId: "user-1", leftAt: null } },
        }),
        select: { sessionKey: true },
    }));
  });

    it("returns null for a non-member", async () => {
      mockFindConversationFirst.mockResolvedValue(null);

      const sessionKey = await getConversationSessionKeyForMember({
        conversationId: "conv-a",
        userId: "stranger",
      });

      expect(sessionKey).toBeNull();
    });
  });

  describe("listConversationMembersForUser", () => {
    it("returns every member's profile for a real member", async () => {
      mockFindConversationFirst.mockResolvedValue({ id: "conv-a" });
      mockChannelMemberFindMany.mockResolvedValue([
        {
          channelId: "conv-a",
          userId: "user-1",
          displayLanguage: null,
          selectedLanguages: ["ko", "en"],
          status: "active",
          pausedAt: null,
          user: { name: "Alice", handle: "alice", image: null, imageCropScale: null, imageCropX: null, imageCropY: null },
        },
        {
          channelId: "conv-a",
          userId: "user-2",
          displayLanguage: null,
          selectedLanguages: ["ja"],
          status: "active",
          pausedAt: null,
          user: { name: "Bob", handle: "bob", image: "https://img/bob.jpg", imageCropScale: 1.2, imageCropX: 0.1, imageCropY: 0.2 },
        },
      ]);

      const members = await listConversationMembersForUser({
        conversationId: "conv-a",
        userId: "user-1",
      });

      expect(members).toEqual([
        { userId: "user-1", name: "Alice", handle: "alice", image: null, imageCropScale: null, imageCropX: null, imageCropY: null, selectedLanguages: ["ko", "en"], nationality: null, nationalityCountry: null, primaryLanguages: [], blocked: false },
        { userId: "user-2", name: "Bob", handle: "bob", image: "https://img/bob.jpg", imageCropScale: 1.2, imageCropX: 0.1, imageCropY: 0.2, selectedLanguages: ["ja"], nationality: null, nationalityCountry: null, primaryLanguages: [], blocked: false },
      ]);
      expect(mockFindConversationFirst).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({
          id: "conv-a",
          members: { some: { userId: "user-1", leftAt: null } },
        }),
      }));
    });

    it("returns another member's own primary/profile languages, not just the caller's", async () => {
      mockFindConversationFirst.mockResolvedValue({ id: "conv-a" });
      mockChannelMemberFindMany.mockResolvedValue([
        {
          channelId: "conv-a",
          userId: "user-1",
          displayLanguage: null,
          selectedLanguages: ["en"],
          status: "active",
          pausedAt: null,
          user: { name: "Alice", handle: "alice", image: null, imageCropScale: null, imageCropX: null, imageCropY: null, nationality: null, primaryLanguages: [] },
        },
        {
          channelId: "conv-a",
          userId: "user-2",
          displayLanguage: null,
          selectedLanguages: ["ja"],
          status: "active",
          pausedAt: null,
          user: { name: "Bob", handle: "bob", image: null, imageCropScale: null, imageCropX: null, imageCropY: null, nationality: "ko", primaryLanguages: ["ko", "en"] },
        },
      ]);

      const members = await listConversationMembersForUser({
        conversationId: "conv-a",
        userId: "user-1",
      });

      expect(members).toEqual(expect.arrayContaining([
        expect.objectContaining({
          userId: "user-2",
          nationality: "ko",
          primaryLanguages: ["ko", "en"],
        }),
      ]));
    });

    it("includes a pending invitee's default language and profile for attribution before materialization", async () => {
      mockFindConversationFirst.mockResolvedValue({
        id: "conv-a",
        pendingInviteeUserIds: ["user-2"],
      });
      mockChannelMemberFindMany.mockResolvedValue([
        {
          channelId: "conv-a",
          userId: "user-1",
          selectedLanguages: ["en"],
          user: { name: "Alice", handle: "alice", image: null, imageCropScale: null, imageCropX: null, imageCropY: null },
        },
      ]);
      mockUserFindMany.mockResolvedValue([
        {
          id: "user-2",
          name: "Bob",
          handle: "bob",
          image: "https://img/bob.jpg",
          imageCropScale: 1,
          imageCropX: 0,
          imageCropY: 0,
          defaultConversationLanguages: ["ja"],
          nationality: "ja",
          primaryLanguages: ["ja", "en"],
        },
      ]);

      const members = await listConversationMembersForUser({
        conversationId: "conv-a",
        userId: "user-1",
      });

      expect(members).toEqual(expect.arrayContaining([
        expect.objectContaining({
          userId: "user-2",
          image: "https://img/bob.jpg",
          selectedLanguages: ["ja"],
          nationality: "ja",
          primaryLanguages: ["ja", "en"],
          blocked: false,
        }),
      ]));
    });

    it("returns null for a non-member", async () => {
      mockFindConversationFirst.mockResolvedValue(null);

      const members = await listConversationMembersForUser({
        conversationId: "conv-a",
        userId: "stranger",
      });

      expect(members).toBeNull();
      expect(mockChannelMemberFindMany).not.toHaveBeenCalled();
    });

    it("hides the blocked counterpart's photo but keeps their name/handle, flagged via `blocked`", async () => {
      mockFindConversationFirst.mockResolvedValue({ id: "conv-a" });
      mockChannelMemberFindMany.mockResolvedValue([
        {
          channelId: "conv-a",
          userId: "user-1",
          displayLanguage: null,
          selectedLanguages: ["ko"],
          status: "active",
          pausedAt: null,
          user: { name: "Alice", handle: "alice", image: null, imageCropScale: null, imageCropX: null, imageCropY: null },
        },
        {
          channelId: "conv-a",
          userId: "user-2",
          displayLanguage: null,
          selectedLanguages: ["ja"],
          status: "active",
          pausedAt: null,
          user: { name: "Bob", handle: "bob", image: "https://img/bob.jpg", imageCropScale: null, imageCropX: null, imageCropY: null },
        },
      ]);
      mockUserBlockFindMany.mockResolvedValue([{ blockerId: "user-1", blockedId: "user-2" }]);

      const members = await listConversationMembersForUser({
        conversationId: "conv-a",
        userId: "user-1",
      });

      expect(members).toEqual([
        { userId: "user-1", name: "Alice", handle: "alice", image: null, imageCropScale: null, imageCropX: null, imageCropY: null, selectedLanguages: ["ko"], nationality: null, nationalityCountry: null, primaryLanguages: [], blocked: false },
        { userId: "user-2", name: "Bob", handle: "bob", image: null, imageCropScale: null, imageCropX: null, imageCropY: null, selectedLanguages: ["ja"], nationality: null, nationalityCountry: null, primaryLanguages: [], blocked: true },
      ]);
    });

    it("drops a departed member from the list entirely, unlike a blocked member", async () => {
      mockFindConversationFirst.mockResolvedValue({ id: "conv-group" });
      mockChannelMemberFindMany.mockResolvedValue([
        {
          channelId: "conv-group",
          userId: "user-1",
          displayLanguage: null,
          selectedLanguages: ["ko"],
          status: "active",
          pausedAt: null,
          leftAt: null,
          user: { name: "Alice", handle: "alice", image: null, imageCropScale: null, imageCropX: null, imageCropY: null },
        },
        {
          channelId: "conv-group",
          userId: "user-2",
          displayLanguage: null,
          selectedLanguages: ["ja"],
          status: "active",
          pausedAt: null,
          leftAt: new Date("2026-04-12T09:00:00.000Z"),
          user: { name: "Bob", handle: "bob", image: "https://img/bob.jpg", imageCropScale: null, imageCropX: null, imageCropY: null },
        },
      ]);

      const members = await listConversationMembersForUser({
        conversationId: "conv-group",
        userId: "user-1",
      });

      expect(members).toEqual([
        { userId: "user-1", name: "Alice", handle: "alice", image: null, imageCropScale: null, imageCropX: null, imageCropY: null, selectedLanguages: ["ko"], nationality: null, nationalityCountry: null, primaryLanguages: [], blocked: false },
      ]);
    });
  });

  it("hides a blocked counterpart's photo in conversation list avatars", async () => {
    mockFindConversationMany.mockResolvedValue([{
      id: "conv-dm",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "paused",
      sessionKey: "session-dm",
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
    }]);
    mockChannelMemberFindMany.mockResolvedValue([
      {
        channelId: "conv-dm",
        userId: "user-1",
        displayLanguage: null,
        selectedLanguages: ["en"],
        status: "paused",
        pausedAt: null,
        user: {
          name: "Alice",
          handle: "alice",
          image: null,
          imageCropScale: null,
          imageCropX: null,
          imageCropY: null,
        },
      },
      {
        channelId: "conv-dm",
        userId: "user-2",
        displayLanguage: null,
        selectedLanguages: ["ko"],
        status: "paused",
        pausedAt: null,
        user: {
          name: "Bob",
          handle: "bob",
          nationalityCountry: "NG",
          image: "https://img/bob.jpg",
          imageCropScale: 1.2,
          imageCropX: 0.1,
          imageCropY: 0.2,
        },
      },
    ]);
    mockUserBlockFindMany.mockResolvedValue([{ blockerId: "user-1", blockedId: "user-2" }]);

    const conversations = await listConversationChannelsForUser("user-1");

    expect(conversations[0]).toEqual(expect.objectContaining({
      isBlockedCounterpart: true,
      otherMembers: [{
        userId: "user-2",
        name: "Bob",
        image: null,
        imageCropScale: null,
        imageCropX: null,
        imageCropY: null,
      }],
    }));
  });


  it("sends the other person's nationality for the flag in the conversation list", async () => {
    mockFindConversationMany.mockResolvedValue([{
      id: "conv-dm",
      sequenceNumber: 1,
      title: "Conversation (1)",
      status: "paused",
      sessionKey: "session-dm",
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
    }]);
    mockChannelMemberFindMany.mockResolvedValue([
      {
        channelId: "conv-dm",
        userId: "user-1",
        displayLanguage: null,
        selectedLanguages: ["en"],
        status: "paused",
        pausedAt: null,
        user: {
          name: "Alice",
          handle: "alice",
          image: null,
          imageCropScale: null,
          imageCropX: null,
          imageCropY: null,
        },
      },
      {
        channelId: "conv-dm",
        userId: "user-2",
        displayLanguage: null,
        selectedLanguages: ["ko"],
        status: "paused",
        pausedAt: null,
        user: {
          name: "Bob",
          handle: "bob",
          nationalityCountry: "NG",
          image: "https://img/bob.jpg",
          imageCropScale: 1.2,
          imageCropX: 0.1,
          imageCropY: 0.2,
        },
      },
    ]);
    mockUserBlockFindMany.mockResolvedValue([]);

    const conversations = await listConversationChannelsForUser("user-1");

    expect(conversations[0].otherMembers).toEqual([expect.objectContaining({ userId: "user-2", nationalityCountry: "NG" })]);
  });

  describe("findOrCreateDirectConversation", () => {
    it("resolves a durable session without loading the room preview", async () => {
      mockUserFindUnique.mockResolvedValue({ id: "user-2" });
      mockFindConversationMany.mockResolvedValue([{
        id: "conv-existing",
        sequenceNumber: 1,
        title: "Conversation (1)",
        status: "paused",
        sessionKey: "session-existing",
        selectedLanguages: ["en"],
        speechLanguages: ["en"],
        translationLanguagesLinked: true,
        pendingInviteeUserIds: [],
        createdAt: new Date("2026-04-12T08:00:00.000Z"),
        updatedAt: new Date("2026-04-12T08:00:00.000Z"),
        pausedAt: new Date("2026-04-12T08:00:00.000Z"),
      }]);

      const result = await findOrCreateDirectConversationSession({
        userId: "user-1",
        targetUserId: "user-2",
      });

      expect(result).toEqual({ sessionKey: "session-existing", reused: true });
      expect(mockFindConversationMany).toHaveBeenCalledTimes(1);
      expect(mockCreateConversation).not.toHaveBeenCalled();
    });

    it("reuses an existing 1:1 room instead of creating a duplicate", async () => {
      mockUserFindUnique.mockResolvedValue({ id: "user-2" });
      mockFindConversationMany.mockResolvedValue([{
        id: "conv-existing",
        sequenceNumber: 1,
        title: "Conversation (1)",
        status: "paused",
        sessionKey: "session-existing",
        selectedLanguages: ["en"],
        speechLanguages: ["en"],
        translationLanguagesLinked: true,
        pendingInviteeUserIds: [],
        createdAt: new Date("2026-04-12T08:00:00.000Z"),
        updatedAt: new Date("2026-04-12T08:00:00.000Z"),
        pausedAt: new Date("2026-04-12T08:00:00.000Z"),
      }]);

      const conversation = await findOrCreateDirectConversation({
        userId: "user-1",
        targetUserId: "user-2",
      });

      expect(conversation.conversation.id).toBe("conv-existing");
      expect(conversation.reused).toBe(true);
      expect(mockFindConversationMany).toHaveBeenCalledWith(expect.objectContaining({
        where: {
          members: { some: { userId: "user-1", leftAt: null } },
          AND: [
            {
              OR: [
                { isDeleted: false },
                { isDeleted: null },
              ],
            },
            {
              OR: [
                {
                  AND: [
                    { members: { some: { userId: "user-2", leftAt: null } } },
                    { members: { none: { userId: { notIn: ["user-1", "user-2"] }, leftAt: null } } },
                  ],
                },
                {
                  AND: [
                    { ownerUserId: "user-1" },
                    { pendingInviteeUserIds: { has: "user-2" } },
                    { members: { none: { userId: { not: "user-1" } } } },
                  ],
                },
              ],
            },
          ],
        },
      }));
      expect(mockCreateConversation).not.toHaveBeenCalled();
    });

    it("selects the 1:1 room with the latest app message", async () => {
      mockUserFindUnique.mockResolvedValue({ id: "user-2" });
      mockFindConversationMany.mockResolvedValue([
        {
          id: "conv-older",
          sequenceNumber: 1,
          title: "Conversation (1)",
          status: "paused",
          sessionKey: "session-older",
          selectedLanguages: ["en"],
          speechLanguages: ["en"],
          translationLanguagesLinked: true,
          pendingInviteeUserIds: [],
          createdAt: new Date("2026-04-12T08:00:00.000Z"),
          updatedAt: new Date("2026-06-12T08:00:00.000Z"),
          pausedAt: new Date("2026-04-12T08:00:00.000Z"),
        },
        {
          id: "conv-newer",
          sequenceNumber: 2,
          title: "Conversation (2)",
          status: "paused",
          sessionKey: "session-newer",
          selectedLanguages: ["en"],
          speechLanguages: ["en"],
          translationLanguagesLinked: true,
          pendingInviteeUserIds: [],
          createdAt: new Date("2026-05-12T08:00:00.000Z"),
          updatedAt: new Date("2026-05-12T08:00:00.000Z"),
          pausedAt: new Date("2026-05-12T08:00:00.000Z"),
        },
      ]);
      mockLatestMessages([
        { sessionKey: "session-older", createdAt: new Date("2026-06-01T08:00:00.000Z"), sourceLanguage: "en", metadata: null },
        { sessionKey: "session-newer", createdAt: new Date("2026-07-01T08:00:00.000Z"), sourceLanguage: "en", metadata: null },
      ]);

      const result = await findOrCreateDirectConversation({
        userId: "user-1",
        targetUserId: "user-2",
      });

      expect(result.reused).toBe(true);
      expect(result.conversation.id).toBe("conv-newer");
      // Recency comes from the one-row-per-room LATERAL query, never from an
      // unbounded Prisma `distinct` scan of every message.
      expect(mockAppMessageFindMany).not.toHaveBeenCalledWith(expect.objectContaining({
        distinct: expect.anything(),
      }));
      const calls = latestMessageQueryCalls();
      expect((calls[0][0] as { values: unknown[] }).values[0]).toEqual(["session-older", "session-newer"]);
    });

    it("falls back to room createdAt when the latest-message query returns no row for a room", async () => {
      mockUserFindUnique.mockResolvedValue({ id: "user-2" });
      const baseRecord = {
        sequenceNumber: 1,
        title: "Conversation (1)",
        status: "paused",
        selectedLanguages: ["en"],
        speechLanguages: ["en"],
        translationLanguagesLinked: true,
        pendingInviteeUserIds: [],
        pausedAt: null,
      };
      mockFindConversationMany.mockResolvedValue([
        {
          ...baseRecord,
          id: "conv-with-message",
          sessionKey: "session-with-message",
          createdAt: new Date("2026-04-01T08:00:00.000Z"),
          updatedAt: new Date("2026-04-01T08:00:00.000Z"),
        },
        {
          ...baseRecord,
          id: "conv-empty-newer",
          sequenceNumber: 2,
          sessionKey: "session-empty-newer",
          createdAt: new Date("2026-07-01T08:00:00.000Z"),
          updatedAt: new Date("2026-07-01T08:00:00.000Z"),
        },
      ]);
      mockLatestMessages([
        { sessionKey: "session-with-message", createdAt: new Date("2026-06-01T08:00:00.000Z"), sourceLanguage: "en", metadata: null },
      ]);

      const result = await findOrCreateDirectConversation({
        userId: "user-1",
        targetUserId: "user-2",
      });

      expect(result.reused).toBe(true);
      expect(result.conversation.id).toBe("conv-empty-newer");
    });

    it("forces a new 1:1 room without checking existing rooms", async () => {
      mockUserFindUnique.mockResolvedValue({ id: "user-2" });
      mockFindConversationFirst.mockResolvedValueOnce(null);
      mockCreateConversation.mockResolvedValue({
        id: "conv-forced-dm",
        sequenceNumber: 2,
        title: "en:2",
        status: "paused",
        sessionKey: "session-forced-dm",
        selectedLanguages: ["en"],
        speechLanguages: ["en"],
        translationLanguagesLinked: true,
        pendingInviteeUserIds: [],
        createdAt: new Date("2026-07-12T08:00:00.000Z"),
        updatedAt: new Date("2026-07-12T08:00:00.000Z"),
        pausedAt: new Date("2026-07-12T08:00:00.000Z"),
      });

      const result = await findOrCreateDirectConversation({
        userId: "user-1",
        targetUserId: "user-2",
        force: true,
      });

      expect(result).toEqual(expect.objectContaining({
        reused: false,
        conversation: expect.objectContaining({ id: "conv-forced-dm" }),
      }));
      expect(mockFindConversationMany).not.toHaveBeenCalled();
    });

    it("creates a new 1:1 room when none exists yet", async () => {
      mockUserFindUnique.mockResolvedValue({ id: "user-2" });
      mockFindConversationMany.mockResolvedValueOnce([]); // no existing 1:1 room
      mockFindConversationFirst.mockResolvedValueOnce(null); // sequenceNumber lookup inside createConversationChannelForUser
      mockCreateConversation.mockResolvedValue({
        id: "conv-new-dm",
        sequenceNumber: 1,
        title: "en:1",
        status: "paused",
        sessionKey: "session-new-dm",
        selectedLanguages: ["en"],
        speechLanguages: ["en"],
        translationLanguagesLinked: true,
        pendingInviteeUserIds: [],
        createdAt: new Date("2026-04-12T08:00:00.000Z"),
        updatedAt: new Date("2026-04-12T08:00:00.000Z"),
        pausedAt: new Date("2026-04-12T08:00:00.000Z"),
      });
      mockAppMessageFindMany.mockResolvedValue([]);

      const result = await findOrCreateDirectConversation({ userId: "user-1", targetUserId: "user-2" });

      expect(result.reused).toBe(false);
      expect(mockCreateConversation).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ pendingInviteeUserIds: ["user-2"] }),
      }));
      expect(mockChannelMemberCreateMany).toHaveBeenCalledWith({
        data: [
          {
            channelId: "conv-new-dm",
            userId: "user-1",
            role: "owner",
            status: "paused",
            pausedAt: new Date("2026-04-12T08:00:00.000Z"),
            selectedLanguages: ["en"],
          },
        ],
        skipDuplicates: true,
      });
    });

    it("does not reuse a pending group room for a direct request", async () => {
      mockUserFindUnique.mockResolvedValue({ id: "user-2" });
      mockFindConversationMany.mockResolvedValueOnce([{
        id: "conv-pending-group",
        sequenceNumber: 1,
        title: "Conversation (1)",
        status: "paused",
        sessionKey: "session-pending-group",
        selectedLanguages: ["en"],
        speechLanguages: ["en"],
        translationLanguagesLinked: true,
        pendingInviteeUserIds: ["user-2", "user-3"],
        createdAt: new Date("2026-04-12T08:00:00.000Z"),
        updatedAt: new Date("2026-04-12T08:00:00.000Z"),
        pausedAt: null,
      }]);
      mockFindConversationFirst.mockResolvedValueOnce(null);
      mockCreateConversation.mockResolvedValue({
        id: "conv-new-dm",
        sequenceNumber: 2,
        title: "Conversation (2)",
        status: "paused",
        sessionKey: "session-new-dm",
        selectedLanguages: ["en"],
        speechLanguages: ["en"],
        translationLanguagesLinked: true,
        pendingInviteeUserIds: ["user-2"],
        createdAt: new Date("2026-04-12T09:00:00.000Z"),
        updatedAt: new Date("2026-04-12T09:00:00.000Z"),
        pausedAt: null,
      });

      const result = await findOrCreateDirectConversation({
        userId: "user-1",
        targetUserId: "user-2",
      });

      expect(result.reused).toBe(false);
      expect(result.conversation.id).toBe("conv-new-dm");
      expect(mockCreateConversation).toHaveBeenCalled();
    });

    it("rejects a target user that doesn't exist", async () => {
      mockUserFindUnique.mockResolvedValue(null);

      await expect(findOrCreateDirectConversation({
        userId: "user-1",
        targetUserId: "ghost",
      })).rejects.toThrow("target_user_not_found");
    });

    it("rejects starting a conversation with a user blocked in either direction", async () => {
      mockUserFindUnique.mockResolvedValue({ id: "user-2" });
      mockUserBlockFindFirst.mockResolvedValue({ blockerId: "user-2" });

      await expect(findOrCreateDirectConversation({
        userId: "user-1",
        targetUserId: "user-2",
      })).rejects.toThrow("target_user_blocked");

      expect(mockUserBlockFindFirst).toHaveBeenCalledWith({
        where: {
          OR: [
            { blockerId: "user-1", blockedId: "user-2" },
            { blockerId: "user-2", blockedId: "user-1" },
          ],
        },
        select: { blockerId: true },
      });
      expect(mockFindConversationFirst).not.toHaveBeenCalled();
      expect(mockCreateConversation).not.toHaveBeenCalled();
    });

    it("rejects messaging yourself", async () => {
      await expect(findOrCreateDirectConversation({
        userId: "user-1",
        targetUserId: "user-1",
      })).rejects.toThrow("invalid_target_user");
      expect(mockUserFindUnique).not.toHaveBeenCalled();
    });
  });

  describe("findExistingConversationWithExactMembers", () => {
    it("returns null immediately when there are no other user ids", async () => {
      const result = await findExistingConversationWithExactMembers({ userId: "user-1", otherUserIds: [] });

      expect(result).toBeNull();
      expect(mockFindConversationFirst).not.toHaveBeenCalled();
      expect(mockFindConversationMany).not.toHaveBeenCalled();
    });

    it("finds a room whose real members exactly match the requested set", async () => {
      mockFindConversationMany.mockResolvedValue([{
        id: "conv-group",
        sequenceNumber: 1,
        title: "Alice, Bob",
        status: "paused",
        sessionKey: "session-group",
        selectedLanguages: ["en"],
        speechLanguages: ["en"],
        translationLanguagesLinked: true,
        pendingInviteeUserIds: [],
        createdAt: new Date("2026-04-12T08:00:00.000Z"),
        updatedAt: new Date("2026-04-12T08:00:00.000Z"),
        pausedAt: new Date("2026-04-12T08:00:00.000Z"),
      }]);

      const result = await findExistingConversationWithExactMembers({
        userId: "user-1",
        otherUserIds: ["user-2", "user-3"],
      });

      expect(result?.id).toBe("conv-group");
      expect(mockFindConversationMany).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({
          members: { some: { userId: "user-1", leftAt: null } },
          AND: [
            { members: { some: { userId: "user-2", leftAt: null } } },
            { members: { some: { userId: "user-3", leftAt: null } } },
            { members: { none: { userId: { notIn: ["user-1", "user-2", "user-3"] }, leftAt: null } } },
          ],
        }),
      }));
      expect(mockFindConversationFirst).not.toHaveBeenCalled();
    });

    it("selects the group room with the latest app message", async () => {
      mockFindConversationMany.mockResolvedValue([{
        id: "conv-most-recent",
        sequenceNumber: 3,
        title: "Alice, Bob",
        status: "paused",
        sessionKey: "session-most-recent",
        selectedLanguages: ["en"],
        speechLanguages: ["en"],
        translationLanguagesLinked: true,
        pendingInviteeUserIds: [],
        createdAt: new Date("2026-06-01T08:00:00.000Z"),
        updatedAt: new Date("2026-06-01T08:00:00.000Z"),
        pausedAt: new Date("2026-06-01T08:00:00.000Z"),
      }, {
        id: "conv-updated-newer",
        sequenceNumber: 4,
        title: "Alice, Bob",
        status: "paused",
        sessionKey: "session-updated-newer",
        selectedLanguages: ["en"],
        speechLanguages: ["en"],
        translationLanguagesLinked: true,
        pendingInviteeUserIds: [],
        createdAt: new Date("2026-05-01T08:00:00.000Z"),
        updatedAt: new Date("2026-07-01T08:00:00.000Z"),
        pausedAt: new Date("2026-05-01T08:00:00.000Z"),
      }]);
      mockAppMessageFindMany.mockResolvedValueOnce([
        { sessionKey: "session-most-recent", createdAt: new Date("2026-06-01T08:00:00.000Z") },
        { sessionKey: "session-updated-newer", createdAt: new Date("2026-05-01T08:00:00.000Z") },
      ]);

      const result = await findExistingConversationWithExactMembers({
        userId: "user-1",
        otherUserIds: ["user-2", "user-3"],
      });

      expect(result?.id).toBe("conv-most-recent");
      expect(mockFindConversationFirst).not.toHaveBeenCalled();
    });

    it("falls back to a still-pending invite match when nobody's sent a first message yet", async () => {
      mockFindConversationMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([
        {
          id: "conv-pending",
          sequenceNumber: 1,
          title: "Conversation (1)",
          status: "paused",
          sessionKey: "session-pending",
          selectedLanguages: ["en"],
          speechLanguages: ["en"],
          translationLanguagesLinked: true,
          pendingInviteeUserIds: ["user-3", "user-2"],
          createdAt: new Date("2026-04-12T08:00:00.000Z"),
          updatedAt: new Date("2026-04-12T08:00:00.000Z"),
          pausedAt: new Date("2026-04-12T08:00:00.000Z"),
        },
      ]);

      const result = await findExistingConversationWithExactMembers({
        userId: "user-1",
        otherUserIds: ["user-2", "user-3"],
      });

      expect(result?.id).toBe("conv-pending");
      expect(mockFindConversationMany).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({
          ownerUserId: "user-1",
          members: { none: { userId: { not: "user-1" } } },
          pendingInviteeUserIds: { hasEvery: ["user-2", "user-3"] },
        }),
      }));
    });

    it("ignores a pending-invite candidate whose set is a superset of what's requested", async () => {
      mockFindConversationMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([
        {
          id: "conv-pending-superset",
          pendingInviteeUserIds: ["user-2", "user-3", "user-4"],
        },
        ]);

      const result = await findExistingConversationWithExactMembers({
        userId: "user-1",
        otherUserIds: ["user-2", "user-3"],
      });

      expect(result).toBeNull();
    });

    it("returns null when neither a materialized nor a pending match exists", async () => {
      mockFindConversationMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);

      const result = await findExistingConversationWithExactMembers({
        userId: "user-1",
        otherUserIds: ["user-2"],
      });

      expect(result).toBeNull();
    });
  });

  describe("markConversationChannelRead", () => {
    it("updates only a visible member's read cursor", async () => {
      mockChannelMemberUpdateMany.mockResolvedValue({ count: 1 });

      const marked = await markConversationChannelRead({
        conversationId: "conv-a",
        userId: "user-1",
      });

      expect(marked).toBe(true);
      expect(mockChannelMemberUpdateMany).toHaveBeenCalledWith({
        where: {
          channelId: "conv-a",
          userId: "user-1",
          channel: {
            OR: [
              { isDeleted: false },
              { isDeleted: null },
            ],
          },
        },
        data: { lastReadAt: expect.any(Date) },
      });
    });

    it("returns false when the membership does not exist", async () => {
      mockChannelMemberUpdateMany.mockResolvedValue({ count: 0 });

      await expect(markConversationChannelRead({
        conversationId: "missing",
        userId: "user-1",
      })).resolves.toBe(false);
    });
  });

  describe("materializePendingConversationInvitees", () => {
    it("turns pending invitees into real members and clears the pending list on the first message", async () => {
      mockFindConversationUnique.mockResolvedValue({
        id: "conv-dm",
        ownerUserId: "user-1",
        status: "active",
        pausedAt: null,
        pendingInviteeUserIds: ["user-2", "user-3"],
      });
      mockUserFindMany.mockResolvedValue([{ id: "user-2" }, { id: "user-3" }]);
      mockChannelMemberFindMany.mockResolvedValue([
        { userId: "user-1" },
        { userId: "user-2" },
        { userId: "user-3" },
      ]);

      const memberUserIds = await materializePendingConversationInvitees("session-dm");

      expect(mockFindConversationUnique).toHaveBeenCalledWith({
        where: { sessionKey: "session-dm" },
        select: {
          id: true,
          ownerUserId: true,
          status: true,
          pausedAt: true,
          pendingInviteeUserIds: true,
          isVoiceRoom: true,
        },
      });
      expect(mockChannelMemberCreateMany).toHaveBeenCalledWith({
      data: [
          { channelId: "conv-dm", userId: "user-2", role: "member", status: "active", pausedAt: null, selectedLanguages: ["en"] },
          { channelId: "conv-dm", userId: "user-3", role: "member", status: "active", pausedAt: null, selectedLanguages: ["en"] },
        ],
        skipDuplicates: true,
      });
      expect(mockUpdateConversation).toHaveBeenCalledWith({
        where: { id: "conv-dm" },
        data: { pendingInviteeUserIds: [] },
      });
      expect(memberUserIds).toEqual(["user-1", "user-2", "user-3"]);
      expect(mockChannelMemberFindMany).toHaveBeenCalledWith({
        where: { channelId: "conv-dm" },
        select: { userId: true },
      });
    });

    it("reopens the row of someone who left and was invited back (their old row makes the create a no-op)", async () => {
      mockFindConversationUnique.mockResolvedValue({
        id: "conv-dm",
        ownerUserId: "user-1",
        status: "active",
        pausedAt: null,
        pendingInviteeUserIds: ["user-2"],
      });
      mockUserFindMany.mockResolvedValue([{ id: "user-2" }]);
      mockChannelMemberFindMany.mockResolvedValue([{ userId: "user-1" }, { userId: "user-2" }]);

      await materializePendingConversationInvitees("session-dm");

      expect(mockChannelMemberUpdateMany).toHaveBeenCalledWith({
        where: { channelId: "conv-dm", userId: { in: ["user-2"] }, leftAt: { not: null } },
        data: { leftAt: null },
      });
    });

    it("stamps the new member's joinedAt with the triggering message's own createdAt, when given one", async () => {
      mockFindConversationUnique.mockResolvedValue({
        id: "conv-dm",
        ownerUserId: "user-1",
        status: "active",
        pausedAt: null,
        pendingInviteeUserIds: ["user-2"],
      });
      mockUserFindMany.mockResolvedValue([{ id: "user-2" }]);
      mockChannelMemberFindMany.mockResolvedValue([{ userId: "user-1" }, { userId: "user-2" }]);
      const triggeringMessageCreatedAt = new Date("2026-04-12T09:00:00.000Z");

      await materializePendingConversationInvitees("session-dm", triggeringMessageCreatedAt);

      // Without this, joinedAt defaults to now() — written a moment AFTER
      // the message that triggered materialization, which made that very
      // message's point-in-time attribution (countActiveRealMembersAt) see
      // the invitee as not yet joined and render it solo-style.
      expect(mockChannelMemberCreateMany).toHaveBeenCalledWith({
        data: [
          { channelId: "conv-dm", userId: "user-2", role: "member", status: "active", pausedAt: null, selectedLanguages: ["en"], joinedAt: triggeringMessageCreatedAt },
        ],
        skipDuplicates: true,
      });
    });

    it("does nothing for a room with no pending invitees", async () => {
      mockFindConversationUnique.mockResolvedValue({
        id: "conv-solo",
        ownerUserId: "user-1",
        status: "active",
        pausedAt: null,
        pendingInviteeUserIds: [],
      });

      await materializePendingConversationInvitees("session-solo");

      expect(mockChannelMemberCreateMany).not.toHaveBeenCalled();
      expect(mockUpdateConversation).not.toHaveBeenCalled();
    });

    it("does nothing when the sessionKey doesn't resolve to a channel", async () => {
      mockFindConversationUnique.mockResolvedValue(null);

      await materializePendingConversationInvitees("session-unknown");

      expect(mockChannelMemberCreateMany).not.toHaveBeenCalled();
      expect(mockUpdateConversation).not.toHaveBeenCalled();
    });

    it("drops an invitee blocked in either direction instead of failing the whole materialization", async () => {
      mockFindConversationUnique.mockResolvedValue({
        id: "conv-dm",
        ownerUserId: "user-1",
        status: "active",
        pausedAt: null,
        pendingInviteeUserIds: ["user-2", "user-3"],
      });
      mockUserFindMany.mockResolvedValue([{ id: "user-2" }, { id: "user-3" }]);
      mockUserBlockFindMany.mockResolvedValue([{ blockerId: "user-3", blockedId: "user-1" }]);

      await materializePendingConversationInvitees("session-dm");

      expect(mockChannelMemberCreateMany).toHaveBeenCalledWith({
      data: [
          { channelId: "conv-dm", userId: "user-2", role: "member", status: "active", pausedAt: null, selectedLanguages: ["en"] },
        ],
        skipDuplicates: true,
      });
      // The pending list is still cleared — a dropped, blocked invitee isn't
      // retried on the next message.
      expect(mockUpdateConversation).toHaveBeenCalledWith({
        where: { id: "conv-dm" },
        data: { pendingInviteeUserIds: [] },
      });
    });

    it("drops unknown pending ids before the membership foreign-key write", async () => {
      mockFindConversationUnique.mockResolvedValue({
        id: "conv-dm",
        ownerUserId: "user-1",
        status: "active",
        pausedAt: null,
        pendingInviteeUserIds: ["user-2", "ghost-user"],
      });
      mockUserFindMany.mockResolvedValue([{ id: "user-2" }]);

      await materializePendingConversationInvitees("session-dm");

      expect(mockChannelMemberCreateMany).toHaveBeenCalledWith({
      data: [
          { channelId: "conv-dm", userId: "user-2", role: "member", status: "active", pausedAt: null, selectedLanguages: ["en"] },
        ],
        skipDuplicates: true,
      });
      expect(mockUpdateConversation).toHaveBeenCalledWith({
        where: { id: "conv-dm" },
        data: { pendingInviteeUserIds: [] },
      });
    });
  });

  describe("listChannelMemberUserIdsBySessionKey", () => {
    it("returns every real member's userId for the channel behind sessionKey", async () => {
      mockFindConversationUnique.mockResolvedValue({
        members: [{ userId: "user-1" }, { userId: "user-2" }],
      });

      const memberUserIds = await listChannelMemberUserIdsBySessionKey("session-dm");

      expect(mockFindConversationUnique).toHaveBeenCalledWith({
        where: { sessionKey: "session-dm" },
        select: { members: { select: { userId: true } } },
      });
      expect(memberUserIds).toEqual(["user-1", "user-2"]);
    });

    it("returns an empty array when the sessionKey doesn't resolve to a channel", async () => {
      mockFindConversationUnique.mockResolvedValue(null);

      const memberUserIds = await listChannelMemberUserIdsBySessionKey("session-unknown");

      expect(memberUserIds).toEqual([]);
    });
  });

  describe("isMessageSenderBlockedInConversation", () => {
    it("returns true when either side has blocked the other in a 2-person room", async () => {
      mockFindConversationUnique.mockResolvedValue({ id: "conv-dm" });
      mockChannelMemberFindMany.mockResolvedValue([
        { channelId: "conv-dm", userId: "user-1", selectedLanguages: [], user: { name: "Alice", handle: "alice" } },
        { channelId: "conv-dm", userId: "user-2", selectedLanguages: [], user: { name: "Bob", handle: "bob" } },
      ]);
      mockUserBlockFindFirst.mockResolvedValue({ blockerId: "user-2" });

      const blocked = await isMessageSenderBlockedInConversation({
        sessionKey: "session-dm",
        userId: "user-1",
      });

      expect(blocked).toBe(true);
    });

    it("returns false for an un-blocked 2-person room", async () => {
      mockFindConversationUnique.mockResolvedValue({ id: "conv-dm" });
      mockChannelMemberFindMany.mockResolvedValue([
        { channelId: "conv-dm", userId: "user-1", selectedLanguages: [], user: { name: "Alice", handle: "alice" } },
        { channelId: "conv-dm", userId: "user-2", selectedLanguages: [], user: { name: "Bob", handle: "bob" } },
      ]);

      const blocked = await isMessageSenderBlockedInConversation({
        sessionKey: "session-dm",
        userId: "user-1",
      });

      expect(blocked).toBe(false);
    });

    it("returns false for a group room, even with a block against one member", async () => {
      mockFindConversationUnique.mockResolvedValue({ id: "conv-group" });
      mockChannelMemberFindMany.mockResolvedValue([
        { channelId: "conv-group", userId: "user-1", selectedLanguages: [], user: { name: "Alice", handle: "alice" } },
        { channelId: "conv-group", userId: "user-2", selectedLanguages: [], user: { name: "Bob", handle: "bob" } },
        { channelId: "conv-group", userId: "user-3", selectedLanguages: [], user: { name: "Carol", handle: "carol" } },
      ]);
      mockUserBlockFindFirst.mockResolvedValue({ blockerId: "user-1" });

      const blocked = await isMessageSenderBlockedInConversation({
        sessionKey: "session-group",
        userId: "user-1",
      });

      expect(blocked).toBe(false);
    });

    it("fails closed when the sessionKey doesn't resolve to a channel", async () => {
      mockFindConversationUnique.mockResolvedValue(null);

      const blocked = await isMessageSenderBlockedInConversation({
        sessionKey: "session-unknown",
        userId: "user-1",
      });

      expect(blocked).toBe(true);
    });

    it("fails closed when the sender is not a member of the resolved channel", async () => {
      mockFindConversationUnique.mockResolvedValue({ id: "conv-dm" });
      mockChannelMemberFindMany.mockResolvedValue([
        { channelId: "conv-dm", userId: "user-2", selectedLanguages: [], user: { name: "Bob", handle: "bob" } },
      ]);

      const blocked = await isMessageSenderBlockedInConversation({
        sessionKey: "session-dm",
        userId: "user-1",
      });

      expect(blocked).toBe(true);
    });
  });

  describe("getConversationHydrationStateForShare snapshot filtering", () => {
    const cutoff = new Date("2026-04-12T10:00:00.000Z");
    const sharedRecord = {
      id: "conv-shared",
      sequenceNumber: 1,
      title: "Shared Room",
      status: "active",
      sessionKey: "session-shared",
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      defaultDisplayLanguage: "en",
      pendingInviteeUserIds: ["user-pre-invitee", "user-post-invitee"],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
      userEditedTitleAt: null,
      shareToken: "token-snapshot",
      shareEnabled: true,
      sharedAt: cutoff,
      sharedByUserId: "user-1",
      ownerUserId: "user-1",
    };

    const channelMembers = [
      {
        channelId: "conv-shared",
        userId: "user-1",
        joinedAt: new Date("2026-04-12T08:00:00.000Z"),
        leftAt: null,
        role: "owner",
        selectedLanguages: ["en"],
        user: { name: "Alice", handle: "alice", image: "https://example.com/alice.jpg" },
      },
      {
        channelId: "conv-shared",
        userId: "user-2",
        joinedAt: new Date("2026-04-12T08:30:00.000Z"),
        // Left AFTER cutoff: as of cutoff, this member was still active!
        leftAt: new Date("2026-04-12T11:00:00.000Z"),
        role: "member",
        selectedLanguages: ["en"],
        user: { name: "Bob", handle: "bob", image: "https://example.com/bob.jpg" },
      },
      {
        channelId: "conv-shared",
        userId: "user-3",
        // Joined AFTER cutoff: must not appear in snapshot members, title, or otherMembers
        joinedAt: new Date("2026-04-12T10:30:00.000Z"),
        leftAt: null,
        role: "member",
        selectedLanguages: ["en"],
        user: { name: "Carol", handle: "carol", image: "https://example.com/carol.jpg" },
      },
      {
        channelId: "conv-shared",
        userId: "user-4",
        // Left BEFORE cutoff: departed member notice should appear
        joinedAt: new Date("2026-04-12T08:00:00.000Z"),
        leftAt: new Date("2026-04-12T09:00:00.000Z"),
        role: "member",
        selectedLanguages: ["en"],
        user: { name: "David", handle: "david", image: null },
      },
    ];

    const inviteRecords = [
      {
        channelId: "conv-shared",
        inviteeUserId: "user-pre-invitee",
        invitedByUserId: "user-1",
        createdAt: new Date("2026-04-12T09:30:00.000Z"), // <= cutoff
      },
      {
        channelId: "conv-shared",
        inviteeUserId: "user-post-invitee",
        invitedByUserId: "user-1",
        createdAt: new Date("2026-04-12T10:30:00.000Z"), // > cutoff
      },
    ];

    const pendingUsers = [
      {
        id: "user-pre-invitee",
        name: "Pre Invitee",
        handle: "pre_invitee",
        image: "https://example.com/pre.jpg",
        defaultConversationLanguages: ["en"],
      },
      {
        id: "user-post-invitee",
        name: "Post Invitee",
        handle: "post_invitee",
        image: "https://example.com/post.jpg",
        defaultConversationLanguages: ["en"],
      },
    ];

    const preCutoffMessage = {
      id: "msg-1",
      clientMessageId: "client-1",
      sourceLanguage: "en",
      createdAt: new Date("2026-04-12T09:00:00.000Z"), // <= cutoff
      userId: "user-1",
      metadata: {
        image: { width: 100, height: 100 },
      },
      contents: [
        { contentType: "SOURCE", language: "en", text: "Pre cutoff message" },
      ],
    };

    it("excludes post-cutoff invites, memberships, and leaves from public snapshot while preserving pre-cutoff content and speaker identity", async () => {
      mockFindConversationFirst.mockResolvedValue(sharedRecord);
      mockChannelMemberFindMany.mockResolvedValue(channelMembers);
      mockChannelInviteFindMany.mockResolvedValue(inviteRecords);
      mockUserFindMany.mockResolvedValue(pendingUsers);
      mockAppMessageCount.mockResolvedValue(1);
      mockAppMessageFindMany.mockResolvedValue([preCutoffMessage]);
      mockAppEventLogFindFirst.mockResolvedValue({ usageSec: 42 });

      const state = await getConversationHydrationStateForShare({
        shareToken: "token-snapshot",
      });

      expect(state).not.toBeNull();
      expect(state?.sharedByUserId).toBe("user-1");
      expect(state?.usageSec).toBe(42);

      // Pre-cutoff utterance speaker name and image are resolved from pre-cutoff member profile
      expect(state?.utterances).toHaveLength(1);
      expect(state?.utterances[0].originalText).toBe("Pre cutoff message");
      expect(state?.utterances[0].speakerName).toBe("Alice");
      expect(state?.utterances[0].speakerUserId).toBe("user-1");
      expect(state?.utterances[0].speakerImage).toBe("https://example.com/alice.jpg");
      expect(state?.utterances[0].image).toEqual({
        conversationId: "conv-shared",
        messageId: "msg-1",
        width: 100,
        height: 100,
      });

      // Public snapshot safely falls back to stored title, avoiding member/rejoin privacy leaks
      expect(state?.conversation.title).toBe("Shared Room");
      expect(state?.conversation.title).not.toContain("Pre Invitee");
      expect(state?.conversation.title).not.toContain("Carol");
      expect(state?.conversation.title).not.toContain("Post Invitee");

      // otherMembers must only contain pre-cutoff actual members
      const otherMemberIds = state?.conversation.otherMembers.map((m) => m.userId);
      expect(otherMemberIds).toContain("user-1");
      expect(otherMemberIds).toContain("user-2");
      expect(otherMemberIds).not.toContain("user-pre-invitee");
      expect(otherMemberIds).not.toContain("user-3");
      expect(otherMemberIds).not.toContain("user-post-invitee");

      // inviteNotices is empty in public snapshot to avoid any leak
      expect(state?.inviteNotices).toEqual([]);

      // leaveNotices must only include pre-cutoff departure (David at 09:00), NOT Bob (left at 11:00 post-cutoff)
      expect(state?.leaveNotices).toEqual([
        expect.objectContaining({
          userId: "user-4",
          name: "David",
          leftAtMs: new Date("2026-04-12T09:00:00.000Z").getTime(),
        }),
      ]);
    });

    it("leaves member-authenticated hydration untouched so post-cutoff invitees and members remain visible to room members", async () => {
      mockFindConversationFirst.mockResolvedValue(sharedRecord);
      mockChannelMemberFindMany.mockResolvedValue(channelMembers);
      mockChannelInviteFindMany.mockResolvedValue(inviteRecords);
      mockUserFindMany.mockResolvedValue(pendingUsers);
      mockAppMessageCount.mockResolvedValue(1);
      mockAppMessageFindMany.mockResolvedValue([preCutoffMessage]);
      mockAppEventLogFindFirst.mockResolvedValue({ usageSec: 42 });

      const state = await getConversationHydrationStateForUser({
        conversationId: "conv-shared",
        userId: "user-1",
      });

      expect(state).not.toBeNull();
      // Member hydration includes both pre and post cutoff invites
      expect(state?.inviteNotices).toHaveLength(2);
      expect(state?.inviteNotices.map((n) => n.inviteeUserId)).toEqual(["user-pre-invitee", "user-post-invitee"]);

      // Member hydration includes both pre and post cutoff leaves (David and Bob)
      expect(state?.leaveNotices).toHaveLength(2);
      expect(state?.leaveNotices.map((n) => n.userId)).toEqual(["user-2", "user-4"]);

      // Member hydration title includes Carol and Post Invitee
      expect(state?.conversation.title).toContain("Carol");
      expect(state?.conversation.title).toContain("Post Invitee");

      // Member hydration otherMembers includes Carol and Post Invitee
      const otherMemberIds = state?.conversation.otherMembers.map((m) => m.userId);
      expect(otherMemberIds).toContain("user-3");
      expect(otherMemberIds).toContain("user-post-invitee");
    });

    it("treats room as solo as-of cutoff when second member only joined post-cutoff", async () => {
      const soloSharedRecord = {
        ...sharedRecord,
        pendingInviteeUserIds: [],
      };
      // Only user-1 was joined at cutoff; user-2 joined post-cutoff
      const soloMembers = [
        channelMembers[0], // user-1, joined at 08:00
        channelMembers[2], // user-3, joined at 10:30 (> 10:00 cutoff)
      ];
      mockFindConversationFirst.mockResolvedValue(soloSharedRecord);
      mockChannelMemberFindMany.mockResolvedValue(soloMembers);
      mockChannelInviteFindMany.mockResolvedValue([]);
      mockUserFindMany.mockResolvedValue([]);
      mockAppMessageCount.mockResolvedValue(1);
      mockAppMessageFindMany.mockResolvedValue([{ ...preCutoffMessage, metadata: {} }]);
      mockAppEventLogFindFirst.mockResolvedValue({ usageSec: 10 });

      const state = await getConversationHydrationStateForShare({
        shareToken: "token-snapshot",
      });

      expect(state).not.toBeNull();
      expect(state?.conversation.isMultiMember).toBe(false);
      expect(state?.conversation.title).toBe("Shared Room");
      expect(state?.conversation.otherMembers.map((m) => m.userId)).toEqual(["user-1"]);
      // Somebody's notes to themself, shared: the page does not say who wrote them.
      expect(state?.utterances[0]).toMatchObject({ speakerUserId: "user-1", speakerName: null, speakerImage: null });
    });

    it("freezes the public title at the sharedTitle snapshot even after the room is renamed", async () => {
      // The room's LIVE title was changed to "Renamed After Sharing" after the
      // link was shared, but the snapshot froze "Original Shared Title". The
      // public spectate view must show the frozen title, never the live one.
      mockFindConversationFirst.mockResolvedValue({
        ...sharedRecord,
        title: "Renamed After Sharing",
        sharedTitle: "Original Shared Title",
      });
      mockChannelMemberFindMany.mockResolvedValue(channelMembers);
      mockChannelInviteFindMany.mockResolvedValue([]);
      mockUserFindMany.mockResolvedValue([]);
      mockAppMessageCount.mockResolvedValue(1);
      mockAppMessageFindMany.mockResolvedValue([preCutoffMessage]);
      mockAppEventLogFindFirst.mockResolvedValue({ usageSec: 5 });

      const state = await getConversationHydrationStateForShare({ shareToken: "token-snapshot" });

      expect(state?.conversation.title).toBe("Original Shared Title");
      expect(state?.conversation.title).not.toBe("Renamed After Sharing");
    });

    it("falls back to the live title for a legacy row shared before the snapshot column existed", async () => {
      // sharedTitle is null (row predates the migration backfill): the public
      // view degrades to the stored title rather than showing nothing.
      mockFindConversationFirst.mockResolvedValue({
        ...sharedRecord,
        title: "Legacy Title",
        sharedTitle: null,
      });
      mockChannelMemberFindMany.mockResolvedValue(channelMembers);
      mockChannelInviteFindMany.mockResolvedValue([]);
      mockUserFindMany.mockResolvedValue([]);
      mockAppMessageCount.mockResolvedValue(1);
      mockAppMessageFindMany.mockResolvedValue([preCutoffMessage]);
      mockAppEventLogFindFirst.mockResolvedValue({ usageSec: 5 });

      const state = await getConversationHydrationStateForShare({ shareToken: "token-snapshot" });

      expect(state?.conversation.title).toBe("Legacy Title");
    });
  });

  describe("share token rotation", () => {
    const updatedRecord = {
      id: "conv-a",
      sequenceNumber: 1,
      title: "Shared Room",
      status: "active",
      sessionKey: "session-a",
      selectedLanguages: ["en"],
      speechLanguages: ["en"],
      translationLanguagesLinked: true,
      pendingInviteeUserIds: [],
      createdAt: new Date("2026-04-12T08:00:00.000Z"),
      updatedAt: new Date("2026-04-12T08:00:00.000Z"),
      pausedAt: null,
    };

    function lastUpdateData(): Record<string, unknown> {
      const call = mockUpdateConversation.mock.calls.at(-1);
      return (call?.[0] as { data: Record<string, unknown> }).data;
    }

    beforeEach(() => {
      mockUpdateConversation.mockResolvedValue(updatedRecord);
      mockChannelMemberFindMany.mockResolvedValue([]);
      // The locked share transaction reads the room's current title via
      // findUniqueOrThrow to stamp the frozen sharedTitle snapshot.
      mockFindConversationUniqueOrThrow.mockResolvedValue({
        title: "Shared Room",
        pendingInviteeUserIds: [],
        userEditedTitleAt: null,
      });
    });

    it("mints a brand-new token when sharing is re-enabled after being turned off", async () => {
      mockFindConversationFirst.mockResolvedValue({
        id: "conv-a",
        shareToken: "old-revoked-token",
        shareEnabled: false,
      });

      await setConversationShareEnabled({ conversationId: "conv-a", userId: "user-1", enabled: true });

      const data = lastUpdateData();
      expect(data.shareEnabled).toBe(true);
      expect(typeof data.shareToken).toBe("string");
      // The whole point: the link people already have must stop working.
      expect(data.shareToken).not.toBe("old-revoked-token");
      expect((data.shareToken as string).length).toBeGreaterThanOrEqual(20);
      expect(data.sharedAt).toBeInstanceOf(Date);
      expect(data.sharedByUserId).toBe("user-1");
      // The title snapshot is frozen at (re-)enable time.
      expect(data.sharedTitle).toBe("Shared Room");
    });

    it("mints a token on the very first enable", async () => {
      mockFindConversationFirst.mockResolvedValue({
        id: "conv-a",
        shareToken: null,
        shareEnabled: false,
      });

      await setConversationShareEnabled({ conversationId: "conv-a", userId: "user-1", enabled: true });

      expect(typeof lastUpdateData().shareToken).toBe("string");
    });

    it("keeps the live token when the toggle is switched on while already enabled", async () => {
      mockFindConversationFirst.mockResolvedValue({
        id: "conv-a",
        shareToken: "live-token",
        shareEnabled: true,
      });

      await setConversationShareEnabled({ conversationId: "conv-a", userId: "user-1", enabled: true });

      const data = lastUpdateData();
      expect(data).not.toHaveProperty("shareToken");
      expect(data.shareEnabled).toBe(true);
      expect(data.sharedAt).toBeInstanceOf(Date);
    });

    it("mints a new token off the LOCKED read even if an earlier read said enabled (never re-arms the old token)", async () => {
      // Simulate the race: the unlocked authorize read still sees the room
      // enabled with its old token, but by the time we hold the row lock a
      // concurrent disable has committed (shareEnabled=false, shareToken=null).
      // The decision MUST follow the locked read and mint a fresh token, never
      // re-arm "old-token".
      mockFindConversationFirst.mockImplementation((args: { select?: Record<string, unknown> }) => {
        // The locked re-read is the one that selects shareToken/shareEnabled.
        if (args?.select && "shareToken" in args.select && "shareEnabled" in args.select) {
          return Promise.resolve({ id: "conv-a", shareToken: null, shareEnabled: false });
        }
        // The unlocked authorize read (select { id }) — pretend it still saw
        // the stale "enabled with old token" state.
        return Promise.resolve({ id: "conv-a", shareToken: "old-token", shareEnabled: true });
      });

      await setConversationShareEnabled({ conversationId: "conv-a", userId: "user-1", enabled: true });

      const data = lastUpdateData();
      expect(typeof data.shareToken).toBe("string");
      expect(data.shareToken).not.toBe("old-token");
      expect((data.shareToken as string).length).toBeGreaterThanOrEqual(20);
      expect(data.shareEnabled).toBe(true);
      // A FOR UPDATE row lock is taken before the locked re-read.
      expect(mockQueryRaw).toHaveBeenCalled();
    });

    it("freezes the sharer's own list title for an un-renamed multi-member room", async () => {
      // Stored title "대화 7" is never shown to members — each of them sees
      // the other members' names — so the link must carry what the sharer sees.
      mockFindConversationFirst.mockResolvedValue({ id: "conv-a", shareToken: null, shareEnabled: false });
      mockFindConversationUniqueOrThrow.mockResolvedValue({
        title: "대화 7",
        pendingInviteeUserIds: [],
        userEditedTitleAt: null,
      });
      mockChannelMemberFindMany.mockResolvedValue([
        { channelId: "conv-a", userId: "user-1", selectedLanguages: [], user: { name: "Aww", handle: "aww" } },
        { channelId: "conv-a", userId: "user-2", selectedLanguages: [], user: { name: "Q", handle: "q" } },
        { channelId: "conv-a", userId: "user-3", selectedLanguages: [], user: { name: "W", handle: "w" } },
      ]);

      await setConversationShareEnabled({ conversationId: "conv-a", userId: "user-1", enabled: true });

      expect(lastUpdateData().sharedTitle).toBe("Q, W");
    });

    it("keeps a manually renamed title for a multi-member room", async () => {
      mockFindConversationFirst.mockResolvedValue({ id: "conv-a", shareToken: null, shareEnabled: false });
      mockFindConversationUniqueOrThrow.mockResolvedValue({
        title: "Trip planning",
        pendingInviteeUserIds: [],
        userEditedTitleAt: new Date("2026-04-12T09:00:00.000Z"),
      });
      mockChannelMemberFindMany.mockResolvedValue([
        { channelId: "conv-a", userId: "user-1", selectedLanguages: [], user: { name: "Aww", handle: "aww" } },
        { channelId: "conv-a", userId: "user-2", selectedLanguages: [], user: { name: "Q", handle: "q" } },
      ]);

      await setConversationShareEnabled({ conversationId: "conv-a", userId: "user-1", enabled: true });

      expect(lastUpdateData().sharedTitle).toBe("Trip planning");
    });

    it("revokes the token (nulls it) when sharing is turned off", async () => {
      mockFindConversationFirst.mockResolvedValue({
        id: "conv-a",
        shareToken: "live-token",
        shareEnabled: true,
      });

      await setConversationShareEnabled({ conversationId: "conv-a", userId: "user-1", enabled: false });

      // Disable is a REVOKE: the token must be dropped so an old link can
      // never be silently re-armed by a later enable.
      expect(lastUpdateData()).toEqual({ shareEnabled: false, shareToken: null });
    });

    it("keeps the token when only the snapshot is refreshed", async () => {
      mockFindConversationFirst.mockResolvedValue({
        id: "conv-a",
        title: "Shared Room",
        pendingInviteeUserIds: [],
        userEditedTitleAt: null,
        shareToken: "live-token",
        shareEnabled: true,
      });

      await refreshConversationShareSnapshot({ conversationId: "conv-a", userId: "user-1" });

      const data = lastUpdateData();
      expect(data).not.toHaveProperty("shareToken");
      expect(data.sharedAt).toBeInstanceOf(Date);
      // Refresh re-freezes the title snapshot to the current title.
      expect(data.sharedTitle).toBe("Shared Room");
    });

    it("does not re-stamp a refresh when the locked read shows sharing was revoked", async () => {
      // Authorize read sees the room; the locked re-read shows a concurrent
      // disable already nulled the token and flipped the flag off. Refresh
      // must NOT silently re-stamp it back into a shareable state.
      mockFindConversationFirst.mockResolvedValue({
        id: "conv-a",
        title: "Shared Room",
        shareToken: null,
        shareEnabled: false,
      });

      const result = await refreshConversationShareSnapshot({ conversationId: "conv-a", userId: "user-1" });

      expect(result).toBeNull();
      expect(mockUpdateConversation).not.toHaveBeenCalled();
    });

    it("retries a token uniqueness collision instead of surfacing it", async () => {
      mockFindConversationFirst.mockResolvedValue({
        id: "conv-a",
        shareToken: null,
        shareEnabled: false,
      });
      mockUpdateConversation
        .mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError("duplicate share token", {
          code: "P2002",
          clientVersion: "test",
        }))
        .mockResolvedValueOnce(updatedRecord);

      const summary = await setConversationShareEnabled({
        conversationId: "conv-a",
        userId: "user-1",
        enabled: true,
      });

      expect(summary).not.toBeNull();
      expect(mockUpdateConversation).toHaveBeenCalledTimes(2);
      const [first, second] = mockUpdateConversation.mock.calls.map(
        (call) => (call[0] as { data: { shareToken?: string } }).data.shareToken,
      );
      expect(first).not.toBe(second);
    });

    it("stops resolving a rotated-away token for viewing and for joining", async () => {
      // Both lookups gate on shareToken AND shareEnabled, so a token that was
      // rotated away (or a disabled one) matches no row at all.
      mockFindConversationFirst.mockResolvedValue(null);

      await expect(getConversationHydrationStateForShare({ shareToken: "old-revoked-token" }))
        .resolves.toBeNull();
      expect(mockFindConversationFirst).toHaveBeenLastCalledWith(expect.objectContaining({
        where: expect.objectContaining({ shareToken: "old-revoked-token", shareEnabled: true }),
      }));

      await expect(joinConversationChannelViaShareToken({
        shareToken: "old-revoked-token",
        userId: "user-9",
      })).resolves.toBeNull();
      expect(mockFindConversationFirst).toHaveBeenLastCalledWith(expect.objectContaining({
        where: expect.objectContaining({ shareToken: "old-revoked-token", shareEnabled: true }),
      }));
    });
  });
});

describe("listConversationTranslationLanguagesBySessionKey", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockChannelMemberFindMany.mockResolvedValue([]);
    mockUserFindMany.mockResolvedValue([]);
  });

  it("returns the channel-wide languages and display language for a solo room", async () => {
    mockFindConversationFirst.mockResolvedValue({
      id: "conv-solo", selectedLanguages: ["ko", "en"], defaultDisplayLanguage: "ko", pendingInviteeUserIds: [],
    });
    mockChannelMemberFindMany.mockResolvedValue([
      { channelId: "conv-solo", userId: "user-1", selectedLanguages: ["ja"], displayLanguage: "ja", user: {} },
    ]);

    await expect(listConversationTranslationLanguagesBySessionKey("session-solo", "user-1"))
      .resolves.toEqual({ languages: ["ko", "en"], viewerDisplayLanguage: "ko" });
    expect(mockFindConversationFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { sessionKey: "session-solo", OR: [{ isDeleted: false }, { isDeleted: null }] },
    }));
  });

  it("returns the shared-room union around the viewer, including pending invitees, plus the viewer's display language", async () => {
    mockFindConversationFirst.mockResolvedValue({
      id: "conv-group", selectedLanguages: ["en"], defaultDisplayLanguage: "en", pendingInviteeUserIds: ["user-3"],
    });
    mockChannelMemberFindMany.mockResolvedValue([
      { channelId: "conv-group", userId: "user-1", selectedLanguages: ["ko", "en"], displayLanguage: "ko", user: {} },
      { channelId: "conv-group", userId: "user-2", selectedLanguages: ["ja", "en"], displayLanguage: "ja", user: {} },
      { channelId: "conv-group", userId: "user-4", selectedLanguages: ["fr"], displayLanguage: "fr", leftAt: new Date(), user: {} },
    ]);
    mockUserFindMany.mockResolvedValue([
      { id: "user-3", defaultConversationLanguages: ["zh-TW"], defaultDisplayLanguage: "zh-TW", primaryLanguages: [] },
    ]);

    await expect(listConversationTranslationLanguagesBySessionKey("session-group", "user-2"))
      .resolves.toEqual({ languages: ["ja", "en", "ko", "zh-TW"], viewerDisplayLanguage: "ja" });
    // Without a viewer (the upload job) the union keeps discovery order.
    await expect(listConversationTranslationLanguagesBySessionKey("session-group"))
      .resolves.toEqual({ languages: ["ko", "en", "ja", "zh-TW"], viewerDisplayLanguage: null });
  });

  it("returns nothing for an unknown or deleted room", async () => {
    mockFindConversationFirst.mockResolvedValue(null);
    await expect(listConversationTranslationLanguagesBySessionKey("missing", "user-1"))
      .resolves.toEqual({ languages: [], viewerDisplayLanguage: null });
    expect(mockChannelMemberFindMany).not.toHaveBeenCalled();
  });
});
