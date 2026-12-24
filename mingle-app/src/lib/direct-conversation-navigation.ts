import type { ConversationChannelSummary } from "@/lib/app-conversations";
import { buildConversationListEntryState } from "@/lib/conversation-history-state";
import {
  NATIVE_SKIP_CONVERSATION_RESTORE_QUERY_KEY,
  NATIVE_TAB_ROOT_QUERY_KEY,
} from "@/lib/tab-navigation";

export type DirectConversationNavigationRouter = {
  replace: (href: string) => void;
  push: (href: string) => void;
};

const CONVERSATION_QUERY_KEY = "conversation";
export const DIRECT_CONVERSATION_NAVIGATION_GUARD_MS = 2500;

/** How long a room waits for a chat list page that is still starting. */
export const CHAT_LIST_START_WAIT_MS = 2000;

/** Opens the room on the chat list that is on screen; false when it cannot now. */
type ChatListRoomOpener = (conversationId: string) => boolean;
let openRoomOnChatList: ChatListRoomOpener | null = null;
let roomWaitingForChatList: { conversationId: string; timerId: number } | null = null;

function dropRoomWaitingForChatList(): void {
  if (!roomWaitingForChatList) return;
  window.clearTimeout(roomWaitingForChatList.timerId);
  roomWaitingForChatList = null;
}

/**
 * The chat list registers how it opens a room once it is ready to, and clears
 * this when it goes away. A room asked for while it was starting opens now.
 */
export function setChatListRoomOpener(opener: ChatListRoomOpener | null): void {
  openRoomOnChatList = opener;
  if (roomWaitingForChatList && opener?.(roomWaitingForChatList.conversationId)) {
    dropRoomWaitingForChatList();
  }
}

const HANDED_OVER_ROOM_TTL_MS = 60_000;
let handedOverRoom: { conversation: ConversationChannelSummary; at: number } | null = null;

/**
 * The room as the screen before had it, for the chat list that opens it: the
 * list drew nothing until it had asked the server for the room again, seconds
 * after the tap on "message" (owner, 2026-12-24).
 */
export function readHandedOverRoom(conversationId: string): ConversationChannelSummary | null {
  if (!handedOverRoom || handedOverRoom.conversation.id !== conversationId) return null;
  return Date.now() - handedOverRoom.at <= HANDED_OVER_ROOM_TTL_MS ? handedOverRoom.conversation : null;
}

const ROOM_OVER_VOICE_TAB_KEY = "mingle.room-over-voice-tab";

function rememberRoomOverVoiceTab(conversationId: string | null): void {
  try {
    if (conversationId) window.sessionStorage.setItem(ROOM_OVER_VOICE_TAB_KEY, conversationId);
    else window.sessionStorage.removeItem(ROOM_OVER_VOICE_TAB_KEY);
  } catch {
    // No storage: the chat list shows for a moment on the way back to the voice tab.
  }
}

/** The room lies on the voice tab: the screen before it is that tab, not the chat list the room is drawn over. */
export function isRoomOverVoiceTab(conversationId: string): boolean {
  try {
    return window.sessionStorage.getItem(ROOM_OVER_VOICE_TAB_KEY) === conversationId;
  } catch {
    return false;
  }
}

export function isVoiceTabPath(pathname: string): boolean {
  return /^\/[^/]+\/voice\/?$/.test(pathname);
}

function toRouteHref(url: URL): string {
  return `${url.pathname}${url.search}${url.hash}`;
}

function roomHref(listUrl: URL, conversationId: string): string {
  const roomUrl = new URL(listUrl.href);
  roomUrl.searchParams.delete(NATIVE_TAB_ROOT_QUERY_KEY);
  roomUrl.searchParams.delete(NATIVE_SKIP_CONVERSATION_RESTORE_QUERY_KEY);
  roomUrl.searchParams.set(CONVERSATION_QUERY_KEY, conversationId);
  return toRouteHref(roomUrl);
}

/**
 * Opens a room from the voice tab and leaves the tab's own entry under it, so
 * back (the button or an edge swipe) leads to the tab (owner, 2026-12-24). A
 * voice room is not in the chat list, so the list was never where it was.
 */
export function pushRoomOverVoiceTab(
  router: DirectConversationNavigationRouter,
  listHref: string,
  conversationId: string,
): void {
  if (typeof window === "undefined") return;
  dropRoomWaitingForChatList();
  rememberRoomOverVoiceTab(conversationId);
  router.push(roomHref(new URL(listHref, window.location.href), conversationId));
}

/**
 * Establish the canonical [conversation list] -> [conversation room] stack.
 *
 * The entry underneath the room must be the list, not the profile/picker
 * surface the caller is leaving — otherwise back/edge-swipe can resurface
 * that intermediate surface instead of the list (see this file's git
 * history for the original bug this fixed). Earlier this was done by
 * actually navigating there with `router.replace()`, waiting a couple
 * frames for it to mount and consume its own tab-root/restore markers, and
 * only then pushing the room — which is correct but visibly flashes the
 * list for a frame or two before the room appears.
 *
 * `history.replaceState` rewrites the CURRENT entry's URL without asking
 * Next.js to render it — the browser's history stack ends up with the same
 * [list, room] shape (a later back-navigation's popstate resyncs Next's
 * router from the real `window.location`, so the list mounts normally then
 * and still consumes its own markers), but the picker/profile screen goes
 * straight to the room with no intermediate paint of the list route.
 *
 * With the chat list already on screen there is no route to go to: the list
 * opens the room itself. Pushing the route there took a trip to the server and
 * did not close a room that was open: a tapped notification left the old room
 * on screen under the new room's address (2026-12-24). The same goes for a list
 * that is still starting, when the notification is what opened the app: the
 * room waits for it, and goes by the route only if the list does not come.
 */
export function replaceWithConversationListThenPush(
  router: DirectConversationNavigationRouter,
  listHref: string,
  conversationId: string,
  /** The room itself, when the caller has it: it is on screen at once. */
  conversation?: ConversationChannelSummary,
): void {
  if (typeof window === "undefined") return;
  handedOverRoom = conversation ? { conversation, at: Date.now() } : null;
  rememberRoomOverVoiceTab(null);
  // The later request wins.
  dropRoomWaitingForChatList();
  if (openRoomOnChatList?.(conversationId)) return;

  const listUrl = new URL(listHref, window.location.href);
  listUrl.searchParams.delete(CONVERSATION_QUERY_KEY);
  const openByRoute = () => {
    window.history.replaceState(
      buildConversationListEntryState(window.history.state),
      "",
      toRouteHref(listUrl),
    );

    router.push(roomHref(listUrl, conversationId));
  };

  const isChatListStarting = !openRoomOnChatList && window.location.pathname === listUrl.pathname;
  if (!isChatListStarting) {
    openByRoute();
    return;
  }
  roomWaitingForChatList = {
    conversationId,
    timerId: window.setTimeout(() => {
      roomWaitingForChatList = null;
      // Gone to another screen meanwhile: that was the later wish.
      if (window.location.pathname === listUrl.pathname) openByRoute();
    }, CHAT_LIST_START_WAIT_MS),
  };
}
