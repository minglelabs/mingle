/**
 * Which screen a history entry is: every entry of the chat list page carries a
 * mark in its state, a room's id or null for the list. The popstate handlers
 * trust the mark over the address (iOS can deliver a popstate while the address
 * still shows the entry before), so a wrong mark opens the wrong screen.
 */
export const CONVERSATION_HISTORY_ROUTE_STATE_KEY = "__MINGLE_CONVERSATION_HISTORY_ROUTE__";

/** The router's own fields of an entry (next/dist/client/components/app-router.js). */
const ROUTER_STATE_KEYS = ["__NA", "__PRIVATE_NEXTJS_INTERNALS_TREE"] as const;

function isMergeableHistoryState(state: unknown): state is Record<string, unknown> {
  return state !== null && typeof state === "object" && !Array.isArray(state);
}

export function readConversationHistoryRouteFromState(state: unknown): string | null | undefined {
  if (!isMergeableHistoryState(state)) return undefined;
  if (!Object.prototype.hasOwnProperty.call(state, CONVERSATION_HISTORY_ROUTE_STATE_KEY)) {
    return undefined;
  }

  const rawRoute = state[CONVERSATION_HISTORY_ROUTE_STATE_KEY];
  if (typeof rawRoute !== "string") return null;
  const normalizedRoute = rawRoute.trim();
  return normalizedRoute || null;
}

export function buildConversationHistoryState(
  conversationId: string | null,
  currentState: unknown,
): Record<string, unknown> {
  const nextState = isMergeableHistoryState(currentState)
    ? { ...currentState }
    : {};

  // The old plain field is only used by the first version of the room history
  // implementation. Remove it on list entries so a browser popstate cannot
  // mistake a list entry for a room after a stale iOS gesture replay.
  delete nextState.conversationId;
  nextState[CONVERSATION_HISTORY_ROUTE_STATE_KEY] = conversationId;
  if (conversationId) {
    nextState.conversationId = conversationId;
  }
  return nextState;
}

/**
 * The state of an entry that is turned into the chat list, whatever screen it
 * was: only the router's own fields stay. The mark of a room left on it opened
 * that room again on the way back, instead of the list (2026-12-24); the key of
 * a sheet or a profile left on it would do the same with those.
 */
export function buildConversationListEntryState(currentState: unknown): Record<string, unknown> {
  const nextState: Record<string, unknown> = { [CONVERSATION_HISTORY_ROUTE_STATE_KEY]: null };
  if (!isMergeableHistoryState(currentState)) return nextState;
  for (const key of ROUTER_STATE_KEYS) {
    if (Object.prototype.hasOwnProperty.call(currentState, key)) nextState[key] = currentState[key];
  }
  return nextState;
}
