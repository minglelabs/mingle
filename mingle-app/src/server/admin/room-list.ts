import type { AdminDashboardDateRange } from "@/lib/admin-dashboard-metrics";
import { prisma } from "@/lib/prisma";
import { countDirectExits, loadDirectExits } from "@/server/direct-exits";

/** Rooms shown on the dashboard's 대화방 tab: the newest ones made in the range. */
export const ADMIN_ROOM_LIST_LIMIT = 100;

export type AdminRoomListPerson = {
  id: string;
  externalUserId: string | null;
  name: string;
  handle: string;
  isOperator: boolean;
  left: boolean;
};

export type AdminRoomKind = "duo_call" | "voice" | "open" | "chat";

export type AdminRoomListRow = {
  id: string;
  title: string;
  roomCode: number;
  kind: AdminRoomKind;
  isDeleted: boolean;
  createdAt: string;
  owner: AdminRoomListPerson;
  /** Everyone else who is or was a member. Empty = the owner opened it alone. */
  others: AdminRoomListPerson[];
  /** Invited at creation, but no message was sent yet, so they do not see the room. */
  pendingInviteeCount: number;
  messageCount: number;
  sttSeconds: number;
  /** People who asked to delete or deactivate their account right after this room. */
  exits: number;
  lastMessageAt: string | null;
  /** Days (UTC) with a message other than the day it was made: "used again on another day". */
  usedOnLaterDay: boolean;
};

export type AdminRoomList = { rows: AdminRoomListRow[]; truncated: boolean };

type PersonRecord = { id: string; externalUserId: string | null; name: string | null; handle: string; isOperator: boolean };

export function resolveAdminRoomKind(room: { isDuoCall: boolean; isVoiceRoom: boolean; isPublic: boolean }): AdminRoomKind {
  if (room.isDuoCall) return "duo_call";
  if (room.isVoiceRoom) return "voice";
  return room.isPublic ? "open" : "chat";
}

function toPerson(user: PersonRecord, left: boolean): AdminRoomListPerson {
  return {
    id: user.id,
    externalUserId: user.externalUserId,
    name: user.name?.trim() || `@${user.handle}`,
    handle: user.handle,
    isOperator: user.isOperator,
    left,
  };
}

/** "3분 20초", "45초", "-" for none: speech recognition time summed over a room's messages. */
export function formatSttDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  if (total === 0) return "-";
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  if (minutes === 0) return `${rest}초`;
  return rest === 0 ? `${minutes}분` : `${minutes}분 ${rest}초`;
}

function utcDayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Read-only, and nothing here runs when a room is made (owner, 2026-12-01: the
 * room list must not add latency to creating a room). Three queries: the page
 * of rooms, then messages grouped for those rooms only (by the session_key
 * index, never a scan of app_messages).
 */
export async function loadAdminRoomList(range: AdminDashboardDateRange): Promise<AdminRoomList> {
  const rooms = await prisma.appConversationChannel.findMany({
    where: { createdAt: { gte: range.rangeStart, lt: range.rangeEnd } },
    orderBy: { createdAt: "desc" },
    take: ADMIN_ROOM_LIST_LIMIT + 1,
    select: {
      id: true,
      title: true,
      roomCode: true,
      sessionKey: true,
      isDeleted: true,
      isDuoCall: true,
      isVoiceRoom: true,
      isPublic: true,
      pendingInviteeUserIds: true,
      createdAt: true,
      ownerUserId: true,
      owner: { select: { id: true, externalUserId: true, name: true, handle: true, isOperator: true } },
      members: {
        orderBy: { joinedAt: "asc" },
        select: { leftAt: true, user: { select: { id: true, externalUserId: true, name: true, handle: true, isOperator: true } } },
      },
    },
  });
  const truncated = rooms.length > ADMIN_ROOM_LIST_LIMIT;
  const page = rooms.slice(0, ADMIN_ROOM_LIST_LIMIT);
  if (page.length === 0) return { rows: [], truncated: false };

  const exitsLoad = loadDirectExits();
  exitsLoad.catch(() => undefined);
  const messageRows = await prisma.appMessage.groupBy({
    by: ["sessionKey"],
    where: { sessionKey: { in: page.map((room) => room.sessionKey) } },
    _count: { _all: true },
    _sum: { sttDurationMs: true },
    _max: { createdAt: true },
  });
  const exits = countDirectExits(await exitsLoad, "room");
  const bySessionKey = new Map(messageRows.map((row) => [row.sessionKey ?? "", row]));

  const rows = page.map((room): AdminRoomListRow => {
    const stats = bySessionKey.get(room.sessionKey);
    const lastMessageAt = stats?._max.createdAt ?? null;
    return {
      id: room.id,
      title: room.title,
      roomCode: room.roomCode,
      kind: resolveAdminRoomKind(room),
      isDeleted: room.isDeleted === true,
      createdAt: room.createdAt.toISOString(),
      owner: toPerson(room.owner, false),
      others: room.members
        .filter((member) => member.user.id !== room.ownerUserId)
        .map((member) => toPerson(member.user, member.leftAt !== null)),
      pendingInviteeCount: room.pendingInviteeUserIds.length,
      messageCount: stats?._count._all ?? 0,
      sttSeconds: Math.round((stats?._sum.sttDurationMs ?? 0) / 1_000),
      exits: exits.get(room.id) ?? 0,
      lastMessageAt: lastMessageAt ? lastMessageAt.toISOString() : null,
      usedOnLaterDay: lastMessageAt !== null && utcDayKey(lastMessageAt) > utcDayKey(room.createdAt),
    };
  });
  return { rows, truncated };
}
