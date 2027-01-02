import crypto from "crypto";
import { normalizeMessageReplyReference, toRecalledMessageReplyReference, type MessageReplyReference } from "@/lib/message-reply";
import { normalizeConversationMessageImage, type ConversationMessageImage } from '@/lib/conversation-image';
import type { DeletedMessageContent } from '@/lib/deleted-message-content';
import { normalizeVoiceCallMessage, type VoiceCallMessage } from '@/lib/voice-call-message';
import { voiceTalkNoticesSinceJoining, type VoiceTalkNotice } from '@/lib/voice-talk-notice';
import { readVoiceTalkNotices } from '@/server/voice/voice-talk-presence';
import { readRoomClearedAtMs } from '@/server/voice/royce-room-id';
import { keepSinceCleared } from '@/lib/room-history-cleared';
import { readVoiceTalkUserIds, wasInvitedToRoom } from '@/server/voice/voice-room-invite';
import { readOperatorsInRoyceRoom, type OperatorInRoom } from '@/server/voice/royce-room-operator';
import { normalizeVoiceMessage, type VoiceMessage } from '@/lib/voice-message';
import { normalizeHashRushMessage, type HashRushMessage } from '@/lib/hash-rush-message';
import { readVoiceCaptionTag } from '@/lib/voice-caption';
import { Prisma } from "@prisma/client/index";
import { prisma } from "@/lib/prisma";
import { deriveDefaultSttLanguagesForLocale, sanitizeSttLanguageSelection } from "@/lib/stt-languages";
import { resolveNationalityCountry } from "@/lib/nationality";
import { formatLocalizedConversationTitle } from "@/i18n/conversations";
import { MAX_CONVERSATION_MEMBERS, maxRoomMembers } from "@/lib/conversation-limits";
import { resolveAccountBadge, type AccountBadgeKind } from "@/lib/account-badge";
import { normalizeChineseContent } from "@/server/chinese-script-conversion";
import { identityBadgeFlags } from "@/server/identity/user-identity-select";
import { reconcileListedLiveCalls } from "@/server/voice/reconcile-listed-calls";
import { readRoyceRoomIds } from "@/server/voice/royce-room-id";
import { sortOpenRooms, type OpenRoomCard, type OpenRoomPerson } from "@/lib/open-room";
import {
  clearOpenRoomPasswordWrong,
  hashOpenRoomPassword,
  noteOpenRoomPasswordWrong,
  openRoomPasswordRetryAfter,
  verifyOpenRoomPassword,
} from "@/server/open-room-password";
import { pickSourceLanguageBubbleFlags } from "@/lib/source-language-bubble-flags";
import type { ConversationExportMessage, ConversationExportTranscript } from "@/lib/conversation-export";
import { MESSAGE_RECALLED_AT_METADATA_KEY, RECALLED_MESSAGE_ID_LIMIT, readMessageRecalledAtMs } from "@/lib/message-recall";

export { MAX_CONVERSATION_MEMBERS };
export const APP_CONVERSATION_STATUS_ACTIVE = "active";
export const APP_CONVERSATION_STATUS_PAUSED = "paused";
export const CONVERSATION_HYDRATION_MESSAGE_LIMIT = 100;

export type AppConversationChannelStatus =
  | typeof APP_CONVERSATION_STATUS_ACTIVE
  | typeof APP_CONVERSATION_STATUS_PAUSED;

export type ConversationChannelOtherMember = {
  userId: string;
  name: string | null;
  image: string | null;
  imageCropScale: number | null;
  imageCropX: number | null;
  imageCropY: number | null;
  /** 국적 (ISO 3166-1 alpha-2) for the flag on the photo in the chat list; absent when unknown or blocked. */
  nationalityCountry?: string;
  // Account badge flags (see identityBadgeFlags), each present only when
  // true. Clients pick the badge with resolveAccountBadge; a room with an
  // operator member is labeled next to its title (the title itself is a
  // renamable plain string and never carries the label).
  isOfficial?: true;
  isOperator?: true;
};

export type ConversationChannelSummary = {
  id: string;
  sequenceNumber: number;
  title: string;
  status: AppConversationChannelStatus;
  sessionKey: string;
  // True once the room effectively contains 2+ accounts, including an
  // invitee waiting for first-message materialization. Solo rooms use the
  // generated per-speaker-turn diarization avatar system instead of real
  // account identity, so the client needs this to decide which avatar
  // system a bubble belongs to.
  isMultiMember: boolean;
  // True when this is a 2-real-member room and a block exists between the
  // viewer and the other member (either direction). The room stays in the
  // list (never deleted), but the client should render the counterpart as a
  // generic placeholder, refuse to open their profile, and hide the
  // composer/mic in favor of a "blocked" message — see
  // resolveBlockedCounterpartUserIdByChannelId.
  isBlockedCounterpart: boolean;
  messageCount?: number;
  // Number of visible messages sent by another room member after the viewer
  // last opened this room. Kept optional for conversation-shell responses.
  unreadMessageCount?: number;
  selectedLanguages?: string[];
  // language code -> ids of the members who picked it. Only populated for
  // multi-member rooms; empty for solo rooms (nothing to attribute).
  selectedLanguagesAttribution?: Record<string, string[]>;
  // The caller's OWN selected languages, distinct from `selectedLanguages`
  // (the room union) above once a room has 2+ members — this is what a tap
  // on the language picker should add/remove from, and what gets PATCHed
  // back. Solo rooms: identical to `selectedLanguages`.
  viewerSelectedLanguages?: string[];
  speechLanguages?: string[];
  translationLanguagesLinked?: boolean;
  defaultDisplayLanguage?: string | null;
  latestMessagePreview?: string;
  latestMessageAt?: string | null;
  // Every OTHER real or pending member's profile photo, for the conversation
  // list's room avatar: a 2-person room shows the counterpart's real photo; a
  // 3+ person room stacks up to 4 of these KakaoTalk-style. Empty for solo
  // rooms and anonymous callers.
  otherMembers: ConversationChannelOtherMember[];
  /** A room of one: the viewer, whose photo is the room's. */
  viewerMember?: ConversationChannelOtherMember;
  // People in this room's live voice talk right now (0 or absent: no call).
  // The list shows it apart from a room that only has speech-to-text on.
  voiceCallParticipantCount?: number;
  createdAt: string;
  updatedAt: string;
  pausedAt: string | null;
  // Non-null once this room has ever been shared — see
  // setConversationShareEnabled. The settings screen builds the shareable
  // URL from this token whenever it's present (see conversation-share-link.ts),
  // but only shows/links it while shareEnabled is true.
  shareToken: string | null;
  shareEnabled: boolean;
  // Listed with its title in the search tab's live rooms, and joinable by anyone from there.
  isPublic?: boolean;
  // A voice room (a public room of the voice-room kind): it lives on the voice-room
  // tab; an open chat (public, not a voice room) is listed with the chats.
  isVoiceRoom?: boolean;
  // The hidden room of a 1:1 voice talk from a post: the chat list never shows it,
  // also when the app loaded it by its id to open the call screen.
  isDuoCall?: boolean;
  // The 7-digit number people type in Search to find this room.
  roomCode?: number;
};

export type ConversationHydrationUtterance = {
  // The sender unsent this message: an empty placeholder that keeps its place
  // and sender in the timeline, with no text, translations or photo.
  recalled?: true;
  // Staff only: what the unsent message said (@/server/staff-deleted-messages).
  deletedContent?: DeletedMessageContent;
  // The viewer's own message.
  sentByViewer?: true;
  image?: ConversationMessageImage;
  // A recording to play (see voice-message.ts).
  voiceMessage?: VoiceMessage;
  // This message announces a voice talk that started (see voice-call-message.ts).
  voiceCall?: VoiceCallMessage;
  // This message announces a Hash Rush game that started (see hash-rush-message.ts).
  hashRush?: HashRushMessage;
  // Said in a voice talk, shown only to this viewer and the others who had
  // interpretation on (see voice-caption.ts).
  voiceCaption?: true;
  serverCreatedAtMs?: number;
  serverMessageId?: string;
  // When the server stored the row (server clock). Read receipts compare
  // against members' server-side read cursors, so they need this, not the
  // sender's device-clock createdAtMs.
  serverPersistedAtMs?: number;
  id: string;
  originalText: string;
  // Display-only rendering of originalText in its Chinese variant's script
  // (see normalizeChineseContent). Omitted when it equals originalText.
  originalDisplayText?: string;
  originalLang: string;
  // Set (only ever to true) when the finalize translation found the original
  // mixes languages or uses another script; keeps its same-language row.
  sourceLanguagesMixed?: true;
  sourceTextHasForeignScript?: true;
  targetLanguages: string[];
  translations: Record<string, string>;
  translationFinalized: Record<string, boolean>;
  createdAtMs: number;
  speaker: string | null;
  // The sender's real profile name.
  speakerName: string | null;
  // The real account that sent this message, if any — lets the client tell
  // "mine" from "theirs" for bubble alignment. Distinct from `speaker`, which
  // is a free-text diarization label used inside a single solo session.
  speakerUserId: string | null;
  // The sender's real uploaded profile photo.
  speakerImage: string | null;
  // The sender's account badge as a wire value. The client validates it
  // through readAccountBadgeKind, which filters to the currently supported
  // badge kinds ('official'). Legacy or admin-only values pass through as-is.
  speakerBadge?: string;
  /** The sender's 국적 (ISO 3166-1 alpha-2): the flag on the bubble's avatar. Gated like speakerImage. */
  speakerCountry?: string;
  replyTo?: MessageReplyReference;
};

export type ConversationHydrationCursor = {
  createdAtMs: number;
  messageId: string;
};

// One member's departure (see leaveConversationChannel), for the client to
// render as an in-timeline "{name} left" notice positioned by leftAtMs
// against the surrounding utterances' createdAtMs. This is UI chrome, not a
// translated message — no AppMessage row is created for it, and the client
// is expected to render the notice text itself from its own locale copy
// (same approach as the delete confirmation dialog's copy file).
export type ConversationHydrationLeaveNotice = {
  userId: string;
  name: string | null;
  handle: string | null;
  leftAtMs: number;
  image?: string;
  nationalityCountry?: string;
  // Badge flags of the member who left (identityBadgeFlags, only when true):
  // the notice names them, so an operator's name carries its label.
  isOfficial?: true;
  isOperator?: true;
};

// One AppConversationChannelInvite row (see its doc comment), for the client
// to render as an in-timeline "{inviter} invited {invitee}" notice, written
// the moment the invite happens rather than deferred to materialization —
// same "UI chrome, not a translated message" treatment as leave notices.
export type ConversationHydrationInviteNotice = {
  inviteeUserId: string;
  inviteeName: string | null;
  inviteeHandle: string | null;
  invitedByUserId: string;
  invitedByName: string | null;
  invitedByHandle: string | null;
  invitedAtMs: number;
  // Account badge of each named side, present only when that account has
  // one (same kind values as ConversationHydrationUtterance.speakerBadge).
  inviteeBadge?: AccountBadgeKind;
  invitedByBadge?: AccountBadgeKind;
};

export type ConversationHydrationState = {
  conversation: ConversationChannelSummary;
  usageSec: number;
  messageCount: number;
  utterances: ConversationHydrationUtterance[];
  hasMoreUtterances: boolean;
  oldestMessageCursor: ConversationHydrationCursor | null;
  leaveNotices: ConversationHydrationLeaveNotice[];
  inviteNotices: ConversationHydrationInviteNotice[];
  /** Who came into and left the room's voice talks, over this page's stretch of the room. */
  voiceTalkNotices?: VoiceTalkNotice[];
  // UI chrome like the notices above, not a message: true while the room has
  // an ACTIVE, materialized member (a membership row with leftAt null) whose
  // account is run by HashChat staff. Clients show the pinned "HashChat staff
  // read and reply in this chat" disclosure from it, in 1:1 and group rooms
  // alike. A pending invitee does not count until their row exists.
  operatorDisclosure: boolean;
  // Client IDs of messages their sender unsent (see message-recall.ts). The
  // current page's placeholders only cover its own window, so this is what
  // lets an open room or a warm cache blank an older bubble too.
  recalledMessageIds: string[];
  /** The room was emptied then (Royce's voice room, every midnight): a phone drops what it kept from before. */
  clearedAtMs?: number;
};

type ConversationChannelRecord = {
  id: string;
  sequenceNumber: number;
  title: string;
  status: string;
  sessionKey: string;
  selectedLanguages: string[];
  speechLanguages: string[];
  translationLanguagesLinked: boolean;
  defaultDisplayLanguage: string | null;
  pendingInviteeUserIds: string[];
  createdAt: Date;
  updatedAt: Date;
  pausedAt: Date | null;
  userEditedTitleAt: Date | null;
  shareToken: string | null;
  shareEnabled: boolean;
  sharedAt: Date | null;
  sharedTitle: string | null;
  isPublic: boolean;
  ownerUserId?: string;
  isVoiceRoom?: boolean;
  isDuoCall?: boolean;
  roomCode: number;
};

type ListConversationChannelsForUserOptions = {
  includeMessageSummaries?: boolean;
};

const conversationChannelSelect = {
  id: true,
  sequenceNumber: true,
  title: true,
  status: true,
  sessionKey: true,
  selectedLanguages: true,
  speechLanguages: true,
  translationLanguagesLinked: true,
  defaultDisplayLanguage: true,
  pendingInviteeUserIds: true,
  createdAt: true,
  updatedAt: true,
  pausedAt: true,
  userEditedTitleAt: true,
  shareToken: true,
  shareEnabled: true,
  sharedAt: true,
  sharedTitle: true,
  isPublic: true,
  isVoiceRoom: true,
  ownerUserId: true,
  isDuoCall: true,
  roomCode: true,
} satisfies Prisma.AppConversationChannelSelect;

// A pending invitee (see AppConversationChannel.pendingInviteeUserIds) has no
// membership row yet, but the room is unambiguously going to be multi-member
// from the inviter's perspective the moment they invited a specific person —
// treating it as solo until the invitee's first-message materialization would
// make the title, language union/attribution, and bubble self/other alignment
// all flicker from solo-room behavior to shared-room behavior mid-session
// (confirmed: this exact flicker was reported after adding deferred
// materialization — everything renders correctly again after a leave/re-enter
// forces a fresh fetch, because by then materialization has already run).
function resolveEffectiveMemberCount(
  members: ChannelMemberProfile[] | undefined,
  pendingInviteeUserIds: string[] | undefined,
): number {
  return (members?.length ?? 0) + (pendingInviteeUserIds?.length ?? 0);
}

function buildVisibleConversationWhere(): Prisma.AppConversationChannelWhereInput {
  return {
    OR: [
      { isDeleted: false },
      { isDeleted: null },
    ],
  };
}

function buildVisibleMessageWhere(): Prisma.AppMessageWhereInput {
  return {
    OR: [
      { isDeleted: false },
      { isDeleted: null },
    ],
  };
}

// A call caption (`metadata.voiceCaption`, see @/lib/voice-caption) is read
// only by the people listed on it. With no viewer, captions are left out
// altogether (room previews, counts, exports, public snapshots).
function buildVoiceCaptionVisibleWhere(viewerUserId?: string | null): Prisma.AppMessageWhereInput {
  const notCaption: Prisma.AppMessageWhereInput = { metadata: { path: ["voiceCaption"], equals: Prisma.AnyNull } };
  if (!viewerUserId) return notCaption;
  return { OR: [notCaption, { metadata: { path: ["voiceCaption", "viewers"], array_contains: [viewerUserId] } }] };
}

// A recalled message stays soft-deleted for every other reader; only a
// member's own timeline keeps it, as an empty placeholder.
function buildRecalledMessageWhere(): Prisma.AppMessageWhereInput {
  return { isDeleted: true, metadata: { path: [MESSAGE_RECALLED_AT_METADATA_KEY], gt: 0 } };
}

function buildVisibleMessageContentWhere(): Prisma.AppMessageContentWhereInput {
  return {
    OR: [
      { isDeleted: false },
      { isDeleted: null },
    ],
  };
}

// Every read/update on a channel is gated on membership, not ownership, so a
// non-owner member (someone invited into a multi-member room) can use it too.
// ownerUserId stays on the channel purely as creator/admin metadata (it drives
// sequenceNumber numbering and delete permission) — it is not an auth check.
// leftAt: null excludes a member who has left (see leaveConversationChannel)
// — their membership row is kept for history, but the room must behave as if
// it doesn't exist for them: no more reads, writes, or dedup matches.
function buildVisibleMembershipWhere(userId: string): Prisma.AppConversationChannelWhereInput {
  return {
    members: { some: { userId, leftAt: null } },
  };
}

type ChannelMemberProfile = {
  userId: string;
  name: string | null;
  handle: string | null;
  image: string | null;
  imageCropScale: number | null;
  imageCropX: number | null;
  imageCropY: number | null;
  displayLanguage: string | null;
  defaultDisplayLanguage: string | null;
  selectedLanguages: string[];
  nationality: string | null;
  /** 국적 (ISO 3166-1 alpha-2) for the avatar flag; stored, else mapped from the first primary language. */
  nationalityCountry: string | null;
  primaryLanguages: string[];
  status: string;
  pausedAt: Date | null;
  lastReadAt: Date | null;
  joinedAt: Date;
  // Set once this member leaves the room (see leaveConversationChannel). Most
  // resolvers below should filter to active (leftAt: null) members — see
  // filterActiveMembers — except the ones that intentionally preserve a
  // departed member's presence: the title of a room everyone else has left
  // (lastMembersToLeave) and isMultiMember.
  leftAt: Date | null;
  // Account badge flags (display only, see identityBadgeFlags). isOperator
  // also drives the hydration's operatorDisclosure.
  isOfficial: boolean;
  isOperator: boolean;
};

// Active-membership filter shared by every resolver that represents a
// member's OWN ongoing state (status, pause, language, dedup matching,
// message permission) — a departed member has none of that anymore. Callers
// that instead need the room's full identity/history (title, avatars,
// isMultiMember) intentionally pass the unfiltered member list.
function filterActiveMembers(members: ChannelMemberProfile[] | undefined): ChannelMemberProfile[] {
  return (members ?? []).filter((member) => !member.leftAt);
}

// Whoever was still there with the viewer until the end: the last to leave
// (several only when they left at the same moment).
function lastMembersToLeave(members: ChannelMemberProfile[], viewerUserId: string): ChannelMemberProfile[] {
  const departed = members.filter((member) => member.leftAt && member.userId !== viewerUserId);
  const lastLeftAt = Math.max(...departed.map((member) => member.leftAt?.getTime() ?? 0));
  return departed.filter((member) => member.leftAt?.getTime() === lastLeftAt);
}

// Point-in-time membership count: how many real members the room had when a
// message was sent, not how many it has now. Decides which rows carry the
// server's own order, and whose name and photo a public share link may show.
function countActiveRealMembersAt(members: ChannelMemberProfile[], atMs: number): number {
  return members.filter((member) => {
    // joinedAt is NOT NULL in the schema — the instanceof guard only covers
    // test doubles that omit it, defaulting a member with no known join
    // time to "has always been here" rather than throwing.
    const joinedAtMs = member.joinedAt instanceof Date ? member.joinedAt.getTime() : 0;
    const leftAtMs = member.leftAt instanceof Date ? member.leftAt.getTime() : null;
    return joinedAtMs <= atMs && (leftAtMs === null || leftAtMs > atMs);
  }).length;
}

type PendingInviteeProfile = {
  userId: string;
  name: string | null;
  handle: string | null;
  image: string | null;
  imageCropScale: number | null;
  imageCropX: number | null;
  imageCropY: number | null;
  defaultConversationLanguages: string[];
  defaultDisplayLanguage: string | null;
  nationality: string | null;
  /** 국적 (ISO 3166-1 alpha-2) for the avatar flag; stored, else mapped from the first primary language. */
  nationalityCountry: string | null;
  primaryLanguages: string[];
  isOfficial: boolean;
  isOperator: boolean;
};

function resolveDefaultConversationLanguages(
  rawValue: unknown,
  locale?: string | null,
): string[] {
  const fallbackLanguages = deriveDefaultSttLanguagesForLocale(locale);
  const normalizedLanguages = sanitizeSttLanguageSelection(
    rawValue,
    fallbackLanguages,
  );
  // Keep this defensive fallback for older test doubles and any future
  // sanitizer implementation that declines to apply its fallback argument.
  return normalizedLanguages.length > 0 ? normalizedLanguages : fallbackLanguages;
}

async function listUserDefaultConversationLanguagesById(
  userIds: string[],
): Promise<Map<string, string[]>> {
  const uniqueUserIds = [...new Set(userIds.filter((userId) => userId.trim()))];
  if (uniqueUserIds.length === 0) return new Map();

  const rows = await prisma.user.findMany({
    where: { id: { in: uniqueUserIds } },
    select: { id: true, defaultConversationLanguages: true },
  });

  return new Map(rows.map((row) => [
    row.id,
    resolveDefaultConversationLanguages(row.defaultConversationLanguages),
  ]));
}

function resolvePersistedDisplayLanguage(rawValue: unknown): string | null {
  if (typeof rawValue !== "string") return null;
  return sanitizeSttLanguageSelection([rawValue])[0] ?? null;
}

async function listUserDefaultDisplayLanguagesById(
  userIds: string[],
): Promise<Map<string, string>> {
  const uniqueUserIds = [...new Set(userIds.filter((userId) => userId.trim()))];
  if (uniqueUserIds.length === 0) return new Map();

  const rows = await prisma.user.findMany({
    where: { id: { in: uniqueUserIds } },
    select: { id: true, defaultDisplayLanguage: true },
  });

  return new Map(
    rows.flatMap((row) => {
      const language = resolvePersistedDisplayLanguage(row.defaultDisplayLanguage);
      return language ? [[row.id, language] as const] : [];
    }),
  );
}

