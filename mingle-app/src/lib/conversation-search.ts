import type { ConversationChannelSummary } from "@/lib/app-conversations";
import { getCountryDisplayName, normalizeNationalityCountry } from "@/lib/nationality";

/**
 * The search over the chat list (owner, 2026-12-31: "국기로 필터링 할 수 있게
 * … 상대 이름으로도 … 모든 메시지 내용으로 검색"): flags to tap, names, and
 * the messages of all rooms, which the server looks through.
 */

/** One letter is in nearly every message: the server is asked from two on. */
export const CONVERSATION_SEARCH_MIN_LENGTH = 2;

export type ConversationMessageHit = { conversationId: string; id: string; sentAtMs: number; text: string };
export type ConversationSearchAnswer = {
  /** Rooms with somebody whose name or handle has the letters. */
  people: string[];
  /** The newest message with the letters, one per room, newest first. */
  hits: ConversationMessageHit[];
};

export function parseConversationSearchAnswer(body: unknown): ConversationSearchAnswer {
  const raw = body as { people?: unknown; hits?: unknown } | null;
  return {
    people: Array.isArray(raw?.people) ? raw.people.filter((id): id is string => typeof id === "string") : [],
    hits: Array.isArray(raw?.hits)
      ? raw.hits.filter((hit): hit is ConversationMessageHit => {
          const row = hit as Partial<ConversationMessageHit> | null;
          return typeof row?.conversationId === "string" && typeof row.id === "string" && typeof row.text === "string" && typeof row.sentAtMs === "number";
        })
      : [],
  };
}

/** Where the other people of a private room are from. An open chat has everybody in it, so it has no flag. */
export function roomCountries(room: Pick<ConversationChannelSummary, "otherMembers" | "isPublic">): string[] {
  if (room.isPublic) return [];
  return [...new Set(room.otherMembers.flatMap((member) => normalizeNationalityCountry(member.nationalityCountry) ?? []))];
}

/** The flags to choose from, the one with the most rooms first. */
export function countCountries(rooms: readonly Pick<ConversationChannelSummary, "otherMembers" | "isPublic">[]): { code: string; rooms: number }[] {
  const counts = new Map<string, number>();
  for (const room of rooms) for (const code of roomCountries(room)) counts.set(code, (counts.get(code) ?? 0) + 1);
  return [...counts].map(([code, count]) => ({ code, rooms: count })).sort((a, b) => b.rooms - a.rooms || a.code.localeCompare(b.code));
}

/** A room's name, the people in it, or the country they are from ("일본", from its first two letters). */
export function matchesRoom(
  room: Pick<ConversationChannelSummary, "otherMembers" | "isPublic" | "isBlockedCounterpart">,
  title: string,
  query: string,
  locale: string,
): boolean {
  const wanted = query.toLocaleLowerCase();
  if (!wanted) return true;
  if (title.toLocaleLowerCase().includes(wanted)) return true;
  if (room.isBlockedCounterpart) return false;
  if (room.otherMembers.some((member) => member.name?.toLocaleLowerCase().includes(wanted))) return true;
  return Array.from(wanted).length >= 2
    && roomCountries(room).some((code) => getCountryDisplayName(code, locale).toLocaleLowerCase().startsWith(wanted));
}
