/**
 * When a new device is asked for notifications.
 *
 * The system prompt used to come up the moment a new account signed in, with
 * no reason given. A device in its first run now waits: after the first
 * conversation it gets a short sheet that says why ("we'll tell you when a
 * friend replies") and the system prompt follows a tap on it.
 *
 * Only a device that went through the onboarding here is held. A device that
 * was already using the app registers for pushes at every launch as before,
 * so nobody loses notifications. A hold that is never answered runs out after
 * a day, and the app then asks at launch the old way.
 */
export const LS_KEY_PUSH_PROMPT_HOLD_UNTIL = 'mingle.pushPrompt.holdUntil'
export const PUSH_PROMPT_HOLD_MS = 24 * 60 * 60 * 1000
/** Asks the sheet to open (dispatched after the first conversation). */
export const PUSH_PROMPT_DUE_EVENT = 'mingle:push-prompt-due'
/** The sheet was answered or closed; `detail.allowed` says which. */
export const PUSH_PROMPT_CLOSED_EVENT = 'mingle:push-prompt-closed'

type PushPromptStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function resolveBrowserStorage(): PushPromptStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

/**
 * Set once this device has registered for pushes. Such a device already said
 * yes, so another onboarding on it (a second or test account) never holds it:
 * the hold kept the signed-in account without a push token for a day
 * (owner, 2026-12-05: no pushes on his iPhone after making a test account).
 */
export const LS_KEY_PUSH_DEVICE_REGISTERED = 'mingle.pushPrompt.deviceRegistered'

export function markPushDeviceRegistered(storage: PushPromptStorage | null = resolveBrowserStorage()): void {
  try {
    storage?.setItem(LS_KEY_PUSH_DEVICE_REGISTERED, '1')
    storage?.removeItem(LS_KEY_PUSH_PROMPT_HOLD_UNTIL)
  } catch {
    // Only means a later onboarding here may hold the device again.
  }
}

/** Called when the onboarding finishes on this device. Keeps an earlier hold. */
export function holdPushPrompt(now: number = Date.now(), storage: PushPromptStorage | null = resolveBrowserStorage()): void {
  try {
    if (storage?.getItem(LS_KEY_PUSH_DEVICE_REGISTERED)) return
    if (storage?.getItem(LS_KEY_PUSH_PROMPT_HOLD_UNTIL)) return
    storage?.setItem(LS_KEY_PUSH_PROMPT_HOLD_UNTIL, String(now + PUSH_PROMPT_HOLD_MS))
  } catch {
    // A lost hold only means the prompt comes at sign-in, as it used to.
  }
}

/** True while this device should not be asked by the system yet. */
export function isPushPromptHeld(now: number = Date.now(), storage: PushPromptStorage | null = resolveBrowserStorage()): boolean {
  try {
    const until = Number(storage?.getItem(LS_KEY_PUSH_PROMPT_HOLD_UNTIL))
    return Number.isFinite(until) && until > now
  } catch {
    return false
  }
}

export function releasePushPrompt(storage: PushPromptStorage | null = resolveBrowserStorage()): void {
  try {
    storage?.removeItem(LS_KEY_PUSH_PROMPT_HOLD_UNTIL)
  } catch {
    // Nothing to release.
  }
}

/**
 * The sheet is shown once per device (owner, 2026-12-02: it came back every
 * time a room was left, for the whole day of the hold). After "Not now" the
 * hold still runs out, and the app asks at a later launch as before.
 */
export const LS_KEY_PUSH_PROMPT_ASKED = 'mingle.pushPrompt.asked'

export function isPushPromptAsked(storage: PushPromptStorage | null = resolveBrowserStorage()): boolean {
  try {
    return storage?.getItem(LS_KEY_PUSH_PROMPT_ASKED) === '1'
  } catch {
    return false
  }
}

export function markPushPromptAsked(storage: PushPromptStorage | null = resolveBrowserStorage()): void {
  try {
    storage?.setItem(LS_KEY_PUSH_PROMPT_ASKED, '1')
  } catch {
    // Without storage it may be asked again.
  }
}

/**
 * After the first conversation: opens the "want to know when a friend
 * replies?" sheet if this device is still held. Returns whether it did, so
 * the caller can wait for PUSH_PROMPT_CLOSED_EVENT before showing its own
 * next prompt.
 */
/**
 * After the first message this device sends: the same sheet, a moment after
 * the bubble goes out (owner, 2026-12-15). It used to wait for the room to be
 * left, and most people send a message and close the app from inside the
 * room, so they were never asked and never heard about the reply (new
 * devices with a push token fell from about 70 % to 25 %).
 */
export const PUSH_PROMPT_AFTER_SEND_DELAY_MS = 1500

export function requestPushPromptAfterSend(delayMs: number = PUSH_PROMPT_AFTER_SEND_DELAY_MS): boolean {
  if (typeof window === 'undefined' || !isPushPromptHeld() || isPushPromptAsked()) return false
  window.setTimeout(() => { requestPushPrompt() }, delayMs)
  return true
}

/**
 * After a follow from this device: the same sheet, for someone who looks
 * around without writing (owner's goal of 2026-12-16; of the new members who
 * never wrote, 7 of 42 could get a push). Still once per device.
 */
export const requestPushPromptAfterFollow = requestPushPromptAfterSend
/** After the first like, for the same reason (owner's goal of 2026-12-16). */
export const requestPushPromptAfterLike = requestPushPromptAfterSend

/**
 * Coming back to the app after this long away also opens the sheet, instead
 * of waiting a day for the hold to run out: of the new members who left
 * without writing, 3 of 52 were seen again a day later.
 */
export const PUSH_PROMPT_REOPEN_AWAY_MS = 60_000

export function requestPushPrompt(): boolean {
  if (typeof window === 'undefined' || !isPushPromptHeld() || isPushPromptAsked()) return false
  window.dispatchEvent(new CustomEvent(PUSH_PROMPT_DUE_EVENT))
  return true
}