// A pending invitee has no membership row to resolve a name/handle from (see
// resolveEffectiveMemberCount), so the 2-person title override needs a
// separate lookup just for display/language attribution — batched across every
// record being serialized, same pattern as listChannelMembersByChannelId.
async function listPendingInviteeProfilesByUserIds(
  userIds: string[],
  client: Prisma.TransactionClient = prisma,
): Promise<Map<string, PendingInviteeProfile>> {
  if (userIds.length === 0) return new Map();
  const rows = await client.user.findMany({
    where: { id: { in: userIds } },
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
  return new Map(rows.map((row) => {
    const normalizedNationality = row.nationality
      ? sanitizeSttLanguageSelection([row.nationality])[0] ?? null
      : null;
    const primaryLanguages = sanitizeSttLanguageSelection(
      row.primaryLanguages,
      normalizedNationality ? [normalizedNationality] : [],
    );
    return [row.id, {
      userId: row.id,
      name: row.name,
      handle: row.handle,
      image: row.image,
      imageCropScale: row.imageCropScale,
      imageCropX: row.imageCropX,
      imageCropY: row.imageCropY,
      defaultConversationLanguages: resolveDefaultConversationLanguages(row.defaultConversationLanguages),
      defaultDisplayLanguage: resolvePersistedDisplayLanguage(row.defaultDisplayLanguage),
      nationality: primaryLanguages[0] ?? normalizedNationality,
      nationalityCountry: resolveNationalityCountry(row.nationalityCountry, primaryLanguages),
      primaryLanguages,
      isOfficial: row.isOfficial === true,
      isOperator: row.isOperator === true,
    }];
  }));
}

async function listChannelMembersByChannelId(
  channelIds: string[],
  client: Prisma.TransactionClient = prisma,
): Promise<Map<string, ChannelMemberProfile[]>> {
  if (channelIds.length === 0) {
    return new Map();
  }

  const rows = await client.appConversationChannelMember.findMany({
    where: { channelId: { in: channelIds } },
    orderBy: { joinedAt: "asc" },
    select: {
      channelId: true,
      userId: true,
      displayLanguage: true,
      selectedLanguages: true,
      status: true,
      pausedAt: true,
      lastReadAt: true,
      joinedAt: true,
      leftAt: true,
      user: {
        select: {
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
      },
    },
  });

  const membersByChannelId = new Map<string, ChannelMemberProfile[]>();
  for (const row of rows) {
    const members = membersByChannelId.get(row.channelId) ?? [];
    const persistedSelectedLanguages = sanitizeSttLanguageSelection(row.selectedLanguages);
    const selectedLanguages = persistedSelectedLanguages.length > 0
      ? persistedSelectedLanguages
      : resolveDefaultConversationLanguages(row.user.defaultConversationLanguages);
    const normalizedNationality = row.user.nationality
      ? sanitizeSttLanguageSelection([row.user.nationality])[0] ?? null
      : null;
    const primaryLanguages = sanitizeSttLanguageSelection(
      row.user.primaryLanguages,
      normalizedNationality ? [normalizedNationality] : [],
    );
    members.push({
      userId: row.userId,
      name: row.user.name,
      handle: row.user.handle,
      image: row.user.image,
      imageCropScale: row.user.imageCropScale,
      imageCropX: row.user.imageCropX,
      imageCropY: row.user.imageCropY,
      displayLanguage: row.displayLanguage,
      defaultDisplayLanguage: resolvePersistedDisplayLanguage(row.user.defaultDisplayLanguage),
      // Existing shared-room rows can predate per-member language
      // initialization. Treat an empty row as "use this user's persisted
      // conversation defaults" so the first shared-room response contains
      // both members' real preferences instead of making the counterpart
      // disappear from the union.
      selectedLanguages,
      // Account-level "주 사용 언어" profile badge — public the same way
      // name/handle are (see GET /api/users/[userId], which already exposes
      // this to other users), not the per-room STT selection above.
      nationality: primaryLanguages[0] ?? normalizedNationality,
      nationalityCountry: resolveNationalityCountry(row.user.nationalityCountry, primaryLanguages),
      primaryLanguages,
      status: row.status,
      pausedAt: row.pausedAt,
      lastReadAt: row.lastReadAt,
      joinedAt: row.joinedAt,
      leftAt: row.leftAt,
      isOfficial: row.user.isOfficial === true,
      isOperator: row.user.isOperator === true,
    });
    membersByChannelId.set(row.channelId, members);
  }
  return membersByChannelId;
}

// A block between the viewer and their only other real member turns the
// room into a dead end, KakaoTalk-style: the room stays in the list, but
// the counterpart's identity is hidden and no further messages can flow in
// either direction. Scoped to rooms with EXACTLY 2 real members — a block
// against one member of a 3+ person room doesn't kill the whole room.
// Directional doesn't matter here: a block from either side hides the
// other, matching how materializePendingConversationInvitees already
// treats a block in either direction as blocking.
//
// `blockedUserIds` comes from listUserIdsBlockedWith, which needs only the
// viewer: it is read together with the members, not after them.
function resolveBlockedCounterpartUserIdByChannelId(
  viewerUserId: string,
  membersByChannelId: Map<string, ChannelMemberProfile[]>,
  blockedUserIds: ReadonlySet<string>,
): Map<string, string> {
  const result = new Map<string, string>();
  for (const [channelId, members] of membersByChannelId.entries()) {
    if (members.length !== 2) continue;
    const other = members.find((member) => member.userId !== viewerUserId);
    if (other && blockedUserIds.has(other.userId)) result.set(channelId, other.userId);
  }
  return result;
}

/** Everyone there is a block with, whichever side made it. */
async function listUserIdsBlockedWith(viewerUserId: string | null | undefined): Promise<Set<string>> {
  if (!viewerUserId) return new Set();
  const blocks = await prisma.userBlock.findMany({
    where: { OR: [{ blockerId: viewerUserId }, { blockedId: viewerUserId }] },
    select: { blockerId: true, blockedId: true },
  });
  return new Set(blocks.map((block) => (block.blockerId === viewerUserId ? block.blockedId : block.blockerId)));
}

// A shared room's title should read as "who else is in it," not a generic
// auto-generated label — and that label is different depending on who's
// looking, so it's computed at read time from membership, never stored.
// 2 members: the other person's name. 3+: every other member's name,
// comma-joined (e.g. "a, b, c"). Solo (0-1 members) keeps the stored title.
// Once someone has left (see leaveConversationChannel), they drop out of this
// list while others are still there. When nobody else is, the room keeps the
// name it had, the one of whoever left last: it used to turn into "대화 7" /
// "Conversation 1" (owner, 2026-12-30). A room the members have manually
// renamed (userEditedTitleAt set) always keeps that title instead —
// auto-naming only applies to the untouched default.
function resolveViewerFacingTitle(
  storedTitle: string,
  members: ChannelMemberProfile[] | undefined,
  viewerUserId: string | null | undefined,
  pendingInviteeProfiles: Array<{ userId: string; name: string | null; handle: string | null }> = [],
  userEditedTitleAt?: Date | null,
): string {
  if (userEditedTitleAt) return storedTitle;
  if (!viewerUserId || !members) return storedTitle;
  if (resolveEffectiveMemberCount(members, pendingInviteeProfiles.map((p) => p.userId)) < 2) return storedTitle;
  const present = [
    ...filterActiveMembers(members).filter((member) => member.userId !== viewerUserId),
    ...pendingInviteeProfiles,
  ];
  const others = present.length > 0 ? present : lastMembersToLeave(members, viewerUserId);
  const names = others.map((member) => member.name?.trim() || member.handle?.trim() || "").filter(Boolean);
  if (names.length === 0) return storedTitle;
  return names.join(", ");
}

// Once a room has 2+ real or pending members, one shared "display language" can't
// represent everyone's own reading preference — each member reads translated
// bubbles in their own language, sourced from their own membership row.
// Solo rooms (0-1 members) keep using the channel-wide value untouched.
function resolveViewerFacingDisplayLanguage(
  channelWideValue: string | null,
  members: ChannelMemberProfile[] | undefined,
  viewerUserId: string | null | undefined,
  pendingInviteeUserIds: string[] = [],
  pendingInviteeProfiles: PendingInviteeProfile[] = [],
): string | null {
  if (!viewerUserId || !members) return channelWideValue;
  if (resolveEffectiveMemberCount(members, pendingInviteeUserIds) < 2) return channelWideValue;
  const viewerMember = members.find((member) => member.userId === viewerUserId);
  const pendingViewer = pendingInviteeProfiles.find((profile) => profile.userId === viewerUserId);
  return viewerMember?.displayLanguage?.trim()
    || viewerMember?.defaultDisplayLanguage?.trim()
    || pendingViewer?.defaultDisplayLanguage?.trim()
    || channelWideValue;
}

// Once a room has 2+ real or pending members, one person's language
// selection shouldn't hide another member's still-wanted language from the
// shared picker — the picker shows the UNION of everyone's own
// selectedLanguages, each row attributed to whoever picked it. An empty
// membership row is resolved to that user's persisted conversation defaults
// by listChannelMembersByChannelId, and pending invitees are resolved from
// their user profile below. Solo rooms (0-1 total members) keep the
// channel-wide list as-is, with no attribution.
function resolveRoomLanguageUnion(
  channelWideSelectedLanguages: string[],
  members: ChannelMemberProfile[] | undefined,
  pendingInviteeUserIds: string[] = [],
  viewerUserId?: string | null,
  pendingInviteeProfiles: PendingInviteeProfile[] = [],
): { languages: string[]; attribution: Record<string, string[]> } {
  if (!members || resolveEffectiveMemberCount(members, pendingInviteeUserIds) < 2) {
    return { languages: [...channelWideSelectedLanguages], attribution: {} };
  }

  const attribution: Record<string, string[]> = {};
  const languageOrder: string[] = [];
  const addMemberLanguages = (userId: string, selectedLanguages: readonly string[]) => {
    for (const language of selectedLanguages) {
      if (!attribution[language]) {
        attribution[language] = [];
        languageOrder.push(language);
      }
      if (!attribution[language].includes(userId)) {
        attribution[language].push(userId);
      }
    }
  };

  // A departed member (leftAt set) no longer contributes a "still wanted"
  // language to the room's shared translation target list — see
  // filterActiveMembers.
  for (const member of filterActiveMembers(members)) {
    addMemberLanguages(member.userId, member.selectedLanguages);
  }

  const pendingInviteeProfileById = new Map(
    pendingInviteeProfiles.map((profile) => [profile.userId, profile]),
  );
  for (const userId of pendingInviteeUserIds) {
    const profile = pendingInviteeProfileById.get(userId);
    if (!profile) continue;
    addMemberLanguages(userId, profile.defaultConversationLanguages);
  }

  // Order the display list around the viewer's own picks, in their own pick
  // order, rather than a single room-wide join-order sequence every viewer
  // would otherwise see identically — a Korean speaker sees "KO, EN, JA"
  // while a Japanese speaker in the same room sees "JA, EN, KO", each led by
  // what's actually theirs. Falls back to the discovery order above when the
  // viewer isn't a real member yet (e.g. a still-pending invitee resolving
  // their own future view) or has picked nothing of their own yet.
  const viewerMember = viewerUserId ? members.find((member) => member.userId === viewerUserId) : undefined;
  if (viewerMember) {
    const ownOrder = viewerMember.selectedLanguages.filter((language) => attribution[language]);
    const ownOrderSet = new Set(ownOrder);
    const rest = languageOrder.filter((language) => !ownOrderSet.has(language));
    return { languages: [...ownOrder, ...rest], attribution };
  }

  return { languages: languageOrder, attribution };
}

// The picker's checked state and translation targets read the room UNION
// (resolveRoomLanguageUnion above), but deciding what a tap on a language row
// should DO — add or remove — has to read the caller's OWN picks, not the
// union: tapping a language that's only checked because another member
// picked it should add the caller as a co-picker, never remove it from the
// room. Solo rooms (0-1 members) have no distinction — own is the same list
// as the channel-wide value.
function resolveViewerOwnSelectedLanguages(
  channelWideValue: string[],
  members: ChannelMemberProfile[] | undefined,
  viewerUserId: string | null | undefined,
  pendingInviteeUserIds: string[] = [],
): string[] {
  if (!viewerUserId || !members) return [...channelWideValue];
  if (resolveEffectiveMemberCount(members, pendingInviteeUserIds) < 2) return [...channelWideValue];
  const viewerMember = members.find((member) => member.userId === viewerUserId);
  // No fallback to the channel-wide value here: an empty own list means the
  // viewer hasn't picked anything themselves (see resolveRoomLanguageUnion's
  // comment for why inheriting channel-wide is wrong once a room has 2+
  // members). A missing membership row shouldn't happen, but falls back
  // defensively rather than throwing.
  return viewerMember ? [...viewerMember.selectedLanguages] : [...channelWideValue];
}

// "One active room per account" is a per-person invariant, so once a room
// has 2+ real or pending members, the channel-wide status/pausedAt can't represent it —
// Alice pausing her other rooms shouldn't pause the shared room for Bob, and
// vice versa. Solo rooms (0-1 members) keep using the channel-wide fields.
function resolveViewerFacingStatus(
  channelWideValue: string,
  members: ChannelMemberProfile[] | undefined,
  viewerUserId: string | null | undefined,
  pendingInviteeUserIds: string[] = [],
): string {
  if (!viewerUserId || !members) return channelWideValue;
  if (resolveEffectiveMemberCount(members, pendingInviteeUserIds) < 2) return channelWideValue;
  const viewerMember = members.find((member) => member.userId === viewerUserId);
  return viewerMember?.status || channelWideValue;
}

function resolveViewerFacingPausedAt(
  channelWideValue: Date | null,
  members: ChannelMemberProfile[] | undefined,
  viewerUserId: string | null | undefined,
  pendingInviteeUserIds: string[] = [],
): Date | null {
  if (!viewerUserId || !members) return channelWideValue;
  if (resolveEffectiveMemberCount(members, pendingInviteeUserIds) < 2) return channelWideValue;
  const viewerMember = members.find((member) => member.userId === viewerUserId);
  return viewerMember ? viewerMember.pausedAt : channelWideValue;
}

// membersByChannelId already carries every field the list avatar needs (see
// listChannelMembersByChannelId) — this just drops the viewer's own row and
// the language/status fields the avatar has no use for. Only who is in the room
// now: a departed member drops out of the avatar stack immediately, not just on
// next room-composition change.
function resolveOtherMemberAvatars(
  members: ChannelMemberProfile[] | undefined,
  viewerUserId: string | null | undefined,
  blockedCounterpartUserId: string | null | undefined = null,
  pendingInviteeProfiles: PendingInviteeProfile[] = [],
): ConversationChannelOtherMember[] {
  if (!viewerUserId) return [];
  const realMembers = filterActiveMembers(members);
  return [
    ...realMembers,
    ...pendingInviteeProfiles,
  ]
    .filter((member) => member.userId !== viewerUserId)
    .map((member) => toMemberAvatar(member, member.userId === blockedCounterpartUserId));
}

/**
 * The viewer's own photo, for a room of their own. A room somebody left gets
 * none, so the list shows the placeholder (owner, 2026-12-31).
 */
function resolveSoloViewerAvatar(
  members: ChannelMemberProfile[] | undefined,
  viewerUserId: string | null | undefined,
): ConversationChannelOtherMember | undefined {
  if (!viewerUserId || members?.some((member) => member.leftAt && member.userId !== viewerUserId)) return undefined;
  const viewer = filterActiveMembers(members).find((member) => member.userId === viewerUserId);
  return viewer ? toMemberAvatar(viewer, false) : undefined;
}

function toMemberAvatar(member: ChannelMemberProfile | PendingInviteeProfile, isBlockedCounterpart: boolean): ConversationChannelOtherMember {
  return {
    userId: member.userId,
    name: member.name,
    image: isBlockedCounterpart ? null : member.image,
    imageCropScale: isBlockedCounterpart ? null : member.imageCropScale,
    imageCropX: isBlockedCounterpart ? null : member.imageCropX,
    imageCropY: isBlockedCounterpart ? null : member.imageCropY,
    ...(!isBlockedCounterpart && member.nationalityCountry ? { nationalityCountry: member.nationalityCountry } : {}),
    // Kept for a blocked counterpart too: the name stays visible, so its
    // label must as well.
    ...identityBadgeFlags(member),
  };
}

// Shared by both the 1:1 "message this person" entry point and the
// invite-friends group-creation flow — without it, knowing someone's user id
// is enough to bypass a block and reach (or create) shared room membership
// with them.
async function assertNoBlockAmong(userId: string, otherUserIds: string[]): Promise<void> {
  if (otherUserIds.length === 0) return;
  const block = await prisma.userBlock.findFirst({
    where: {
      OR: otherUserIds.flatMap((otherUserId) => [
        { blockerId: userId, blockedId: otherUserId },
        { blockerId: otherUserId, blockedId: userId },
      ]),
    },
    select: { blockerId: true },
  });
  if (block) {
    throw new Error("target_user_blocked");
  }
}

function createConversationSessionKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `conv_${crypto.randomUUID().replaceAll("-", "")}`;
  }

  return `conv_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

export function formatConversationChannelTitle(
  sequenceNumber: number,
  locale = "en",
): string {
  return formatLocalizedConversationTitle(locale, sequenceNumber);
}

export function normalizeConversationChannelStatus(
  rawStatus: string,
): AppConversationChannelStatus {
  return rawStatus === APP_CONVERSATION_STATUS_PAUSED
    ? APP_CONVERSATION_STATUS_PAUSED
    : APP_CONVERSATION_STATUS_ACTIVE;
}

function normalizeConversationMessageCount(value: number | null | undefined): number {
  return Number.isFinite(value) && (value ?? 0) > 0 ? Math.floor(value ?? 0) : 0;
}

function serializeConversationChannel(
  record: ConversationChannelRecord,
  latestMessagePreview?: string,
  latestMessageAt?: string | null,
  messageCount?: number,
  unreadMessageCount?: number,
  viewerFacingTitle?: string,
  viewerFacingDisplayLanguage?: string | null,
  viewerFacingStatus?: string,
  viewerFacingPausedAt?: Date | null,
  isMultiMember?: boolean,
  viewerFacingSelectedLanguages?: { languages: string[]; attribution: Record<string, string[]> },
  viewerOwnSelectedLanguages?: string[],
  isBlockedCounterpart?: boolean,
  otherMembers?: ConversationChannelOtherMember[],
  viewerMember?: ConversationChannelOtherMember,
): ConversationChannelSummary {
  const selectedLanguages = viewerFacingSelectedLanguages
    ? [...viewerFacingSelectedLanguages.languages]
    : [...record.selectedLanguages];
  const speechLanguages = record.speechLanguages.length > 0
    ? [...record.speechLanguages]
    : [...selectedLanguages];
  const translationLanguagesLinked = record.translationLanguagesLinked !== false;

  return {
    id: record.id,
    sequenceNumber: record.sequenceNumber,
    title: viewerFacingTitle ?? record.title,
    status: normalizeConversationChannelStatus(viewerFacingStatus ?? record.status),
    sessionKey: record.sessionKey,
    isMultiMember: isMultiMember === true,
    isBlockedCounterpart: isBlockedCounterpart === true,
    otherMembers: otherMembers ?? [],
    ...(viewerMember && !otherMembers?.length ? { viewerMember } : {}),
    ...(typeof messageCount === "number"
      ? { messageCount: normalizeConversationMessageCount(messageCount) }
      : {}),
    ...(typeof unreadMessageCount === "number"
      ? { unreadMessageCount: normalizeConversationMessageCount(unreadMessageCount) }
      : {}),
    selectedLanguages,
    selectedLanguagesAttribution: viewerFacingSelectedLanguages?.attribution ?? {},
    viewerSelectedLanguages: viewerOwnSelectedLanguages ? [...viewerOwnSelectedLanguages] : selectedLanguages,
    speechLanguages,
    translationLanguagesLinked,
    defaultDisplayLanguage: viewerFacingDisplayLanguage !== undefined
      ? (viewerFacingDisplayLanguage?.trim() || null)
      : (record.defaultDisplayLanguage?.trim() || null),
    latestMessagePreview,
    latestMessageAt: latestMessageAt || null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    pausedAt: (viewerFacingPausedAt !== undefined ? viewerFacingPausedAt : record.pausedAt)?.toISOString() ?? null,
    shareToken: record.shareToken,
    shareEnabled: record.shareEnabled === true,
    isPublic: record.isPublic === true,
    ...(record.isPublic === true && record.isVoiceRoom === true ? { isVoiceRoom: true } : {}),
    ...(record.isDuoCall === true ? { isDuoCall: true } : {}),
    roomCode: record.roomCode,
  };
}

function normalizeConversationPreview(rawValue: string | null | undefined): string {
  return (rawValue || "").replace(/\s+/g, " ").trim();
}

// Prefers the translation matching the viewer's own resolved display
// language over the speaker's original-language text, so the conversation
// list preview reads in the same language the viewer sees inside the room.
// Falls back to the original text when there is no display language, no
// matching translation, or the display language is the source language.
function resolveLatestMessagePreviewForViewer(
  latestMessage: { preview: string; translations: Record<string, string> } | undefined,
  viewerDisplayLanguage: string | null | undefined,
): string | undefined {
  if (!latestMessage) return undefined;
  const translatedPreview = viewerDisplayLanguage
    ? latestMessage.translations[viewerDisplayLanguage.trim()]
    : undefined;
  return translatedPreview || latestMessage.preview;
}

type LatestMessageSummary = {
  preview: string;
  // Finalized translations of the preview, keyed by language — same shape
  // the in-room hydration builds (see the utterances.map translations loop
  // below) — so the list preview can show the viewer's own display language
  // instead of always the speaker's original language.
  translations: Record<string, string>;
  createdAt: string | null;
};

function readStringValue(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized || null;
}

function readStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const values: string[] = [];
  for (const rawValue of value) {
    const normalized = readStringValue(rawValue);
    if (!normalized || values.includes(normalized)) continue;
    values.push(normalized);
  }
  return values;
}

function readJsonObject(value: Prisma.JsonValue | null | undefined): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

type LatestVisibleMessageRow = {
  sessionKey: string;
  id: string;
  createdAt: Date;
  sourceLanguage: string;
  metadata: Prisma.JsonValue | null;
};

function normalizeLatestMessageSessionKeys(sessionKeys: string[]): string[] {
  return [...new Set(sessionKeys.filter((sessionKey) => typeof sessionKey === "string" && sessionKey.trim()))];
}

// Latest visible message per room, one row per session key, computed in SQL.
// Prisma's `distinct` (without the nativeDistinct preview) fetches every
// visible message of every requested room and dedups in memory, which was the
// dominant source of database egress for the conversation list. The LATERAL
// LIMIT 1 walks app_messages_session_created_at_desc_idx and returns at most
// one row per key. The visibility predicate mirrors buildVisibleMessageWhere().
async function listLatestVisibleMessagesBySessionKey(
  sessionKeys: string[],
): Promise<LatestVisibleMessageRow[]> {
  const uniqueSessionKeys = normalizeLatestMessageSessionKeys(sessionKeys);
  if (uniqueSessionKeys.length === 0) {
    return [];
  }

  return prisma.$queryRaw<LatestVisibleMessageRow[]>(Prisma.sql`
    SELECT
      k.session_key AS "sessionKey",
      latest.id AS "id",
      latest.created_at AS "createdAt",
      latest.source_language AS "sourceLanguage",
      latest.metadata AS "metadata"
    FROM unnest(${uniqueSessionKeys}::text[]) AS k(session_key)
    CROSS JOIN LATERAL (
      SELECT m.id, m.created_at, m.source_language, m.metadata
      FROM app.app_messages AS m
      WHERE m.session_key = k.session_key
        AND (m.is_deleted = false OR m.is_deleted IS NULL)
        AND (m.metadata -> 'voiceCaption') IS NULL
      ORDER BY m.created_at DESC, m.id DESC
      LIMIT 1
    ) AS latest
  `);
}

async function listLatestMessageSummaryBySessionKey(
  sessionKeys: string[],
): Promise<Map<string, LatestMessageSummary>> {
  const latestRows = await listLatestVisibleMessagesBySessionKey(sessionKeys);
  if (latestRows.length === 0) {
    return new Map();
  }

  const contentRows = await prisma.appMessageContent.findMany({
    where: {
      messageId: {
        in: latestRows.map((row) => row.id),
      },
      ...buildVisibleMessageContentWhere(),
    },
    orderBy: { createdAt: "asc" },
    select: {
      messageId: true,
      contentType: true,
      language: true,
      text: true,
    },
  });
  const contentsByMessageId = new Map<string, Array<{ contentType: string; language: string; text: string }>>();
  for (const content of contentRows) {
    const bucket = contentsByMessageId.get(content.messageId);
    const entry = { contentType: content.contentType, language: content.language, text: content.text };
    if (bucket) {
      bucket.push(entry);
    } else {
      contentsByMessageId.set(content.messageId, [entry]);
    }
  }
  const latestMessages = latestRows.map((row) => ({
    sessionKey: row.sessionKey,
    createdAt: row.createdAt,
    sourceLanguage: row.sourceLanguage,
    metadata: row.metadata,
    contents: contentsByMessageId.get(row.id) ?? [],
  }));

  const summaryBySessionKey = new Map<string, LatestMessageSummary>();
  for (const message of latestMessages) {
    const sourceContents = message.contents.filter((content) => content.contentType === "SOURCE");
    const sourceContent = sourceContents.find((content) => content.language === message.sourceLanguage)
      || sourceContents[0]
      || null;
    const storedTranslations: Record<string, string> = {};
    for (const content of message.contents) {
      if (content.contentType !== "TRANSLATION_FINAL") continue;
      const language = content.language.trim();
      const text = normalizeConversationPreview(content.text);
      if (!language || !text) continue;
      storedTranslations[language] = text;
    }
    const metadata = readJsonObject(message.metadata);
    const clientMetadata = readJsonObject((metadata?.clientMetadata as Prisma.JsonValue | undefined) ?? null);
    const storedTargetLanguages = readStringArray(metadata?.translationTargetLanguages);
    // Same repair as hydration: canonical Chinese keys (legacy `zh` rows) in
    // their variant's script, so a zh-TW viewer's preview finds its text.
    const normalizedContent = normalizeChineseContent({
      sourceLanguage: (message.sourceLanguage || "").trim() || "unknown",
      sourceText: sourceContent?.text?.trim() || "",
      translations: storedTranslations,
      targetLanguages: storedTargetLanguages,
      candidates: storedTargetLanguages,
      sourceScriptIsEvidence: clientMetadata?.reason === "manual_text_input",
    });
    const preview = normalizeConversationPreview(normalizedContent.sourceDisplayText ?? sourceContent?.text);
    const translations = normalizedContent.translations;
    if (!message.sessionKey) continue;
    summaryBySessionKey.set(message.sessionKey, {
      preview,
      translations,
      createdAt: message.createdAt.toISOString(),
    });
  }

  return summaryBySessionKey;
}

async function listLatestMessageCreatedAtBySessionKey(
  sessionKeys: string[],
): Promise<Map<string, Date>> {
  const latestMessages = await listLatestVisibleMessagesBySessionKey(sessionKeys);

  const latestCreatedAtBySessionKey = new Map<string, Date>();
  for (const message of latestMessages) {
    if (message.sessionKey) {
      latestCreatedAtBySessionKey.set(message.sessionKey, message.createdAt);
    }
  }
  return latestCreatedAtBySessionKey;
}

async function selectMostRecentlyMessagedConversation(
  records: ConversationChannelRecord[],
): Promise<ConversationChannelRecord | null> {
  if (records.length === 0) return null;

  // app_messages.created_at is the source of truth for room recency. A room
  // with no messages yet falls back to its creation time so pending invite
  // rooms still resolve deterministically.
  const latestCreatedAtBySessionKey = await listLatestMessageCreatedAtBySessionKey(
    records.map((record) => record.sessionKey),
  );
  return [...records].sort((left, right) => {
    const leftLatestAt = latestCreatedAtBySessionKey.get(left.sessionKey)?.getTime() ?? left.createdAt.getTime();
    const rightLatestAt = latestCreatedAtBySessionKey.get(right.sessionKey)?.getTime() ?? right.createdAt.getTime();
    if (leftLatestAt !== rightLatestAt) return rightLatestAt - leftLatestAt;

    const createdAtDifference = right.createdAt.getTime() - left.createdAt.getTime();
    if (createdAtDifference !== 0) return createdAtDifference;
    return right.id.localeCompare(left.id);
  })[0] ?? null;
}

// Counted room by room through the (session_key, created_at) index. As one
// `session_key IN (…) GROUP BY session_key` the planner gave up on that index
// once a member was in 643 rooms and read all of app_messages (2 GB) for every
// conversation list: 0.05 s became 7 s, and every page of the app waits for it
// (2026-12-24, the account that welcomes each new member). An aggregate inside
// LATERAL cannot be turned into a join, so the number of rooms never changes
// the plan. The caption test (`->>`: no key, or a JSON null) is the one of
// buildVoiceCaptionVisibleWhere() without a viewer.
async function listVisibleMessageCountsBySessionKey(
  sessionKeys: string[],
): Promise<Map<string, number>> {
  const uniqueSessionKeys = normalizeLatestMessageSessionKeys(sessionKeys);
  if (uniqueSessionKeys.length === 0) {
    return new Map();
  }

  const rows = await prisma.$queryRaw<Array<{
    sessionKey: string;
    messageCount: number | bigint;
  }>>(Prisma.sql`
    SELECT
      k.session_key AS "sessionKey",
      counted.total AS "messageCount"
    FROM unnest(${uniqueSessionKeys}::text[]) AS k(session_key)
    CROSS JOIN LATERAL (
      SELECT COUNT(*)::int AS total
      FROM app.app_messages AS m
      WHERE m.session_key = k.session_key
        AND (m.is_deleted = false OR m.is_deleted IS NULL)
        AND (m.metadata ->> 'voiceCaption') IS NULL
    ) AS counted
    WHERE counted.total > 0
  `);

  const countBySessionKey = new Map<string, number>();
  for (const row of rows) {
    if (!row.sessionKey) continue;
    countBySessionKey.set(row.sessionKey, normalizeConversationMessageCount(Number(row.messageCount)));
  }

  return countBySessionKey;
}

// Per room through the index too (see listVisibleMessageCountsBySessionKey), and
// only the messages after the member's last read, so a long room costs nothing.
async function listUnreadMessageCountsByChannelId(
  channelIds: string[],
  viewerUserId?: string | null,
): Promise<Map<string, number>> {
  if (channelIds.length === 0 || !viewerUserId) {
    return new Map();
  }

  const rows = await prisma.$queryRaw<Array<{
    channelId: string;
    unreadCount: number | bigint;
  }>>(Prisma.sql`
    SELECT
      channel.id AS "channelId",
      unread.total AS "unreadCount"
    FROM app.app_conversation_channel_members AS member
    JOIN app.app_conversation_channels AS channel
      ON channel.id = member.channel_id
      AND (channel.is_deleted = false OR channel.is_deleted IS NULL)
    CROSS JOIN LATERAL (
      SELECT COUNT(*)::int AS total
      FROM app.app_messages AS message
      WHERE message.session_key = channel.session_key
        AND message.created_at > COALESCE(member.last_read_at, '-infinity'::timestamp)
        AND (message.is_deleted = false OR message.is_deleted IS NULL)
        AND (message.metadata -> 'voiceCaption') IS NULL
        AND message.user_id IS NOT NULL
        AND message.user_id <> member.user_id
    ) AS unread
    WHERE member.user_id = ${viewerUserId}
      AND channel.id = ANY(${channelIds}::text[])
      AND unread.total > 0
  `);

  const unreadCountByChannelId = new Map<string, number>();
  for (const row of rows) {
    const count = Number(row.unreadCount);
    if (!row.channelId || !Number.isFinite(count)) continue;
    unreadCountByChannelId.set(row.channelId, normalizeConversationMessageCount(count));
  }
  return unreadCountByChannelId;
}

async function serializeConversationChannelWithPreview(
  record: ConversationChannelRecord,
  viewerUserId?: string | null,
): Promise<ConversationChannelSummary> {
  const [summaryBySessionKey, membersByChannelId, pendingInviteeProfileById, blockedUserIds] = await Promise.all([
    listLatestMessageSummaryBySessionKey([record.sessionKey]),
    viewerUserId ? listChannelMembersByChannelId([record.id]) : Promise.resolve(new Map<string, ChannelMemberProfile[]>()),
    listPendingInviteeProfilesByUserIds(record.pendingInviteeUserIds),
    listUserIdsBlockedWith(viewerUserId),
  ]);
  const latestMessage = summaryBySessionKey.get(record.sessionKey);
  const pendingInviteeProfiles = record.pendingInviteeUserIds
    .map((userId) => pendingInviteeProfileById.get(userId))
    .filter((profile): profile is PendingInviteeProfile => Boolean(profile));
  const blockedCounterpartByChannelId = viewerUserId
    ? resolveBlockedCounterpartUserIdByChannelId(viewerUserId, membersByChannelId, blockedUserIds)
    : new Map<string, string>();
  const viewerFacingDisplayLanguage = resolveViewerFacingDisplayLanguage(
    record.defaultDisplayLanguage,
    membersByChannelId.get(record.id),
    viewerUserId,
    record.pendingInviteeUserIds,
    pendingInviteeProfiles,
  );
  return serializeConversationChannel(
    record,
    resolveLatestMessagePreviewForViewer(latestMessage, viewerFacingDisplayLanguage),
    latestMessage?.createdAt,
    undefined,
    undefined,
    resolveViewerFacingTitle(record.title, membersByChannelId.get(record.id), viewerUserId, pendingInviteeProfiles, record.userEditedTitleAt),
    viewerFacingDisplayLanguage,
    resolveViewerFacingStatus(record.status, membersByChannelId.get(record.id), viewerUserId, record.pendingInviteeUserIds),
    resolveViewerFacingPausedAt(record.pausedAt, membersByChannelId.get(record.id), viewerUserId, record.pendingInviteeUserIds),
    resolveEffectiveMemberCount(membersByChannelId.get(record.id), record.pendingInviteeUserIds) >= 2,
    resolveRoomLanguageUnion(
      record.selectedLanguages,
      membersByChannelId.get(record.id),
      record.pendingInviteeUserIds,
      viewerUserId,
      pendingInviteeProfiles,
    ),
    resolveViewerOwnSelectedLanguages(record.selectedLanguages, membersByChannelId.get(record.id), viewerUserId, record.pendingInviteeUserIds),
    blockedCounterpartByChannelId.has(record.id),
    resolveOtherMemberAvatars(
      membersByChannelId.get(record.id),
      viewerUserId,
      blockedCounterpartByChannelId.get(record.id),
      pendingInviteeProfiles,
    ),
    resolveSoloViewerAvatar(membersByChannelId.get(record.id), viewerUserId),
  );
}

function buildListedChannelWhere(memberWhere: Prisma.AppConversationChannelWhereInput): Prisma.AppConversationChannelWhereInput {
  return {
    ...memberWhere,
    ...buildVisibleConversationWhere(),
    // The hidden room of a 1:1 voice talk from a post is in no list.
    isDuoCall: false,
  };
}

type ListedRoom = { id: string; sessionKey: string };

async function listConversationChannelsForMember(
  memberWhere: Prisma.AppConversationChannelWhereInput,
  options: ListConversationChannelsForUserOptions = {},
  viewerUserId?: string | null,
  // Only these rooms. With their session keys known, everything about them is
  // read at once with their own rows; else the rows have to come first.
  rooms?: ListedRoom[],
): Promise<ConversationChannelSummary[]> {
  const readRecords = () => prisma.appConversationChannel.findMany({
    where: {
      ...buildListedChannelWhere(memberWhere),
      ...(rooms ? { id: { in: rooms.map((room) => room.id) } } : {}),
    },
    orderBy: [
      { updatedAt: "desc" },
      { createdAt: "desc" },
    ],
    select: conversationChannelSelect,
  });
  const withInviteeProfiles = async (records: ConversationChannelRecord[]) => ({
    records,
    pendingInviteeProfileById: await listPendingInviteeProfilesByUserIds(
      [...new Set(records.flatMap((record) => record.pendingInviteeUserIds))],
    ),
  });
  const recordsFirst = rooms ? null : await readRecords();
  const listed: ListedRoom[] = recordsFirst ?? rooms ?? [];
  if (listed.length === 0) {
    return [];
  }

  // Each read is several trips over the network. One after another they were
  // most of the wait for the chat list, not the database (2026-12-29).
  const channelIds = listed.map((room) => room.id);
  const sessionKeys = [...new Set(listed.map((room) => room.sessionKey))];
  const withMessages = options.includeMessageSummaries !== false;
  const [
    { records, pendingInviteeProfileById },
    membersByChannelId,
    blockedUserIds,
    latestMessageSummaryBySessionKey,
    messageCountBySessionKey,
    unreadMessageCountByChannelId,
    voiceCallCountByChannelId,
  ] = await Promise.all([
    recordsFirst ? withInviteeProfiles(recordsFirst) : readRecords().then(withInviteeProfiles),
    viewerUserId
      ? listChannelMembersByChannelId(channelIds)
      : Promise.resolve(new Map<string, ChannelMemberProfile[]>()),
    listUserIdsBlockedWith(viewerUserId),
    listLatestMessageSummaryBySessionKey(withMessages ? sessionKeys : []),
    listVisibleMessageCountsBySessionKey(withMessages ? sessionKeys : []),
    listUnreadMessageCountsByChannelId(withMessages ? channelIds : [], viewerUserId),
    listLiveVoiceCallParticipantCountsByChannelId(withMessages ? channelIds : []),
  ]);
  const resolvePendingInviteeProfiles = (record: ConversationChannelRecord) => record.pendingInviteeUserIds
    .map((userId) => pendingInviteeProfileById.get(userId))
    .filter((profile): profile is PendingInviteeProfile => Boolean(profile));
  const blockedCounterpartByChannelId = viewerUserId
    ? resolveBlockedCounterpartUserIdByChannelId(viewerUserId, membersByChannelId, blockedUserIds)
    : new Map<string, string>();

  if (!withMessages) {
    return records.map((record) => serializeConversationChannel(
      record,
      undefined,
      undefined,
      undefined,
      undefined,
      resolveViewerFacingTitle(record.title, membersByChannelId.get(record.id), viewerUserId, resolvePendingInviteeProfiles(record), record.userEditedTitleAt),
      resolveViewerFacingDisplayLanguage(record.defaultDisplayLanguage, membersByChannelId.get(record.id), viewerUserId, record.pendingInviteeUserIds, resolvePendingInviteeProfiles(record)),
      resolveViewerFacingStatus(record.status, membersByChannelId.get(record.id), viewerUserId, record.pendingInviteeUserIds),
      resolveViewerFacingPausedAt(record.pausedAt, membersByChannelId.get(record.id), viewerUserId, record.pendingInviteeUserIds),
      resolveEffectiveMemberCount(membersByChannelId.get(record.id), record.pendingInviteeUserIds) >= 2,
      resolveRoomLanguageUnion(
        record.selectedLanguages,
        membersByChannelId.get(record.id),
        record.pendingInviteeUserIds,
        viewerUserId,
        resolvePendingInviteeProfiles(record),
      ),
      resolveViewerOwnSelectedLanguages(record.selectedLanguages, membersByChannelId.get(record.id), viewerUserId, record.pendingInviteeUserIds),
      blockedCounterpartByChannelId.has(record.id),
      resolveOtherMemberAvatars(
        membersByChannelId.get(record.id),
        viewerUserId,
        blockedCounterpartByChannelId.get(record.id),
        resolvePendingInviteeProfiles(record),
      ),
      resolveSoloViewerAvatar(membersByChannelId.get(record.id), viewerUserId),
    ));
  }

  return records
    .map((record) => {
      const summary = buildListedChannelSummary(record);
      const voiceCount = voiceCallCountByChannelId.get(record.id) ?? 0;
      return voiceCount > 0 ? { ...summary, voiceCallParticipantCount: voiceCount } : summary;
    })
    .sort((left, right) => {
      const leftTimestamp = Date.parse(left.latestMessageAt || left.createdAt) || 0;
      const rightTimestamp = Date.parse(right.latestMessageAt || right.createdAt) || 0;
      return rightTimestamp - leftTimestamp;
    });

  function buildListedChannelSummary(record: ConversationChannelRecord): ConversationChannelSummary {
    {
      const latestMessage = latestMessageSummaryBySessionKey.get(record.sessionKey);
      const viewerFacingDisplayLanguage = resolveViewerFacingDisplayLanguage(
        record.defaultDisplayLanguage,
        membersByChannelId.get(record.id),
        viewerUserId,
        record.pendingInviteeUserIds,
        resolvePendingInviteeProfiles(record),
      );
      return serializeConversationChannel(
        record,
        resolveLatestMessagePreviewForViewer(latestMessage, viewerFacingDisplayLanguage),
        latestMessage?.createdAt,
        messageCountBySessionKey.get(record.sessionKey) ?? 0,
        unreadMessageCountByChannelId.get(record.id) ?? 0,
        resolveViewerFacingTitle(record.title, membersByChannelId.get(record.id), viewerUserId, resolvePendingInviteeProfiles(record), record.userEditedTitleAt),
        viewerFacingDisplayLanguage,
        resolveViewerFacingStatus(record.status, membersByChannelId.get(record.id), viewerUserId, record.pendingInviteeUserIds),
        resolveViewerFacingPausedAt(record.pausedAt, membersByChannelId.get(record.id), viewerUserId, record.pendingInviteeUserIds),
        resolveEffectiveMemberCount(membersByChannelId.get(record.id), record.pendingInviteeUserIds) >= 2,
        resolveRoomLanguageUnion(
          record.selectedLanguages,
          membersByChannelId.get(record.id),
          record.pendingInviteeUserIds,
          viewerUserId,
          resolvePendingInviteeProfiles(record),
        ),
        resolveViewerOwnSelectedLanguages(record.selectedLanguages, membersByChannelId.get(record.id), viewerUserId, record.pendingInviteeUserIds),
        blockedCounterpartByChannelId.has(record.id),
        resolveOtherMemberAvatars(
          membersByChannelId.get(record.id),
          viewerUserId,
          blockedCounterpartByChannelId.get(record.id),
          resolvePendingInviteeProfiles(record),
        ),
        resolveSoloViewerAvatar(membersByChannelId.get(record.id), viewerUserId),
      );
    }
  }
}

/** Active (not left) participants of each channel's live voice call. */
async function listLiveVoiceCallParticipantCountsByChannelId(channelIds: string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (channelIds.length === 0) return counts;
  // Free seats of phones that dropped out of a call, so the row does not
  // keep showing them in it.
  const liveChannelIds = await reconcileListedLiveCalls(channelIds).catch(() => null);
  if (liveChannelIds?.length === 0) return counts;
  try {
    const calls = await prisma.appVoiceCall.findMany({
      where: { channelId: { in: liveChannelIds ?? channelIds }, status: "live" },
      select: { channelId: true, _count: { select: { participants: { where: { leftAt: null } } } } },
    });
    for (const call of calls) {
      if (call._count.participants > 0) counts.set(call.channelId, call._count.participants);
    }
  } catch (error) {
    // The list must load even where the voice tables are missing.
    console.warn("[conversations] voice_call_counts_failed", error instanceof Error ? error.name : "unknown");
  }
  return counts;
}

export async function listConversationChannelsForUser(
  userId: string,
  options: ListConversationChannelsForUserOptions = {},
): Promise<ConversationChannelSummary[]> {
  return listConversationChannelsForMember(buildVisibleMembershipWhere(userId), options, userId);
}

/** Rooms sent first: one screenful and a scroll more. */
export const RECENT_CONVERSATIONS_LIMIT = 40;

export type RecentConversationChannels = {
  conversations: ConversationChannelSummary[];
  /** The member has more rooms than these. */
  partial: boolean;
};

/**
 * The member's rooms with the latest messages. The whole list of a member in
 * 682 rooms is 0.9 MB and took 1 to 9 s, and it was asked for again on every
 * new message and by every tab's unread badge (owner, 2026-12-24).
 */
export async function listRecentConversationChannelsForUser(
  userId: string,
  limit: number = RECENT_CONVERSATIONS_LIMIT,
): Promise<RecentConversationChannels> {
  // The same rooms as buildListedChannelWhere, each with its own latest message
  // (see listVisibleMessageCountsBySessionKey on why it is LATERAL).
  const rooms = await prisma.$queryRaw<Array<ListedRoom & { total: number | bigint }>>(Prisma.sql`
    SELECT channel.id AS "id", channel.session_key AS "sessionKey", COUNT(*) OVER () AS "total"
    FROM app.app_conversation_channel_members AS member
    JOIN app.app_conversation_channels AS channel
      ON channel.id = member.channel_id
      AND (channel.is_deleted = false OR channel.is_deleted IS NULL)
      AND channel.is_duo_call = false
    LEFT JOIN LATERAL (
      SELECT m.created_at
      FROM app.app_messages AS m
      WHERE m.session_key = channel.session_key
        AND (m.is_deleted = false OR m.is_deleted IS NULL)
        AND (m.metadata -> 'voiceCaption') IS NULL
      ORDER BY m.created_at DESC
      LIMIT 1
    ) AS recent ON true
    WHERE member.user_id = ${userId}
      AND member.left_at IS NULL
    ORDER BY COALESCE(recent.created_at, channel.created_at) DESC, channel.id DESC
    LIMIT ${limit}
  `);
  return {
    conversations: await listConversationChannelsForMember(
      buildVisibleMembershipWhere(userId),
      {},
      userId,
      rooms.map(({ id, sessionKey }) => ({ id, sessionKey })),
    ),
    partial: Number(rooms[0]?.total ?? 0) > rooms.length,
  };
}

/** Unread messages in every room the chat list shows (isChatListConversation), for the tab's number. */
export async function countUnreadChatListMessagesForUser(userId: string): Promise<number> {
  const rows = await prisma.$queryRaw<Array<{ total: number | bigint | null }>>(Prisma.sql`
    SELECT COALESCE(SUM(unread.total), 0)::int AS total
    FROM app.app_conversation_channel_members AS member
    JOIN app.app_conversation_channels AS channel
      ON channel.id = member.channel_id
      AND (channel.is_deleted = false OR channel.is_deleted IS NULL)
      AND channel.is_duo_call = false
      AND NOT (channel.is_public = true AND channel.is_voice_room = true)
    CROSS JOIN LATERAL (
      SELECT COUNT(*)::int AS total
      FROM app.app_messages AS message
      WHERE message.session_key = channel.session_key
        AND message.created_at > COALESCE(member.last_read_at, '-infinity'::timestamp)
        AND (message.is_deleted = false OR message.is_deleted IS NULL)
        AND (message.metadata -> 'voiceCaption') IS NULL
        AND message.user_id IS NOT NULL
        AND message.user_id <> member.user_id
    ) AS unread
    WHERE member.user_id = ${userId}
      AND member.left_at IS NULL
  `);
  return normalizeConversationMessageCount(Number(rows[0]?.total ?? 0));
}

export async function listConversationChannelsForExternalUserId(
  externalUserId: string,
  options: ListConversationChannelsForUserOptions = {},
): Promise<ConversationChannelSummary[]> {
  const normalizedExternalUserId = externalUserId.trim();
  if (!normalizedExternalUserId) return [];

  // Resolve the real internal user id so per-viewer title/display-language
  // overrides (which key off userId, not externalUserId) still apply on this
  // native-tracking-identity path.
  const user = await prisma.user.findUnique({
    where: { externalUserId: normalizedExternalUserId },
    select: { id: true },
  });

  return listConversationChannelsForMember({
    members: {
      some: { user: { is: { externalUserId: normalizedExternalUserId } } },
    },
  }, options, user?.id);
}

type CreateConversationChannelOptions = {
  locale?: string;
  preferredSessionKey?: string;
  selectedLanguages?: string[];
  speechLanguages?: string[];
  translationLanguagesLinked?: boolean;
  inviteeUserIds?: string[];
};

async function createConversationChannelRecordForUser(
  userId: string,
  options?: CreateConversationChannelOptions,
): Promise<ConversationChannelRecord> {
  const normalizedLocale = (options?.locale || "en").trim() || "en";
  const normalizedPreferredSessionKey = (options?.preferredSessionKey || "").trim();
  const normalizedSelectedLanguages = sanitizeSttLanguageSelection(options?.selectedLanguages);
  const normalizedSpeechLanguages = sanitizeSttLanguageSelection(options?.speechLanguages);
  const translationLanguagesLinked = options?.translationLanguagesLinked !== false;
  const inviteeUserIds = [...new Set((options?.inviteeUserIds || []).filter((id) => id && id !== userId))];
  if (inviteeUserIds.length > MAX_CONVERSATION_MEMBERS - 1) {
    throw new Error("too_many_invitees");
  }
  await assertNoBlockAmong(userId, inviteeUserIds);

  // A new shared room starts from each participant's persisted conversation
  // defaults. The owner is written immediately; pending invitees are read
  // from their user profile until first-message materialization creates their
  // membership row.
  const defaultUserIds = [userId, ...inviteeUserIds];
  const [defaultLanguagesByUserId, defaultDisplayLanguagesByUserId] = await Promise.all([
    listUserDefaultConversationLanguagesById(defaultUserIds),
    listUserDefaultDisplayLanguagesById(defaultUserIds),
  ]);
  const ownerDefaultConversationLanguages = defaultLanguagesByUserId.get(userId)
    ?? deriveDefaultSttLanguagesForLocale(normalizedLocale);
  // A caller that omits both (e.g. "message this person," which has no
  // language-selection step of its own) still needs a REAL persisted
  // default, not just an empty array: an empty selectedLanguages means empty
  // attribution too, so a client rendering its own locale-based fallback as
  // "selected" would show a language nobody has actually picked according to
  // the server — checked, but with no "who picked this" badge possible,
  // since nothing was ever written. Match what the regular new-conversation
  // client flow already sends explicitly (deriveDefaultSttLanguagesForLocale).
  const resolvedSpeechLanguages = normalizedSpeechLanguages.length > 0
    ? normalizedSpeechLanguages
    : normalizedSelectedLanguages.length > 0
      ? [...normalizedSelectedLanguages]
      : [...ownerDefaultConversationLanguages];
  const resolvedSelectedLanguages = normalizedSelectedLanguages.length > 0
    ? normalizedSelectedLanguages
    : [...resolvedSpeechLanguages];
  const ownerDefaultDisplayLanguage = defaultDisplayLanguagesByUserId.get(userId) ?? null;
  const ownerDisplayLanguage = ownerDefaultDisplayLanguage
    && resolvedSelectedLanguages.includes(ownerDefaultDisplayLanguage)
    ? ownerDefaultDisplayLanguage
    : null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const record = await prisma.$transaction(async (tx) => {
        const lastChannel = await tx.appConversationChannel.findFirst({
          where: { ownerUserId: userId, ...buildVisibleConversationWhere() },
          orderBy: { sequenceNumber: "desc" },
          select: { sequenceNumber: true },
        });
        const sequenceNumber = (lastChannel?.sequenceNumber ?? 0) + 1;

        const lowestChannel = await tx.appConversationChannel.findFirst({
          where: { ownerUserId: userId },
          orderBy: { sequenceNumber: "asc" },
          select: { sequenceNumber: true },
        });
        const vacatedSequenceNumber = Math.min(lowestChannel?.sequenceNumber ?? 0, sequenceNumber) - 1;

        await tx.appConversationChannel.updateMany({
          where: { ownerUserId: userId, sequenceNumber, isDeleted: true },
          data: { sequenceNumber: vacatedSequenceNumber },
        });

        const created = await tx.appConversationChannel.create({
          data: {
            ownerUserId: userId,
            sequenceNumber,
            title: formatConversationChannelTitle(sequenceNumber, normalizedLocale),
            status: APP_CONVERSATION_STATUS_PAUSED,
            sessionKey: normalizedPreferredSessionKey || createConversationSessionKey(),
            selectedLanguages: resolvedSelectedLanguages,
            speechLanguages: resolvedSpeechLanguages,
            translationLanguagesLinked,
            ...(inviteeUserIds.length === 0 && ownerDisplayLanguage
              ? { defaultDisplayLanguage: ownerDisplayLanguage }
              : {}),
            pausedAt: new Date(),
            // Invitees get no membership row yet — see the field's doc
            // comment. materializePendingConversationInvitees turns these
            // into real members the moment the owner sends a first message.
            pendingInviteeUserIds: inviteeUserIds,
          },
          select: conversationChannelSelect,
        });

        // Only the creator becomes a real member at creation time. Mirroring
        // the channel's just-created status/pausedAt here (rather than
        // relying on the column's schema default) matters once a second
        // member is materialized later — a shared room's members must start
        // out paused exactly like a solo room does, until someone explicitly
        // activates it. This row also mirrors the channel's starting
        // selectedLanguages so the room's union isn't empty the moment it
        // becomes multi-member; see resolveRoomLanguageUnion.
        await tx.appConversationChannelMember.createMany({
          data: [
            {
              channelId: created.id,
              userId,
              role: "owner",
              status: created.status,
              pausedAt: created.pausedAt,
              selectedLanguages: resolvedSelectedLanguages,
              ...(ownerDisplayLanguage ? { displayLanguage: ownerDisplayLanguage } : {}),
            },
          ],
          skipDuplicates: true,
        });

        if (inviteeUserIds.length > 0) {
          // Same event-log row a later inviteMembersToConversationChannel
          // call writes — drives the "{owner} invited {invitee}" notice from
          // the very start of a fresh group room, not just for invites added
          // afterward.
          await tx.appConversationChannelInvite.createMany({
            data: inviteeUserIds.map((inviteeUserId) => ({
              channelId: created.id,
              inviteeUserId,
              invitedByUserId: userId,
            })),
            skipDuplicates: true,
          });
        }

        return created;
      });

      return record;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError
        && error.code === "P2002"
      ) {
        continue;
      }
      throw error;
    }
  }

  throw new Error("conversation_channel_create_conflict");
}

export async function createConversationChannelForUser(
  userId: string,
  options?: CreateConversationChannelOptions,
): Promise<ConversationChannelSummary> {
  const record = await createConversationChannelRecordForUser(userId, options);
  return serializeConversationChannelWithPreview(record, userId);
}

type DirectConversationArgs = {
  userId: string;
  targetUserId: string;
  locale?: string;
  force?: boolean;
  preferredSessionKey?: string;
};

async function validateDirectConversationTarget(userId: string, rawTargetUserId: string): Promise<string> {
  const targetUserId = rawTargetUserId.trim();
  if (!targetUserId || targetUserId === userId) {
    throw new Error("invalid_target_user");
  }

  const blockCheck = assertNoBlockAmong(userId, [targetUserId]);
  // Heard below, after the account itself was found.
  blockCheck.catch(() => undefined);
  const targetUser = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: { id: true },
  });
  if (!targetUser) {
    throw new Error("target_user_not_found");
  }

  await blockCheck;
  return targetUserId;
}

/** The two people's room, looked for while the other account is checked. */
async function findDirectConversationRecordWithCheck(
  args: Pick<DirectConversationArgs, "userId" | "targetUserId">,
): Promise<{ targetUserId: string; existing: ConversationChannelRecord | null }> {
  const search = findExistingDirectConversationRecord(args.userId, args.targetUserId.trim());
  // Nobody hears of it when the check fails first.
  search.catch(() => undefined);
  const targetUserId = await validateDirectConversationTarget(args.userId, args.targetUserId);
  return { targetUserId, existing: await search };
}

async function findExistingDirectConversationRecord(
  userId: string,
  targetUserId: string,
): Promise<ConversationChannelRecord | null> {
  // Every membership condition below is scoped to leftAt: null (active
  // members only) — see findExistingConversationWithExactMembers's doc
  // comment for why: once either side has left, the room must stop being
  // offered as "the" 1:1 room, for both of them.
  const existingCandidates = await prisma.appConversationChannel.findMany({
    where: {
      members: { some: { userId, leftAt: null } },
      AND: [
        buildVisibleConversationWhere(),
        {
          OR: [
            {
              AND: [
                { members: { some: { userId: targetUserId, leftAt: null } } },
                // Exactly these two — a channel where either has picked up extra
                // members (a future group chat) is not "the" 1:1 room anymore.
                { members: { none: { userId: { notIn: [userId, targetUserId] }, leftAt: null } } },
              ],
            },
            // The target hasn't received a first message yet (no membership row
            // — see pendingInviteeUserIds), so it wouldn't match the branch
            // above. Reuse this same pending room on a repeat tap instead of
            // spawning a new one each time.
            {
              AND: [
                { ownerUserId: userId },
                { pendingInviteeUserIds: { has: targetUserId } },
                { members: { none: { userId: { not: userId } } } },
              ],
            },
          ],
        },
      ],
    },
    select: conversationChannelSelect,
  });
  // The pending branch above is intentionally broad enough for the database
  // query to use an indexed array-membership predicate. Narrow it here so a
  // pending group [B, C] can never be reused as A's direct room with B.
  const exactDirectCandidates = existingCandidates.filter((candidate) => (
    candidate.pendingInviteeUserIds.length === 0
    || (
      candidate.pendingInviteeUserIds.length === 1
      && candidate.pendingInviteeUserIds[0] === targetUserId
    )
  ));
  return selectMostRecentlyMessagedConversation(exactDirectCandidates);
}

async function findOrCreateDirectConversationRecord(
  args: DirectConversationArgs,
): Promise<{ record: ConversationChannelRecord; reused: boolean }> {
  const { targetUserId, existing } = args.force
    ? { targetUserId: await validateDirectConversationTarget(args.userId, args.targetUserId), existing: null }
    : await findDirectConversationRecordWithCheck(args);
  if (existing) {
    return { record: existing, reused: true };
  }

  return {
    record: await createConversationChannelRecordForUser(args.userId, {
      locale: args.locale,
      preferredSessionKey: args.preferredSessionKey,
      inviteeUserIds: [targetUserId],
    }),
    reused: false,
  };
}

// Signup onboarding only needs a durable session key. It deliberately avoids
// serializing the full room preview, because a preview/profile lookup failure
// must not prevent the welcome message transaction from being written.
export async function findOrCreateDirectConversationSession(args: DirectConversationArgs): Promise<{
  sessionKey: string;
  reused: boolean;
}> {
  const result = await findOrCreateDirectConversationRecord(args);
  return {
    sessionKey: result.record.sessionKey,
    reused: result.reused,
  };
}

/**
 * The room "message this person" opens again; null when there is none yet.
 * Throws the same `target_user_*` errors as findOrCreateDirectConversation.
 */
export async function findDirectConversation(
  args: Pick<DirectConversationArgs, "userId" | "targetUserId">,
): Promise<ConversationChannelSummary | null> {
  const { existing } = await findDirectConversationRecordWithCheck(args);
  return existing ? serializeConversationChannelWithPreview(existing, args.userId) : null;
}

// The entry point for "message this person": reuses whatever 1:1 room
// already exists between the two accounts instead of spawning a duplicate
// every time someone taps the button on a profile they've messaged before.
export async function findOrCreateDirectConversation(args: DirectConversationArgs): Promise<{
  conversation: ConversationChannelSummary;
  reused: boolean;
}> {
  const result = await findOrCreateDirectConversationRecord(args);
  return {
    conversation: await serializeConversationChannelWithPreview(result.record, args.userId),
    reused: result.reused,
  };
}

// Generalizes findOrCreateDirectConversation's exact-membership match to any
// number of invitees, for the "invite friends" group-start flow — lets the
// caller offer "continue in the previous room" instead of silently
// spawning a duplicate when the exact same set of people already has a
// room together. A superset or subset doesn't count as "the same" room.
export async function findExistingConversationWithExactMembers(args: {
  userId: string;
  otherUserIds: string[];
}): Promise<ConversationChannelSummary | null> {
  const otherUserIds = [...new Set(args.otherUserIds.map((id) => id.trim()).filter((id) => id && id !== args.userId))];
  if (otherUserIds.length === 0) return null;
  const allUserIds = [args.userId, ...otherUserIds];

  // Duplicates of the exact same member set can exist (rooms created before
  // this check existed, or via the "create new anyway" force path). Resolve
  // them by the latest persisted app message, not channel.updatedAt, so
  // "continue in previous room" lands on the room that was actually used last.
  //
  // Every membership condition below is scoped to leftAt: null (active
  // members only): once anyone in a room has left (see
  // leaveConversationChannel), that room's active member set no longer
  // matches the original group, so it must stop being offered as a "use the
  // existing room" candidate — both to the person who left (starting a new
  // conversation with the same people should never resurface a room they've
  // left) and to the remaining members (inviting the same group again should
  // create a fresh room, not silently reuse the now-short-handed one). A
  // departed member's still-present-but-left row must NOT disqualify an
  // otherwise-exact match, which is why the "no extra member" guard also
  // filters to leftAt: null rather than matching on userId alone.
  const materializedCandidates = await prisma.appConversationChannel.findMany({
    where: {
      ...buildVisibleConversationWhere(),
      members: { some: { userId: args.userId, leftAt: null } },
      AND: [
        ...otherUserIds.map((otherUserId) => ({ members: { some: { userId: otherUserId, leftAt: null } } })),
        { members: { none: { userId: { notIn: allUserIds }, leftAt: null } } },
      ],
    },
    select: conversationChannelSelect,
  });
  const materializedMatch = await selectMostRecentlyMessagedConversation(materializedCandidates);
  if (materializedMatch) {
    return serializeConversationChannelWithPreview(materializedMatch, args.userId);
  }

  // Nobody's sent a first message yet — the owner is the only real member
  // and everyone else is still in pendingInviteeUserIds (see that field's
  // doc comment). Set membership on that array can't be expressed exactly
  // in a Prisma where clause (order can differ between two invite
  // attempts), so prefilter with hasEvery and confirm an exact-size match
  // in application code.
  const pendingCandidates = await prisma.appConversationChannel.findMany({
    where: {
      ...buildVisibleConversationWhere(),
      ownerUserId: args.userId,
      members: { none: { userId: { not: args.userId } } },
      pendingInviteeUserIds: { hasEvery: otherUserIds },
    },
    select: conversationChannelSelect,
  });
  const exactPendingCandidates = pendingCandidates.filter(
    (candidate) => candidate.pendingInviteeUserIds.length === otherUserIds.length,
  );
  const pendingMatch = await selectMostRecentlyMessagedConversation(exactPendingCandidates);

  return pendingMatch ? serializeConversationChannelWithPreview(pendingMatch, args.userId) : null;
}

// Turns any still-pending invitees on a channel into real members the moment
// the owner's first message actually lands — see AppConversationChannel's
// pendingInviteeUserIds doc comment for why this doesn't happen at invite
// time. Keyed by sessionKey since that's what the message-write path
// (log-client-event-handler.ts) already has on hand. No-op for solo rooms
// and rooms that have already been materialized. When materialization occurs,
// return the member IDs read inside the same committed transaction so the
// message fan-out cannot race a second, stale membership query.
export async function materializePendingConversationInvitees(
  sessionKey: string,
  // The triggering message's own createdAt, when known (see the caller in
  // log-client-event-handler.ts). Without this, the new member row's
  // joinedAt defaults to now() — written a moment AFTER the message that
  // triggered materialization was already inserted, which made
  // countActiveRealMembersAt's point-in-time check treat that very message
  // as still solo (invitee "joined" after it). Passing the message's own
  // timestamp here keeps the triggering message itself already attributed.
  joinedAt?: Date,
): Promise<string[] | null> {
  const channel = await prisma.appConversationChannel.findUnique({
    where: { sessionKey },
    select: {
      id: true,
      ownerUserId: true,
      status: true,
      pausedAt: true,
      pendingInviteeUserIds: true,
      isVoiceRoom: true,
    },
  });
  if (!channel || channel.pendingInviteeUserIds.length === 0) return null;
  if (channel.isVoiceRoom) {
    // Nobody is put into a voice room from outside (voice-room-invite.ts); one
    // invited before 2026-12-30 still waits here.
    await prisma.appConversationChannel.update({ where: { id: channel.id }, data: { pendingInviteeUserIds: [] } });
    return null;
  }

  // Older rows may contain ids that were accepted before invite validation
  // existed. Filter those rows before the foreign-key write so a bad pending
  // id cannot make the first message's membership materialization fail.
  const existingInvitees = await prisma.user.findMany({
    where: { id: { in: channel.pendingInviteeUserIds } },
    select: { id: true, defaultConversationLanguages: true, defaultDisplayLanguage: true },
  });
  const existingInviteeUserIds = new Set(existingInvitees.map((user) => user.id));
  const defaultLanguagesByUserId = new Map(existingInvitees.map((user) => [
    user.id,
    resolveDefaultConversationLanguages(user.defaultConversationLanguages),
  ]));
  const defaultDisplayLanguagesByUserId = new Map(
    existingInvitees.flatMap((user) => {
      const language = resolvePersistedDisplayLanguage(user.defaultDisplayLanguage);
      return language ? [[user.id, language] as const] : [];
    }),
  );
  const validPendingInviteeUserIds = channel.pendingInviteeUserIds.filter(
    (inviteeUserId) => existingInviteeUserIds.has(inviteeUserId),
  );

  // Re-check blocks at send time too, in case one formed between the invite
  // and this first message — drop the blocked invitee rather than fail the
  // send outright.
  const blocks = validPendingInviteeUserIds.length > 0
    ? await prisma.userBlock.findMany({
        where: {
          OR: validPendingInviteeUserIds.flatMap((inviteeUserId) => [
            { blockerId: channel.ownerUserId, blockedId: inviteeUserId },
            { blockerId: inviteeUserId, blockedId: channel.ownerUserId },
          ]),
        },
        select: { blockerId: true, blockedId: true },
      })
    : [];
  const blockedInviteeUserIds = new Set(
    blocks.flatMap((block) => [block.blockerId, block.blockedId])
      .filter((id) => id !== channel.ownerUserId),
  );
  const inviteeUserIdsToMaterialize = validPendingInviteeUserIds.filter(
    (inviteeUserId) => !blockedInviteeUserIds.has(inviteeUserId),
  );

  return prisma.$transaction(async (tx) => {
    if (inviteeUserIdsToMaterialize.length > 0) {
      await tx.appConversationChannelMember.createMany({
        data: inviteeUserIdsToMaterialize.map((inviteeUserId) => {
          const selectedLanguages = defaultLanguagesByUserId.get(inviteeUserId)
            ?? deriveDefaultSttLanguagesForLocale(undefined);
          const defaultDisplayLanguage = defaultDisplayLanguagesByUserId.get(inviteeUserId);
          return {
            channelId: channel.id,
            userId: inviteeUserId,
            role: "member",
            status: channel.status,
            pausedAt: channel.pausedAt,
            selectedLanguages,
            ...(joinedAt ? { joinedAt } : {}),
            ...(defaultDisplayLanguage && selectedLanguages.includes(defaultDisplayLanguage)
              ? { displayLanguage: defaultDisplayLanguage }
              : {}),
          };
        }),
        skipDuplicates: true,
      });
      // Someone who left and was invited back keeps their old row (it is never
      // deleted), so the create above skips them: reopen it, or they stay
      // "left" and the invite does nothing.
      await tx.appConversationChannelMember.updateMany({
        where: {
          channelId: channel.id,
          userId: { in: inviteeUserIdsToMaterialize },
          leftAt: { not: null },
        },
        data: { leftAt: null },
      });
    }

    await tx.appConversationChannel.update({
      where: { id: channel.id },
      data: { pendingInviteeUserIds: [] },
    });

    const members = await tx.appConversationChannelMember.findMany({
      where: { channelId: channel.id },
      select: { userId: true },
    });
    return members.map((member) => member.userId);
  });
}

// Who to fan a realtime "a message landed" push out to for the conversation
// LIST (as opposed to the single open room) — every real member, so their
// list screen updates without a manual refresh even while the room itself
// is closed. Called right after materializePendingConversationInvitees so a
// freshly-materialized invitee is already included.
export async function listChannelMemberUserIdsBySessionKey(sessionKey: string): Promise<string[]> {
  const channel = await prisma.appConversationChannel.findUnique({
    where: { sessionKey },
    select: { members: { select: { userId: true } } },
  });
  return channel?.members.map((member) => member.userId) ?? [];
}

// Server-side targets for photo text translation: the same room language
// union the client shows as the room's languages (see
// resolveRoomLanguageUnion), ordered around the viewer's own picks when a
// viewer is given, plus that viewer's display language. With no viewer (the
// background job right after an upload) the union keeps discovery order.
export async function listConversationTranslationLanguagesBySessionKey(
  sessionKey: string,
  viewerUserId?: string | null,
): Promise<{ languages: string[]; viewerDisplayLanguage: string | null }> {
  const record = await prisma.appConversationChannel.findFirst({
    where: { sessionKey, ...buildVisibleConversationWhere() },
    select: { id: true, selectedLanguages: true, defaultDisplayLanguage: true, pendingInviteeUserIds: true },
  });
  if (!record) return { languages: [], viewerDisplayLanguage: null };

  const [membersByChannelId, pendingInviteeProfileById] = await Promise.all([
    listChannelMembersByChannelId([record.id]),
    listPendingInviteeProfilesByUserIds(record.pendingInviteeUserIds),
  ]);
  const members = membersByChannelId.get(record.id);
  const pendingInviteeProfiles = record.pendingInviteeUserIds
    .map((userId) => pendingInviteeProfileById.get(userId))
    .filter((profile): profile is PendingInviteeProfile => Boolean(profile));
  const { languages } = resolveRoomLanguageUnion(
    record.selectedLanguages,
    members,
    record.pendingInviteeUserIds,
    viewerUserId,
    pendingInviteeProfiles,
  );
  const viewerDisplayLanguage = viewerUserId
    ? resolveViewerFacingDisplayLanguage(
      record.defaultDisplayLanguage,
      members,
      viewerUserId,
      record.pendingInviteeUserIds,
      pendingInviteeProfiles,
    )
    : null;
  return { languages, viewerDisplayLanguage };
}

// Defense in depth behind the client's own composer/mic gating (see
// isBlockedCounterpart) — even a stale client that still posts a
// stt_turn_finalized event for a now-blocked room must not have it persist.
// A caller must also be a real, still-active member of the channel — a
// caller who has left (see leaveConversationChannel) is fails-closed the
// same as a non-member, since their own membership row's leftAt marks them
// as no longer allowed to post here. Returning true for an unknown channel,
// non-member, or departed member deliberately fails closed at the message
// persistence call site, without revealing which part of the check failed.
// Only meaningful for a 2-real-member room; a block against one member of a
// 3+ person room doesn't stop the whole room from messaging.
export async function isMessageSenderBlockedInConversation(args: {
  sessionKey: string;
  userId: string;
}): Promise<boolean> {
  const channel = await prisma.appConversationChannel.findUnique({
    where: { sessionKey: args.sessionKey },
    select: { id: true },
  });
  if (!channel) return true;

  const membersByChannelId = await listChannelMembersByChannelId([channel.id]);
  const members = membersByChannelId.get(channel.id) ?? [];
  if (!members.some((member) => member.userId === args.userId && !member.leftAt)) return true;
  if (members.length !== 2) return false;
  const other = members.find((member) => member.userId !== args.userId);
  if (!other) return false;

  const block = await prisma.userBlock.findFirst({
    where: {
      OR: [
        { blockerId: args.userId, blockedId: other.userId },
        { blockerId: other.userId, blockedId: args.userId },
      ],
    },
    select: { blockerId: true },
  });
  return Boolean(block);
}

export async function updateConversationChannelStatus(args: {
  conversationId: string;
  userId: string;
  status: AppConversationChannelStatus;
}): Promise<ConversationChannelSummary | null> {
  const existing = await prisma.appConversationChannel.findFirst({
    where: {
      id: args.conversationId,
      ...buildVisibleMembershipWhere(args.userId),
      ...buildVisibleConversationWhere(),
    },
    select: { id: true, pendingInviteeUserIds: true },
  });

  if (!existing) {
    return null;
  }

  const membersByChannelId = await listChannelMembersByChannelId([args.conversationId]);
  const isTargetMultiMember = resolveEffectiveMemberCount(
    membersByChannelId.get(args.conversationId),
    existing.pendingInviteeUserIds,
  ) >= 2;
  const pausedAt = args.status === APP_CONVERSATION_STATUS_PAUSED ? new Date() : null;

  const record = await prisma.$transaction(async (tx) => {
    if (args.status === APP_CONVERSATION_STATUS_ACTIVE) {
      // Pause every OTHER room this caller is in, not just the ones they
      // own. "One active room per account" is a per-person invariant, so
      // for a shared (2+-member) room this must check and pause the
      // caller's OWN membership status, never the channel-wide status —
      // that field reflects some other member's state, not this caller's.
      const otherMemberships = await tx.appConversationChannelMember.findMany({
        where: {
          userId: args.userId,
          channelId: { not: args.conversationId },
          channel: { ...buildVisibleConversationWhere() },
        },
        select: {
          channelId: true,
          status: true,
          channel: {
            select: {
              status: true,
              pendingInviteeUserIds: true,
              _count: { select: { members: true } },
            },
          },
        },
      });

      const soloChannelIdsToPause: string[] = [];
      const memberRowChannelIdsToPause: string[] = [];
      for (const membership of otherMemberships) {
        const isMultiMember = (
          membership.channel._count.members
          + (membership.channel.pendingInviteeUserIds?.length ?? 0)
        ) >= 2;
        const effectiveStatus = isMultiMember ? membership.status : membership.channel.status;
        if (effectiveStatus !== APP_CONVERSATION_STATUS_ACTIVE) continue;
        (isMultiMember ? memberRowChannelIdsToPause : soloChannelIdsToPause).push(membership.channelId);
      }

      const nowPausedAt = new Date();
      if (soloChannelIdsToPause.length > 0) {
        await tx.appConversationChannel.updateMany({
          where: { id: { in: soloChannelIdsToPause } },
          data: { status: APP_CONVERSATION_STATUS_PAUSED, pausedAt: nowPausedAt },
        });
      }
      if (memberRowChannelIdsToPause.length > 0) {
        await tx.appConversationChannelMember.updateMany({
          where: { userId: args.userId, channelId: { in: memberRowChannelIdsToPause } },
          data: { status: APP_CONVERSATION_STATUS_PAUSED, pausedAt: nowPausedAt },
        });
      }
    }

    if (isTargetMultiMember) {
      await tx.appConversationChannelMember.update({
        where: { channelId_userId: { channelId: args.conversationId, userId: args.userId } },
        data: { status: args.status, pausedAt },
      });
      return tx.appConversationChannel.findUniqueOrThrow({
        where: { id: args.conversationId },
        select: conversationChannelSelect,
      });
    }

    return tx.appConversationChannel.update({
      where: { id: args.conversationId },
      data: { status: args.status, pausedAt },
      select: conversationChannelSelect,
    });
  });

  return serializeConversationChannelWithPreview(record, args.userId);
}

export async function updateConversationChannelSelectedLanguages(args: {
  conversationId: string;
  userId: string;
  selectedLanguages: string[];
}): Promise<ConversationChannelSummary | null> {
  const normalizedSelectedLanguages = sanitizeSttLanguageSelection(args.selectedLanguages);
  if (normalizedSelectedLanguages.length === 0) {
    throw new Error("invalid_selected_languages");
  }

  const existing = await prisma.appConversationChannel.findFirst({
    where: {
      id: args.conversationId,
      ...buildVisibleMembershipWhere(args.userId),
      ...buildVisibleConversationWhere(),
    },
    select: { id: true, pendingInviteeUserIds: true },
  });

  if (!existing) {
    return null;
  }

  const membersByChannelId = await listChannelMembersByChannelId([args.conversationId]);
  const isMultiMember = resolveEffectiveMemberCount(
    membersByChannelId.get(args.conversationId),
    existing.pendingInviteeUserIds,
  ) >= 2;

  // Once there's more than one real or pending member, the picker shows the union of
  // everyone's own selection (see resolveRoomLanguageUnion) — a single
  // channel-wide write would blow away whatever the other members picked, so
  // this becomes the caller's own membership preference instead. Solo rooms
  // keep writing the channel-wide field as before.
  let record: ConversationChannelRecord;
  if (isMultiMember) {
    await prisma.appConversationChannelMember.update({
      where: { channelId_userId: { channelId: args.conversationId, userId: args.userId } },
      data: { selectedLanguages: normalizedSelectedLanguages },
    });
    record = await prisma.appConversationChannel.update({
      where: { id: args.conversationId },
      data: { translationLanguagesLinked: false },
      select: conversationChannelSelect,
    });
  } else {
    record = await prisma.appConversationChannel.update({
      where: { id: args.conversationId },
      data: {
        selectedLanguages: normalizedSelectedLanguages,
        translationLanguagesLinked: false,
      },
      select: conversationChannelSelect,
    });
  }

  return serializeConversationChannelWithPreview(record, args.userId);
}

/**
 * Owner, 2026-12-09: a Chinese member's first rooms showed English, Korean,
 * Japanese. An OAuth sign-up makes the welcome rooms before the language
 * picked in onboarding reaches the server, so they got the "en" default and
 * kept it. Called once, when the account's languages are first saved: every
 * room the account is in by then is one made for it at sign-up, and takes the
 * account's own languages (its own member row, and the room's own fields
 * where it owns the room). Returns how many member rows changed.
 */
export async function adoptFirstConversationLanguagesForUser(args: {
  userId: string;
  languages: string[];
  displayLanguage?: string | null;
}): Promise<number> {
  const languages = sanitizeSttLanguageSelection(args.languages);
  if (!args.userId || languages.length === 0) return 0;
  const displayLanguage = args.displayLanguage && (languages as string[]).includes(args.displayLanguage) ? args.displayLanguage : null;
  const [members] = await prisma.$transaction([
    prisma.appConversationChannelMember.updateMany({
      where: { userId: args.userId },
      data: { selectedLanguages: languages, ...(displayLanguage ? { displayLanguage } : {}) },
    }),
    prisma.appConversationChannel.updateMany({
      where: { ownerUserId: args.userId },
      data: {
        selectedLanguages: languages,
        speechLanguages: languages,
        ...(displayLanguage ? { defaultDisplayLanguage: displayLanguage } : {}),
      },
    }),
  ]);
  return members.count;
}

export async function updateConversationChannelSpeechLanguages(args: {
  conversationId: string;
  userId: string;
  speechLanguages: string[];
}): Promise<ConversationChannelSummary | null> {
  const normalizedSpeechLanguages = sanitizeSttLanguageSelection(args.speechLanguages);
  if (normalizedSpeechLanguages.length === 0) {
    throw new Error("invalid_speech_languages");
  }

  const existing = await prisma.appConversationChannel.findFirst({
    where: {
      id: args.conversationId,
      ...buildVisibleMembershipWhere(args.userId),
      ...buildVisibleConversationWhere(),
    },
    select: { id: true },
  });

  if (!existing) {
    return null;
  }

  const record = await prisma.appConversationChannel.update({
    where: { id: args.conversationId },
    data: {
      speechLanguages: normalizedSpeechLanguages,
    },
    select: conversationChannelSelect,
  });

  return serializeConversationChannelWithPreview(record, args.userId);
}

export async function updateConversationChannelTranslationLanguagesLinked(args: {
  conversationId: string;
  userId: string;
  translationLanguagesLinked: boolean;
}): Promise<ConversationChannelSummary | null> {
  const existing = await prisma.appConversationChannel.findFirst({
    where: {
      id: args.conversationId,
      ...buildVisibleMembershipWhere(args.userId),
      ...buildVisibleConversationWhere(),
    },
    select: { id: true },
  });

  if (!existing) {
    return null;
  }

  const record = await prisma.appConversationChannel.update({
    where: { id: args.conversationId },
    data: {
      translationLanguagesLinked: args.translationLanguagesLinked,
    },
    select: conversationChannelSelect,
  });

  return serializeConversationChannelWithPreview(record, args.userId);
}

export async function updateConversationChannelDefaultDisplayLanguage(args: {
  conversationId: string;
  userId: string;
  defaultDisplayLanguage: string | null;
}): Promise<ConversationChannelSummary | null> {
  const normalizedDefaultDisplayLanguage = args.defaultDisplayLanguage
    ? sanitizeSttLanguageSelection([args.defaultDisplayLanguage])[0] ?? null
    : null;

  if (args.defaultDisplayLanguage && !normalizedDefaultDisplayLanguage) {
    throw new Error("invalid_default_display_language");
  }

  const existing = await prisma.appConversationChannel.findFirst({
    where: {
      id: args.conversationId,
      ...buildVisibleMembershipWhere(args.userId),
      ...buildVisibleConversationWhere(),
    },
    select: {
      id: true,
      selectedLanguages: true,
      pendingInviteeUserIds: true,
    },
  });

  if (!existing) {
    return null;
  }

  const pendingInviteeUserIds = existing.pendingInviteeUserIds ?? [];
  const membersByChannelId = await listChannelMembersByChannelId([args.conversationId]);
  const members = membersByChannelId.get(args.conversationId);
  const pendingInviteeProfileById = await listPendingInviteeProfilesByUserIds(pendingInviteeUserIds);
  const pendingInviteeProfiles = pendingInviteeUserIds
    .map((userId) => pendingInviteeProfileById.get(userId))
    .filter((profile): profile is PendingInviteeProfile => Boolean(profile));
  const isMultiMember = resolveEffectiveMemberCount(
    members,
    pendingInviteeUserIds,
  ) >= 2;

  if (normalizedDefaultDisplayLanguage) {
    const availableLanguages = isMultiMember
      ? resolveRoomLanguageUnion(
          existing.selectedLanguages,
          members,
          pendingInviteeUserIds,
          args.userId,
          pendingInviteeProfiles,
        ).languages
      : sanitizeSttLanguageSelection(
          existing.selectedLanguages,
          existing.selectedLanguages,
        );
    if (!availableLanguages.includes(normalizedDefaultDisplayLanguage)) {
      throw new Error("invalid_default_display_language");
    }
  }

  // Once there's more than one real or pending member, each person reads translations in
  // their own language — a single channel-wide value can't represent that, so
  // this becomes the caller's own membership preference instead of a shared
  // setting. Solo rooms keep writing the channel-wide field as before.
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: args.userId },
      data: { defaultDisplayLanguage: normalizedDefaultDisplayLanguage },
    });

    if (isMultiMember) {
      await tx.appConversationChannelMember.update({
        where: { channelId_userId: { channelId: args.conversationId, userId: args.userId } },
        data: { displayLanguage: normalizedDefaultDisplayLanguage },
      });
      return;
    }

    await tx.appConversationChannel.update({
      where: { id: args.conversationId },
      data: {
        defaultDisplayLanguage: normalizedDefaultDisplayLanguage,
      },
    });
  });

  const record = await prisma.appConversationChannel.findUniqueOrThrow({
    where: { id: args.conversationId },
    select: conversationChannelSelect,
  });

  return serializeConversationChannelWithPreview(record, args.userId);
}

export async function updateConversationChannelTitle(args: {
  conversationId: string;
  userId: string;
  title: string;
}): Promise<ConversationChannelSummary | null> {
  const normalizedTitle = args.title.trim();
  if (!normalizedTitle) {
    throw new Error("invalid_title");
  }

  const existing = await prisma.appConversationChannel.findFirst({
    where: {
      id: args.conversationId,
      ...buildVisibleMembershipWhere(args.userId),
      ...buildVisibleConversationWhere(),
    },
    select: { id: true },
  });

  if (!existing) {
    return null;
  }

  const record = await prisma.appConversationChannel.update({
    where: { id: args.conversationId },
    data: {
      title: normalizedTitle,
      userEditedTitleAt: new Date(),
    },
    select: conversationChannelSelect,
  });

  return serializeConversationChannelWithPreview(record, args.userId);
}

// Lightweight membership check + sessionKey lookup for callers (like minting
// a realtime-push token) that don't need the full hydration payload.
export async function getConversationSessionKeyForMember(args: {
  conversationId: string;
  userId: string;
}): Promise<string | null> {
  const record = await prisma.appConversationChannel.findFirst({
    where: {
      id: args.conversationId,
      ...buildVisibleMembershipWhere(args.userId),
      ...buildVisibleConversationWhere(),
    },
    select: { sessionKey: true },
  });
  return record?.sessionKey ?? null;
}

// Any member can see whether the room is currently shared, its token, and
// when the current snapshot was taken (so they know a link exists even if
// they weren't the one who created or enabled it).
export async function getConversationChannelSharing(args: {
  conversationId: string;
  userId: string;
}): Promise<{ shareToken: string | null; shareEnabled: boolean; sharedAt: Date | null; isPublic: boolean; isVoiceRoom: boolean; isDuoCall: boolean; roomCode: number } | null> {
  const record = await prisma.appConversationChannel.findFirst({
    where: {
      id: args.conversationId,
      ...buildVisibleMembershipWhere(args.userId),
      ...buildVisibleConversationWhere(),
    },
    select: { shareToken: true, shareEnabled: true, sharedAt: true, isPublic: true, isVoiceRoom: true, isDuoCall: true, roomCode: true },
  });
  return record ?? null;
}

// Marks only the caller's membership row as read. The message list remains
// the source of truth; this timestamp is just the per-user cursor used by the
// conversation-list unread aggregate.
export async function markConversationChannelRead(args: {
  conversationId: string;
  userId: string;
}): Promise<boolean> {
  const result = await prisma.appConversationChannelMember.updateMany({
    where: {
      channelId: args.conversationId,
      userId: args.userId,
      channel: buildVisibleConversationWhere(),
    },
    data: { lastReadAt: new Date() },
  });
  return result.count > 0;
}

export type ConversationReadReceiptMember = {
  userId: string;
  joinedAtMs: number;
  lastReadAtMs: number | null;
};

/**
 * The operator accounts shown listening in Royce's own voice room right now
 * (server/voice/royce-room-operator.ts): nobody's membership, but people of the
 * room to everyone who looks at it. Empty for every other room.
 */
async function listShownRoomListeners(conversationId: string): Promise<OperatorInRoom[]> {
  const { roomId } = await readRoyceRoomIds().catch(() => ({ roomId: null }));
  return roomId === conversationId ? readOperatorsInRoyceRoom() : [];
}

// Per-member read cursors for the room's per-message "N unread" badge. Only
// active members count: someone who left no longer owes the room a read.
// Membership-gated like the other per-conversation reads (null → 404).
export async function listConversationReadReceipts(args: {
  conversationId: string;
  userId: string;
}): Promise<{ sessionKey: string; members: ConversationReadReceiptMember[] } | null> {
  const record = await prisma.appConversationChannel.findFirst({
    where: {
      id: args.conversationId,
      ...buildVisibleMembershipWhere(args.userId),
      ...buildVisibleConversationWhere(),
    },
    select: {
      sessionKey: true,
      members: {
        where: { leftAt: null },
        select: { userId: true, joinedAt: true, lastReadAt: true },
      },
    },
  });
  if (!record) return null;
  const memberUserIds = new Set(record.members.map((member) => member.userId));
  // An operator account shown listening in Royce's room is one of the people
  // there: it has not read what is written while it sits there (owner, 2026-12-30).
  const shownListeners = (await listShownRoomListeners(args.conversationId)).filter((person) => !memberUserIds.has(person.userId));
  return {
    sessionKey: record.sessionKey,
    members: [
      ...record.members.map((member) => ({
        userId: member.userId,
        joinedAtMs: member.joinedAt.getTime(),
        lastReadAtMs: member.lastReadAt ? member.lastReadAt.getTime() : null,
      })),
      ...shownListeners.map((person) => ({ userId: person.userId, joinedAtMs: person.sinceMs, lastReadAtMs: null })),
    ],
  };
}

export type ConversationMemberSummary = {
  userId: string;
  name: string | null;
  handle: string | null;
  image: string | null;
  imageCropScale: number | null;
  imageCropX: number | null;
  imageCropY: number | null;
  // This member's own selected languages for this room (not the union) — the
  // client derives the union + per-language attribution shown in the picker
  // from these per-member lists, avoiding a second endpoint for the same data.
  selectedLanguages: string[];
  // Account-level "주 사용 언어" profile badge, distinct from selectedLanguages
  // above (that's this room's STT config). Public the same way name/handle are.
  nationality: string | null;
  /** 국적 (ISO 3166-1 alpha-2) for the avatar flag; stored, else mapped from the first primary language. */
  nationalityCountry: string | null;
  primaryLanguages: string[];
  // True when a block exists between the caller and this member (either
  // direction). name/handle/image are nulled out for a blocked member so
  // the client never has real identity to accidentally render — it should
  // substitute its own generic placeholder and refuse to open the profile.
  blocked: boolean;
  // Account badge flags (identityBadgeFlags), each present only when true.
  isOfficial?: true;
  isOperator?: true;
};

// Membership-gated: returns null (not an empty list) when the caller isn't a
// member of the channel, so the controller can 404 the same way the other
// per-conversation reads do instead of leaking who's in a room the caller
// can't see.
export async function listConversationMembersForUser(args: {
  conversationId: string;
  userId: string;
}): Promise<ConversationMemberSummary[] | null> {
  const conversationRecord = await prisma.appConversationChannel.findFirst({
    where: {
      id: args.conversationId,
      ...buildVisibleMembershipWhere(args.userId),
      ...buildVisibleConversationWhere(),
    },
    select: { id: true, pendingInviteeUserIds: true },
  });

  if (!conversationRecord) {
    return null;
  }

  const pendingInviteeUserIds = conversationRecord.pendingInviteeUserIds ?? [];
  const [membersByChannelId, pendingInviteeProfileById, blockedUserIds, shownListeners] = await Promise.all([
    listChannelMembersByChannelId([conversationRecord.id]),
    listPendingInviteeProfilesByUserIds(pendingInviteeUserIds),
    listUserIdsBlockedWith(args.userId),
    listShownRoomListeners(conversationRecord.id),
  ]);
  const members = membersByChannelId.get(conversationRecord.id) ?? [];
  const pendingInviteeProfiles = pendingInviteeUserIds
    .map((userId) => pendingInviteeProfileById.get(userId))
    .filter((profile): profile is PendingInviteeProfile => Boolean(profile));
  const blockedCounterpartByChannelId = resolveBlockedCounterpartUserIdByChannelId(
    args.userId,
    membersByChannelId,
    blockedUserIds,
  );
  const blockedCounterpartUserId = blockedCounterpartByChannelId.get(conversationRecord.id) ?? null;

  // A departed member drops off this list entirely — see filterActiveMembers.
  // Unlike blocking, there's no "left" flag to show instead: the room's
  // title/avatar/message history still reference them (those intentionally
  // read the full membership history), but the CURRENT participant list is
  // about who's in the room right now.
  const realMemberSummaries = filterActiveMembers(members).map((member) => {
    const blocked = member.userId === blockedCounterpartUserId;
    return {
      userId: member.userId,
      // Name/handle stay real even when blocked — the point is hiding their
      // profile PHOTO and preventing new contact, not making them
      // unrecognizable. Only the photo falls back to a default.
      name: member.name,
      handle: member.handle,
      image: blocked ? null : member.image,
      imageCropScale: blocked ? null : member.imageCropScale,
      imageCropX: blocked ? null : member.imageCropX,
      imageCropY: blocked ? null : member.imageCropY,
      selectedLanguages: member.selectedLanguages,
      nationality: member.nationality,
      nationalityCountry: member.nationalityCountry,
      primaryLanguages: member.primaryLanguages,
      blocked,
      ...identityBadgeFlags(member),
    };
  });

  const pendingMemberSummaries = pendingInviteeProfiles.map((profile) => ({
    userId: profile.userId,
    name: profile.name,
    handle: profile.handle,
    image: profile.image,
    imageCropScale: profile.imageCropScale,
    imageCropX: profile.imageCropX,
    imageCropY: profile.imageCropY,
    selectedLanguages: profile.defaultConversationLanguages,
    nationality: profile.nationality,
    nationalityCountry: profile.nationalityCountry,
    primaryLanguages: profile.primaryLanguages,
    blocked: false,
    ...identityBadgeFlags(profile),
  }));

  // Owner, 2026-12-30: "운영계정은 참여자 목록에 왜 안떠?" They listen without being
  // members of the room, so the list of its members left them out.
  const listed = new Set([...realMemberSummaries, ...pendingMemberSummaries].map((member) => member.userId));
  const shownListenerSummaries = shownListeners.filter((person) => !listed.has(person.userId)).map((person) => ({
    userId: person.userId,
    name: person.name,
    handle: person.handle,
    image: person.image,
    imageCropScale: null,
    imageCropX: null,
    imageCropY: null,
    // Not part of the room's languages: they say and write nothing.
    selectedLanguages: [],
    nationality: person.languages[0] ?? null,
    nationalityCountry: person.country ?? null,
    primaryLanguages: person.languages,
    blocked: false,
  }));

  return [...realMemberSummaries, ...pendingMemberSummaries, ...shownListenerSummaries];
}

// Adds people to an ALREADY-CREATED room — the missing counterpart to
// createConversationChannelForUser's invitee list, which only ever runs at
// creation time. Any active member (not just the owner) may invite: a solo
// room going multi-member this way needs no other change anywhere else,
// since every viewer-facing resolver above already branches on
// resolveEffectiveMemberCount/pendingInviteeUserIds, and AppMessage rows are
// keyed by sessionKey (not by member list), so the room's pre-invite history
// stays exactly as it was.
export async function inviteMembersToConversationChannel(args: {
  conversationId: string;
  userId: string;
  inviteeUserIds: string[];
}): Promise<ConversationChannelSummary | null> {
  const requestedInviteeUserIds = [
    ...new Set(args.inviteeUserIds.filter((id) => id && id !== args.userId)),
  ];
  if (requestedInviteeUserIds.length === 0) {
    throw new Error("invalid_invitees");
  }

  const existing = await prisma.appConversationChannel.findFirst({
    where: {
      id: args.conversationId,
      ...buildVisibleMembershipWhere(args.userId),
      ...buildVisibleConversationWhere(),
    },
    select: { id: true, pendingInviteeUserIds: true, isPublic: true, isVoiceRoom: true },
  });

  if (!existing) {
    return null;
  }
  if (existing.isVoiceRoom && existing.isPublic) return inviteToVoiceRoom(existing.id, args.userId, requestedInviteeUserIds);
  const memberCap = maxRoomMembers(existing);

  const membersByChannelId = await listChannelMembersByChannelId([args.conversationId]);
  const activeMembers = filterActiveMembers(membersByChannelId.get(args.conversationId));
  const existingUserIds = new Set([
    ...activeMembers.map((member) => member.userId),
    ...existing.pendingInviteeUserIds,
  ]);
  const newInviteeUserIds = requestedInviteeUserIds.filter((id) => !existingUserIds.has(id));
  if (newInviteeUserIds.length === 0) {
    throw new Error("already_members");
  }
  if (existingUserIds.size + newInviteeUserIds.length > memberCap) {
    throw new Error("too_many_invitees");
  }

  await assertNoBlockAmong(args.userId, newInviteeUserIds);

  const targetUsers = await prisma.user.findMany({
    where: { id: { in: newInviteeUserIds } },
    select: { id: true },
  });
  const targetUserIds = new Set(targetUsers.map((user) => user.id));
  if (targetUsers.length !== newInviteeUserIds.length) {
    throw new Error("target_user_not_found");
  }

  const record = await prisma.$transaction(async (tx) => {
    // Serialize against concurrent share-joins and other invites on the same
    // row: take the same FOR UPDATE lock joinConversationChannelViaShareToken
    // uses, then recompute dedupe/capacity from the LOCKED read. The outside
    // pre-checks above are only fast-fail — a share-join that filled the last
    // seat (or added/removed a pending entry) between that read and this lock
    // would otherwise let a stale [...existing.pendingInviteeUserIds] write
    // overflow MAX_CONVERSATION_MEMBERS or resurrect a member who just joined
    // via the link and was pulled out of pending.
    await tx.$queryRaw`SELECT id FROM app.app_conversation_channels WHERE id = ${args.conversationId} FOR UPDATE`;

    const freshChannel = await tx.appConversationChannel.findFirst({
      where: {
        id: args.conversationId,
        ...buildVisibleMembershipWhere(args.userId),
        ...buildVisibleConversationWhere(),
      },
      select: { id: true, pendingInviteeUserIds: true },
    });
    if (!freshChannel) return null;

    const freshMembers = await tx.appConversationChannelMember.findMany({
      where: { channelId: freshChannel.id },
      select: { userId: true, leftAt: true },
    });
    const freshActiveMemberUserIds = freshMembers
      .filter((member) => !member.leftAt)
      .map((member) => member.userId);
    const freshExistingUserIds = new Set([
      ...freshActiveMemberUserIds,
      ...freshChannel.pendingInviteeUserIds,
    ]);

    // Recompute from the locked read, and keep the written ids a subset of
    // what already passed the block check (newInviteeUserIds) and the
    // target-user existence check (targetUserIds).
    const freshNewInviteeUserIds = newInviteeUserIds.filter(
      (id) => !freshExistingUserIds.has(id) && targetUserIds.has(id),
    );
    if (freshNewInviteeUserIds.length === 0) {
      throw new Error("already_members");
    }
    if (freshExistingUserIds.size + freshNewInviteeUserIds.length > memberCap) {
      throw new Error("too_many_invitees");
    }

    const updated = await tx.appConversationChannel.update({
      where: { id: freshChannel.id },
      data: {
        // Same "no membership row until they send/receive via materialization"
        // treatment as a fresh room's invitees — see the field's doc comment
        // and materializePendingConversationInvitees. Built from the LOCKED
        // read so a concurrent share-join's pending mutation is preserved.
        pendingInviteeUserIds: [...freshChannel.pendingInviteeUserIds, ...freshNewInviteeUserIds],
      },
      select: conversationChannelSelect,
    });

    // Written now, independent of materialization, so the "{inviter} invited
    // {invitee}" notice (see getConversationHydrationStateForUser) shows up
    // immediately instead of waiting for the invitee's first message. Kept
    // consistent with the final freshNewInviteeUserIds.
    // Inviting back someone who left: their first invite row would make the
    // create below a no-op (one row per room and invitee), so the new
    // "invited" line would never show. Replace it.
    const returningInviteeUserIds = freshNewInviteeUserIds.filter(
      (id) => freshMembers.some((member) => member.userId === id && member.leftAt),
    );
    if (returningInviteeUserIds.length > 0) {
      await tx.appConversationChannelInvite.deleteMany({
        where: { channelId: freshChannel.id, inviteeUserId: { in: returningInviteeUserIds } },
      });
    }

    await tx.appConversationChannelInvite.createMany({
      data: freshNewInviteeUserIds.map((inviteeUserId) => ({
        channelId: freshChannel.id,
        inviteeUserId,
        invitedByUserId: args.userId,
      })),
      skipDuplicates: true,
    });

    return updated;
  });

  if (!record) {
    return null;
  }

  return serializeConversationChannelWithPreview(record, args.userId);
}

/**
 * A voice room: only the invitation is written down (the host reads "A invited
 * B"). The invited person is a member when they come in, not before
 * (server/voice/voice-room-invite.ts, which tells them).
 */
async function inviteToVoiceRoom(channelId: string, inviterUserId: string, requestedUserIds: string[]): Promise<ConversationChannelSummary | null> {
  const inTalk = new Set(await readVoiceTalkUserIds(channelId));
  const inviteeUserIds = requestedUserIds.filter((id) => !inTalk.has(id));
  if (inviteeUserIds.length === 0) throw new Error("already_members");
  if (inviteeUserIds.length > MAX_CONVERSATION_MEMBERS) throw new Error("too_many_invitees");
  await assertNoBlockAmong(inviterUserId, inviteeUserIds);
  const found = await prisma.user.count({ where: { id: { in: inviteeUserIds } } });
  if (found !== inviteeUserIds.length) throw new Error("target_user_not_found");
  await prisma.$transaction([
    prisma.appConversationChannelInvite.deleteMany({ where: { channelId, inviteeUserId: { in: inviteeUserIds } } }),
    prisma.appConversationChannelInvite.createMany({
      data: inviteeUserIds.map((inviteeUserId) => ({ channelId, inviteeUserId, invitedByUserId: inviterUserId })),
      skipDuplicates: true,
    }),
  ]);
  const record = await prisma.appConversationChannel.findUnique({ where: { id: channelId }, select: conversationChannelSelect });
  return record ? serializeConversationChannelWithPreview(record, inviterUserId) : null;
}

export async function getConversationHydrationStateForUser(args: {
  conversationId: string;
  userId: string;
  before?: ConversationHydrationCursor | null;
  // Admin inbox only: an unsent message keeps its text, translations and photo
  // (still flagged `recalled`). Never set for a member's own app.
  revealRecalled?: boolean;
}): Promise<ConversationHydrationState | null> {
  const conversationRecord = await prisma.appConversationChannel.findFirst({
    where: {
      id: args.conversationId,
      ...buildVisibleMembershipWhere(args.userId),
      ...buildVisibleConversationWhere(),
    },
    select: conversationChannelSelect,
  });

  if (!conversationRecord) {
    return null;
  }

  return getConversationHydrationStateForRecord({
    conversationRecord,
    viewerUserId: args.userId,
    before: args.before,
    revealRecalled: args.revealRecalled,
  });
}

const CONVERSATION_EXPORT_PAGE_SIZE = 1000;
// A room this long would take minutes to read anyway; the export stops here
// rather than hold a request open indefinitely.
export const CONVERSATION_EXPORT_MESSAGE_LIMIT = 50_000;

// Every visible message of a room the user is an active member of, oldest
// first, for the "Export chat" text file. Unsent messages are left out, as
// they are for every other reader. Null when the user cannot read the room.
export async function getConversationExportTranscriptForUser(args: {
  conversationId: string;
  userId: string;
  locale?: string;
}): Promise<ConversationExportTranscript | null> {
  const conversationRecord = await prisma.appConversationChannel.findFirst({
    where: {
      id: args.conversationId,
      ...buildVisibleMembershipWhere(args.userId),
      ...buildVisibleConversationWhere(),
    },
    select: conversationChannelSelect,
  });
  if (!conversationRecord) return null;

  const members = (await listChannelMembersByChannelId([conversationRecord.id])).get(conversationRecord.id) ?? [];
  const nameByUserId = new Map(members.map((member) => [
    member.userId,
    member.name?.trim() || member.handle?.trim() || null,
  ]));

  const messages: ConversationExportMessage[] = [];
  let cursorId: string | null = null;
  while (messages.length < CONVERSATION_EXPORT_MESSAGE_LIMIT) {
    const page: Array<{
      id: string;
      userId: string | null;
      sourceLanguage: string | null;
      createdAt: Date;
      metadata: Prisma.JsonValue;
      contents: Array<{ contentType: string; language: string; text: string }>;
    }> = await prisma.appMessage.findMany({
      where: { sessionKey: conversationRecord.sessionKey, ...buildVisibleMessageWhere(), AND: [buildVoiceCaptionVisibleWhere()] },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: Math.min(CONVERSATION_EXPORT_PAGE_SIZE, CONVERSATION_EXPORT_MESSAGE_LIMIT - messages.length),
      ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
      select: {
        id: true,
        userId: true,
        sourceLanguage: true,
        createdAt: true,
        metadata: true,
        contents: {
          where: buildVisibleMessageContentWhere(),
          orderBy: { createdAt: "asc" },
          select: { contentType: true, language: true, text: true },
        },
      },
    });

    for (const message of page) {
      const sourceLanguage = (message.sourceLanguage || "").trim();
      const sourceContents = message.contents.filter((content) => content.contentType === "SOURCE");
      const sourceContent = sourceContents.find((content) => content.language === sourceLanguage)
        || sourceContents[0]
        || null;
      const translations: Record<string, string> = {};
      for (const content of message.contents) {
        if (content.contentType !== "TRANSLATION_FINAL") continue;
        const language = content.language.trim();
        const text = content.text.trim();
        if (language && text) translations[language] = text;
      }
      const metadata = readJsonObject(message.metadata);

      messages.push({
        createdAt: message.createdAt,
        speakerName: message.userId ? nameByUserId.get(message.userId) ?? null : null,
        sourceLanguage,
        sourceText: sourceContent?.text?.trim() || "",
        translations,
        hasImage: Boolean(readJsonObject((metadata?.image as Prisma.JsonValue | undefined) ?? null)),
      });
    }

    if (page.length < CONVERSATION_EXPORT_PAGE_SIZE) break;
    cursorId = page[page.length - 1].id;
  }

  const title = resolveViewerFacingTitle(
    conversationRecord.title,
    members,
    args.userId,
    [],
    conversationRecord.userEditedTitleAt,
  ).trim() || formatConversationChannelTitle(conversationRecord.sequenceNumber, args.locale);

  return {
    title,
    participantNames: filterActiveMembers(members)
      .map((member) => nameByUserId.get(member.userId))
      .filter((name): name is string => Boolean(name)),
    messages,
  };
}

// Public "spectate" link lookup — gates on shareToken match AND
// shareEnabled being true (instead of membership), so turning sharing off
// makes the link 404 immediately, and setConversationShareEnabled mints a
// new token on the next enable so the old one stays dead. Caps the message
// query at the snapshot's sharedAt cutoff instead of always showing the
// latest.
// viewerUserId is a synthetic id that never matches a real member: every
// "viewer-facing" resolver below (resolveViewerFacingTitle,
// resolveOtherMemberAvatars, etc.) already degrades to its
// room-wide/no-personalization fallback when the viewer id matches nobody,
// which is exactly the right behavior for someone who isn't a member — e.g.
// resolveOtherMemberAvatars ends up including every real member instead of
// excluding "self".
export type ConversationSpectateHydrationState = ConversationHydrationState & {
  sharedByUserId: string | null;
};

export async function getConversationHydrationStateForShare(args: {
  shareToken: string;
  before?: ConversationHydrationCursor | null;
}): Promise<ConversationSpectateHydrationState | null> {
  const conversationRecord = await prisma.appConversationChannel.findFirst({
    where: {
      shareToken: args.shareToken,
      shareEnabled: true,
      ...buildVisibleConversationWhere(),
    },
    select: { ...conversationChannelSelect, sharedByUserId: true },
  });

  if (!conversationRecord) {
    return null;
  }

  const state = await getConversationHydrationStateForRecord({
    conversationRecord,
    viewerUserId: `spectator:${args.shareToken}`,
    before: args.before,
    upperBoundCreatedAt: conversationRecord.sharedAt,
  });

  return { ...state, sharedByUserId: conversationRecord.sharedByUserId };
}

// Turns a spectate-link viewer into a real member — same member-row shape as
// materializePendingConversationInvitees, but written immediately instead of
// deferred behind pendingInviteeUserIds/first-message materialization, since
// here the joining user is the one initiating, not someone else's invitee.
export async function joinConversationChannelViaShareToken(args: {
  shareToken: string;
  userId: string;
}): Promise<ConversationChannelSummary | null> {
  return joinConversationChannel({ by: { shareToken: args.shareToken, shareEnabled: true }, userId: args.userId });
}

/**
 * Adds `userId` to a room the caller already decided they may join (a public
 * room, or a private room whose member accepted their join request). Same
 * capacity, block and rejoin rules as the share link.
 */
export async function joinConversationChannelById(args: {
  conversationId: string;
  userId: string;
}): Promise<ConversationChannelSummary | null> {
  return joinConversationChannel({ by: { id: args.conversationId }, userId: args.userId });
}

/**
 * Back into a voice room this person was in: their talk broke off for longer
 * than it is kept (server/voice/voice-room-leave.ts), and the phone joins
 * again. False for any other room, and for someone who never came in.
 */
export async function rejoinVoiceRoom(args: { conversationId: string; userId: string }): Promise<boolean> {
  const was = await prisma.appConversationChannelMember.findFirst({
    where: {
      channelId: args.conversationId,
      userId: args.userId,
      leftAt: { not: null },
      channel: { isVoiceRoom: true, isPublic: true, ...buildVisibleConversationWhere() },
    },
    select: { userId: true },
  });
  return was ? (await joinConversationChannelById(args)) !== null : false;
}

async function joinConversationChannel(args: {
  by: { shareToken: string; shareEnabled: true } | { id: string };
  userId: string;
}): Promise<ConversationChannelSummary | null> {
  const conversationRecord = await prisma.appConversationChannel.findFirst({
    where: {
      ...args.by,
      ...buildVisibleConversationWhere(),
    },
    select: { ...conversationChannelSelect, ownerUserId: true, womenOnly: true },
  });
  if (!conversationRecord) return null;

  const membersByChannelId = await listChannelMembersByChannelId([conversationRecord.id]);
  const channelMembers = membersByChannelId.get(conversationRecord.id) ?? [];
  const callerExistingMember = channelMembers.find((member) => member.userId === args.userId);

  // Active idempotence: if the caller is already an active member, no-op immediately.
  if (callerExistingMember && !callerExistingMember.leftAt) {
    return serializeConversationChannelWithPreview(conversationRecord, args.userId);
  }

  // A women-only room (owner, 2026-11-25): whichever way in (the list, a
  // link, the room number), only a woman joins.
  if (conversationRecord.womenOnly) {
    const joiner = await prisma.user.findUnique({ where: { id: args.userId }, select: { gender: true } });
    if (joiner?.gender !== "female") throw new Error("women_only");
  }

  const activeMembers = filterActiveMembers(channelMembers);
  const initialOccupiedUserIds = new Set([
    ...activeMembers.map((member) => member.userId),
    ...conversationRecord.pendingInviteeUserIds,
  ]);
  const isInitiallyOccupied = initialOccupiedUserIds.has(args.userId);
  const initialEffectiveCount = isInitiallyOccupied
    ? initialOccupiedUserIds.size
    : initialOccupiedUserIds.size + 1;
  if (initialEffectiveCount > maxRoomMembers(conversationRecord)) {
    throw new Error("room_full");
  }

  const otherUserIdsToCheck = [
    conversationRecord.ownerUserId,
    ...activeMembers.map((member) => member.userId),
  ].filter((id) => id !== args.userId);
  if (otherUserIdsToCheck.length > 0) {
    await assertNoBlockAmong(args.userId, otherUserIdsToCheck);
  }

  const joiningUser = await prisma.user.findUnique({
    where: { id: args.userId },
    select: { defaultConversationLanguages: true, defaultDisplayLanguage: true },
  });
  if (!joiningUser) throw new Error("target_user_not_found");

  const selectedLanguages = resolveDefaultConversationLanguages(joiningUser.defaultConversationLanguages);
  const defaultDisplayLanguage = resolvePersistedDisplayLanguage(joiningUser.defaultDisplayLanguage);

  const record = await prisma.$transaction(async (tx) => {
    // Acquire row-level lock on the conversation channel to serialize concurrent joins against capacity and pending invitee updates
    await tx.$queryRaw`SELECT id FROM app.app_conversation_channels WHERE id = ${conversationRecord.id} FOR UPDATE`;

    const freshChannel = await tx.appConversationChannel.findFirst({
      where: {
        ...args.by,
        id: conversationRecord.id,
        ...buildVisibleConversationWhere(),
      },
      select: {
        ...conversationChannelSelect,
        ownerUserId: true,
      },
    });
    if (!freshChannel) return null;

    const freshMembers = await tx.appConversationChannelMember.findMany({
      where: { channelId: freshChannel.id },
      select: {
        userId: true,
        role: true,
        leftAt: true,
        joinedAt: true,
        selectedLanguages: true,
        displayLanguage: true,
      },
    });

    const currentCallerMember = freshMembers.find((member) => member.userId === args.userId);
    if (currentCallerMember && !currentCallerMember.leftAt) {
      return freshChannel;
    }

    const freshActiveMembers = freshMembers.filter((member) => !member.leftAt);
    const freshActiveMemberUserIds = freshActiveMembers.map((member) => member.userId);
    const occupiedUserIds = new Set([
      ...freshActiveMemberUserIds,
      ...freshChannel.pendingInviteeUserIds,
    ]);

    const isAlreadyOccupied = occupiedUserIds.has(args.userId);
    const effectiveCount = isAlreadyOccupied ? occupiedUserIds.size : occupiedUserIds.size + 1;
    if (effectiveCount > maxRoomMembers(freshChannel)) {
      throw new Error("room_full");
    }

    // Verify blocks against fresh active members under lock so concurrent joins cannot bypass blocks
    const freshOtherUserIds = [
      freshChannel.ownerUserId,
      ...freshActiveMemberUserIds,
    ].filter((id) => id !== args.userId);
    if (freshOtherUserIds.length > 0) {
      const block = await tx.userBlock.findFirst({
        where: {
          OR: freshOtherUserIds.flatMap((otherUserId) => [
            { blockerId: args.userId, blockedId: otherUserId },
            { blockerId: otherUserId, blockedId: args.userId },
          ]),
        },
        select: { blockerId: true },
      });
      if (block) {
        throw new Error("target_user_blocked");
      }
    }

    if (freshChannel.pendingInviteeUserIds.includes(args.userId)) {
      await tx.appConversationChannel.update({
        where: { id: freshChannel.id },
        data: {
          pendingInviteeUserIds: freshChannel.pendingInviteeUserIds.filter((id) => id !== args.userId),
        },
      });
    }

    const isOwner = freshChannel.ownerUserId === args.userId;
    if (currentCallerMember) {
      // Departed member / owner rejoining: restore active membership and preserve owner role & history
      await tx.appConversationChannelMember.update({
        where: {
          channelId_userId: {
            channelId: freshChannel.id,
            userId: args.userId,
          },
        },
        data: {
          leftAt: null,
          role: isOwner || currentCallerMember.role === "owner" ? "owner" : "member",
        },
      });
    } else {
      await tx.appConversationChannelMember.createMany({
        data: [{
          channelId: freshChannel.id,
          userId: args.userId,
          role: isOwner ? "owner" : "member",
          status: freshChannel.status,
          pausedAt: freshChannel.pausedAt,
          selectedLanguages,
          ...(defaultDisplayLanguage && selectedLanguages.includes(defaultDisplayLanguage)
            ? { displayLanguage: defaultDisplayLanguage }
            : {}),
        }],
        skipDuplicates: true,
      });
    }

    return tx.appConversationChannel.findUniqueOrThrow({
      where: { id: freshChannel.id },
      select: conversationChannelSelect,
    });
  });

  if (!record) return null;
  return serializeConversationChannelWithPreview(record, args.userId);
}

async function getConversationHydrationStateForRecord(args: {
  conversationRecord: ConversationChannelRecord;
  viewerUserId: string;
  before?: ConversationHydrationCursor | null;
  // Caps the message query at a fixed point in time instead of always
  // showing the latest — used only by the share/snapshot path above; the
  // member path never passes this, so its behavior is unchanged.
  upperBoundCreatedAt?: Date | null;
  // See getConversationHydrationStateForUser.
  revealRecalled?: boolean;
}): Promise<ConversationHydrationState> {
  const conversationRecord = args.conversationRecord;

  const beforeDate = typeof args.before?.createdAtMs === "number"
    && Number.isFinite(args.before.createdAtMs)
    && args.before.createdAtMs > 0
    ? new Date(args.before.createdAtMs)
    : null;
  const beforeMessageId = (args.before?.messageId || "").trim();
  const upperBoundWhere: Prisma.AppMessageWhereInput = args.upperBoundCreatedAt
    ? { createdAt: { lte: args.upperBoundCreatedAt } }
    : {};
  // Call captions: a member reads the ones addressed to them; a public
  // snapshot has none.
  const captionVisibleWhere = buildVoiceCaptionVisibleWhere(args.upperBoundCreatedAt ? null : args.viewerUserId);
  const clearedAtMs = conversationRecord.isVoiceRoom ? await readRoomClearedAtMs(conversationRecord.id).catch(() => null) : null;
  const sinceClearedWhere: Prisma.AppMessageWhereInput = clearedAtMs !== null ? { createdAt: { gte: new Date(clearedAtMs) } } : {};
  const messageWhere: Prisma.AppMessageWhereInput = {
    sessionKey: conversationRecord.sessionKey,
    // A public share snapshot shows no trace of an unsent message.
    ...(args.upperBoundCreatedAt
      ? buildVisibleMessageWhere()
      : { OR: [...(buildVisibleMessageWhere().OR ?? []), buildRecalledMessageWhere()] }),
    ...upperBoundWhere,
    ...(beforeDate && beforeMessageId
      ? {
          AND: [
            {
              OR: [
                { createdAt: { lt: beforeDate } },
                {
                  createdAt: beforeDate,
                  id: { lt: beforeMessageId },
                },
              ],
            },
          ],
        }
      : {}),
  };

  // Independent read queries do not need a sequential transaction. Especially
  // with a remote DB, each serialized round trip delays counterpart messages.
  const [latestUsageEvent, totalMessageCount, messagesWithLookahead, inviteRecords, membersByChannelId, pendingInviteeProfileById, blockedUserIds, recalledMessages] = await Promise.all([
    prisma.appEventLog.findFirst({
      where: {
        sessionKey: conversationRecord.sessionKey,
        usageSec: { not: null },
        ...(args.upperBoundCreatedAt ? { createdAt: { lte: args.upperBoundCreatedAt } } : {}),
      },
      orderBy: { createdAt: "desc" },
      select: { usageSec: true },
    }),
    prisma.appMessage.count({
      where: {
        sessionKey: conversationRecord.sessionKey,
        ...buildVisibleMessageWhere(),
        ...upperBoundWhere,
        AND: [captionVisibleWhere, ...(clearedAtMs !== null ? [sinceClearedWhere] : [])],
      },
    }),
    prisma.appMessage.findMany({
      where: { AND: [messageWhere, captionVisibleWhere, ...(clearedAtMs !== null ? [sinceClearedWhere] : [])] },
      orderBy: [
        { createdAt: "desc" },
        { id: "desc" },
      ],
      take: CONVERSATION_HYDRATION_MESSAGE_LIMIT + 1,
      select: {
        id: true,
        clientMessageId: true,
        sourceLanguage: true,
        createdAt: true,
        metadata: true,
        userId: true,
        contents: {
          // Unsending soft-deletes the contents too; the admin reveal reads them.
          ...(args.revealRecalled ? {} : { where: buildVisibleMessageContentWhere() }),
          orderBy: { createdAt: "asc" },
          select: {
            contentType: true,
            language: true,
            text: true,
            isDeleted: true,
          },
        },
      },
    }),
    prisma.appConversationChannelInvite.findMany({
      where: { channelId: conversationRecord.id },
      select: { inviteeUserId: true, invitedByUserId: true, createdAt: true },
    }),
    listChannelMembersByChannelId([conversationRecord.id]),
    listPendingInviteeProfilesByUserIds(conversationRecord.pendingInviteeUserIds),
    listUserIdsBlockedWith(args.viewerUserId),
    // A public share snapshot has no local cache to correct.
    args.upperBoundCreatedAt ? Promise.resolve([]) : prisma.appMessage.findMany({
      where: { sessionKey: conversationRecord.sessionKey, ...buildRecalledMessageWhere() },
      orderBy: { updatedAt: "desc" },
      take: RECALLED_MESSAGE_ID_LIMIT,
      select: { id: true, clientMessageId: true },
      // Best-effort: a failed recall listing must never fail the room's history.
    }).catch(() => []),
  ]);

  const hasMoreUtterances = messagesWithLookahead.length > CONVERSATION_HYDRATION_MESSAGE_LIMIT;
  const messages = messagesWithLookahead.slice(0, CONVERSATION_HYDRATION_MESSAGE_LIMIT);
  const oldestMessage = messages.at(-1) ?? null;
  const orderedMessages = [...messages].reverse();

  const cutoffMs = args.upperBoundCreatedAt instanceof Date
    && Number.isFinite(args.upperBoundCreatedAt.getTime())
    ? args.upperBoundCreatedAt.getTime()
    : null;

  // A pending invitee's current row cannot prove they were pending at this
  // snapshot: reinvites reuse the original invite record. Omit them publicly.
  const effectivePendingInviteeUserIds = cutoffMs !== null
    ? []
    : conversationRecord.pendingInviteeUserIds;

  const rawMembers = membersByChannelId.get(conversationRecord.id);
  const members = cutoffMs !== null
    ? (rawMembers ?? [])
        .filter((member) => {
          const joinedAtMs = member.joinedAt instanceof Date ? member.joinedAt.getTime() : 0;
          return joinedAtMs <= cutoffMs;
        })
        .map((member) => {
          const leftAtMs = member.leftAt instanceof Date ? member.leftAt.getTime() : null;
          if (leftAtMs !== null && leftAtMs > cutoffMs) {
            return { ...member, leftAt: null };
          }
          return member;
        })
    : rawMembers;

  const pendingInviteeProfiles = cutoffMs !== null
    ? []
    : effectivePendingInviteeUserIds
        .map((userId) => pendingInviteeProfileById.get(userId))
        .filter((profile): profile is PendingInviteeProfile => Boolean(profile));

  // ACTIVE members only (unlike resolveViewerFacingTitle/resolveOtherMemberAvatars
  // below, which intentionally read the full membership history so the room
  // keeps showing a departed member's name/photo) — the conversation's own
  // isMultiMember flag is about the room's CURRENT state: once the only
  // other member leaves, the leave/delete menu action should revert to
  // delete, exactly like a room that never had a second member. Still
  // counts pending invitees, so the room already shows as multi-member
  // (title, participant list, avatar cluster) the moment someone is
  // invited, without waiting for their first-message materialization.
  const isMultiMember = resolveEffectiveMemberCount(
    filterActiveMembers(members),
    effectivePendingInviteeUserIds,
  ) >= 2;
  const realMembers = members ?? [];
  const imageByUserId = new Map((members ?? []).map((member) => [member.userId, member.image]));
  const countryByUserId = new Map((members ?? []).map((member) => [member.userId, member.nationalityCountry]));
  const nameByUserId = new Map((members ?? []).map((member) => [member.userId, member.name]));
  const handleByUserId = new Map((members ?? []).map((member) => [member.userId, member.handle]));
  const badgeByUserId = new Map((members ?? []).map((member) => [member.userId, resolveAccountBadge(member)]));
  // Staff decided (2026-10-31) that operator accounts look like any other
  // user everywhere in the app, chat rooms included: no notice is shown.
  const operatorDisclosure = false;
  const blockedCounterpartByChannelId = resolveBlockedCounterpartUserIdByChannelId(
    args.viewerUserId,
    membersByChannelId,
    blockedUserIds,
  );
  const blockedCounterpartUserId = blockedCounterpartByChannelId.get(conversationRecord.id) ?? null;
  // Decides a generic/legacy `zh` when a message's text cannot.
  const conversationLanguages = [
    ...conversationRecord.selectedLanguages,
    ...(rawMembers ?? []).flatMap((member) => member.selectedLanguages ?? []),
  ];

  const recalledReplyTargetIds = new Set(
    recalledMessages.map((message) => (message.clientMessageId || "").trim() || `db-${message.id}`),
  );
  const utterances: ConversationHydrationUtterance[] = orderedMessages.map((message) => {
    const metadata = readJsonObject(message.metadata);
    const recalled = readMessageRecalledAtMs(metadata) !== null;
    // Unsent and not revealed: an empty placeholder.
    const hidden = recalled && !args.revealRecalled;
    const contents = recalled && args.revealRecalled
      ? message.contents
      : message.contents.filter((content) => content.isDeleted !== true);
    const sourceContents = contents.filter((content) => content.contentType === "SOURCE");
    const sourceContent = sourceContents.find((content) => content.language === message.sourceLanguage)
      || sourceContents[0]
      || null;
    const storedTranslations: Record<string, string> = {};

    for (const content of contents) {
      if (content.contentType !== "TRANSLATION_FINAL") continue;
      const language = content.language.trim();
      const text = content.text.trim();
      if (!language || !text) continue;
      storedTranslations[language] = text;
    }

    const clientMetadata = readJsonObject((metadata?.clientMetadata as Prisma.JsonValue | undefined) ?? null);
    // A quote of a message its sender later unsent must not keep its text.
    const replyTo = hidden ? null : normalizeMessageReplyReference(metadata?.replyTo);
    const originalText = hidden ? "" : sourceContent?.text?.trim() || "";
    const storedTargetLanguages = readStringArray(metadata?.translationTargetLanguages);
    // Repairs legacy rows stored as a collapsed `zh` and keeps every Chinese
    // value in its variant's script. The stored source text is never changed.
    const normalizedContent = normalizeChineseContent({
      sourceLanguage: (message.sourceLanguage || "").trim() || "unknown",
      sourceText: originalText,
      translations: storedTranslations,
      targetLanguages: storedTargetLanguages,
      candidates: [...conversationLanguages, ...storedTargetLanguages],
      sourceScriptIsEvidence: clientMetadata?.reason === "manual_text_input",
    });
    const translations = normalizedContent.translations;
    const translationFinalized = Object.fromEntries(
      Object.keys(translations).map((language) => [language, true]),
    );
    const targetLanguages = normalizedContent.targetLanguages;
    const storedImage = readJsonObject((metadata?.image as Prisma.JsonValue | undefined) ?? null);
    const image = hidden ? null : normalizeConversationMessageImage({ ...storedImage, conversationId: conversationRecord.id, messageId: message.id });
    const storedVoice = readJsonObject((metadata?.voiceMessage as Prisma.JsonValue | undefined) ?? null);
    const voiceMessage = hidden || !storedVoice ? null : normalizeVoiceMessage({
      durationMs: storedVoice.durationMs, conversationId: conversationRecord.id, messageId: message.id,
      // Past a minute the text is not coming any more (a restart in between).
      transcribing: storedVoice.transcript === 'pending' && Date.now() - message.createdAt.getTime() < 60_000,
    });
    const voiceCall = hidden ? null : normalizeVoiceCallMessage(metadata?.voiceCall);
    const hashRush = hidden ? null : normalizeHashRushMessage(metadata?.hashRush);
    // Announcements name who started the call or the game, in any room.
    const announcement = voiceCall || hashRush;
    const isMultiMemberAtMessage = countActiveRealMembersAt(realMembers, message.createdAt.getTime()) >= 2;
    // Whose words these are is said in every room, a room of one included
    // (owner, 2026-12-30). Only a public share link of somebody's notes to
    // themself does not put their name and photo on the page.
    const showsSender = cutoffMs === null || isMultiMemberAtMessage || Boolean(image || voiceMessage || announcement);
    const speakerBadge = showsSender && message.userId
      ? badgeByUserId.get(message.userId) ?? null
      : null;

    return {
      id: (message.clientMessageId || "").trim() || `db-${message.id}`,
      ...(recalled ? { recalled: true as const } : {}),
      ...(message.userId && message.userId === args.viewerUserId ? { sentByViewer: true as const } : {}),
      ...(image ? { image } : {}),
      ...(voiceMessage ? { voiceMessage } : {}),
      ...(voiceCall ? { voiceCall } : {}),
      ...(hashRush ? { hashRush } : {}),
      ...(!recalled && readVoiceCaptionTag(metadata) ? { voiceCaption: true as const } : {}),
      originalText,
      ...(normalizedContent.sourceDisplayText ? { originalDisplayText: normalizedContent.sourceDisplayText } : {}),
      originalLang: normalizedContent.sourceLanguage || "unknown",
      ...pickSourceLanguageBubbleFlags(metadata),
      targetLanguages,
      translations,
      translationFinalized,
      createdAtMs: message.createdAt.getTime(),
      ...(isMultiMember || isMultiMemberAtMessage ? {
        serverCreatedAtMs: typeof metadata?.orderStartedAtMs === 'number'
          && Number.isSafeInteger(metadata.orderStartedAtMs) && metadata.orderStartedAtMs > 0
          ? metadata.orderStartedAtMs : message.createdAt.getTime(),
        serverMessageId: message.id,
        serverPersistedAtMs: message.createdAt.getTime(),
      } : {}),
      speaker: readStringValue(clientMetadata?.speaker) ?? readStringValue(metadata?.speaker),
      speakerName: showsSender && message.userId
        ? (nameByUserId.get(message.userId) ?? null)
        : null,
      speakerUserId: message.userId,
      // Also nulled for the blocked counterpart's own messages (past and
      // future) — keeps speakerUserId intact so bubble left/right alignment
      // stays correct, but ChatBubble's existing "shared-room member with no
      // photo" fallback renders a neutral placeholder avatar instead of
      // their real one.
      speakerImage: showsSender && message.userId && message.userId !== blockedCounterpartUserId
        ? (imageByUserId.get(message.userId) ?? null)
        : null,
      ...(speakerBadge ? { speakerBadge } : {}),
      ...(showsSender && message.userId && message.userId !== blockedCounterpartUserId && countryByUserId.get(message.userId)
        ? { speakerCountry: countryByUserId.get(message.userId)! }
        : {}),
      ...(replyTo ? {
        replyTo: recalledReplyTargetIds.has(replyTo.id) ? toRecalledMessageReplyReference(replyTo) : replyTo,
      } : {}),
    };
  }).filter((utterance) => utterance.originalText.length > 0 || utterance.recalled === true);

  // Every inviter is (or was) a real member — only active members can invite
  // (see inviteMembersToConversationChannel) — so their name/handle always
  // resolve via the member map. An invitee resolves the same way once
  // materialized, or via pendingInviteeProfileById before that.
  // Who was invited to a voice room is its host's to know (owner, 2026-12-30:
  // "초대 메시지는 방장 말고는 볼 수 없어야 함"); the others see who comes in.
  const isVoiceRoomGuest = conversationRecord.isVoiceRoom && conversationRecord.ownerUserId !== args.viewerUserId;
  const effectiveInviteRecords = cutoffMs !== null || isVoiceRoomGuest
    ? []
    : keepSinceCleared(inviteRecords, clearedAtMs, (invite) => invite.createdAt.getTime());

  // Never on a public share page. Best-effort: they must not fail the room's history.
  const allVoiceTalkNotices = cutoffMs !== null ? [] : await readVoiceTalkNotices({
    sessionKey: conversationRecord.sessionKey,
    since: hasMoreUtterances ? oldestMessage?.createdAt ?? null : null,
    forHost: conversationRecord.ownerUserId === args.viewerUserId,
    personOf: (userId) => ({
      name: nameByUserId.get(userId) ?? null,
      image: userId === blockedCounterpartUserId ? null : imageByUserId.get(userId) ?? null,
      country: userId === blockedCounterpartUserId ? null : countryByUserId.get(userId) ?? null,
    }),
  }).catch(() => []);
  // Cut last: a guest who was in the talk at midnight still reads who comes and goes after it.
  const voiceTalkNotices = keepSinceCleared(
    isVoiceRoomGuest ? voiceTalkNoticesSinceJoining(allVoiceTalkNotices, args.viewerUserId) : allVoiceTalkNotices,
    clearedAtMs,
    (notice) => notice.atMs,
  );

  // A voice room invitation makes nobody a member, so the invited may be known
  // from nothing above; without a name the screen drew no line at all.
  const invitedOnlyProfileById = await listPendingInviteeProfilesByUserIds(
    [...new Set(effectiveInviteRecords.map((invite) => invite.inviteeUserId))]
      .filter((id) => !nameByUserId.has(id) && !pendingInviteeProfileById.has(id)),
  );
  const inviteNotices: ConversationHydrationInviteNotice[] = effectiveInviteRecords.map((invite) => {
    const invitee = pendingInviteeProfileById.get(invite.inviteeUserId) ?? invitedOnlyProfileById.get(invite.inviteeUserId);
    const inviteeBadge = badgeByUserId.get(invite.inviteeUserId)
      ?? resolveAccountBadge(invitee);
    const invitedByBadge = badgeByUserId.get(invite.invitedByUserId) ?? null;
    return {
      inviteeUserId: invite.inviteeUserId,
      inviteeName: nameByUserId.get(invite.inviteeUserId)
        ?? invitee?.name
        ?? null,
      inviteeHandle: handleByUserId.get(invite.inviteeUserId)
        ?? invitee?.handle
        ?? null,
      invitedByUserId: invite.invitedByUserId,
      invitedByName: nameByUserId.get(invite.invitedByUserId) ?? null,
      invitedByHandle: handleByUserId.get(invite.invitedByUserId) ?? null,
      invitedAtMs: invite.createdAt.getTime(),
      ...(inviteeBadge ? { inviteeBadge } : {}),
      ...(invitedByBadge ? { invitedByBadge } : {}),
    };
  });

  // This endpoint already loaded the room's messages (including their
  // translations) to build `utterances` below — reuse the last one for the
  // list's latest-message preview instead of leaving it unset. An unset
  // preview isn't just a blank field: ConversationList's upsertConversation
  // merge treats an absent value as "nothing changed" and keeps whatever
  // preview was already on screen, so a viewer whose list refresh hits this
  // endpoint (the realtime single-conversation refetch, or opening the room)
  // would keep seeing a stale/earlier message here instead of this one.
  const latestUtterance = utterances.findLast((utterance) => !utterance.recalled) ?? null;
  const viewerFacingDisplayLanguage = resolveViewerFacingDisplayLanguage(
    conversationRecord.defaultDisplayLanguage,
    members,
    args.viewerUserId,
    effectivePendingInviteeUserIds,
    pendingInviteeProfiles,
  );
  const latestMessagePreview = latestUtterance
    ? resolveLatestMessagePreviewForViewer(
        {
          preview: normalizeConversationPreview(latestUtterance.originalText),
          translations: latestUtterance.translations,
        },
        viewerFacingDisplayLanguage,
      )
    // An absent preview means "unchanged" to the list (see above), which would
    // leave an unsent message's text there once nothing else is left to show.
    : clearedAtMs !== null || utterances.some((utterance) => utterance.recalled) ? "" : undefined;

  return {
    conversation: serializeConversationChannel(
      conversationRecord,
      latestMessagePreview,
      latestUtterance ? new Date(latestUtterance.createdAtMs).toISOString() : undefined,
      undefined,
      undefined,
      // In cutoff/share mode the public view must show the title FROZEN at
      // sharedAt, not the room's current stored title (a rename after
      // sharing must not leak into the public snapshot). sharedTitle is
      // stamped alongside sharedAt in the locked share transaction; fall
      // back to the live title only for legacy rows shared before the
      // snapshot column existed (the migration backfills those).
      cutoffMs !== null
        ? (conversationRecord.sharedTitle ?? conversationRecord.title)
        : resolveViewerFacingTitle(
            conversationRecord.title,
            members,
            args.viewerUserId,
            pendingInviteeProfiles,
            conversationRecord.userEditedTitleAt,
          ),
      viewerFacingDisplayLanguage,
      resolveViewerFacingStatus(
        conversationRecord.status,
        members,
        args.viewerUserId,
        effectivePendingInviteeUserIds,
      ),
      resolveViewerFacingPausedAt(
        conversationRecord.pausedAt,
        members,
        args.viewerUserId,
        effectivePendingInviteeUserIds,
      ),
      isMultiMember,
      resolveRoomLanguageUnion(
        conversationRecord.selectedLanguages,
        members,
        effectivePendingInviteeUserIds,
        args.viewerUserId,
        pendingInviteeProfiles,
      ),
      resolveViewerOwnSelectedLanguages(
        conversationRecord.selectedLanguages,
        members,
        args.viewerUserId,
        effectivePendingInviteeUserIds,
      ),
      Boolean(blockedCounterpartUserId),
      resolveOtherMemberAvatars(
        members,
        args.viewerUserId,
        blockedCounterpartUserId,
        pendingInviteeProfiles,
      ),
      resolveSoloViewerAvatar(members, args.viewerUserId),
    ),
    usageSec: Math.max(0, latestUsageEvent?.usageSec ?? 0),
    messageCount: Number.isFinite(totalMessageCount) ? Math.max(0, totalMessageCount) : 0,
    utterances,
    hasMoreUtterances,
    oldestMessageCursor: oldestMessage
      ? {
          createdAtMs: oldestMessage.createdAt.getTime(),
          messageId: oldestMessage.id,
        }
      : null,
    voiceTalkNotices,
    // A voice room's people leave it with every talk: who came and went is
    // already in its lines about the talk.
    leaveNotices: (conversationRecord.isVoiceRoom ? [] : members ?? [])
      .filter((member) => Boolean(member.leftAt))
      .map((member) => ({
        userId: member.userId,
        name: member.name,
        handle: member.handle,
        leftAtMs: (member.leftAt as Date).getTime(),
        ...(member.image && member.userId !== blockedCounterpartUserId ? { image: member.image } : {}),
        ...(member.nationalityCountry && member.userId !== blockedCounterpartUserId ? { nationalityCountry: member.nationalityCountry } : {}),
        ...identityBadgeFlags(member),
      })),
    inviteNotices,
    operatorDisclosure,
    ...(clearedAtMs !== null ? { clearedAtMs } : {}),
    recalledMessageIds: recalledMessages.map((message) => (message.clientMessageId || "").trim() || `db-${message.id}`),
  };
}

export async function deleteConversationChannel(args: {
  conversationId: string;
  userId: string;
}): Promise<ConversationChannelSummary | null> {
  // Delete-for-everyone stays owner-only, unlike every other operation above —
  // an arbitrary invited member shouldn't be able to remove the room for the
  // rest of the group. It also requires the owner to still be an ACTIVE
  // member (leftAt: null): once the owner leaves their own shared room via
  // leaveConversationChannel below, nobody inherits delete-for-everyone —
  // ownership is not reassigned, so the room can only be dissolved one
  // individual leave at a time from then on.
  const existing = await prisma.appConversationChannel.findFirst({
    where: {
      id: args.conversationId,
      ownerUserId: args.userId,
      members: { some: { userId: args.userId, leftAt: null } },
      ...buildVisibleConversationWhere(),
    },
    select: { id: true },
  });

  if (!existing) {
    return null;
  }

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const record = await prisma.$transaction(async (tx) => {
        const lowestChannel = await tx.appConversationChannel.findFirst({
          where: { ownerUserId: args.userId },
          orderBy: { sequenceNumber: "asc" },
          select: { sequenceNumber: true },
        });
        const vacatedSequenceNumber = Math.min(lowestChannel?.sequenceNumber ?? 0, 0) - 1;

        return tx.appConversationChannel.update({
          where: { id: args.conversationId },
          data: {
            isDeleted: true,
            status: APP_CONVERSATION_STATUS_PAUSED,
            pausedAt: new Date(),
            sequenceNumber: vacatedSequenceNumber,
          },
          select: conversationChannelSelect,
        });
      });

      return serializeConversationChannel(record);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError
        && error.code === "P2002"
      ) {
        continue;
      }
      throw error;
    }
  }

  throw new Error("conversation_channel_delete_conflict");
}

/**
 * Closes a room for everyone, whoever owns it (the old lounge; server only).
 * A soft delete like deleteConversationChannel: its messages and members stay
 * in the database.
 */
export async function retireConversationChannel(conversationId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const channel = await tx.appConversationChannel.findFirst({
      where: { id: conversationId, ...buildVisibleConversationWhere() },
      select: { ownerUserId: true },
    });
    if (!channel) return;
    const lowest = await tx.appConversationChannel.findFirst({
      where: { ownerUserId: channel.ownerUserId },
      orderBy: { sequenceNumber: "asc" },
      select: { sequenceNumber: true },
    });
    await tx.appConversationChannel.update({
      where: { id: conversationId },
      data: {
        isDeleted: true,
        status: APP_CONVERSATION_STATUS_PAUSED,
        pausedAt: new Date(),
        sequenceNumber: Math.min(lowest?.sequenceNumber ?? 0, 0) - 1,
      },
    });
  });
}

// The title frozen into a share snapshot: what the SHARER sees for this room
// in their own list (resolveViewerFacingTitle), not the bare stored title —
// an un-renamed multi-member room's stored title ("대화 7", or an
// auto-generated one) is a label no member ever sees, so a link showing it
// reads as some other room.
const sharedTitleSourceSelect = {
  title: true,
  pendingInviteeUserIds: true,
  userEditedTitleAt: true,
} as const;

async function resolveSharerFacingTitle(
  channel: {
    id: string;
    title: string;
    pendingInviteeUserIds: string[];
    userEditedTitleAt: Date | null;
  },
  sharerUserId: string,
  // Always the caller's transaction client: these reads run while the share
  // transaction holds the room's row lock, so they must not take further
  // connections from the pool.
  tx: Prisma.TransactionClient,
): Promise<string> {
  const membersByChannelId = await listChannelMembersByChannelId([channel.id], tx);
  const pendingInviteeProfileById = await listPendingInviteeProfilesByUserIds(
    channel.pendingInviteeUserIds,
    tx,
  );
  const pendingInviteeProfiles = channel.pendingInviteeUserIds
    .map((userId) => pendingInviteeProfileById.get(userId))
    .filter((profile): profile is PendingInviteeProfile => Boolean(profile));
  return resolveViewerFacingTitle(
    channel.title,
    membersByChannelId.get(channel.id),
    sharerUserId,
    pendingInviteeProfiles,
    channel.userEditedTitleAt,
  );
}

// Any member can turn the room's share link on or off — unlike
// deleteConversationChannel this isn't owner-only, since it's a repeatable,
// non-destructive toggle (no "who owns the switch" conflict to resolve).
//
// Turning sharing OFF is a REVOKE, not a pause: it flips the flag now, and
// the next enable mints a brand-new shareToken, so every link handed out
// before the switch went off is dead for good — it can neither be viewed
// (getConversationHydrationStateForShare gates on shareToken + shareEnabled)
// nor joined (joinConversationChannelViaShareToken gates on the same pair,
// outside and inside its row lock). Without rotation, "stop sharing" would
// only ever be temporary: re-enabling later would silently re-arm a link the
// member believed they had taken back.
//
// Enabling while ALREADY enabled keeps the current token (that is the
// idempotent "still on" case, and is also what the separate refresh action
// does) and only jumps sharedAt to now(), taking a fresh snapshot as of that
// moment — what a member expects when they flip the switch after the room has
// moved on since it was last shared.
export async function setConversationShareEnabled(args: {
  conversationId: string;
  userId: string;
  enabled: boolean;
}): Promise<ConversationChannelSummary | null> {
  // Authorize (membership/visibility) with an unlocked read: this only proves
  // the caller may touch this room, and does NOT drive the enable/disable
  // decision — that is re-read under the row lock below, so a disable that
  // commits between this read and the write can never re-arm a revoked token.
  const authorized = await prisma.appConversationChannel.findFirst({
    where: {
      id: args.conversationId,
      ...buildVisibleMembershipWhere(args.userId),
      ...buildVisibleConversationWhere(),
    },
    select: { id: true },
  });

  if (!authorized) {
    return null;
  }

  // A unique violation aborts the whole Postgres transaction, so the P2002
  // retry has to wrap the entire transaction, not just the mint update.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const record = await prisma.$transaction(async (tx) => {
        // Same lock joinConversationChannelViaShareToken takes, so an enable
        // and a concurrent disable serialize on this row instead of racing.
        await tx.$queryRaw`SELECT id FROM app.app_conversation_channels WHERE id = ${args.conversationId} FOR UPDATE`;

        // Re-read the on/off state and token UNDER the lock — this, not the
        // unlocked authorize read above, is what the decision is made on.
        // Membership is re-checked here too, so a caller who left the room
        // after the authorize read cannot still flip the switch.
        const locked = await tx.appConversationChannel.findFirst({
          where: {
            id: args.conversationId,
            ...buildVisibleMembershipWhere(args.userId),
            ...buildVisibleConversationWhere(),
          },
          select: { id: true, shareToken: true, shareEnabled: true },
        });
        if (!locked) {
          return null;
        }

        if (!args.enabled) {
          // Disable is a REVOKE: drop shareEnabled AND null the token, so the
          // link is dead for good and the next enable is forced to mint a new
          // one (a surviving token could otherwise be silently re-armed).
          return tx.appConversationChannel.update({
            where: { id: args.conversationId },
            data: { shareEnabled: false, shareToken: null },
            select: conversationChannelSelect,
          });
        }

        // Enable while STILL on per the locked read: keep the live token and
        // re-stamp the snapshot (sharedAt + the frozen title) to now.
        if (locked.shareEnabled && locked.shareToken) {
          const stored = await tx.appConversationChannel.findUniqueOrThrow({
            where: { id: args.conversationId },
            select: sharedTitleSourceSelect,
          });
          return tx.appConversationChannel.update({
            where: { id: args.conversationId },
            data: {
              shareEnabled: true,
              sharedByUserId: args.userId,
              sharedAt: new Date(),
              sharedTitle: await resolveSharerFacingTitle(
                { id: args.conversationId, ...stored },
                args.userId,
                tx,
              ),
            },
            select: conversationChannelSelect,
          });
        }

        // Enable while OFF (first enable, or re-enable after a revoke): mint a
        // fresh token and take a new snapshot. The P2002 retry around the
        // whole transaction covers the (astronomically unlikely) collision.
        const stored = await tx.appConversationChannel.findUniqueOrThrow({
          where: { id: args.conversationId },
          select: sharedTitleSourceSelect,
        });
        return tx.appConversationChannel.update({
          where: { id: args.conversationId },
          data: {
            shareToken: crypto.randomBytes(16).toString("base64url"),
            shareEnabled: true,
            sharedByUserId: args.userId,
            sharedAt: new Date(),
            sharedTitle: await resolveSharerFacingTitle(
              { id: args.conversationId, ...stored },
              args.userId,
              tx,
            ),
          },
          select: conversationChannelSelect,
        });
      });

      if (!record) {
        return null;
      }
      return serializeConversationChannel(record);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError
        && error.code === "P2002"
      ) {
        continue;
      }
      throw error;
    }
  }

  throw new Error("conversation_share_token_conflict");
}

// Any member can re-take the share snapshot without touching the on/off
// state — this is the separate "refresh" action next to the toggle, for
// bumping sharedAt forward to include messages sent since the room was last
// (re-)shared. Requires a share link to already exist (the toggle is what
// mints one); a room that was never shared has nothing to refresh.
export async function refreshConversationShareSnapshot(args: {
  conversationId: string;
  userId: string;
}): Promise<ConversationChannelSummary | null> {
  // Authorize only — the refresh decision is made on the locked re-read.
  const authorized = await prisma.appConversationChannel.findFirst({
    where: {
      id: args.conversationId,
      ...buildVisibleMembershipWhere(args.userId),
      ...buildVisibleConversationWhere(),
    },
    select: { id: true },
  });

  if (!authorized) {
    return null;
  }

  const record = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM app.app_conversation_channels WHERE id = ${args.conversationId} FOR UPDATE`;

    // Re-read under the lock: only refresh a snapshot that is STILL live. A
    // disable that revoked the link (shareToken=null, shareEnabled=false)
    // between the authorize read and here must not be silently re-stamped
    // back into a shareable state.
    const locked = await tx.appConversationChannel.findFirst({
      where: {
        id: args.conversationId,
        ...buildVisibleMembershipWhere(args.userId),
        ...buildVisibleConversationWhere(),
      },
      select: { id: true, shareToken: true, shareEnabled: true, ...sharedTitleSourceSelect },
    });

    if (!locked || !locked.shareToken || !locked.shareEnabled) {
      return null;
    }

    return tx.appConversationChannel.update({
      where: { id: args.conversationId },
      data: {
        sharedByUserId: args.userId,
        sharedAt: new Date(),
        sharedTitle: await resolveSharerFacingTitle(locked, args.userId, tx),
      },
      select: conversationChannelSelect,
    });
  });

  if (!record) {
    return null;
  }
  return serializeConversationChannel(record);
}

