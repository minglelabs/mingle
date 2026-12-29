"use client";

import { getOrCreateTrackingUserId } from "@/components/LivePhoneDemo/realtime-storage";
import { compareConversationRecency, mergeConversationLists } from "@/components/conversation-list.logic";
import type { ConversationChannelSummary } from "@/lib/app-conversations";

const CONVERSATION_LIST_CACHE_KEY_PREFIX = "mingle:conversation-list-cache:v2";
const CONVERSATION_LIST_CACHE_MAX_STALE_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/** Kept when the whole list does not fit in the phone's storage: the first ones, the latest. */
const CONVERSATION_LIST_CACHE_FALLBACK_ROOMS = 100;

export type CachedConversationLocalStats = {
  usageSec: number;
  messageCount: number;
};

export type ConversationListCacheIdentity = {
  apiNamespace: string;
  authenticatedUserId?: string;
  externalUserId?: string;
};

export type ConversationListCacheRecord = {
  savedAt: number;
  conversations: ConversationChannelSummary[];
  localStats: Record<string, CachedConversationLocalStats>;
};

export type ConversationListInitialState = {
  conversations: ConversationChannelSummary[];
  localStats: Record<string, CachedConversationLocalStats>;
  hasSnapshot: boolean;
  timeLabelsReady: boolean;
};

const conversationListMemoryCache = new Map<string, ConversationListCacheRecord>();

export function resolveConversationListInitialState(args: {
  initialConversations: ConversationChannelSummary[];
  initialConversationsRequireRefresh: boolean;
  warmSnapshot: ConversationListCacheRecord | null;
  /** The room the screen before opened. It is on the list, but one room is not the list. */
  handedOverRoom?: ConversationChannelSummary | null;
}): ConversationListInitialState {
  const { warmSnapshot } = args;
  // The page brings the latest rooms only: the others stay from the snapshot.
  const listed = warmSnapshot
    ? mergeConversationLists(warmSnapshot.conversations, args.initialConversations)
    : args.initialConversations;
  const { handedOverRoom } = args;
  const conversations = handedOverRoom && !listed.some((conversation) => conversation.id === handedOverRoom.id)
    ? mergeConversationLists(listed, [handedOverRoom])
    : listed;

  return {
    conversations,
    localStats: warmSnapshot?.localStats ?? {},
    hasSnapshot: listed.length > 0
      || warmSnapshot !== null
      || !args.initialConversationsRequireRefresh,
    timeLabelsReady: warmSnapshot !== null,
  };
}

function normalizeCacheIdentity(identity: ConversationListCacheIdentity): string {
  const authenticatedUserId = (identity.authenticatedUserId || "").trim();
  if (authenticatedUserId) {
    return `user:${authenticatedUserId}`;
  }

  const externalUserId = (identity.externalUserId || "").trim() || getOrCreateTrackingUserId();
  return `tracking:${externalUserId}`;
}

