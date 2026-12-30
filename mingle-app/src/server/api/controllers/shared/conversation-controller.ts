import { findNonMutualGroupInvitees } from "@/server/follows/group-invite-rule";
import { after, NextRequest, NextResponse } from "next/server";
import { notifyVoiceRoomInvitees } from "@/server/voice/voice-room-invite-notify";
import { getServerSession } from "next-auth";
import { getAuthOptions } from "@/lib/auth-options";
import {
  APP_CONVERSATION_STATUS_ACTIVE,
  APP_CONVERSATION_STATUS_PAUSED,
  type ConversationHydrationCursor,
  deleteConversationChannel,
  getConversationHydrationStateForUser,
  getConversationSessionKeyForMember,
  isMessageSenderBlockedInConversation,
  inviteMembersToConversationChannel,
  leaveConversationChannel,
  listChannelMemberUserIdsBySessionKey,
  listConversationMembersForUser,
  markConversationChannelRead,
  listConversationReadReceipts,
  normalizeConversationChannelStatus,
  updateConversationChannelStatus,
  updateConversationChannelSelectedLanguages,
  updateConversationChannelSpeechLanguages,
  updateConversationChannelTranslationLanguagesLinked,
  updateConversationChannelDefaultDisplayLanguage,
  updateConversationChannelTitle,
  getConversationChannelSharing,
  setConversationShareEnabled,
  refreshConversationShareSnapshot,
  joinConversationChannelViaShareToken,
  getConversationExportTranscriptForUser,
} from "@/lib/app-conversations";
import {
  buildConversationExportFileName,
  formatConversationExportText,
  resolveExportTimeZone,
} from "@/lib/conversation-export";
import { resolveConversationExportCopy } from "@/i18n/conversation-export-copy";
import { ensureTrackingContext } from "@/lib/app-analytics";
import { resolveOrCreateUserIdForRequest } from "@/lib/request-user-identity";
import { sanitizeSttLanguageSelection } from "@/lib/stt-languages";
import { mintConversationRealtimeToken, mintConversationLiveWriterToken, notifyConversationMessage } from "@/server/conversation-realtime";
import { resolveAccountBadge } from "@/lib/account-badge";
import { prisma } from "@/lib/prisma";
import { revealDeletedMessagesForStaff } from "@/server/staff-deleted-messages";
import { readFirstMessageNeedsForInvitees } from "@/server/first-message-gate";

export const runtime = "nodejs";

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

function readConversationHydrationCursor(
  request: NextRequest,
): { cursor: ConversationHydrationCursor | null; errorResponse: NextResponse | null } {
  const beforeCreatedAtMsRaw = request.nextUrl.searchParams.get("beforeCreatedAtMs");
  const beforeMessageIdRaw = request.nextUrl.searchParams.get("beforeMessageId");

  if (!beforeCreatedAtMsRaw && !beforeMessageIdRaw) {
    return { cursor: null, errorResponse: null };
  }

  const beforeCreatedAtMs = Number(beforeCreatedAtMsRaw);
  const beforeMessageId = (beforeMessageIdRaw || "").trim();
  if (!Number.isFinite(beforeCreatedAtMs) || beforeCreatedAtMs <= 0 || !beforeMessageId) {
    return {
      cursor: null,
      errorResponse: NextResponse.json({ error: "invalid_cursor" }, { status: 400 }),
    };
  }

  return {
    cursor: {
      createdAtMs: Math.floor(beforeCreatedAtMs),
      messageId: beforeMessageId,
    },
    errorResponse: null,
  };
}