// Member-level equivalent of deleteConversationChannel above, for a shared
// (2+-member) room: removes only the caller's own presence, never the whole
// room. The membership row is kept with leftAt set (not deleted) — see the
// leftAt doc comment on AppConversationChannelMember — so the remaining
// members' room title and message history stay intact
// (resolveViewerFacingTitle and friends deliberately read the FULL member
// list, not just active ones) while buildVisibleMembershipWhere makes the
// room behave as if it doesn't exist for the caller from now on.
async function forgetStageSeats(channelId: string, userId: string): Promise<void> {
  await prisma.appVoiceCallParticipant.updateMany({
    where: { userId, role: "speaker", call: { channelId } },
    data: { role: "listener" },
  }).catch((error: unknown) => console.warn("[voice] seat_forget_failed", error instanceof Error ? error.name : "unknown"));
}

export async function leaveConversationChannel(args: {
  conversationId: string;
  userId: string;
}): Promise<ConversationChannelSummary | null> {
  const existing = await prisma.appConversationChannel.findFirst({
    where: {
      id: args.conversationId,
      ...buildVisibleMembershipWhere(args.userId),
      ...buildVisibleConversationWhere(),
    },
    select: { id: true, ownerUserId: true, isPublic: true },
  });

  if (!existing) {
    return null;
  }
  // Whoever left an open room comes back into its voice talk listening, however
  // soon (owner, 2026-12-30: "한 번 나가면 다시 게스트로만 들어와야돼"): the seat on the
  // stage is kept only across a dropped connection, which does not leave the room.
  if (existing.isPublic) await forgetStageSeats(existing.id, args.userId);

  const activeMemberCount = await prisma.appConversationChannelMember.count({
    where: { channelId: args.conversationId, leftAt: null },
  });
  // The caller is guaranteed active (buildVisibleMembershipWhere above), so
  // a count of 1 means they're the last one left.
  const isLastActiveMember = activeMemberCount <= 1;
  const isOwner = existing.ownerUserId === args.userId;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const record = await prisma.$transaction(async (tx) => {
        await tx.appConversationChannelMember.update({
          where: { channelId_userId: { channelId: args.conversationId, userId: args.userId } },
          data: { leftAt: new Date() },
        });

        if (isLastActiveMember) {
          // Nobody's left to see the room — same end state as
          // deleteConversationChannel's owner-only full delete, including
          // freeing the channel's own owner's room-count slot (which may or
          // may not be the person leaving right now, if the owner already
          // left earlier).
          const lowestChannel = await tx.appConversationChannel.findFirst({
            where: { ownerUserId: existing.ownerUserId },
            orderBy: { sequenceNumber: "asc" },
            select: { sequenceNumber: true },
          });
          const vacatedSequenceNumber = Math.min(lowestChannel?.sequenceNumber ?? 0, 0) - 1;

          return tx.appConversationChannel.update({
            where: { id: args.conversationId },
            data: {
              isDeleted: true,
              status: APP_CONVERSATION_STATUS_PAUSED,
              pausedAt: new Date(),
              sequenceNumber: vacatedSequenceNumber,
            },
            select: conversationChannelSelect,
          });
        }

        if (isOwner) {
          // The room stays alive for the remaining members (nobody inherits
          // delete-for-everyone — see deleteConversationChannel), but the
          // owner relinquishing their own room fully frees their room-count
          // slot just like a full delete would.
          const lowestChannel = await tx.appConversationChannel.findFirst({
            where: { ownerUserId: args.userId },
            orderBy: { sequenceNumber: "asc" },
            select: { sequenceNumber: true },
          });
          const vacatedSequenceNumber = Math.min(lowestChannel?.sequenceNumber ?? 0, 0) - 1;
          await tx.appConversationChannel.update({
            where: { id: args.conversationId },
            data: { sequenceNumber: vacatedSequenceNumber },
          });
        }

        return tx.appConversationChannel.findUniqueOrThrow({
          where: { id: args.conversationId },
          select: conversationChannelSelect,
        });
      });

      return serializeConversationChannel(record);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError
        && error.code === "P2002"
      ) {
        continue;
      }
      throw error;
    }
  }

  throw new Error("conversation_channel_leave_conflict");
}


