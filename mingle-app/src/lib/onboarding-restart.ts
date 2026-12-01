/**
 * "Show me the first run again" (owner, 2026-12-01). An iPhone that signed in
 * once keeps a note in the keychain (@/lib/account-hint), so even a reinstall
 * goes straight to sign-in and the questions can never be seen again on that
 * phone. Tapping the app icon on the sign-in screen five times in a row wipes
 * what this install remembers and starts over from the first question, the
 * way a phone that never had the app does.
 *
 * Only on the sign-in screen, so nobody signed in loses anything: what is
 * wiped is this install's own first-run state (language picked, speak trial
 * done, last sign-in method, drafts). The keychain note itself stays; the mark
 * that it was already applied is kept, so the next load does not skip the
 * questions again.
 */
export const ONBOARDING_RESTART_TAPS = 5
export const ONBOARDING_RESTART_WINDOW_MS = 3000

// Same key as @/lib/account-hint: kept so the keychain note is not applied again.
const ACCOUNT_HINT_APPLIED_KEY = 'mingle.accountHint.applied.v1'

type RestartStorage = Pick<Storage, 'length' | 'key' | 'removeItem' | 'setItem'>

/** The taps so far plus this one, dropping any older than the window. True on the fifth. */
export function countRestartTap(taps: number[], now: number): { taps: number[]; restart: boolean } {
  const recent = [...taps.filter((at) => now - at < ONBOARDING_RESTART_WINDOW_MS), now]
  return recent.length >= ONBOARDING_RESTART_TAPS ? { taps: [], restart: true } : { taps: recent, restart: false }
}

/** Removes every key this app wrote ("mingle…") and marks the keychain note as applied. */
export function wipeFirstRunState(storage: RestartStorage): number {
  const keys: string[] = []
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index)
    if (key && key.toLowerCase().startsWith('mingle')) keys.push(key)
  }
  for (const key of keys) storage.removeItem(key)
  storage.setItem(ACCOUNT_HINT_APPLIED_KEY, '1')
  return keys.length
}

/** Wipes this install's state and loads the first screen again. */
export function restartOnboarding(locale: string): void {
  if (typeof window === 'undefined') return
  try {
    wipeFirstRunState(window.localStorage)
  } catch {
    return
  }
  try {
    const session = window.sessionStorage
    const keys: string[] = []
    for (let index = 0; index < session.length; index += 1) {
      const key = session.key(index)
      if (key && key.toLowerCase().startsWith('mingle')) keys.push(key)
    }
    for (const key of keys) session.removeItem(key)
  } catch {
    // The page reload starts a fresh screen either way.
  }
  window.location.replace(`/${locale}/conversations${window.location.search}`)
}
