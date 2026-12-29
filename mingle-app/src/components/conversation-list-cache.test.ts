import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ConversationChannelSummary } from "@/lib/app-conversations";

type ConversationListCacheModule = typeof import("@/components/conversation-list-cache");

function createStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear() {
      values.clear();
    },
    getItem(key: string) {
      return values.get(key) ?? null;
    },
    key(index: number) {
      return [...values.keys()][index] ?? null;
    },
    removeItem(key: string) {
      values.delete(key);
    },
    setItem(key: string, value: string) {
      values.set(key, value);
    },
  };
}

function buildConversation(): ConversationChannelSummary {
  return {
    id: "conv-1",
    sequenceNumber: 1,
    title: "Team sync",
    status: "paused",
    sessionKey: "session-1",
    isMultiMember: false,
    isBlockedCounterpart: false,
    otherMembers: [],
    messageCount: 431,
    selectedLanguages: ["ko", "en"],
    speechLanguages: ["ko", "en"],
    translationLanguagesLinked: true,
    latestMessagePreview: "See you tomorrow",
    latestMessageAt: "2026-08-15T12:10:00.000Z",
    latestSpeaker: "speaker-2",
    latestSpeakerAvatarSeed: "avatar-seed-2",
    latestSpeakerAvatarIndex: 7,
    createdAt: "2026-08-14T01:00:00.000Z",
    updatedAt: "2026-08-15T12:10:00.000Z",
    pausedAt: "2026-08-15T12:11:00.000Z",
    shareToken: null,
    shareEnabled: false,
  };
}