// ---------------------------------------------------------------------------
// Public rooms and the search tab's live rooms
// ---------------------------------------------------------------------------

/**
 * A Hash Rush game counts as running for this long after a player last said
 * they are in (every 15 s). Same as HASH_RUSH_LIVE_WINDOW_MS in
 * src/server/hash-rush/room-game.ts.
 */
export const HASH_RUSH_ACTIVE_WINDOW_MS = 45_000;
const LIVE_ROOMS_LIMIT = 30;

/**
 * The host closes an open room: private from then on (join requests only).
 * A private room never becomes public (owner, 2026-12-19): its people wrote in
 * it as a private chat, and any one member could show it to strangers. Open
 * rooms are made open (createOpenRoom). Throws "room_stays_private" or
 * "host_only".
 */
export async function setConversationPublic(args: {
  conversationId: string;
  userId: string;
  isPublic: boolean;
}): Promise<ConversationChannelSummary | null> {
  const sessionKey = await getConversationSessionKeyForMember({ conversationId: args.conversationId, userId: args.userId });
  if (!sessionKey) return null;
  const current = await prisma.appConversationChannel.findUnique({
    where: { id: args.conversationId },
    select: { isPublic: true, ownerUserId: true },
  });
  if (!current) return null;
  if (args.isPublic && !current.isPublic) throw new Error("room_stays_private");
  if (!args.isPublic && current.isPublic && current.ownerUserId !== args.userId) throw new Error("host_only");
  const record = await prisma.appConversationChannel.update({
    where: { id: args.conversationId },
    // Never writes true: a request racing the host's "private" cannot reopen the room.
    data: args.isPublic ? {} : { isPublic: false },
    select: conversationChannelSelect,
  });
  return serializeConversationChannelWithPreview(record, args.userId);
}

