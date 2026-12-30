/**
 * First run, per device: a new user picks a language, signs in, and is asked
 * to say something from the conversation list so they see a translation before
 * anything else. Questions that used to sit in front of that (interest
 * language, where they heard of the app, gender, birth date) are asked later,
 * each when it is needed.
 *
 * A device that finished the older, longer onboarding never gets these flags,
 * so nothing here changes what existing users see.
 */

export const LS_KEY_FIRST_SPEAK_PENDING = 'mingle_first_speak_pending_v1'
export const LS_KEY_DISCOVERY_PROMPT_DUE = 'mingle_discovery_prompt_due_v1'

type FirstRunStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function resolveBrowserStorage(): FirstRunStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

function readFlag(key: string, storage: FirstRunStorage | null): boolean {
  try {
    return storage?.getItem(key) === '1'
  } catch {
    return false
  }
}

function writeFlag(key: string, on: boolean, storage: FirstRunStorage | null): void {
  try {
    if (on) storage?.setItem(key, '1')
    else storage?.removeItem(key)
  } catch {
    // A lost flag only means the first-run card is not shown.
  }
}

/** Set when the short onboarding finishes on this device. */
export function markFirstSpeakPending(storage: FirstRunStorage | null = resolveBrowserStorage()): void {
  writeFlag(LS_KEY_FIRST_SPEAK_PENDING, true, storage)
}

/** True until this device has seen its first translation. */
export function isFirstSpeakPending(storage: FirstRunStorage | null = resolveBrowserStorage()): boolean {
  return readFlag(LS_KEY_FIRST_SPEAK_PENDING, storage)
}

/**
 * The first translation was shown. Returns true when this call ended the first
 * run (so the caller counts it once); the question about where the user heard
 * of the app then becomes due when they leave the room.
 */
export function completeFirstSpeak(storage: FirstRunStorage | null = resolveBrowserStorage()): boolean {
  if (!readFlag(LS_KEY_FIRST_SPEAK_PENDING, storage)) return false
  writeFlag(LS_KEY_FIRST_SPEAK_PENDING, false, storage)
  writeFlag(LS_KEY_DISCOVERY_PROMPT_DUE, true, storage)
  return true
}

export function isDiscoveryPromptDue(storage: FirstRunStorage | null = resolveBrowserStorage()): boolean {
  return readFlag(LS_KEY_DISCOVERY_PROMPT_DUE, storage)
}

/** The first room was left; the question itself is asked in onboarding now, so this only clears the flag. */
export function clearDiscoveryPromptDue(storage: FirstRunStorage | null = resolveBrowserStorage()): void {
  writeFlag(LS_KEY_DISCOVERY_PROMPT_DUE, false, storage)
}

/**
 * The app opens on the feed. A device that has not answered the questions is
 * sent to the conversation list instead, where they are, unless the launch
 * points at a specific post (a shared link or a push).
 *
 * `signInDue`: a signed-out device that never signed in. The sign-in screen
 * lives on the conversation list, so such a device starts there too, even when
 * it answered the questions on an earlier launch: every other tab only shows
 * it a "sign in" button.
 */
export function shouldOpenConversationsInsteadOfFeed(input: {
  isNativeApp: boolean
  /** The page was loaded on the feed (the app launched there), not reached by a tab tap or back. */
  launchedOnFeed: boolean
  onboardingConfirmed: boolean
  hasPostTarget: boolean
  signInDue?: boolean
}): boolean {
  if (!input.isNativeApp || input.hasPostTarget || !input.launchedOnFeed) return false
  return !input.onboardingConfirmed || input.signInDue === true
}

/**
 * An account goes to Home right after it signs in on the sign-in screen
 * (which lives on the Chats tab). Signing in can reload the page, or bring it
 * back to Chats after the first move, so "the questions were just answered" is
 * a timestamp in localStorage that stays until Home is on screen for the
 * signed-in account (it clears it), or for a day at most.
 */
export const LS_KEY_HOME_AFTER_SIGN_UP_AT = 'mingle.firstRun.homeAfterSignUpAt'
export const HOME_AFTER_SIGN_UP_TTL_MS = 24 * 60 * 60 * 1000

export function markHomeAfterSignUp(now: number = Date.now(), storage: FirstRunStorage | null = resolveBrowserStorage()): void {
  try {
    storage?.setItem(LS_KEY_HOME_AFTER_SIGN_UP_AT, String(now))
  } catch {
    // Without the mark the account just stays on the Chats tab.
  }
}

export function clearHomeAfterSignUp(storage: FirstRunStorage | null = resolveBrowserStorage()): void {
  try {
    storage?.removeItem(LS_KEY_HOME_AFTER_SIGN_UP_AT)
  } catch {
    // Nothing to clear.
  }
}

/** The questions were answered here a moment ago, and the account has not seen Home yet. */
export function isHomeDueAfterSignUp(now: number = Date.now(), storage: FirstRunStorage | null = resolveBrowserStorage()): boolean {
  try {
    const markedAt = Number(storage?.getItem(LS_KEY_HOME_AFTER_SIGN_UP_AT))
    return Number.isFinite(markedAt) && markedAt > 0 && now - markedAt <= HOME_AFTER_SIGN_UP_TTL_MS
  } catch {
    return false
  }
}

const FEED_PATH_PATTERN = /^\/[^/]+\/feed\/?$/

/**
 * True when this document was loaded on the feed, i.e. the app opened there.
 * The Home tab, back from a profile, or a page loaded elsewhere first is not a
 * launch onto the feed and must never be sent to the conversation list.
 * Without a navigation entry (old WebViews), the current path decides.
 */
export function isDocumentLoadedOnFeed(
  documentUrl: string | null | undefined,
  currentPathname: string,
): boolean {
  let pathname = currentPathname
  if (documentUrl) {
    try {
      pathname = new URL(documentUrl).pathname
    } catch {
      // Keep the current path.
    }
  }
  return FEED_PATH_PATTERN.test(pathname)
}
