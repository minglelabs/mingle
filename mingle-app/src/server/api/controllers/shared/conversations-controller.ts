import { findNonMutualGroupInvitees } from "@/server/follows/group-invite-rule";
import { type NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { getAuthOptions } from "@/lib/auth-options";
import {
  type ConversationChannelSummary,
  createConversationChannelForUser,
  findDirectConversation,
  findExistingConversationWithExactMembers,
  findOrCreateDirectConversation,
  listConversationChannelsForExternalUserId,
  countUnreadChatListMessagesForUser,
  listRecentConversationChannelsForUser,
  listConversationChannelsForUser,
  MAX_CONVERSATION_MEMBERS,
} from "@/lib/app-conversations";
import { isReservedRealtimeEventKey, mintConversationListRealtimeToken } from "@/server/conversation-realtime";
import { ensureTrackingContext } from "@/lib/app-analytics";
import { sanitizeSttLanguageSelection } from "@/lib/stt-languages";
import {
  normalizeSessionUserIdentity,
  requestAllowsLegacyAnonymousUser,
  resolveTrackingExternalUserId,
  resolveTrackingSessionKey,
  resolveOrCreateUserIdForRequest,
  sanitizeRequestIdentityValue,
} from "@/lib/request-user-identity";
import { isSupportedLocale } from "@/i18n/config";
import { prisma } from "@/lib/prisma";
import { captureMingleEvent } from "@/lib/posthog-server";
import { checkDailyNewChatLimit } from "@/server/daily-new-chat-limit";
import { chargeDmOpen, quoteDmOpen, type DmOpenQuote } from "@/server/dm-open-charge";
import { isNewRoomBlockedForMen } from "@/server/male-dm-block";
import { readFirstMessageNeeds, readFirstMessageNeedsForInvitees } from "@/server/first-message-gate";

export const runtime = "nodejs";

function captureConversationProductEvent(args: {
  request: NextRequest;
  distinctId: string;
  event: "mingle_conversation_created" | "mingle_conversation_reused";
  memberCount: number;
  roomType: "direct" | "group" | "solo";
}) {
  if (!args.distinctId) return;
  const pathNamespace = args.request.nextUrl.pathname.match(
    /^\/api\/((?:android|ios)\/v\d+\.\d+\.\d+)\//,
  )?.[1] ?? "";
  const apiNamespace = sanitizeRequestIdentityValue(
    args.request.headers.get("x-mingle-api-namespace") || pathNamespace || "",
  );
  const appVersion = sanitizeRequestIdentityValue(
    args.request.headers.get("x-mingle-app-version")
      || apiNamespace.match(/\/v(\d+\.\d+\.\d+)$/)?.[1]
      || "",
  );
  const clientPlatform = sanitizeRequestIdentityValue(
    args.request.headers.get("x-mingle-client-platform")
      || (apiNamespace.startsWith("ios/")
        ? "ios"
        : apiNamespace.startsWith("android/") ? "android" : "web"),
  );
  captureMingleEvent({
    distinctId: args.distinctId,
    event: args.event,
    properties: {
      member_count: args.memberCount,
      room_type: args.roomType,
      api_namespace: apiNamespace || null,
      app_version: appVersion || null,
      client_platform: clientPlatform,
    },
  });
}

function applyTrackingCookies(
  request: NextRequest,
  response: NextResponse,
  trackingHints: {
    externalUserId?: string;
    sessionKey?: string;
  },
) {
  const externalUserId = (trackingHints.externalUserId || "").trim();
  const sessionKey = (trackingHints.sessionKey || "").trim();
  if (!externalUserId && !sessionKey) return;

  ensureTrackingContext(request, response, {
    externalUserIdHint: externalUserId || null,
    sessionKeyHint: sessionKey || null,
  });
}

export async function getConversationsResponse(request: NextRequest) {
  const session = await getServerSession(getAuthOptions());

  // Native tab switches already carry a trusted session identity or the
  // stable external tracking identity. Resolve the conversation list directly
  // for this read-only path so Railway does not spend one round-trip resolving
  // the user and another round-trip loading the same user's channels.
  if (request.nextUrl.searchParams.get("view") === "native-list") {
    const sessionIdentity = normalizeSessionUserIdentity(session);
    const externalUserId = resolveTrackingExternalUserId(request);
    const sessionKey = resolveTrackingSessionKey(request);
    // `recent=1`: the rooms with the latest messages, and the unread number of all of them.
    if (sessionIdentity.id && request.nextUrl.searchParams.get("recent") === "1") {
      const [recent, unreadMessageCount] = await Promise.all([
        listRecentConversationChannelsForUser(sessionIdentity.id),
        countUnreadChatListMessagesForUser(sessionIdentity.id),
      ]);
      const response = NextResponse.json({ ...recent, unreadMessageCount });
      applyTrackingCookies(request, response, {
        externalUserId: externalUserId || undefined,
        sessionKey: sessionKey || undefined,
      });
      return response;
    }
    const conversations = sessionIdentity.id
      ? await listConversationChannelsForUser(sessionIdentity.id)
      : requestAllowsLegacyAnonymousUser(request) && externalUserId
        ? await listConversationChannelsForExternalUserId(externalUserId)
        : null;

    if (conversations) {
      const response = NextResponse.json({ conversations });
      applyTrackingCookies(request, response, {
        externalUserId: externalUserId || undefined,
        sessionKey: sessionKey || undefined,
      });
      return response;
    }
  }

  const resolvedUser = await resolveOrCreateUserIdForRequest({
    request,
    session,
  });

  if (!resolvedUser.userId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const trackingHints = resolvedUser.tracking
    ? {
        externalUserId: resolvedUser.tracking.externalUserId,
        sessionKey: resolvedUser.tracking.sessionKey,
      }
    : resolvedUser.identity;
  const conversations = await listConversationChannelsForUser(resolvedUser.userId);
  const response = NextResponse.json({ conversations });
  applyTrackingCookies(request, response, trackingHints);
  return response;
}

export async function postConversationResponse(request: NextRequest) {
  const session = await getServerSession(getAuthOptions());
  const resolvedUser = await resolveOrCreateUserIdForRequest({
    request,
    session,
  });

  if (!resolvedUser.userId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: {
    locale?: unknown;
    legacySessionKey?: unknown;
    selectedLanguages?: unknown;
    speechLanguages?: unknown;
    translationLanguagesLinked?: unknown;
    inviteeUserIds?: unknown;
    force?: unknown;
  } | null = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }

  const locale = typeof body?.locale === "string" && isSupportedLocale(body.locale.trim())
    ? body.locale.trim()
    : "en";
  // The legacy single-room migration may seed a new room with the client's
  // old key, but never with a realtime topic that is not a room: a room keyed
  // `list:<userId>` or `admin:<key>` would let its members subscribe to
  // someone's conversation list or the admin inbox. The server generates the
  // key instead.
  const requestedLegacySessionKey = typeof body?.legacySessionKey === "string"
    ? sanitizeRequestIdentityValue(body.legacySessionKey)
    : "";
  const legacySessionKey = requestedLegacySessionKey && !isReservedRealtimeEventKey(requestedLegacySessionKey)
    ? requestedLegacySessionKey
    : "";
  const selectedLanguages = sanitizeSttLanguageSelection(body?.selectedLanguages);
  const speechLanguages = sanitizeSttLanguageSelection(body?.speechLanguages);
  const translationLanguagesLinked = typeof body?.translationLanguagesLinked === "boolean"
    ? body.translationLanguagesLinked
    : true;
  const inviteeUserIds = Array.isArray(body?.inviteeUserIds)
    ? [...new Set(
        body.inviteeUserIds
          .filter((id): id is string => typeof id === "string")
          .map((id) => id.trim())
          .filter((id) => id && id !== resolvedUser.userId),
      )]
    : [];

  // 10 people total including the creator, matching the invite picker's cap.
  if (inviteeUserIds.length > MAX_CONVERSATION_MEMBERS - 1) {
    return NextResponse.json({ error: "too_many_invitees" }, { status: 400 });
  }

  if (inviteeUserIds.length > 0) {
    const existingInvitees = await prisma.user.findMany({
      where: { id: { in: inviteeUserIds } },
      select: { id: true },
    });
    const existingInviteeIds = new Set(existingInvitees.map((user) => user.id));
    if (inviteeUserIds.some((inviteeUserId) => !existingInviteeIds.has(inviteeUserId))) {
      return NextResponse.json({ error: "invalid_invitee_user_ids" }, { status: 400 });
    }
  }

  const force = body?.force === true;

  const trackingHints = resolvedUser.tracking
    ? {
        externalUserId: resolvedUser.tracking.externalUserId,
        sessionKey: resolvedUser.tracking.sessionKey,
      }
    : resolvedUser.identity;

  // Group-start flow only (inviteeUserIds.length > 0) — plain "start alone"
  // always creates fresh. A 1:1 "message this person" gets the same
  // reused/create choice through the direct endpoint below. Here `force`
  // lets the "create new anyway" button skip this check and always create a
  // duplicate on purpose.
  if (inviteeUserIds.length > 0 && !force) {
    const existing = await findExistingConversationWithExactMembers({
      userId: resolvedUser.userId,
      otherUserIds: inviteeUserIds,
    });
    if (existing) {
      captureConversationProductEvent({
        request,
        distinctId: trackingHints.externalUserId,
        event: "mingle_conversation_reused",
        memberCount: inviteeUserIds.length + 1,
        roomType: inviteeUserIds.length === 1 ? "direct" : "group",
      });
      const response = NextResponse.json({ conversation: existing, reused: true }, { status: 200 });
      applyTrackingCookies(request, response, trackingHints);
      return response;
    }
  }

  // A room of three or more: mutual follows only (1:1 stays open to anyone).
  const nonMutualInviteeIds = await findNonMutualGroupInvitees({ userId: resolvedUser.userId, inviteeUserIds });
  if (nonMutualInviteeIds.length > 0) {
    return NextResponse.json({ error: "not_mutual_follow", userIds: nonMutualInviteeIds }, { status: 403 });
  }

  // A group with someone new: the same first-message gate as a 1:1 message.
  try {
    const needs = await readFirstMessageNeedsForInvitees(resolvedUser.userId, inviteeUserIds);
    if (needs.length > 0) {
      return NextResponse.json({ error: "first_message_setup", needs }, { status: 403 });
    }
  } catch (error) {
    console.error("[conversations] first_message_check_failed", error);
  }

  let conversation;
  try {
    conversation = await createConversationChannelForUser(resolvedUser.userId, {
      locale,
      preferredSessionKey: legacySessionKey || undefined,
      selectedLanguages,
      speechLanguages,
      translationLanguagesLinked,
      inviteeUserIds,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "target_user_blocked") {
      return NextResponse.json({ error: "target_user_blocked" }, { status: 403 });
    }
    console.error("[conversations] create_failed", error);
    return NextResponse.json({ error: "conversation_channel_create_conflict" }, { status: 409 });
  }
  captureConversationProductEvent({
    request,
    distinctId: trackingHints.externalUserId,
    event: "mingle_conversation_created",
    memberCount: inviteeUserIds.length + 1,
    roomType: inviteeUserIds.length > 0 ? "group" : "solo",
  });
  const response = NextResponse.json({ conversation, reused: false }, { status: 201 });
  applyTrackingCookies(request, response, trackingHints);
  return response;
}

export async function postDirectConversationResponse(request: NextRequest) {
  const session = await getServerSession(getAuthOptions());
  const resolvedUser = await resolveOrCreateUserIdForRequest({
    request,
    session,
  });

  if (!resolvedUser.userId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: { targetUserId?: unknown; locale?: unknown; force?: unknown; acceptDmOpenCoins?: unknown } | null = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }

  const targetUserId = typeof body?.targetUserId === "string" ? body.targetUserId.trim() : "";
  if (!targetUserId) {
    return NextResponse.json({ error: "invalid_target_user" }, { status: 400 });
  }

  const locale = typeof body?.locale === "string" && isSupportedLocale(body.locale.trim())
    ? body.locale.trim()
    : "en";
  const force = body?.force === true;
  // The price the user agreed to on the "this costs Hash" question (see @/server/dm-open-charge).
  const acceptedDmOpenCoins = typeof body?.acceptDmOpenCoins === "number" ? body.acceptDmOpenCoins : 0;

  const trackingHints = resolvedUser.tracking
    ? {
        externalUserId: resolvedUser.tracking.externalUserId,
        sessionKey: resolvedUser.tracking.sessionKey,
      }
    : resolvedUser.identity;

  const answerWithRoom = (conversation: ConversationChannelSummary, reused: boolean) => {
    captureConversationProductEvent({
      request,
      distinctId: trackingHints.externalUserId,
      event: reused ? "mingle_conversation_reused" : "mingle_conversation_created",
      memberCount: 2,
      roomType: "direct",
    });
    const response = NextResponse.json({ conversation, reused }, { status: reused ? 200 : 201 });
    applyTrackingCookies(request, response, trackingHints);
    return response;
  };
  const answerWithError = (error: unknown) => {
    if (error instanceof Error && error.message === "target_user_not_found") {
      return NextResponse.json({ error: "target_user_not_found" }, { status: 404 });
    }
    if (error instanceof Error && error.message === "invalid_target_user") {
      return NextResponse.json({ error: "invalid_target_user" }, { status: 400 });
    }
    if (error instanceof Error && error.message === "target_user_blocked") {
      return NextResponse.json({ error: "target_user_blocked" }, { status: 403 });
    }
    console.error("[conversations/direct] create_failed", error);
    return NextResponse.json({ error: "conversation_channel_create_conflict" }, { status: 409 });
  };

  // Mostly the two have a room already: it is looked for once and opened. It
  // used to be looked for and put together twice, with every question to the
  // database waiting for the one before it (owner, 2026-12-29).
  if (!force) {
    try {
      const existing = await findDirectConversation({ userId: resolvedUser.userId, targetUserId });
      if (existing) return answerWithRoom(existing, true);
    } catch (error) {
      return answerWithError(error);
    }
  }

  // The first-message gate, then one new person a day (see @/server/daily-new-chat-limit). Only a first
  // room with someone counts: a person there is already a room with, whoever
  // opened it, is never "new". A failed check lets the room through. They only
  // read, so they start together and are heard in this order.
  let dmOpenQuote: DmOpenQuote | null = null;
  try {
    const existingRoom = findExistingConversationWithExactMembers({
      userId: resolvedUser.userId,
      otherUserIds: [targetUserId],
    });
    const blockedForMen = isNewRoomBlockedForMen(resolvedUser.userId, targetUserId);
    const firstMessageNeeds = readFirstMessageNeeds(resolvedUser.userId, [targetUserId]);
    const newChatLimit = checkDailyNewChatLimit(resolvedUser.userId, targetUserId);
    const openQuote = quoteDmOpen(resolvedUser.userId, targetUserId);
    // One that fails after the answer is known has nobody waiting for it.
    for (const check of [blockedForMen, firstMessageNeeds, newChatLimit, openQuote]) check.catch(() => undefined);
    if (!(await existingRoom)) {
      // She does not take new rooms from men (see @/server/male-dm-block).
      if (await blockedForMen) {
        return NextResponse.json({ error: "recipient_blocks_men" }, { status: 403 });
      }
      // Phone number and a face-verified photo first, unless they follow you (see @/server/first-message-gate).
      const needs = await firstMessageNeeds;
      if (needs.length > 0) {
        return NextResponse.json({ error: "first_message_setup", needs }, { status: 403 });
      }
      const dailyLimit = await newChatLimit;
      if (!dailyLimit.allowed) {
        return NextResponse.json({ error: "daily_new_chat_limit", limit: dailyLimit.limit }, { status: 429 });
      }
      // A man opening a room with a woman pays Hash, given back if she does not write (see @/server/dm-open-charge).
      dmOpenQuote = await openQuote;
      if (dmOpenQuote) {
        const { coins, refundHours, balance } = dmOpenQuote;
        if (balance < coins) {
          return NextResponse.json({ error: "dm_open_coins_short", coins, refundHours, balance }, { status: 402 });
        }
        if (acceptedDmOpenCoins < coins) {
          return NextResponse.json({ error: "dm_open_price", coins, refundHours, balance }, { status: 402 });
        }
      }
    }
  } catch (error) {
    console.error("[conversations/direct] first_room_checks_failed", error);
  }

  let conversationResult;
  try {
    conversationResult = await findOrCreateDirectConversation({
      userId: resolvedUser.userId,
      targetUserId,
      locale,
      force,
    });
  } catch (error) {
    return answerWithError(error);
  }
  if (dmOpenQuote && !conversationResult.reused) {
    const channelId = (conversationResult.conversation as { id?: unknown } | null)?.id;
    if (typeof channelId === "string" && channelId) {
      await chargeDmOpen({ userId: resolvedUser.userId, targetUserId, channelId, coins: dmOpenQuote.coins })
        .catch((error) => console.error("[conversations/direct] dm_open_charge_failed", error instanceof Error ? error.message : "unknown"));
    }
  }
  return answerWithRoom(conversationResult.conversation, conversationResult.reused);
}

// Lets the conversation LIST screen (not any one open room) subscribe to a
// push channel for "a message landed in one of my rooms," so a new message
// shows up there without the user opening the room or refreshing the page.
export async function getConversationListRealtimeTokenResponse(request: NextRequest) {
  const session = await getServerSession(getAuthOptions());
  const resolvedUser = await resolveOrCreateUserIdForRequest({
    request,
    session,
  });

  if (!resolvedUser.userId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const token = mintConversationListRealtimeToken(resolvedUser.userId);
  // Realtime push is unconfigured in this environment — not an error the
  // caller needs to see, since the client falls back to polling.
  return NextResponse.json({ token });
}