function buildConversationListCacheKey(identity: ConversationListCacheIdentity): string {
  const namespace = identity.apiNamespace.trim() || "default";
  return `${CONVERSATION_LIST_CACHE_KEY_PREFIX}:${encodeURIComponent(namespace)}:${encodeURIComponent(normalizeCacheIdentity(identity))}`;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isNullableString(value: unknown): value is string | null | undefined {
  return value === null || typeof value === "undefined" || typeof value === "string";
}

function isNullableInteger(value: unknown): value is number | null | undefined {
  return value === null
    || typeof value === "undefined"
    || (typeof value === "number" && Number.isInteger(value));
}

function isCachedConversationSummary(value: unknown): value is ConversationChannelSummary {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;

  const candidate = value as Partial<ConversationChannelSummary>;
  return typeof candidate.id === "string"
    && typeof candidate.sequenceNumber === "number"
    && Number.isInteger(candidate.sequenceNumber)
    && typeof candidate.title === "string"
    && typeof candidate.sessionKey === "string"
    && (candidate.status === "active" || candidate.status === "paused")
    && isStringArray(candidate.selectedLanguages)
    && isStringArray(candidate.speechLanguages)
    && typeof candidate.translationLanguagesLinked === "boolean"
    && isNullableString(candidate.latestMessagePreview)
    && isNullableString(candidate.latestMessageAt)
    && isNullableString(candidate.latestSpeaker)
    && isNullableString(candidate.latestSpeakerAvatarSeed)
    && isNullableInteger(candidate.latestSpeakerAvatarIndex)
    && (
      typeof candidate.messageCount === "undefined"
      || (typeof candidate.messageCount === "number" && Number.isFinite(candidate.messageCount))
    )
    && typeof candidate.createdAt === "string"
    && typeof candidate.updatedAt === "string"
    && (candidate.pausedAt === null || typeof candidate.pausedAt === "string");
}

function normalizeStatsValue(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
}

function normalizeLocalStats(
  value: unknown,
  conversations: ConversationChannelSummary[],
): Record<string, CachedConversationLocalStats> {
  const source = value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  const normalized: Record<string, CachedConversationLocalStats> = {};

  for (const conversation of conversations) {
    const candidate = source[conversation.id];
    const stats = candidate && typeof candidate === "object" && !Array.isArray(candidate)
      ? candidate as Partial<CachedConversationLocalStats>
      : {};
    normalized[conversation.id] = {
      usageSec: normalizeStatsValue(stats.usageSec),
      messageCount: normalizeStatsValue(stats.messageCount),
    };
  }

  return normalized;
}

function normalizeCacheRecord(value: unknown, now = Date.now()): ConversationListCacheRecord | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;

  const candidate = value as Partial<ConversationListCacheRecord>;
  if (
    typeof candidate.savedAt !== "number"
    || !Number.isFinite(candidate.savedAt)
    || candidate.savedAt > now + 60_000
    || now - candidate.savedAt > CONVERSATION_LIST_CACHE_MAX_STALE_AGE_MS
    || !Array.isArray(candidate.conversations)
  ) {
    return null;
  }

  // One room that cannot be read must not cost the others.
  const conversations = candidate.conversations.filter(isCachedConversationSummary);
  if (conversations.length === 0 && candidate.conversations.length > 0) return null;
  return {
    savedAt: candidate.savedAt,
    conversations,
    localStats: normalizeLocalStats(candidate.localStats, conversations),
  };
}

export function readConversationListMemoryCache(
  identity: ConversationListCacheIdentity,
): ConversationListCacheRecord | null {
  if (typeof window === "undefined") return null;

  const storageKey = buildConversationListCacheKey(identity);
  const cached = normalizeCacheRecord(conversationListMemoryCache.get(storageKey));
  if (cached) return cached;

  conversationListMemoryCache.delete(storageKey);
  return null;
}

export function readConversationListCache(
  identity: ConversationListCacheIdentity,
): ConversationListCacheRecord | null {
  if (typeof window === "undefined") return null;

  const storageKey = buildConversationListCacheKey(identity);
  const memoryCached = readConversationListMemoryCache(identity);
  if (memoryCached) return memoryCached;

  const storageNames = ["localStorage", "sessionStorage"] as const;
  for (const storageName of storageNames) {
    try {
      const storage = window[storageName];
      const rawValue = storage.getItem(storageKey);
      if (!rawValue) continue;

      const cached = normalizeCacheRecord(JSON.parse(rawValue));
      if (!cached) {
        storage.removeItem(storageKey);
        continue;
      }

      conversationListMemoryCache.set(storageKey, cached);
      if (storageName === "sessionStorage") {
        try {
          window.localStorage.setItem(storageKey, JSON.stringify(cached));
        } catch {
          // Keep using the valid session snapshot when durable storage is restricted.
        }
      }
      return cached;
    } catch {
      // Try the next browser storage tier.
    }
  }

  return null;
}

function latestRoomsRecord(record: ConversationListCacheRecord): ConversationListCacheRecord {
  const conversations = [...record.conversations]
    .sort(compareConversationRecency)
    .slice(0, CONVERSATION_LIST_CACHE_FALLBACK_ROOMS);
  return { ...record, conversations, localStats: normalizeLocalStats(record.localStats, conversations) };
}

export function writeConversationListCache(
  identity: ConversationListCacheIdentity,
  conversations: ConversationChannelSummary[],
  localStats: Record<string, CachedConversationLocalStats>,
): void {
  if (typeof window === "undefined") return;

  const storageKey = buildConversationListCacheKey(identity);
  const cached: ConversationListCacheRecord = {
    savedAt: Date.now(),
    conversations,
    localStats: normalizeLocalStats(localStats, conversations),
  };
  conversationListMemoryCache.set(storageKey, cached);

  // Hundreds of rooms may not fit beside the messages kept on the phone. With
  // nothing kept, the next opening of the list started from an empty screen.
  const records = conversations.length > CONVERSATION_LIST_CACHE_FALLBACK_ROOMS
    ? [cached, latestRoomsRecord(cached)]
    : [cached];
  for (const storageName of ["localStorage", "sessionStorage"] as const) {
    for (const record of records) {
      try {
        window[storageName].setItem(storageKey, JSON.stringify(record));
        return;
      } catch {
        // Too big, or this storage is restricted: a shorter list, then the other storage.
      }
    }
  }
  // The in-memory snapshot still keeps tab re-entry warm when browser storage is restricted.
}