describe("conversation list cache", () => {
  let cache: ConversationListCacheModule;
  let localStorage: Storage;
  let sessionStorage: Storage;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-15T12:30:00.000Z"));
    localStorage = createStorage();
    sessionStorage = createStorage();
    vi.stubGlobal("window", {
      localStorage,
      sessionStorage,
    });
    vi.resetModules();
    cache = await import("@/components/conversation-list-cache");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("keeps every visible conversation-row field and local STT stats", () => {
    const identity = {
      apiNamespace: "ios/v2.0.0",
      authenticatedUserId: "user-1",
    };
    const conversation = buildConversation();
    const localStats = {
      "conv-1": {
        usageSec: 3_721,
        messageCount: 433,
      },
    };

    cache.writeConversationListCache(identity, [conversation], localStats);

    expect(cache.readConversationListMemoryCache(identity)).toEqual({
      savedAt: Date.now(),
      conversations: [conversation],
      localStats,
    });
  });

  it("uses a complete warm snapshot as the first render instead of a loading state", () => {
    const conversation = buildConversation();
    const warmSnapshot = {
      savedAt: Date.now(),
      conversations: [conversation],
      localStats: {
        "conv-1": { usageSec: 3_721, messageCount: 433 },
      },
    };

    expect(cache.resolveConversationListInitialState({
      initialConversations: [],
      initialConversationsRequireRefresh: true,
      warmSnapshot,
    })).toEqual({
      conversations: [conversation],
      localStats: warmSnapshot.localStats,
      hasSnapshot: true,
      timeLabelsReady: true,
    });
  });

  it("puts the page's latest rooms over the kept list instead of showing only those", () => {
    const old = { ...buildConversation(), title: "old name" };
    const state = cache.resolveConversationListInitialState({
      initialConversations: [{ ...old, title: "new name" }],
      initialConversationsRequireRefresh: false,
      warmSnapshot: { savedAt: Date.now(), conversations: [old, { ...old, id: "conv-older" }], localStats: {} },
    });
    expect(state.conversations.map((entry) => [entry.id, entry.title]).sort()).toEqual([["conv-1", "new name"], ["conv-older", "old name"]]);
  });

  it("does not take the room the screen before opened for the list", () => {
    const handedOverRoom = { ...buildConversation(), id: "conv-new" };
    const alone = cache.resolveConversationListInitialState({
      initialConversations: [], initialConversationsRequireRefresh: true, warmSnapshot: null, handedOverRoom,
    });
    // The room can open at once, while the list says it is still loading.
    expect(alone.conversations).toEqual([handedOverRoom]);
    expect(alone.hasSnapshot).toBe(false);
    const kept = cache.resolveConversationListInitialState({
      initialConversations: [], initialConversationsRequireRefresh: true, handedOverRoom,
      warmSnapshot: { savedAt: Date.now(), conversations: [buildConversation()], localStats: {} },
    });
    expect(kept.conversations.map((entry) => entry.id).sort()).toEqual(["conv-1", "conv-new"]);
    expect(kept.hasSnapshot).toBe(true);
  });

  it("keeps the latest rooms when the whole list does not fit on the phone", async () => {
    const identity = { apiNamespace: "ios/v2.0.0", authenticatedUserId: "user-1" };
    const store = localStorage.setItem;
    localStorage.setItem = (key, value) => {
      if (value.length > 100_000) throw new Error("QuotaExceededError");
      store(key, value);
    };
    const rooms = Array.from({ length: 700 }, (_, index) => ({
      ...buildConversation(), id: `conv-${index}`, latestMessageAt: new Date(Date.now() - index * 60_000).toISOString(),
    }));
    cache.writeConversationListCache(identity, rooms, {});
    expect(cache.readConversationListMemoryCache(identity)?.conversations).toHaveLength(700);
    vi.resetModules();
    const restarted: ConversationListCacheModule = await import("@/components/conversation-list-cache");
    const kept = restarted.readConversationListCache(identity)?.conversations ?? [];
    expect(kept).toHaveLength(100);
    expect(kept.some((room) => room.id === "conv-0")).toBe(true);
    expect(kept.some((room) => room.id === "conv-699")).toBe(false);
  });

  it("drops one unreadable room, not the whole kept list", () => {
    const identity = { apiNamespace: "ios/v2.0.0", authenticatedUserId: "user-1" };
    const broken = { ...buildConversation(), id: "broken", selectedLanguages: null } as unknown as ConversationChannelSummary;
    cache.writeConversationListCache(identity, [buildConversation(), broken], {});
    expect(cache.readConversationListCache(identity)?.conversations.map((entry) => entry.id)).toEqual(["conv-1"]);
  });

  it("treats a cached empty list as a valid first-render snapshot", () => {
    expect(cache.resolveConversationListInitialState({
      initialConversations: [],
      initialConversationsRequireRefresh: true,
      warmSnapshot: {
        savedAt: Date.now(),
        conversations: [],
        localStats: {},
      },
    })).toEqual({
      conversations: [],
      localStats: {},
      hasSnapshot: true,
      timeLabelsReady: true,
    });
  });

  it("restores the snapshot from durable local storage after the module memory is recreated", async () => {
    const identity = {
      apiNamespace: "android/v2.0.0",
      authenticatedUserId: "user-2",
    };
    const conversation = buildConversation();
    cache.writeConversationListCache(identity, [conversation], {
      "conv-1": { usageSec: 120, messageCount: 431 },
    });

    vi.resetModules();
    const reloadedCache = await import("@/components/conversation-list-cache");

    expect(reloadedCache.readConversationListMemoryCache(identity)).toBeNull();
    expect(reloadedCache.readConversationListCache(identity)).toEqual({
      savedAt: Date.now(),
      conversations: [conversation],
      localStats: {
        "conv-1": { usageSec: 120, messageCount: 431 },
      },
    });
  });

  it("migrates a valid legacy session snapshot into durable local storage", async () => {
    const identity = {
      apiNamespace: "ios/v2.0.0",
      authenticatedUserId: "user-session-migration",
    };
    cache.writeConversationListCache(identity, [buildConversation()], {});
    const storageKey = localStorage.key(0);
    expect(storageKey).not.toBeNull();
    const serialized = localStorage.getItem(storageKey!);
    localStorage.removeItem(storageKey!);
    sessionStorage.setItem(storageKey!, serialized!);

    vi.resetModules();
    const reloadedCache = await import("@/components/conversation-list-cache");

    expect(reloadedCache.readConversationListCache(identity)?.conversations).toEqual([buildConversation()]);
    expect(localStorage.getItem(storageKey!)).toBe(serialized);
  });

  it("separates snapshots by authenticated user and API namespace", () => {
    const conversation = buildConversation();
    cache.writeConversationListCache({
      apiNamespace: "ios/v2.0.0",
      authenticatedUserId: "user-a",
    }, [conversation], {});

    expect(cache.readConversationListMemoryCache({
      apiNamespace: "ios/v2.0.0",
      authenticatedUserId: "user-b",
    })).toBeNull();
    expect(cache.readConversationListMemoryCache({
      apiNamespace: "ios/v1.1.4",
      authenticatedUserId: "user-a",
    })).toBeNull();
  });

  it("drops a stale stored snapshot instead of retaining it indefinitely", async () => {
    const identity = {
      apiNamespace: "ios/v2.0.0",
      authenticatedUserId: "user-stale",
    };
    cache.writeConversationListCache(identity, [buildConversation()], {});
    expect(localStorage.length).toBe(1);

    vi.setSystemTime(new Date("2026-08-23T12:30:00.000Z"));
    vi.resetModules();
    const reloadedCache = await import("@/components/conversation-list-cache");

    expect(reloadedCache.readConversationListCache(identity)).toBeNull();
    expect(localStorage.length).toBe(0);
  });

  // Owner, 2026-12-02: the badge said 1 on the home tab, the conversations tab
  // opened on an older snapshot (badge gone, nothing new), then the message came.
  it("keeps the unread badge's fresh list as the conversations tab's snapshot", () => {
    const identity = { apiNamespace: "ios/v2.0.0", authenticatedUserId: "user-1" };
    const old = buildConversation();
    cache.writeConversationListCache(identity, [old], { "conv-1": { usageSec: 60, messageCount: 5 } });

    const fresh = { ...old, latestMessagePreview: "New one", unreadMessageCount: 1 };
    expect(cache.rememberConversationListFromBadge(identity, [fresh])).toBe(true);
    const kept = cache.readConversationListMemoryCache(identity);
    expect(kept?.conversations).toEqual([fresh]);
    // The rooms' local stats are carried over.
    expect(kept?.localStats).toEqual({ "conv-1": { usageSec: 60, messageCount: 5 } });

    // The latest rooms only: the others stay, and the whole list is still to be asked for.
    const older = { ...fresh, id: "conv-older" };
    cache.writeConversationListCache(identity, [fresh, older], {});
    expect(cache.isWholeConversationListDue({ ...identity, authenticatedUserId: "someone-else" })).toBe(true);
    expect(cache.rememberConversationListFromBadge(identity, [fresh], true)).toBe(true);
    expect(cache.readConversationListMemoryCache(identity)?.conversations.map((entry) => entry.id).sort()).toEqual(["conv-1", "conv-older"]);
    expect(cache.rememberConversationListFromBadge(identity, [fresh])).toBe(true);
    expect(cache.isWholeConversationListDue(identity)).toBe(false);

    // An error body or a malformed row never replaces the snapshot.
    expect(cache.rememberConversationListFromBadge(identity, undefined)).toBe(false);
    expect(cache.rememberConversationListFromBadge(identity, [{ id: 1 }])).toBe(false);
    expect(cache.readConversationListMemoryCache(identity)?.conversations).toEqual([fresh]);
  });
});

