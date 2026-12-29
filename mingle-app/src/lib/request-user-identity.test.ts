import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const {
  mockEnsureTrackingContext,
  mockRecordTrackedUserActivity,
  mockUpsertTrackedUser,
  mockUserFindUnique,
} = vi.hoisted(() => ({
  mockEnsureTrackingContext: vi.fn(),
  mockRecordTrackedUserActivity: vi.fn(),
  mockUpsertTrackedUser: vi.fn(),
  mockUserFindUnique: vi.fn(),
}));

vi.mock("@/lib/app-analytics", () => ({
  ensureTrackingContext: mockEnsureTrackingContext,
  parseClientContext: vi.fn(() => ({})),
  recordTrackedUserActivity: mockRecordTrackedUserActivity,
  upsertTrackedUser: mockUpsertTrackedUser,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      findUnique: mockUserFindUnique,
    },
    appEventLog: {
      findFirst: vi.fn(),
    },
    appMessage: {
      findFirst: vi.fn(),
    },
  },
}));

import {
  forgetKnownUser,
  requestAllowsLegacyAnonymousUser,
  resolveOrCreateUserIdForRequest,
  resolveTrackingExternalUserId,
  resolveUserIdForTrackedWrite,
} from "@/lib/request-user-identity";

describe("request user identity", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    forgetKnownUser("user_session_real");
    mockEnsureTrackingContext.mockReturnValue({
      externalUserId: "anon_generated",
      sessionKey: "sess_generated",
    });
    mockRecordTrackedUserActivity.mockResolvedValue("user_session_real");
    mockUpsertTrackedUser.mockResolvedValue("user_legacy_anon");
  });

  it("uses the PostHog tracing distinct ID when the HashChat header is absent", () => {
    const request = new Request("https://mingle.example/api/conversations", {
      headers: { "x-posthog-distinct-id": "anon_posthog" },
    });

    expect(resolveTrackingExternalUserId(request)).toBe("anon_posthog");
  });

  it("allows anonymous ownership only for explicit 1.x API namespaces", () => {
    expect(requestAllowsLegacyAnonymousUser(new Request(
      "https://mingle.example/api/ios/v1.1.4/conversations",
    ))).toBe(true);
    expect(requestAllowsLegacyAnonymousUser(new Request(
      "https://mingle.example/api/android/v2.0.0/conversations",
    ))).toBe(false);
    expect(requestAllowsLegacyAnonymousUser(new Request(
      "https://mingle.example/api/conversations",
    ))).toBe(false);
    expect(requestAllowsLegacyAnonymousUser(new Request(
      "https://mingle.example/api/conversations",
      { headers: { "x-mingle-api-namespace": "ios/v1.1.4" } },
    ))).toBe(false);
    expect(requestAllowsLegacyAnonymousUser(new Request(
      "https://mingle.example/api/ios/v1.1.4/conversations",
      { headers: { "x-mingle-api-namespace": "ios/v2.0.0" } },
    ))).toBe(false);
  });

  it.each([
    "ios/v2.0.0", "ios/v2.0.1", "ios/v2.0.2", "ios/v2.0.3", "ios/v2.0.4", "ios/v2.1.0", "ios/v2.1.1",
    "android/v2.0.0", "android/v2.0.1", "android/v2.0.4", "android/v2.1.0", "android/v2.1.1",
  ])("preserves authenticated conversation ownership for installed clients: %s", async namespace => {
    mockUserFindUnique.mockResolvedValue({ id: "user_session_real" });
    const request = new NextRequest(`https://mingle.example/api/${namespace}/conversations`, {
      headers: { "x-mingle-user-id": "anon_device" },
    });

    const result = await resolveOrCreateUserIdForRequest({
      request,
      session: { user: { id: "user_session_real" } },
    });

    expect(result.userId).toBe("user_session_real");
    expect(mockUserFindUnique).toHaveBeenCalledTimes(1);
    expect(mockUserFindUnique).toHaveBeenCalledWith({
      where: { id: "user_session_real" },
      select: { id: true },
    });
    expect(mockUpsertTrackedUser).not.toHaveBeenCalled();
  });

  it("asks for an account once within a few seconds, and again once it was deleted", async () => {
    mockUserFindUnique.mockResolvedValue({ id: "user_session_real" });
    const read = () => resolveOrCreateUserIdForRequest({
      request: new NextRequest("https://mingle.example/api/ios/v2.0.0/conversations"),
      session: { user: { id: "user_session_real" } },
    });
    expect((await read()).userId).toBe("user_session_real");
    expect((await read()).userId).toBe("user_session_real");
    expect(mockUserFindUnique).toHaveBeenCalledTimes(1);

    forgetKnownUser("user_session_real");
    mockUserFindUnique.mockResolvedValue(null);
    expect((await read()).userId).toBe("");
    // An account that is not there is looked for every time.
    expect((await read()).userId).toBe("");
    expect(mockUserFindUnique).toHaveBeenCalledTimes(3);
  });

  it("looks an account up again after fifteen seconds", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      mockUserFindUnique.mockResolvedValue({ id: "user_session_real" });
      const read = () => resolveOrCreateUserIdForRequest({
        request: new NextRequest("https://mingle.example/api/ios/v2.0.0/conversations"),
        session: { user: { id: "user_session_real" } },
      });
      await read();
      vi.setSystemTime(Date.now() + 14_000);
      await read();
      expect(mockUserFindUnique).toHaveBeenCalledTimes(1);
      vi.setSystemTime(Date.now() + 1_000);
      await read();
      expect(mockUserFindUnique).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("fails closed when a session references a missing account", async () => {
    mockUserFindUnique.mockResolvedValue(null);
    const request = new NextRequest("https://mingle.example/api/ios/v2.0.0/conversations", {
      headers: { "x-mingle-user-id": "anon_device" },
    });

    const result = await resolveOrCreateUserIdForRequest({
      request,
      session: { user: { id: "deleted_account" } },
    });

    expect(result.userId).toBe("");
    expect(mockUpsertTrackedUser).not.toHaveBeenCalled();
  });

  it.each([null, { user: { id: "other_account" } }])("rejects queued writes belonging to a different session: %j", async session => {
    const request = new NextRequest("https://mingle.example/api/ios/v2.0.3/conversations/room", {
      headers: { "x-mingle-expected-account-id": "original_account", "x-mingle-user-id": "anon_device" },
    });
    expect((await resolveOrCreateUserIdForRequest({ request, session })).userId).toBe("");
    expect(await resolveUserIdForTrackedWrite({ request, session, tracking: {} as never, clientContext: {} as never })).toBe("");
    expect(mockUserFindUnique).not.toHaveBeenCalled();
    expect(mockUpsertTrackedUser).not.toHaveBeenCalled();
    expect(mockRecordTrackedUserActivity).not.toHaveBeenCalled();
  });

  it("accepts an expected-account precondition only with its authenticated session", async () => {
    mockUserFindUnique.mockResolvedValue({ id: "original_account" });
    const request = new NextRequest("https://mingle.example/api/ios/v2.0.3/conversations/room", {
      headers: { "x-mingle-expected-account-id": "original_account" },
    });
    expect((await resolveOrCreateUserIdForRequest({ request, session: { user: { id: "original_account" } } })).userId).toBe("original_account");
  });

  it("rejects current conversation ownership while the session is missing", async () => {
    const request = new NextRequest("https://mingle.example/api/ios/v2.0.0/conversations", {
      headers: { "x-mingle-user-id": "anon_device" },
    });

    const result = await resolveOrCreateUserIdForRequest({ request, session: null });

    expect(result.userId).toBe("");
    expect(mockUserFindUnique).not.toHaveBeenCalled();
    expect(mockUpsertTrackedUser).not.toHaveBeenCalled();
  });

  it("updates canonical account telemetry without upserting by tracking id", async () => {
    mockUserFindUnique.mockResolvedValue({ id: "user_session_real" });
    const request = new NextRequest("https://mingle.example/api/ios/v2.0.0/log/client-event");
    const tracking = { externalUserId: "anon_device", sessionKey: "sess_123" } as never;
    const clientContext = {} as never;

    const userId = await resolveUserIdForTrackedWrite({
      request,
      session: { user: { id: "user_session_real" } },
      tracking,
      clientContext,
    });

    expect(userId).toBe("user_session_real");
    expect(mockRecordTrackedUserActivity).toHaveBeenCalledWith({
      userId: "user_session_real",
      tracking,
      clientContext,
    });
    expect(mockUpsertTrackedUser).not.toHaveBeenCalled();
  });

  it("keeps legacy anonymous tracked writes compatible", async () => {
    const request = new NextRequest("https://mingle.example/api/ios/v1.1.4/log/client-event");
    const tracking = { externalUserId: "anon_device", sessionKey: "sess_123" } as never;
    const clientContext = {} as never;

    const userId = await resolveUserIdForTrackedWrite({
      request,
      session: null,
      tracking,
      clientContext,
    });

    expect(userId).toBe("user_legacy_anon");
    expect(mockUpsertTrackedUser).toHaveBeenCalledWith({ tracking, clientContext });
  });

  it("does not create a tracked user for a current unauthenticated write", async () => {
    const request = new NextRequest("https://mingle.example/api/ios/v2.0.0/log/client-event");

    const userId = await resolveUserIdForTrackedWrite({
      request,
      session: null,
      tracking: {} as never,
      clientContext: {} as never,
    });

    expect(userId).toBe("");
    expect(mockRecordTrackedUserActivity).not.toHaveBeenCalled();
    expect(mockUpsertTrackedUser).not.toHaveBeenCalled();
  });
});