export type LiveRoomActivity = {
  /** People in the room's live voice talk call (0: none). */
  voiceCallParticipantCount: number;
  /** The room's Hash Rush game was entered recently. */
  hashRushActive: boolean;
  /** Who is in the live voice talk call now. */
  voiceCallParticipantIds?: string[];
};

/**
 * One card in the search tab. A private room shows only that it is live and
 * what is going on (no title, members or languages) and cannot be joined from
 * here; a public room shows its title, languages and members.
 */
export type LiveRoomCard = LiveRoomActivity & {
  id: string;
  isPublic: boolean;
  isMember: boolean;
  memberCount: number;
  title: string | null;
  languages: string[];
  members: Array<{ userId: string; name: string | null; image: string | null }>;
};

/** Rooms with a live voice talk call or a running Hash Rush game, public first, busiest first. */
export async function listLiveRooms(viewerUserId: string | null, now: Date = new Date()): Promise<LiveRoomCard[]> {
  const activity = await loadLiveRoomActivity(now);
  if (activity.size === 0) return [];

  const records = await prisma.appConversationChannel.findMany({
    where: { id: { in: [...activity.keys()] }, ...buildVisibleConversationWhere() },
    select: { id: true, title: true, isPublic: true, selectedLanguages: true },
  });
  const membersByChannelId = await listChannelMembersByChannelId(records.map((record) => record.id));
  const cards: LiveRoomCard[] = records.map((record) => {
    const members = filterActiveMembers(membersByChannelId.get(record.id) ?? []);
    const isPublic = record.isPublic === true;
    return {
      id: record.id,
      isPublic,
      isMember: !!viewerUserId && members.some((member) => member.userId === viewerUserId),
      memberCount: members.length,
      title: isPublic ? record.title : null,
      languages: isPublic ? record.selectedLanguages.slice(0, 5) : [],
      members: isPublic
        ? members.slice(0, 4).map((member) => ({ userId: member.userId, name: member.name ?? null, image: member.image ?? null }))
        : [],
      ...(activity.get(record.id) as LiveRoomActivity),
    };
  });
  const busy = (card: LiveRoomCard) => card.voiceCallParticipantCount + (card.hashRushActive ? 1 : 0);
  return cards
    .sort((left, right) => Number(right.isPublic) - Number(left.isPublic) || busy(right) - busy(left))
    .slice(0, LIVE_ROOMS_LIMIT);
}

