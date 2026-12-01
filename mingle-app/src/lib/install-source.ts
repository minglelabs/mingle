// Where an app install came from (owner, 2026-12-02: most sign-ups left "how
// did you hear about us" blank, so nothing said where people came from). On
// Android the Play Store hands the app shell the install referrer once after
// install (`utm_source=google-play&utm_medium=organic`, or the utm_* of an ad
// or campaign link). The shell passes it to the page, which keeps it here
// until someone is signed in and then sends it once (@/server/install-source).
// iOS has no per-install equivalent; App Store Connect's campaign links
// (`?pt=…&ct=…`) count installs per channel there instead.

export const NATIVE_INSTALL_SOURCE_EVENT = 'mingle:native-install-source'
/** The shell stores the referrer here before dispatching, for a listener that mounts later. */
export const NATIVE_INSTALL_SOURCE_WINDOW_KEY = '__MINGLE_PENDING_INSTALL_SOURCE'
const STORAGE_KEY = 'mingle.install-source.pending.v1'
export const INSTALL_REFERRER_MAX = 512

export type InstallSourceDetail = { store: 'play'; referrer: string }

export function parseInstallSourceDetail(detail: unknown): InstallSourceDetail | null {
  if (typeof detail !== 'object' || detail === null) return null
  const record = detail as Record<string, unknown>
  const referrer = typeof record.referrer === 'string' ? record.referrer.trim().slice(0, INSTALL_REFERRER_MAX) : ''
  return record.store === 'play' && referrer ? { store: 'play', referrer } : null
}

/** The utm_* fields of a Play install referrer. */
export function parseInstallReferrer(referrer: string): { source: string | null; medium: string | null; campaign: string | null; content: string | null; term: string | null } {
  let params: URLSearchParams
  try {
    params = new URLSearchParams(referrer)
  } catch {
    params = new URLSearchParams()
  }
  const read = (key: string) => {
    const value = params.get(key)?.trim()
    return value ? value.slice(0, 120) : null
  }
  return { source: read('utm_source'), medium: read('utm_medium'), campaign: read('utm_campaign'), content: read('utm_content'), term: read('utm_term') }
}

type SourceStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function browserStorage(): SourceStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

export function storePendingInstallSource(detail: InstallSourceDetail, storage: SourceStorage | null = browserStorage()): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(detail))
  } catch {
    // Storage blocked: the referrer is lost, the app works the same.
  }
}

export function readPendingInstallSource(storage: SourceStorage | null = browserStorage()): InstallSourceDetail | null {
  try {
    return parseInstallSourceDetail(JSON.parse(storage?.getItem(STORAGE_KEY) ?? 'null'))
  } catch {
    return null
  }
}

export function clearPendingInstallSource(storage: SourceStorage | null = browserStorage()): void {
  try {
    storage?.removeItem(STORAGE_KEY)
  } catch {
    // Nothing to clear.
  }
}

/** Takes the referrer the shell left on the window, if any, and forgets it there. */
export function consumeWindowInstallSource(): InstallSourceDetail | null {
  if (typeof window === 'undefined') return null
  const holder = window as unknown as Record<string, unknown>
  const detail = parseInstallSourceDetail(holder[NATIVE_INSTALL_SOURCE_WINDOW_KEY])
  if (detail) holder[NATIVE_INSTALL_SOURCE_WINDOW_KEY] = null
  return detail
}
