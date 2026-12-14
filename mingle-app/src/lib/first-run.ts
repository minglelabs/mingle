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
import { readBackgroundedScreenPath, readStoredWebViewStateSnapshot } from '@/lib/webview-state-restore'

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
 * The app opens on the feed. A device still in its first run is sent to the
 * conversation list instead, where the "say something" card is, unless the
 * launch points at a specific post (a shared link or a push).
 *
 * `speakTrialDue`: a signed-out device that never signed in and has not done
 * the ten-second speak trial (`@/lib/speak-trial`). The trial lives on the
 * conversation list's sign-in screen, so such a device starts there too, even
 * when it picked its language on an earlier launch.
 */
export function shouldOpenConversationsInsteadOfFeed(input: {
  isNativeApp: boolean
  /** The page was loaded on the feed (the app launched there), not reached by a tab tap or back. */
  launchedOnFeed: boolean
  onboardingConfirmed: boolean
  firstSpeakPending: boolean
  hasPostTarget: boolean
  speakTrialDue?: boolean
}): boolean {
  if (!input.isNativeApp || input.hasPostTarget || !input.launchedOnFeed) return false
  // `firstSpeakPending` moves the launch again (owner, 2026-12-01): until the
  // first translation a new account opens on Chats, with the "say something"
  // card, not among people (2026-11-25 to 12-01 it did not).
  return !input.onboardingConfirmed || input.speakTrialDue === true || input.firstSpeakPending
}

/**
 * Whether the first-run decision has to wait for the session: only a device
 * that might owe the speak trial (never signed in here, trial not done) needs
 * to know if it is signed out. Everyone else is judged at once.
 */
export function speakTrialNeedsSessionCheck(input: { speakTrialDone: boolean; hasSignedInBefore: boolean }): boolean {
  return !input.speakTrialDone && !input.hasSignedInBefore
}

/**
 * A new account goes to the Home tab right after it signs in on the sign-in
 * screen (which lives on the Chats tab). Signing in can reload the page, or
 * bring it back to Chats after the first move, so "signed out on this screen
 * a moment ago" is a timestamp in localStorage that stays until Home is
 * actually on screen (Home clears it), or for ten minutes at most.
 */
export const LS_KEY_SIGNED_OUT_HERE_AT = 'mingle.firstRun.signedOutHereAt'
export const SIGNED_OUT_HERE_TTL_MS = 10 * 60 * 1000

export function markSignedOutHere(now: number = Date.now(), storage: FirstRunStorage | null = resolveBrowserStorage()): void {
  try {
    storage?.setItem(LS_KEY_SIGNED_OUT_HERE_AT, String(now))
  } catch {
    // Without the mark the account just stays on the Chats tab.
  }
}

export function clearSignedOutHere(storage: FirstRunStorage | null = resolveBrowserStorage()): void {
  try {
    storage?.removeItem(LS_KEY_SIGNED_OUT_HERE_AT)
  } catch {
    // Nothing to clear.
  }
}

/** Signed in just now, on a device still in its first run: show Home (people) first. */
export function shouldGoHomeAfterSignIn(now: number = Date.now(), storage: FirstRunStorage | null = resolveBrowserStorage()): boolean {
  try {
    const signedOutAt = Number(storage?.getItem(LS_KEY_SIGNED_OUT_HERE_AT))
    if (!Number.isFinite(signedOutAt) || signedOutAt <= 0 || now - signedOutAt > SIGNED_OUT_HERE_TTL_MS) return false
    return isFirstSpeakPending(storage)
  } catch {
    return false
  }
}

const FEED_PATH_PATTERN = /^\/[^/]+\/feed\/?$/

/**
 * True when the app last went to the background on the feed, recently enough
 * for the app shell to reopen it there. The shell reopens the feed at the very
 * URL of a plain launch, so the saved screen state is the only thing that
 * tells the two apart.
 */
export function wasAppLeftOnFeed(
  now: number = Date.now(),
  rawSnapshot: string | null = readStoredWebViewStateSnapshot(),
): boolean {
  const path = readBackgroundedScreenPath(rawSnapshot, now)
  return path !== null && FEED_PATH_PATTERN.test(path)
}

/**
 * The feed page's launch move to home (the explore tab): only when this page
 * was loaded on the feed itself (owner, 2026-12-01: back from a profile opened
 * from the feed showed explore, because the feed reached later in the page was
 * judged as a launch and sent on).
 */
export function shouldMoveFeedLaunchToHome(input: {
  launchHome: boolean
  isNativeApp: boolean
  launchedOnFeed: boolean
  hasPostTarget: boolean
  /**
   * How this document was loaded (`PerformanceNavigationTiming.type`). Back
   * or reload onto the feed is not a launch (owner, 2026-12-02: feed tab ->
   * profile -> back still showed explore, the WebView loading the feed page
   * again on the way back).
   */
  navigationType?: string | null
  /** The feed reached by the tab bar (`nativeTabRoot=1`), never the app's launch URL. */
  isTabRoot?: boolean
  /**
   * The app was left on the feed and is reopened there after it was closed in
   * the background: the person gets the screen they left, like a room or the
   * conversation list (QA 12-12: a relaunch from the feed showed explore).
   * Read from the saved screen state when not given.
   */
  leftOnFeed?: boolean
}): boolean {
  if (input.navigationType === 'back_forward' || input.navigationType === 'reload') return false
  if (input.isTabRoot) return false
  if (!(input.launchHome && input.isNativeApp && input.launchedOnFeed && !input.hasPostTarget)) return false
  return !(input.leftOnFeed ?? wasAppLeftOnFeed())
}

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
