export const NATIVE_SKIP_CONVERSATION_RESTORE_QUERY_KEY = "nativeSkipConversationRestore";
export const NATIVE_TAB_ROOT_QUERY_KEY = "nativeTabRoot";

export const PRESERVED_NATIVE_QUERY_KEYS = [
  "apiNamespace",
  "apiNs",
  "debug",
  "inset",
  "nativeAuth",
  "nativeBannerPosition",
  "nativeBottomInsetPx",
  "nativeClientBuild",
  "nativeClientVersion",
  "nativeConversationBannerPosition",
  "nativeConversationBottomInsetPx",
  "nativeConversationTopInsetPx",
  "nativeListTopInsetPx",
  "nativePlatform",
  "nativeQa",
  "nativeStt",
  "nativeTopInsetPx",
  "nativeUi",
  "qa",
  "sttDebug",
  "ttsDebug",
] as const;

// A top-level tab URL opened from the native shell's tab bar. These screens
// are rendered without server-loaded user data (the client hydrates from its
// own caches and refreshes after mount), so the route payload is the same for
// every visit and is safe to prefetch and reuse across tab switches.
export function isNativeTabRootSearch(
  readParam: (key: string) => string | null | undefined,
): boolean {
  return readParam("nativeUi") === "1"
    && readParam(NATIVE_TAB_ROOT_QUERY_KEY) === "1"
    && !readParam("conversation");
}

export function isNativeTabRootHref(href: string): boolean {
  const queryIndex = href.indexOf("?");
  if (queryIndex < 0) return false;

  const searchParams = new URLSearchParams(href.slice(queryIndex + 1));
  return isNativeTabRootSearch((key) => searchParams.get(key));
}

export function buildNativeAwareTabPath(
  pathname: string,
  searchParams: Pick<URLSearchParams, "getAll">,
  options?: {
    preserveConversation?: boolean;
    skipConversationRestore?: boolean;
    tabRoot?: boolean;
  },
): string {
  const nextSearchParams = new URLSearchParams();

  for (const key of PRESERVED_NATIVE_QUERY_KEYS) {
    for (const value of searchParams.getAll(key)) {
      nextSearchParams.append(key, value);
    }
  }

  if (options?.preserveConversation) {
    for (const value of searchParams.getAll("conversation")) {
      nextSearchParams.append("conversation", value);
    }
  }

  if (options?.skipConversationRestore) {
    nextSearchParams.set(NATIVE_SKIP_CONVERSATION_RESTORE_QUERY_KEY, "1");
  }
  if (options?.tabRoot) {
    nextSearchParams.set(NATIVE_TAB_ROOT_QUERY_KEY, "1");
  }

  const nextSearch = nextSearchParams.toString();
  return nextSearch ? `${pathname}?${nextSearch}` : pathname;
}

/**
 * `buildNativeAwareTabPath` for an href that carries its own query (e.g.
 * `/ko/feed?postId=…`): the native shell keys are kept and the href's own
 * params are appended, instead of producing a second `?`.
 */
export function buildNativeAwareTabHref(
  href: string,
  searchParams: Pick<URLSearchParams, "getAll">,
  options?: { tabRoot?: boolean },
): string {
  const queryStart = href.indexOf("?");
  const pathname = queryStart >= 0 ? href.slice(0, queryStart) : href;
  const own = new URLSearchParams(queryStart >= 0 ? href.slice(queryStart + 1) : "");
  const base = buildNativeAwareTabPath(pathname, searchParams, { tabRoot: options?.tabRoot });
  const merged = new URLSearchParams(base.includes("?") ? base.slice(base.indexOf("?") + 1) : "");
  for (const [key, value] of own) merged.set(key, value);
  const query = merged.toString();
  return query ? `${pathname}?${query}` : pathname;
}

// A top-level tab switch unmounts the conversations page, but it is not an STT
// session boundary: the native shell keeps recognizing, and the conversations
// tab re-attaches the live room as a hidden consumer when it returns
// (2026-08-08). The room hook reads this marker so its unmount does not stop
// native STT. The conversation list clears it when it mounts again.
const TOP_LEVEL_TAB_SWITCH_WINDOW_MS = 30_000;
let topLevelTabSwitchStartedAt = 0;

export function markTopLevelTabSwitch(now: number = Date.now()): void {
  topLevelTabSwitchStartedAt = now;
}

export function clearTopLevelTabSwitch(): void {
  topLevelTabSwitchStartedAt = 0;
}

export function isTopLevelTabSwitchPending(now: number = Date.now()): boolean {
  return topLevelTabSwitchStartedAt > 0
    && now - topLevelTabSwitchStartedAt < TOP_LEVEL_TAB_SWITCH_WINDOW_MS;
}
