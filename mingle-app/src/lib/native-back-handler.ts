import { useEffect, useRef } from "react";

export const NATIVE_HISTORY_BACK_ANIMATE_FLAG = "__MINGLE_NATIVE_HISTORY_CLOSE_ANIMATE__";

const NATIVE_BACK_HANDLER_KEY = "__MINGLE_NATIVE_BACK_HANDLER_STACK__";
const NATIVE_BACK_DISPATCHER_KEY = "__MINGLE_HANDLE_NATIVE_BACK__";
const NATIVE_BACK_ORDER_KEY = "__MINGLE_NATIVE_BACK_HANDLER_ORDER__";

export type NativeBackHandler = () => boolean;

type NativeBackHandlerEntry = {
  handler: NativeBackHandler;
  priority: number;
  order: number;
};

type NativeBackHandlerWindow = Window & {
  [NATIVE_BACK_HANDLER_KEY]?: NativeBackHandlerEntry[];
  [NATIVE_BACK_DISPATCHER_KEY]?: () => boolean;
  [NATIVE_BACK_ORDER_KEY]?: number;
  [NATIVE_HISTORY_BACK_ANIMATE_FLAG]?: boolean;
  ReactNativeWebView?: {
    postMessage?: (message: string) => void;
  };
};

function resolveNativeBackHandlerWindow(): NativeBackHandlerWindow | null {
  if (typeof window === "undefined") return null;
  return window as NativeBackHandlerWindow;
}

/**
 * False when no entry is behind this one, so a step back would do nothing.
 * `history.length` also counts the entries ahead: a room or a panel that was
 * opened and closed leaves one, and the first page then looked as if it had
 * somewhere to go back to (QA 12-12, Galaxy: back on the Chats list and on My
 * page did nothing, press after press, and the app never left). The Navigation
 * API knows the position; without it the length is the best there is.
 */
export function canPageStepBack(pageWindow: Pick<Window, "history">): boolean {
  const navigation = (pageWindow as { navigation?: { canGoBack?: unknown } }).navigation;
  if (typeof navigation?.canGoBack === "boolean") return navigation.canGoBack;
  return pageWindow.history.length > 1;
}

function dispatchNativeBack(bridgeWindow: NativeBackHandlerWindow): boolean {
  const nextHandlers = bridgeWindow[NATIVE_BACK_HANDLER_KEY];
  if (!Array.isArray(nextHandlers)) return false;

  const orderedHandlers = [...nextHandlers].sort((left, right) => (
    right.priority - left.priority || right.order - left.order
  ));

  for (const entry of orderedHandlers) {
    try {
      if (entry.handler()) return true;
    } catch {
      continue;
    }
  }

  // Nothing to close. The shell then steps back in history, or leaves the app on a tab root.
  // A page with neither (a landing with no history) would swallow the press, so leave from it too.
  try {
    const atTabRoot = new URLSearchParams(bridgeWindow.location.search).get("nativeTabRoot") === "1";
    if (!atTabRoot && !canPageStepBack(bridgeWindow)) {
      bridgeWindow.ReactNativeWebView?.postMessage?.(JSON.stringify({ type: "native_back_at_tab_root" }));
      return true;
    }
  } catch {
    // Fall through to the shell's own path.
  }

  return false;
}

function ensureNativeBackDispatcher(bridgeWindow: NativeBackHandlerWindow): NativeBackHandlerEntry[] {
  const existingHandlers = bridgeWindow[NATIVE_BACK_HANDLER_KEY];
  if (Array.isArray(existingHandlers)) {
    if (typeof bridgeWindow[NATIVE_BACK_DISPATCHER_KEY] !== "function") {
      bridgeWindow[NATIVE_BACK_DISPATCHER_KEY] = () => dispatchNativeBack(bridgeWindow);
    }
    return existingHandlers;
  }

  const handlers: NativeBackHandlerEntry[] = [];
  bridgeWindow[NATIVE_BACK_HANDLER_KEY] = handlers;
  bridgeWindow[NATIVE_BACK_DISPATCHER_KEY] = () => dispatchNativeBack(bridgeWindow);
  return handlers;
}

export function registerNativeBackHandler(
  handler: NativeBackHandler,
  priority = 0,
): () => void {
  const bridgeWindow = resolveNativeBackHandlerWindow();
  if (!bridgeWindow) return () => {};

  const handlers = ensureNativeBackDispatcher(bridgeWindow);
  const nextOrder = bridgeWindow[NATIVE_BACK_ORDER_KEY] ?? 0;
  const nextEntry: NativeBackHandlerEntry = {
    handler,
    priority,
    order: nextOrder,
  };
  handlers.push(nextEntry);
  bridgeWindow[NATIVE_BACK_ORDER_KEY] = nextOrder + 1;
  // The Android shell leaves the app on back when the page has no history, unless the page
  // said it handles back. Any registered handler may have a sheet or panel to close, so say
  // so while one exists (QA 2026-11-29: back closed the app from an open comments sheet).
  if (handlers.length === 1) postNativeAndroidBackCapability(true);

  return () => {
    const nextHandlers = bridgeWindow[NATIVE_BACK_HANDLER_KEY];
    if (!Array.isArray(nextHandlers)) return;
    const handlerIndex = nextHandlers.lastIndexOf(nextEntry);
    if (handlerIndex < 0) return;
    nextHandlers.splice(handlerIndex, 1);
    if (nextHandlers.length === 0) postNativeAndroidBackCapability(false);
  };
}

// Open surfaces that close on back. While any is open the shell must ask the page first,
// even on a tab root with no history, or Android back leaves the app from an open panel.
let heldNativeBackSurfaces = 0;

/** Tells the shell the page handles back while this surface is open. Returns the release. */
export function holdNativeAndroidBackCapability(): () => void {
  heldNativeBackSurfaces += 1;
  postNativeAndroidBackCapability(true);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    heldNativeBackSurfaces = Math.max(0, heldNativeBackSurfaces - 1);
    if (heldNativeBackSurfaces === 0) postNativeAndroidBackCapability(false);
  };
}

export function postNativeAndroidBackCapability(requested: boolean): void {
  const bridgeWindow = resolveNativeBackHandlerWindow();
  const registered = bridgeWindow?.[NATIVE_BACK_HANDLER_KEY];
  const canHandleAndroidBack = requested || heldNativeBackSurfaces > 0 || (Array.isArray(registered) && registered.length > 0);
  const postMessage = bridgeWindow?.ReactNativeWebView?.postMessage;
  if (!bridgeWindow || typeof postMessage !== "function") return;

  try {
    bridgeWindow.ReactNativeWebView?.postMessage(JSON.stringify({
      type: "native_navigation_state",
      payload: {
        canHandleAndroidBack,
        url: bridgeWindow.location.href,
      },
    }));
  } catch {
    // Keep browser navigation unchanged when the native bridge is unavailable.
  }
}

export function clearNativeHistoryBackAnimateFlag(): void {
  const bridgeWindow = resolveNativeBackHandlerWindow();
  if (!bridgeWindow) return;
  bridgeWindow[NATIVE_HISTORY_BACK_ANIMATE_FLAG] = false;
}

/**
 * Android back closes this sheet, menu or dialog while it is open, and nothing under it
 * (QA 2026-11-29: several sheets ignored back, or back left the app from under them).
 */
export function useNativeBackClose(open: boolean, onClose: () => void, priority = 60): void {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    if (!open) return;
    return registerNativeBackHandler(() => {
      onCloseRef.current();
      return true;
    }, priority);
  }, [open, priority]);
}
