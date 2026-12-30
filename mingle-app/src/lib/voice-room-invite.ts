import { buildNativeAwareTabPath } from "@/lib/tab-navigation";

/** The voice tab's query for a room somebody was invited to: the tab goes in and opens it. */
export const VOICE_TAB_ROOM_QUERY_KEY = "room";

const ROOM_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

/** Where the push of an invitation leads: `/{locale}/voice?room=<id>`. */
export function voiceRoomInvitePath(locale: string, conversationId: string): string {
  return `/${locale}/voice?${VOICE_TAB_ROOM_QUERY_KEY}=${encodeURIComponent(conversationId)}`;
}

/** The same from inside the app, with the app shell's own query kept. */
export function voiceRoomInviteHref(locale: string, conversationId: string, currentSearch: Pick<URLSearchParams, "getAll">): string {
  const href = buildNativeAwareTabPath(`/${locale}/voice`, currentSearch);
  return `${href}${href.includes("?") ? "&" : "?"}${VOICE_TAB_ROOM_QUERY_KEY}=${encodeURIComponent(conversationId)}`;
}

export function readInvitedVoiceRoomId(search: string): string | null {
  const id = new URLSearchParams(search).get(VOICE_TAB_ROOM_QUERY_KEY)?.trim() ?? "";
  return ROOM_ID_PATTERN.test(id) ? id : null;
}
