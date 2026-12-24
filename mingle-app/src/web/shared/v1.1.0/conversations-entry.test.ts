import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { listMock, profileMock, userMock, sessionMock } = vi.hoisted(() => ({
  listMock: vi.fn(), profileMock: vi.fn(), userMock: vi.fn(), sessionMock: vi.fn(),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next-auth", () => ({ getServerSession: sessionMock }));
vi.mock("@/components/conversation-list", () => ({ default: () => null }));
vi.mock("@/lib/app-conversations", () => ({ listRecentConversationChannelsForUser: listMock }));
vi.mock("@/server/user-profile", () => ({ getUserProfile: profileMock }));
vi.mock("@/lib/auth-options", () => ({ getAuthOptions: () => ({}), isAppleOAuthConfigured: () => true, isGoogleOAuthConfigured: () => true }));
vi.mock("@/lib/request-user-identity", () => ({
  findUserIdForIdentity: userMock,
  normalizeSessionUserIdentity: () => ({ id: "me" }),
  sanitizeRequestIdentityValue: () => "",
}));

import V110ConversationsEntry from "@/web/shared/v1.1.0/conversations-entry";
import { PAGE_DATA_WAIT_MS } from "@/server/page-data-in-time";

const NATIVE = { nativeUi: "1", apiNamespace: "ios/v2.6.5" };
const ROOMS = [{ id: "roomA" }];

async function propsOf(searchParams: Record<string, string>) {
  const element = await V110ConversationsEntry({ locale: "ko", searchParams });
  return element.props as Record<string, unknown>;
}

describe("the chat list page", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    sessionMock.mockResolvedValue({ user: { id: "me" } });
    userMock.mockResolvedValue("me");
    listMock.mockReset().mockResolvedValue({ conversations: ROOMS, partial: true });
    profileMock.mockResolvedValue({ nationality: "ko", primaryLanguages: ["ko"], defaultConversationLanguages: ["ko", "en"] });
  });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it("carries the member's rooms and languages when they are there in time", async () => {
    expect(await propsOf(NATIVE)).toMatchObject({
      initialConversations: ROOMS,
      initialConversationsRequireRefresh: false,
      initialPrimaryLanguage: "ko",
      initialPrimaryLanguages: ["ko"],
      initialDefaultConversationLanguages: ["ko", "en"],
    });
  });

  it("goes out without them when they are late: going back to it stood on a white screen for 13 s (2026-12-24)", async () => {
    listMock.mockImplementation(() => new Promise((resolve) => { setTimeout(() => resolve({ conversations: ROOMS, partial: true }), 13_000); }));
    const props = propsOf({ ...NATIVE, conversation: "roomA" });
    await vi.advanceTimersByTimeAsync(PAGE_DATA_WAIT_MS);
    expect(await props).toMatchObject({
      initialConversations: [],
      // The list then shows what the phone has kept, and asks the API.
      initialConversationsRequireRefresh: true,
      initialConversationIdToOpen: "roomA",
      initialPrimaryLanguage: null,
      initialPrimaryLanguages: [],
      initialDefaultConversationLanguages: [],
    });
  });

  it("counts the look-up of the member in that time too", async () => {
    userMock.mockImplementation(() => new Promise((resolve) => { setTimeout(() => resolve("me"), 5_000); }));
    const props = propsOf(NATIVE);
    await vi.advanceTimersByTimeAsync(PAGE_DATA_WAIT_MS);
    expect(await props).toMatchObject({ initialConversations: [], initialConversationsRequireRefresh: true });
  });

  it("goes out without them when the database cannot be reached", async () => {
    listMock.mockRejectedValue(new Error("Can't reach database server"));
    expect(await propsOf(NATIVE)).toMatchObject({ initialConversations: [], initialConversationsRequireRefresh: true });
  });

  it("asks nothing for the tab bar's page, and has no rooms for someone signed out", async () => {
    expect(await propsOf({ ...NATIVE, nativeTabRoot: "1" })).toMatchObject({ initialConversationsRequireRefresh: true });
    expect(listMock).not.toHaveBeenCalled();
    userMock.mockResolvedValue(null);
    expect(await propsOf(NATIVE)).toMatchObject({ initialConversations: [], initialConversationsRequireRefresh: false });
    expect(listMock).not.toHaveBeenCalled();
  });
});