/** Which rooms have a live voice talk call or a running Hash Rush game right now. */
async function loadLiveRoomActivity(now: Date): Promise<Map<string, LiveRoomActivity>> {
  await reconcileListedLiveCalls(null).catch(() => undefined);
  const [calls, games] = await Promise.all([
    prisma.appVoiceCall.findMany({
      where: { status: "live" },
      select: { channelId: true, participants: { where: { leftAt: null }, select: { userId: true } } },
    }).catch(() => []),
    prisma.appConversationChannel.findMany({
      // A time far ahead of now is not a live game (see room-game.ts).
      where: { hashRushActiveAt: { gte: new Date(now.getTime() - HASH_RUSH_ACTIVE_WINDOW_MS), lte: new Date(now.getTime() + 60_000) } },
      select: { id: true },
    }),
  ]);
  const activity = new Map<string, LiveRoomActivity>();
  for (const call of calls) {
    const participantIds = [...new Set(call.participants.map((participant) => participant.userId))];
    if (participantIds.length === 0) continue;
    activity.set(call.channelId, { voiceCallParticipantCount: participantIds.length, hashRushActive: false, voiceCallParticipantIds: participantIds });
  }
  for (const game of games) {
    const entry = activity.get(game.id) ?? { voiceCallParticipantCount: 0, hashRushActive: false };
    entry.hashRushActive = true;
    activity.set(game.id, entry);
  }
  return activity;
}

