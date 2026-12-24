export const NATIVE_PROFILE_LINK_EVENT = "mingle:native-profile-link";
export const NATIVE_PROFILE_LINK_WINDOW_KEY = "__MINGLE_PENDING_NATIVE_PROFILE_LINK";
export const NATIVE_PROFILE_HISTORY_STATE_KEY = "__MINGLE_NATIVE_PROFILE_OVERLAY__";

/**
 * Where a profile or a shared chat that a link or a notification opens lies on
 * <body>: over a chat room (101), the notification panel and a page's own
 * profile (110), under the sheets and calls that may come up over it (120 and
 * more). The shared chat comes after the profile on the page, so it is the one
 * on top when both are open; a profile opened over it goes one higher.
 */
export const NATIVE_LINK_OVERLAY_Z_INDEX = 115;

/**
 * How long the overlay may take to come up. Its code is loaded on demand: right
 * after the app was opened that takes 5 s on a slow 4G and 10 s on a 3G. The
 * page of the profile takes just as long there (measured 2026-12-24), so giving
 * up sooner showed nothing sooner and only lost the screen to go back to.
 */
export const NATIVE_PROFILE_OVERLAY_WAIT_MS = 15_000;

const PROFILE_LINK_USER_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export type NativeProfileLinkOverlayRequest = {
  userId: string;
  linkNonce?: string;
  navigationSequence?: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeUserId(value: unknown): string | null {
  if (typeof value !== "string") return null;

  let normalized = value.trim();
  try {
    normalized = decodeURIComponent(normalized);
  } catch {
    return null;
  }

  return PROFILE_LINK_USER_ID_PATTERN.test(normalized) ? normalized : null;
}

export function parseNativeProfileLinkOverlayRequest(
  value: unknown,
): NativeProfileLinkOverlayRequest | null {
  if (!isRecord(value)) return null;

  const userId = normalizeUserId(value.userId);
  if (!userId) return null;

  const linkNonce = typeof value.linkNonce === "string" && value.linkNonce.trim()
    ? value.linkNonce.trim()
    : undefined;
  const navigationSequence = typeof value.navigationSequence === "number"
    && Number.isInteger(value.navigationSequence)
    && value.navigationSequence > 0
    ? value.navigationSequence
    : undefined;

  return {
    userId,
    ...(linkNonce ? { linkNonce } : {}),
    ...(typeof navigationSequence === "number" ? { navigationSequence } : {}),
  };
}

export type NativeProfileHistoryEntry = { userId: string; requestId: number };

/** The profile the current history entry shows, or null when it is another screen's. */
export function readNativeProfileHistoryEntry(): NativeProfileHistoryEntry | null {
  if (typeof window === "undefined" || !isRecord(window.history.state)) return null;
  const entry = window.history.state[NATIVE_PROFILE_HISTORY_STATE_KEY];
  if (!isRecord(entry)) return null;
  const userId = normalizeUserId(entry.userId);
  if (!userId) return null;
  return { userId, requestId: typeof entry.requestId === "number" ? entry.requestId : 0 };
}

/** True while the current history entry is the one of a profile opened from a link. */
export function hasNativeProfileHistoryEntry(): boolean {
  if (typeof window === "undefined" || !isRecord(window.history.state)) return false;
  return Boolean(window.history.state[NATIVE_PROFILE_HISTORY_STATE_KEY]);
}

type ProfileRequestWindow = Window & { [NATIVE_PROFILE_LINK_WINDOW_KEY]?: unknown };

/**
 * How high what the person sees in the middle of the screen lies, beside the
 * other layers on <body>. Read from the screen as it is: WebKit answers with
 * the screen before the change when something was added just now, so trying out
 * a layer said "covered" half of the time (2026-12-24).
 */
function layerOnTop(): number {
  const path: Element[] = [];
  let element = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
  for (; element && element !== document.body; element = element.parentElement) path.unshift(element);
  for (const layer of path) {
    const { transform, willChange, zIndex } = window.getComputedStyle(layer);
    if (zIndex !== "auto") return Number(zIndex);
    // One flat layer (the page's scaled frame), whatever z-index is inside.
    if (transform !== "none" || willChange.includes("transform")) return 0;
  }
  return 0;
}

/**
 * Opens a member's profile over whatever is on screen; going back only takes
 * it away. As a page of its own the profile had nothing under it: going back
 * loaded the page before it from the server again after every new version of
 * the site, on a white screen until it came (owner's iPhone, 2026-12-24: 13 s).
 *
 * `openAsPage` is the old way, for when the profile would not be seen: an open
 * sheet or photo lies higher, or the overlay does not come up.
 */
export function openProfileOverCurrentScreen(userId: string, openAsPage: () => void): void {
  // 115 and 116 are the profile and the shared chat themselves.
  if (layerOnTop() > NATIVE_LINK_OVERLAY_Z_INDEX + 1) {
    openAsPage();
    return;
  }
  const profileWindow = window as ProfileRequestWindow;
  const request: NativeProfileLinkOverlayRequest = { userId };
  // The overlay takes the request out of the slot when it opens it.
  profileWindow[NATIVE_PROFILE_LINK_WINDOW_KEY] = request;
  window.dispatchEvent(new CustomEvent(NATIVE_PROFILE_LINK_EVENT, { detail: request }));
  if (profileWindow[NATIVE_PROFILE_LINK_WINDOW_KEY] !== request) return;
  window.setTimeout(() => {
    if (profileWindow[NATIVE_PROFILE_LINK_WINDOW_KEY] !== request) return;
    delete profileWindow[NATIVE_PROFILE_LINK_WINDOW_KEY];
    openAsPage();
  }, NATIVE_PROFILE_OVERLAY_WAIT_MS);
}