/**
 * The tab bar's unread badge loads the same list the conversations tab shows.
 * Its answer is kept as that tab's snapshot too (owner, 2026-12-02: the badge
 * said 1 on the home tab, then the conversations tab opened on an older
 * snapshot with nothing new, the badge went away, and the message showed up a
 * moment later). The rooms' local stats are carried over from the snapshot
 * already kept. Anything that is not a list of rooms is ignored.
 */
export function rememberConversationListFromBadge(
  identity: ConversationListCacheIdentity,
  conversations: unknown,
  /** The answer has the latest rooms only: the others stay as they were kept. */
  partial = false,
): boolean {
  if (typeof window === "undefined") return false;
  if (!Array.isArray(conversations) || !conversations.every(isCachedConversationSummary)) return false;
  const previous = readConversationListCache(identity);
  writeConversationListCache(
    identity,
    partial && previous ? mergeConversationLists(previous.conversations, conversations) : conversations,
    previous?.localStats ?? {},
  );
  noteRoomsFromServer(identity, conversations, partial);
  if (!partial) markWholeConversationListLoaded(identity);
  return true;
}

/** How long an answer of the server about a room is good for opening that room without asking again. */
const KNOWN_ROOM_MS = 10 * 60_000;
const roomToldAt = new Map<string, Map<string, number>>();

/** `partial`: the latest rooms only; else these are all of them, and one that is missing is gone. */
export function noteRoomsFromServer(
  identity: ConversationListCacheIdentity,
  conversations: readonly ConversationChannelSummary[],
  partial: boolean,
): void {
  const key = buildConversationListCacheKey(identity);
  const told = partial ? roomToldAt.get(key) ?? new Map<string, number>() : new Map<string, number>();
  const now = Date.now();
  for (const conversation of conversations) told.set(conversation.id, now);
  roomToldAt.set(key, told);
}

/**
 * The 1:1 room with this person when the phone has it, so "message" opens it at
 * once: it waited for the server to look the room up, seconds on a slow
 * network (owner, 2026-12-29). The same choice as findOrCreateDirectConversation:
 * exactly the two of them, the one written in last. Null whenever only the
 * server can tell (a block, an open room, an answer that is too old).
 */
export function findKnownDirectRoom(
  identity: ConversationListCacheIdentity,
  targetUserId: string,
): ConversationChannelSummary | null {
  const told = typeof window === "undefined" ? undefined : roomToldAt.get(buildConversationListCacheKey(identity));
  if (!told || !targetUserId) return null;
  const rooms = (readConversationListMemoryCache(identity)?.conversations ?? []).filter((conversation) => (
    conversation.otherMembers?.length === 1 && conversation.otherMembers[0].userId === targetUserId
  ));
  const latest = [...rooms].sort(compareConversationRecency)[0];
  if (!latest) return null;
  const isPlain = rooms.every((room) => (
    !room.isBlockedCounterpart && !room.isPublic && !room.isVoiceRoom && !room.isDuoCall
    && Date.now() - (told.get(room.id) ?? 0) <= KNOWN_ROOM_MS
  ));
  return isPlain ? latest : null;
}

/** How long the whole list is good for while the latest rooms are refreshed all the time. */
export const WHOLE_CONVERSATION_LIST_REUSE_MS = 10 * 60_000;
const wholeListLoadedAt = new Map<string, number>();

export function markWholeConversationListLoaded(identity: ConversationListCacheIdentity): void {
  wholeListLoadedAt.set(buildConversationListCacheKey(identity), Date.now());
}

/** Whether the rooms beyond the latest ones have to be asked for (again). */
export function isWholeConversationListDue(identity: ConversationListCacheIdentity): boolean {
  const loadedAt = wholeListLoadedAt.get(buildConversationListCacheKey(identity));
  return loadedAt === undefined || Date.now() - loadedAt >= WHOLE_CONVERSATION_LIST_REUSE_MS;
}