/**
 * A public room's password, checked for someone who is not in it yet. Throws
 * "password_required", "password_wrong" or "password_locked" (too many wrong
 * guesses; see open-room-password.ts). A member, or a room without a
 * password, passes.
 */
async function assertOpenRoomPassword(args: {
  conversationId: string;
  userId: string;
  passwordHash: string | null;
  password?: string | null;
}): Promise<void> {
  if (!args.passwordHash) return;
  const member = await prisma.appConversationChannelMember.findFirst({
    where: { channelId: args.conversationId, userId: args.userId, leftAt: null },
    select: { id: true },
  });
  if (member) return;
  if (openRoomPasswordRetryAfter(args.userId, args.conversationId) > 0) throw new Error("password_locked");
  if (!args.password) throw new Error("password_required");
  if (!verifyOpenRoomPassword(args.password, args.passwordHash)) {
    noteOpenRoomPasswordWrong(args.userId, args.conversationId);
    throw new Error("password_wrong");
  }
  clearOpenRoomPasswordWrong(args.userId, args.conversationId);
}

/** Anyone joins a public room (the same checks as the share link: capacity, blocks), with its password when it has one. */
export async function joinPublicConversationChannel(args: {
  conversationId: string;
  userId: string;
  password?: string | null;
}): Promise<ConversationChannelSummary | null> {
  const record = await prisma.appConversationChannel.findFirst({
    where: { id: args.conversationId, isPublic: true, ...buildVisibleConversationWhere() },
    select: { id: true, passwordHash: true },
  });
  if (!record) return null;
  // Somebody in the room asked them in: the invitation is the way past its password.
  const invited = record.passwordHash && !args.password ? await wasInvitedToRoom(record.id, args.userId) : false;
  if (!invited) {
    await assertOpenRoomPassword({ conversationId: record.id, userId: args.userId, passwordHash: record.passwordHash, password: args.password });
  }
  return joinConversationChannelById({ conversationId: args.conversationId, userId: args.userId });
}