export async function patchConversationResponse(
  request: NextRequest,
  conversationId: string,
) {
  const session = await getServerSession(getAuthOptions());
  const resolvedUser = await resolveOrCreateUserIdForRequest({
    request,
    session,
  });

  if (!resolvedUser.userId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: {
    status?: unknown;
    selectedLanguages?: unknown;
    speechLanguages?: unknown;
    translationLanguagesLinked?: unknown;
    defaultDisplayLanguage?: unknown;
    title?: unknown;
    markRead?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const hasStatus = typeof body.status === "string";
  const hasSelectedLanguages = body.selectedLanguages !== undefined;
  const hasSpeechLanguages = body.speechLanguages !== undefined;
  const hasTranslationLanguagesLinked = body.translationLanguagesLinked !== undefined;
  const hasDefaultDisplayLanguage = body.defaultDisplayLanguage !== undefined;
  const hasTitle = typeof body.title === "string";
  const hasMarkRead = body.markRead !== undefined;

  if (!hasStatus && !hasSelectedLanguages && !hasSpeechLanguages && !hasTranslationLanguagesLinked && !hasDefaultDisplayLanguage && !hasTitle && !hasMarkRead) {
    return NextResponse.json({ error: "invalid_patch" }, { status: 400 });
  }

  if (hasMarkRead && body.markRead !== true) {
    return NextResponse.json({ error: "invalid_mark_read" }, { status: 400 });
  }

  if (hasTranslationLanguagesLinked && typeof body.translationLanguagesLinked !== "boolean") {
    return NextResponse.json({ error: "invalid_translation_languages_linked" }, { status: 400 });
  }

  if (
    hasDefaultDisplayLanguage
    && body.defaultDisplayLanguage !== null
    && typeof body.defaultDisplayLanguage !== "string"
  ) {
    return NextResponse.json({ error: "invalid_default_display_language" }, { status: 400 });
  }

  const requestedDefaultDisplayLanguage = hasDefaultDisplayLanguage
    ? (typeof body.defaultDisplayLanguage === "string"
      ? body.defaultDisplayLanguage.trim() || null
      : null)
    : null;

  const selectedLanguages = hasSelectedLanguages
    ? sanitizeSttLanguageSelection(body.selectedLanguages)
    : null;
  if (hasSelectedLanguages && (!selectedLanguages || selectedLanguages.length === 0)) {
    return NextResponse.json({ error: "invalid_selected_languages" }, { status: 400 });
  }
  const speechLanguages = hasSpeechLanguages
    ? sanitizeSttLanguageSelection(body.speechLanguages)
    : null;
  if (hasSpeechLanguages && (!speechLanguages || speechLanguages.length === 0)) {
    return NextResponse.json({ error: "invalid_speech_languages" }, { status: 400 });
  }

  const requestedStatus = hasStatus && typeof body.status === "string"
    ? body.status.trim().toLowerCase()
    : "";
  if (
    hasStatus
    && requestedStatus !== APP_CONVERSATION_STATUS_ACTIVE
    && requestedStatus !== APP_CONVERSATION_STATUS_PAUSED
  ) {
    return NextResponse.json({ error: "invalid_status" }, { status: 400 });
  }

  const requestedTitle = hasTitle && typeof body.title === "string"
    ? body.title.trim()
    : "";
  if (hasTitle && !requestedTitle) {
    return NextResponse.json({ error: "invalid_title" }, { status: 400 });
  }

  let conversation = null;

  if (hasSelectedLanguages) {
    conversation = await updateConversationChannelSelectedLanguages({
      conversationId,
      userId: resolvedUser.userId,
      selectedLanguages: selectedLanguages!,
    });
    if (!conversation) {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
  }

  if (hasSpeechLanguages) {
    conversation = await updateConversationChannelSpeechLanguages({
      conversationId,
      userId: resolvedUser.userId,
      speechLanguages: speechLanguages!,
    });
    if (!conversation) {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
  }

  if (hasTranslationLanguagesLinked) {
    conversation = await updateConversationChannelTranslationLanguagesLinked({
      conversationId,
      userId: resolvedUser.userId,
      translationLanguagesLinked: body.translationLanguagesLinked as boolean,
    });
    if (!conversation) {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
  }

  if (hasDefaultDisplayLanguage) {
    try {
      conversation = await updateConversationChannelDefaultDisplayLanguage({
        conversationId,
        userId: resolvedUser.userId,
        defaultDisplayLanguage: requestedDefaultDisplayLanguage,
      });
    } catch (error) {
      if (error instanceof Error && error.message === "invalid_default_display_language") {
        return NextResponse.json({ error: "invalid_default_display_language" }, { status: 400 });
      }
      throw error;
    }
    if (!conversation) {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
  }

  if (hasStatus) {
    conversation = await updateConversationChannelStatus({
      conversationId,
      userId: resolvedUser.userId,
      status: normalizeConversationChannelStatus(requestedStatus),
    });
    if (!conversation) {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
  }

  if (hasTitle) {
    conversation = await updateConversationChannelTitle({
      conversationId,
      userId: resolvedUser.userId,
      title: requestedTitle,
    });
    if (!conversation) {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
  }

  if (hasMarkRead) {
    const markedRead = await markConversationChannelRead({
      conversationId,
      userId: resolvedUser.userId,
    });
    if (!markedRead) {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
    // Other members' open rooms refresh their per-message unread badges.
    const sessionKey = await getConversationSessionKeyForMember({
      conversationId,
      userId: resolvedUser.userId,
    });
    if (sessionKey) {
      await notifyConversationMessage(sessionKey, [], undefined, { timeoutMs: 1500, readReceipt: true });
    }
  }

  if (!conversation) {
    if (hasMarkRead) {
      const trackingHints = resolvedUser.tracking
        ? {
            externalUserId: resolvedUser.tracking.externalUserId,
            sessionKey: resolvedUser.tracking.sessionKey,
          }
        : resolvedUser.identity;
      const response = NextResponse.json({ read: true });
      applyTrackingCookies(request, response, trackingHints);
      return response;
    }
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const trackingHints = resolvedUser.tracking
    ? {
        externalUserId: resolvedUser.tracking.externalUserId,
        sessionKey: resolvedUser.tracking.sessionKey,
      }
    : resolvedUser.identity;
  const response = NextResponse.json({ conversation });
  applyTrackingCookies(request, response, trackingHints);
  return response;
}

export async function getConversationResponse(
  request: NextRequest,
  conversationId: string,
) {
  const session = await getServerSession(getAuthOptions());
  const resolvedUser = await resolveOrCreateUserIdForRequest({
    request,
    session,
  });

  if (!resolvedUser.userId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { cursor, errorResponse } = readConversationHydrationCursor(request);
  if (errorResponse) {
    return errorResponse;
  }

  const conversationState = await getConversationHydrationStateForUser({
    conversationId,
    userId: resolvedUser.userId,
    ...(cursor ? { before: cursor } : {}),
  });

  if (!conversationState) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const trackingHints = resolvedUser.tracking
    ? {
        externalUserId: resolvedUser.tracking.externalUserId,
        sessionKey: resolvedUser.tracking.sessionKey,
      }
    : resolvedUser.identity;
  const utterances = await revealDeletedMessagesForStaff({
    conversationId, viewerId: resolvedUser.userId, utterances: conversationState.utterances,
  });
  const response = NextResponse.json({ ...conversationState, utterances });
  applyTrackingCookies(request, response, trackingHints);
  return response;
}

/**
 * Mints the token the client hands mingle-stt to open a push channel for
 * this conversation. This is the one place membership actually gets
 * checked — mingle-stt has no database, so everything downstream trusts
 * this signature.
 */
export async function getConversationRealtimeTokenResponse(
  request: NextRequest,
  conversationId: string,
) {
  const session = await getServerSession(getAuthOptions());
  const resolvedUser = await resolveOrCreateUserIdForRequest({
    request,
    session,
  });

  if (!resolvedUser.userId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const sessionKey = await getConversationSessionKeyForMember({
    conversationId,
    userId: resolvedUser.userId,
  });

  if (!sessionKey) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const live = request.nextUrl.searchParams.get('live') === '1';
  const token = mintConversationRealtimeToken({ sessionKey, userId: resolvedUser.userId, ...(live ? { live } : {}) });
  // Only upgraded callers request the live capability. Read-only subscription
  // and older apps keep their original request/response cost and behavior.
  let writerToken: string | null = null;
  if (request.nextUrl.searchParams.get('live') === '1'
    && !(await isMessageSenderBlockedInConversation({ sessionKey, userId: resolvedUser.userId }))) {
    const sender = await prisma.user.findUnique({
      where: { id: resolvedUser.userId },
      select: { name: true, isOfficial: true, isOperator: true },
    });
    writerToken = mintConversationLiveWriterToken(
      sessionKey,
      resolvedUser.userId,
      sender?.name ?? null,
      resolveAccountBadge(sender),
    );
  }
  // Realtime push is unconfigured in this environment — not an error the
  // caller needs to see, since the client falls back to polling.
  return NextResponse.json(live ? { token, writerToken, sessionKey, userId: resolvedUser.userId } : { token });
}

export async function getConversationMembersResponse(
  request: NextRequest,
  conversationId: string,
) {
  const session = await getServerSession(getAuthOptions());
  const resolvedUser = await resolveOrCreateUserIdForRequest({
    request,
    session,
  });

  if (!resolvedUser.userId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const members = await listConversationMembersForUser({
    conversationId,
    userId: resolvedUser.userId,
  });

  if (!members) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  return NextResponse.json({ members });
}

export async function getConversationReadReceiptsResponse(
  request: NextRequest,
  conversationId: string,
) {
  const session = await getServerSession(getAuthOptions());
  const resolvedUser = await resolveOrCreateUserIdForRequest({
    request,
    session,
  });

  if (!resolvedUser.userId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const receipts = await listConversationReadReceipts({
    conversationId,
    userId: resolvedUser.userId,
  });

  if (!receipts) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  return NextResponse.json(
    { members: receipts.members },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

// The room as a .txt file: every visible message with its translation into the
// reader's language. `locale` picks the file's labels, `lang` the translation
// and `tz` the time zone of the timestamps; each falls back on its own.
export async function getConversationExportResponse(
  request: NextRequest,
  conversationId: string,
) {
  const session = await getServerSession(getAuthOptions());
  const resolvedUser = await resolveOrCreateUserIdForRequest({
    request,
    session,
  });

  if (!resolvedUser.userId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const params = request.nextUrl.searchParams;
  const locale = (params.get("locale") || "en").trim();
  const displayLanguage = sanitizeSttLanguageSelection([params.get("lang") || ""])[0] ?? "";
  const timeZone = resolveExportTimeZone(params.get("tz"));

  const transcript = await getConversationExportTranscriptForUser({
    conversationId,
    userId: resolvedUser.userId,
    locale,
  });
  if (!transcript) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const exportedAt = new Date();
  const text = formatConversationExportText({
    transcript,
    copy: resolveConversationExportCopy(locale),
    displayLanguage,
    timeZone,
    exportedAt,
  });
  const fileName = buildConversationExportFileName(transcript.title, exportedAt, timeZone);

  return new NextResponse(text, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="HashChat-chat.txt"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      "Cache-Control": "private, no-store",
    },
  });
}

export async function postConversationMembersResponse(
  request: NextRequest,
  conversationId: string,
) {
  const session = await getServerSession(getAuthOptions());
  const resolvedUser = await resolveOrCreateUserIdForRequest({
    request,
    session,
  });

  if (!resolvedUser.userId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: { inviteeUserIds?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const inviteeUserIds = Array.isArray(body.inviteeUserIds)
    ? body.inviteeUserIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
    : [];
  if (inviteeUserIds.length === 0) {
    return NextResponse.json({ error: "invalid_invitees" }, { status: 400 });
  }

  // A room of three or more: mutual follows only (1:1 stays open to anyone).
  const nonMutualInviteeIds = await findNonMutualGroupInvitees({
    userId: resolvedUser.userId,
    inviteeUserIds,
    conversationId,
  });
  if (nonMutualInviteeIds.length > 0) {
    return NextResponse.json({ error: "not_mutual_follow", userIds: nonMutualInviteeIds }, { status: 403 });
  }

  // Adding someone new to a room: the same first-message gate as a 1:1 message.
  try {
    const needs = await readFirstMessageNeedsForInvitees(resolvedUser.userId, inviteeUserIds.map((id) => id.trim()));
    if (needs.length > 0) {
      return NextResponse.json({ error: "first_message_setup", needs }, { status: 403 });
    }
  } catch (error) {
    console.error("[conversation/members] first_message_check_failed", error);
  }

  let conversation;
  try {
    conversation = await inviteMembersToConversationChannel({
      conversationId,
      userId: resolvedUser.userId,
      inviteeUserIds,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "too_many_invitees") {
      return NextResponse.json({ error: "too_many_invitees" }, { status: 400 });
    }
    if (error instanceof Error && error.message === "already_members") {
      return NextResponse.json({ error: "already_members" }, { status: 400 });
    }
    if (error instanceof Error && error.message === "target_user_blocked") {
      return NextResponse.json({ error: "target_user_blocked" }, { status: 403 });
    }
    if (error instanceof Error && error.message === "target_user_not_found") {
      return NextResponse.json({ error: "target_user_not_found" }, { status: 404 });
    }
    console.error("[conversations] invite_failed", error);
    return NextResponse.json({ error: "conversation_channel_invite_conflict" }, { status: 409 });
  }

  if (!conversation) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  // A voice room: the invited person gets an invitation, and is in the room
  // once they come in (server/voice/voice-room-invite.ts).
  const invitedToVoiceRoom = conversation.isVoiceRoom === true;
  if (invitedToVoiceRoom) {
    const { id, title } = conversation;
    const inviterUserId = resolvedUser.userId;
    after(() => notifyVoiceRoomInvitees({ conversationId: id, roomTitle: title, inviterUserId, inviteeUserIds: inviteeUserIds.map((userId) => userId.trim()) })
      .catch((error: unknown) => console.error("[voice-room-invite] failed", error instanceof Error ? error.name : "unknown")));
  }

  // Same best-effort push used for a landed message/leave — lets any
  // already-open room and conversation-list screen for the existing members
  // pick up the new member (and the avatar/title switch that comes with
  // going multi-member) without waiting on their own poll cycle.
  const memberUserIds = await listChannelMemberUserIdsBySessionKey(conversation.sessionKey).catch(() => []);
  await notifyConversationMessage(conversation.sessionKey, memberUserIds);

  const trackingHints = resolvedUser.tracking
    ? {
        externalUserId: resolvedUser.tracking.externalUserId,
        sessionKey: resolvedUser.tracking.sessionKey,
      }
    : resolvedUser.identity;
  const response = NextResponse.json({ conversation, ...(invitedToVoiceRoom ? { invitationSent: true } : {}) });
  applyTrackingCookies(request, response, trackingHints);
  return response;
}

export async function deleteConversationResponse(
  request: NextRequest,
  conversationId: string,
) {
  const session = await getServerSession(getAuthOptions());
  const resolvedUser = await resolveOrCreateUserIdForRequest({
    request,
    session,
  });

  if (!resolvedUser.userId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let conversation;
  try {
    conversation = await deleteConversationChannel({
      conversationId,
      userId: resolvedUser.userId,
    });
  } catch (error) {
    console.error("[conversations] delete_failed", error);
    return NextResponse.json({ error: "conversation_channel_delete_conflict" }, { status: 409 });
  }

  if (!conversation) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const trackingHints = resolvedUser.tracking
    ? {
        externalUserId: resolvedUser.tracking.externalUserId,
        sessionKey: resolvedUser.tracking.sessionKey,
      }
    : resolvedUser.identity;
  const response = NextResponse.json({
    deletedConversationId: conversation.id,
  });
  applyTrackingCookies(request, response, trackingHints);
  return response;
}

export async function leaveConversationResponse(
  request: NextRequest,
  conversationId: string,
) {
  const session = await getServerSession(getAuthOptions());
  const resolvedUser = await resolveOrCreateUserIdForRequest({
    request,
    session,
  });

  if (!resolvedUser.userId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let conversation;
  try {
    conversation = await leaveConversationChannel({
      conversationId,
      userId: resolvedUser.userId,
    });
  } catch (error) {
    console.error("[conversations] leave_failed", error);
    return NextResponse.json({ error: "conversation_channel_leave_conflict" }, { status: 409 });
  }

  if (!conversation) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  // Same best-effort push used for a landed message (see
  // log-client-event-handler.ts) — lets any remaining member's already-open
  // room and conversation-list screen pick up the departure and the new "X
  // left" notice without waiting on their own poll cycle.
  const memberUserIds = await listChannelMemberUserIdsBySessionKey(conversation.sessionKey).catch(() => []);
  await notifyConversationMessage(conversation.sessionKey, memberUserIds);

  const trackingHints = resolvedUser.tracking
    ? {
        externalUserId: resolvedUser.tracking.externalUserId,
        sessionKey: resolvedUser.tracking.sessionKey,
      }
    : resolvedUser.identity;
  const response = NextResponse.json({
    leftConversationId: conversation.id,
  });
  applyTrackingCookies(request, response, trackingHints);
  return response;
}

// Any member can read current sharing status (so they know a spectate link
// exists even if they didn't create it). Returns the bare shareToken rather
// than a computed absolute URL: this server's view of its own request
// origin (request.nextUrl.origin) doesn't reliably match what the caller's
// browser actually used to reach it — e.g. behind the LAN-IP/tunnel setups
// CLAUDE.md's iOS local-network testing section describes, where the
// request can arrive with a Host header of "localhost" even though the
// device reached it over the LAN. The client builds the shareable URL
// itself from window.location.origin, the same pattern
// profile-share-screen.tsx already uses for profile links.
export async function getConversationShareResponse(
  request: NextRequest,
  conversationId: string,
) {
  const session = await getServerSession(getAuthOptions());
  const resolvedUser = await resolveOrCreateUserIdForRequest({
    request,
    session,
  });

  if (!resolvedUser.userId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const sharing = await getConversationChannelSharing({
    conversationId,
    userId: resolvedUser.userId,
  });

  if (!sharing) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  return NextResponse.json({
    shareToken: sharing.shareToken,
    shareEnabled: sharing.shareEnabled,
    sharedAt: sharing.sharedAt?.toISOString() ?? null,
    isPublic: sharing.isPublic === true,
    // A voice room: the room screen shows the stage (only while it is public).
    isVoiceRoom: sharing.isPublic === true && sharing.isVoiceRoom === true,
    // The room of a 1:1 voice talk from a post: the room screen is the call screen.
    isDuoCall: sharing.isDuoCall === true,
    roomCode: sharing.roomCode,
  });
}

// Any member can toggle sharing on/off or refresh the snapshot — see
// setConversationShareEnabled's doc comment for why this isn't owner-only.
// Body is exactly one of `{ enabled: boolean }` (toggle) or
// `{ refresh: true }` (re-take the snapshot without changing on/off state).
export async function postConversationShareResponse(
  request: NextRequest,
  conversationId: string,
) {
  const session = await getServerSession(getAuthOptions());
  const resolvedUser = await resolveOrCreateUserIdForRequest({
    request,
    session,
  });

  if (!resolvedUser.userId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: { enabled?: unknown; refresh?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const hasEnabled = typeof body.enabled === "boolean";
  const hasRefresh = body.refresh === true;
  if (hasEnabled === hasRefresh) {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  const conversation = hasEnabled
    ? await setConversationShareEnabled({
        conversationId,
        userId: resolvedUser.userId,
        enabled: body.enabled as boolean,
      })
    : await refreshConversationShareSnapshot({
        conversationId,
        userId: resolvedUser.userId,
      });

  if (!conversation) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const trackingHints = resolvedUser.tracking
    ? {
        externalUserId: resolvedUser.tracking.externalUserId,
        sessionKey: resolvedUser.tracking.sessionKey,
      }
    : resolvedUser.identity;
  const response = NextResponse.json({
    conversation,
    shareToken: conversation.shareToken,
    shareEnabled: conversation.shareEnabled,
  });
  applyTrackingCookies(request, response, trackingHints);
  return response;
}

// Called from NativeConversationShareOverlay's "join" button — turns the
// current session's user into a real member of the shared room, same as
// postConversationMembersResponse's invite acceptance, just self-initiated
// off a shareToken instead of an inviter naming a specific userId.
export async function postConversationShareJoinResponse(
  request: NextRequest,
  shareToken: string,
) {
  const session = await getServerSession(getAuthOptions());
  const resolvedUser = await resolveOrCreateUserIdForRequest({
    request,
    session,
  });

  if (!resolvedUser.userId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let conversation;
  try {
    conversation = await joinConversationChannelViaShareToken({
      shareToken,
      userId: resolvedUser.userId,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "room_full") {
      return NextResponse.json({ error: "room_full" }, { status: 400 });
    }
    if (error instanceof Error && error.message === "target_user_blocked") {
      return NextResponse.json({ error: "target_user_blocked" }, { status: 403 });
    }
    if (error instanceof Error && error.message === "target_user_not_found") {
      return NextResponse.json({ error: "target_user_not_found" }, { status: 404 });
    }
    console.error("[conversations] share_join_failed", error);
    return NextResponse.json({ error: "conversation_channel_join_conflict" }, { status: 409 });
  }

  if (!conversation) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const memberUserIds = await listChannelMemberUserIdsBySessionKey(conversation.sessionKey).catch(() => []);
  await notifyConversationMessage(conversation.sessionKey, memberUserIds);

  const trackingHints = resolvedUser.tracking
    ? {
        externalUserId: resolvedUser.tracking.externalUserId,
        sessionKey: resolvedUser.tracking.sessionKey,
      }
    : resolvedUser.identity;
  const response = NextResponse.json({ conversation });
  applyTrackingCookies(request, response, trackingHints);
  return response;
}