describe("the 1:1 room the phone already has", () => {
  let cache: ConversationListCacheModule;
  const identity = { apiNamespace: "ios/v2.6.6", authenticatedUserId: "me" };
  const room = (id: string, over: Partial<ConversationChannelSummary> = {}): ConversationChannelSummary => ({
    ...buildConversation(),
    id,
    otherMembers: [{ userId: "mina", name: "Mina", image: null, imageCropScale: null, imageCropX: null, imageCropY: null }],
    ...over,
  });

  beforeEach(async () => {
    vi.resetModules();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-29T14:00:00.000Z"));
    vi.stubGlobal("window", { localStorage: createStorage(), sessionStorage: createStorage() });
    cache = await import("@/components/conversation-list-cache");
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("is the one written in last", () => {
    cache.rememberConversationListFromBadge(identity, [
      room("old", { latestMessageAt: "2026-12-01T00:00:00.000Z" }),
      room("new", { latestMessageAt: "2026-12-28T00:00:00.000Z" }),
      room("group", { otherMembers: [...room("x").otherMembers, { ...room("x").otherMembers[0], userId: "leo" }] }),
    ], true);
    expect(cache.findKnownDirectRoom(identity, "mina")?.id).toBe("new");
    expect(cache.findKnownDirectRoom(identity, "leo")).toBeNull();
    expect(cache.findKnownDirectRoom({ ...identity, authenticatedUserId: "someone-else" }, "mina")).toBeNull();
  });

  it("is left to the server when a block or an open room is among them", () => {
    cache.rememberConversationListFromBadge(identity, [room("a", { isBlockedCounterpart: true })], true);
    expect(cache.findKnownDirectRoom(identity, "mina")).toBeNull();
    cache.rememberConversationListFromBadge(identity, [room("a"), room("b", { isPublic: true })], true);
    expect(cache.findKnownDirectRoom(identity, "mina")).toBeNull();
  });

  it("is not taken from an old answer, nor from a list kept from an earlier visit", () => {
    // Kept on the phone, but the server has said nothing about it in this visit.
    cache.writeConversationListCache(identity, [room("a")], {});
    expect(cache.findKnownDirectRoom(identity, "mina")).toBeNull();
    cache.rememberConversationListFromBadge(identity, [room("a")], true);
    expect(cache.findKnownDirectRoom(identity, "mina")?.id).toBe("a");
    vi.setSystemTime(new Date("2026-12-29T14:10:01.000Z"));
    expect(cache.findKnownDirectRoom(identity, "mina")).toBeNull();
  });

  it("is gone when the whole list no longer has it", () => {
    cache.rememberConversationListFromBadge(identity, [room("a")], true);
    cache.rememberConversationListFromBadge(identity, [room("b", { otherMembers: [] })], false);
    expect(cache.findKnownDirectRoom(identity, "mina")).toBeNull();
  });
});