// ---------------------------------------------------------------------------
// Open rooms: every public room, listed under Explore
// ---------------------------------------------------------------------------

const OPEN_ROOMS_LIMIT = 60;

function toOpenRoomPerson(member: ChannelMemberProfile): OpenRoomPerson {
  return { userId: member.userId, name: member.name ?? null, image: member.image ?? null, country: member.nationalityCountry };
}

/**
 * Public rooms with what is going on in each (call, game, or plain chat):
 * the viewer's own first, then the busiest, then the most recently changed.
 * `query` narrows by title or topic.
 */
export async function listOpenRooms(
  viewerUserId: string | null,
  options: {
    query?: string;
    now?: Date;
    /** Only these rooms (Royce's always-open one), whatever their kind and whoever is in them. */
    ids?: string[];
    /**
     * Which kind (owner, 2026-11-25): false (default) the open chat rooms of
     * Explore, true the voice rooms of the voice-room tab. Never both.
     */
    voiceRooms?: boolean;
  } = {},
): Promise<OpenRoomCard[]> {
  const query = (options.query ?? "").replace(/^#+/, "").trim();
  const [activity, records] = await Promise.all([
    loadLiveRoomActivity(options.now ?? new Date()),
    prisma.appConversationChannel.findMany({
      where: {
        isPublic: true,
        ...buildVisibleConversationWhere(),
        ...(options.ids ? { id: { in: options.ids } } : { isVoiceRoom: options.voiceRooms === true }),
        ...(query
          ? {
            AND: [{
              OR: [
                { title: { contains: query, mode: "insensitive" as const } },
                { topic: { contains: query, mode: "insensitive" as const } },
              ],
            }],
          }
          : {}),
      },
      orderBy: { updatedAt: "desc" },
      // Rooms with a call or a game may be older than the newest ones: read a
      // few more than are shown, so they are not cut before sorting.
      take: OPEN_ROOMS_LIMIT * 3,
      select: { id: true, title: true, topic: true, passwordHash: true, ownerUserId: true, selectedLanguages: true, updatedAt: true, womenOnly: true, isVoiceRoom: true },
    }),
  ]);
  if (records.length === 0) return [];
  // A women-only room is locked for everyone who is not a woman (signed out too).
  const viewerIsWoman = records.some((record) => record.womenOnly) && viewerUserId
    ? (await prisma.user.findUnique({ where: { id: viewerUserId }, select: { gender: true } }))?.gender === "female"
    : false;
  const membersByChannelId = await listChannelMembersByChannelId(records.map((record) => record.id));
  // Royce's always-open room is put first in the list by getOpenRoomsResponse;
  // the lounge it replaced is closed as soon as the last talk in it is over.
  const { roomId: royceRoomId, oldLoungeId } = await readRoyceRoomIds();
  const cards = records.flatMap((record): OpenRoomCard[] => {
    if (!options.ids && (record.id === royceRoomId || record.id === oldLoungeId)) return [];
    const call = activity.get(record.id);
    const inCallIds = call?.voiceCallParticipantIds ?? [];
    // A voice room is the people in its voice talk now (owner, 2026-12-08: a
    // room everyone had left still showed "9 people", counting everyone who
    // ever opened it). Nobody in the talk: the room is closed and not listed,
    // except Royce's, which is always open (asked for by id).
    const inTalk = record.isVoiceRoom ? new Set(inCallIds) : null;
    if (inTalk && inTalk.size === 0 && !options.ids) return [];
    // Royce's room (asked for by id) gets its people from server/voice/royce-room.ts.
    const members = filterActiveMembers(membersByChannelId.get(record.id) ?? [])
      .filter((member) => !inTalk || options.ids || inTalk.has(member.userId));
    // A chat room everyone left is closed too.
    if (!inTalk && members.length === 0) return [];
    const owner = members.find((member) => member.userId === record.ownerUserId) ?? null;
    const faces = [...(owner ? [owner] : []), ...members.filter((member) => member !== owner)].slice(0, 4);
    return [{
      id: record.id,
      title: record.title,
      topic: record.topic?.trim() || null,
      languages: record.selectedLanguages.slice(0, 5),
      hasPassword: Boolean(record.passwordHash),
      isMember: !!viewerUserId && members.some((member) => member.userId === viewerUserId),
      memberCount: members.length,
      owner: owner ? toOpenRoomPerson(owner) : null,
      members: faces.map(toOpenRoomPerson),
      voiceCallParticipantCount: call?.voiceCallParticipantCount ?? 0,
      hashRushActive: call?.hashRushActive === true,
      womenOnly: record.womenOnly,
      locked: record.womenOnly && !viewerIsWoman,
      updatedAt: record.updatedAt.toISOString(),
    }];
  });
  return sortOpenRooms(cards).slice(0, OPEN_ROOMS_LIMIT);
}

export type OpenRoomInfo = {
  id: string;
  title: string;
  isPublic: boolean;
  topic: string | null;
  hasPassword: boolean;
  /** The viewer made the room: they may change its topic and password. */
  isHost: boolean;
  hostUserId: string;
};

/** What a member sees about the room being open: topic, lock, and whether they are the host. */
export async function getOpenRoomInfo(args: { conversationId: string; userId: string }): Promise<OpenRoomInfo | null> {
  const record = await prisma.appConversationChannel.findFirst({
    where: { id: args.conversationId, ...buildVisibleMembershipWhere(args.userId), ...buildVisibleConversationWhere() },
    select: { id: true, title: true, isPublic: true, topic: true, passwordHash: true, ownerUserId: true },
  });
  if (!record) return null;
  return {
    id: record.id,
    title: record.title,
    isPublic: record.isPublic === true,
    topic: record.topic?.trim() || null,
    hasPassword: Boolean(record.passwordHash),
    isHost: record.ownerUserId === args.userId,
    hostUserId: record.ownerUserId,
  };
}

/**
 * The host changes the open room's topic or password. `topic`/`password`
 * left undefined stay as they are; null clears them. Returns null when the
 * caller is not the room's host (or not in it).
 */
export async function updateOpenRoomSettings(args: {
  conversationId: string;
  userId: string;
  topic?: string | null;
  password?: string | null;
}): Promise<OpenRoomInfo | null> {
  const info = await getOpenRoomInfo({ conversationId: args.conversationId, userId: args.userId });
  if (!info || !info.isHost) return null;
  const data: Prisma.AppConversationChannelUpdateInput = {};
  if (args.topic !== undefined) data.topic = args.topic || null;
  if (args.password !== undefined) data.passwordHash = args.password ? hashOpenRoomPassword(args.password) : null;
  if (Object.keys(data).length > 0) {
    await prisma.appConversationChannel.update({ where: { id: args.conversationId }, data });
  }
  return getOpenRoomInfo({ conversationId: args.conversationId, userId: args.userId });
}

/** The public room a report is about, with its host; null for a private or missing room. */
export async function findOpenRoomForReport(conversationId: string): Promise<{ id: string; hostUserId: string } | null> {
  const record = await prisma.appConversationChannel.findFirst({
    where: { id: conversationId, isPublic: true, ...buildVisibleConversationWhere() },
    select: { id: true, ownerUserId: true },
  });
  return record ? { id: record.id, hostUserId: record.ownerUserId } : null;
}

/** Makes an open room from Explore: a public room with the title its maker typed, and a topic and password when given. */
export async function createOpenRoom(args: {
  userId: string;
  locale?: string;
  title: string;
  topic?: string | null;
  password?: string | null;
  /** A voice room (the voice-room tab) instead of an open chat room (Explore). */
  voiceRoom?: boolean;
  /** Women only (the caller checks that a woman is making it). */
  womenOnly?: boolean;
}): Promise<ConversationChannelSummary> {
  const created = await createConversationChannelRecordForUser(args.userId, { locale: args.locale });
  const record = await prisma.appConversationChannel.update({
    where: { id: created.id },
    data: {
      title: args.title,
      userEditedTitleAt: new Date(),
      isPublic: true,
      isVoiceRoom: args.voiceRoom === true,
      womenOnly: args.womenOnly === true,
      topic: args.topic || null,
      passwordHash: args.password ? hashOpenRoomPassword(args.password) : null,
    },
    select: conversationChannelSelect,
  });
  return serializeConversationChannelWithPreview(record, args.userId);
}

/**
 * The hidden two-person room a 1:1 voice talk from a post runs in (owner,
 * 2026-11-25; src/server/post-calls.ts): both people are members at once (the
 * call's own rules already said they may talk), and no list shows it.
 */
export async function createDuoCallChannel(args: { callerId: string; authorId: string; locale?: string }): Promise<{ id: string; sessionKey: string }> {
  const created = await createConversationChannelRecordForUser(args.callerId, { locale: args.locale, inviteeUserIds: [args.authorId] });
  await prisma.appConversationChannel.update({ where: { id: created.id }, data: { isDuoCall: true } });
  await materializePendingConversationInvitees(created.sessionKey);
  return { id: created.id, sessionKey: created.sessionKey };
}


// ---------------------------------------------------------------------------
// Finding a room by its number, and join requests for private rooms
// ---------------------------------------------------------------------------

export type RoomCodeLookup = {
  id: string;
  roomCode: number;
  isPublic: boolean;
  isMember: boolean;
  memberCount: number;
  /** Shown for a public room or to a member; a private room stays nameless to others. */
  title: string | null;
  languages: string[];
  /** A public room that asks for a password before a new person gets in. */
  hasPassword: boolean;
  /** This viewer's join request for a private room. */
  request: "none" | "pending" | "declined";
};

export async function findConversationByRoomCode(code: number, viewerUserId: string): Promise<RoomCodeLookup | null> {
  const record = await prisma.appConversationChannel.findFirst({
    where: { roomCode: code, ...buildVisibleConversationWhere() },
    select: { id: true, roomCode: true, title: true, isPublic: true, selectedLanguages: true, passwordHash: true },
  });
  if (!record) return null;
  const members = filterActiveMembers((await listChannelMembersByChannelId([record.id])).get(record.id) ?? []);
  const isMember = members.some((member) => member.userId === viewerUserId);
  const request = isMember || record.isPublic
    ? null
    : await prisma.appConversationJoinRequest.findUnique({
      where: { channelId_userId: { channelId: record.id, userId: viewerUserId } },
      select: { status: true },
    });
  const visible = record.isPublic || isMember;
  return {
    id: record.id,
    roomCode: record.roomCode,
    isPublic: record.isPublic,
    isMember,
    memberCount: members.length,
    title: visible ? record.title : null,
    languages: visible ? record.selectedLanguages.slice(0, 5) : [],
    hasPassword: record.isPublic && Boolean(record.passwordHash),
    request: request?.status === "pending" ? "pending" : request?.status === "declined" ? "declined" : "none",
  };
}

export type RoomCodeJoinResult =
  | { kind: "joined"; conversation: ConversationChannelSummary }
  | { kind: "requested"; requestId: string; channelId: string; sessionKey: string; created: boolean }
  | { kind: "not_found" };

/** Public room or a member: in. Private room: a pending join request (asked again after a decline). */
export async function joinOrRequestByRoomCode(code: number, userId: string, password?: string | null): Promise<RoomCodeJoinResult> {
  const found = await findConversationByRoomCode(code, userId);
  if (!found) return { kind: "not_found" };
  if (found.isPublic || found.isMember) {
    if (found.hasPassword && !found.isMember) {
      const room = await prisma.appConversationChannel.findUnique({ where: { id: found.id }, select: { passwordHash: true } });
      await assertOpenRoomPassword({ conversationId: found.id, userId, passwordHash: room?.passwordHash ?? null, password });
    }
    const conversation = await joinConversationChannelById({ conversationId: found.id, userId });
    return conversation ? { kind: "joined", conversation } : { kind: "not_found" };
  }
  const channel = await prisma.appConversationChannel.findUnique({ where: { id: found.id }, select: { sessionKey: true } });
  const existing = await prisma.appConversationJoinRequest.findUnique({
    where: { channelId_userId: { channelId: found.id, userId } },
    select: { id: true, status: true },
  });
  if (existing?.status === "pending") {
    return { kind: "requested", requestId: existing.id, channelId: found.id, sessionKey: channel?.sessionKey ?? "", created: false };
  }
  const request = await prisma.appConversationJoinRequest.upsert({
    where: { channelId_userId: { channelId: found.id, userId } },
    create: { channelId: found.id, userId },
    update: { status: "pending", decidedAt: null, decidedByUserId: null, createdAt: new Date() },
    select: { id: true },
  });
  return { kind: "requested", requestId: request.id, channelId: found.id, sessionKey: channel?.sessionKey ?? "", created: true };
}

export type ConversationJoinRequestView = {
  id: string;
  userId: string;
  name: string | null;
  image: string | null;
  createdAt: string;
};

/** Pending requests of a room, for its members. Null when the caller is not a member. */
export async function listConversationJoinRequests(args: { conversationId: string; userId: string }): Promise<ConversationJoinRequestView[] | null> {
  const sessionKey = await getConversationSessionKeyForMember({ conversationId: args.conversationId, userId: args.userId });
  if (!sessionKey) return null;
  const requests = await prisma.appConversationJoinRequest.findMany({
    where: { channelId: args.conversationId, status: "pending" },
    orderBy: { createdAt: "asc" },
    take: 50,
    select: { id: true, userId: true, createdAt: true, user: { select: { name: true, image: true } } },
  });
  return requests.map((request) => ({
    id: request.id,
    userId: request.userId,
    name: request.user.name ?? null,
    image: request.user.image ?? null,
    createdAt: request.createdAt.toISOString(),
  }));
}

export type JoinRequestDecision =
  | { kind: "accepted"; requesterUserId: string; conversation: ConversationChannelSummary }
  | { kind: "declined"; requesterUserId: string }
  | { kind: "not_found" };

/** A member accepts (the requester becomes a member) or declines a pending request. */
export async function decideConversationJoinRequest(args: {
  conversationId: string;
  requestId: string;
  userId: string;
  accept: boolean;
}): Promise<JoinRequestDecision> {
  const sessionKey = await getConversationSessionKeyForMember({ conversationId: args.conversationId, userId: args.userId });
  if (!sessionKey) return { kind: "not_found" };
  const request = await prisma.appConversationJoinRequest.findFirst({
    where: { id: args.requestId, channelId: args.conversationId, status: "pending" },
    select: { id: true, userId: true },
  });
  if (!request) return { kind: "not_found" };
  if (args.accept) {
    // Capacity and block rules apply here; a failure leaves the request pending.
    const conversation = await joinConversationChannelById({ conversationId: args.conversationId, userId: request.userId });
    if (!conversation) return { kind: "not_found" };
    await prisma.appConversationJoinRequest.update({
      where: { id: request.id },
      data: { status: "accepted", decidedAt: new Date(), decidedByUserId: args.userId },
    });
    return { kind: "accepted", requesterUserId: request.userId, conversation };
  }
  await prisma.appConversationJoinRequest.update({
    where: { id: request.id },
    data: { status: "declined", decidedAt: new Date(), decidedByUserId: args.userId },
  });
  return { kind: "declined", requesterUserId: request.userId };
}
