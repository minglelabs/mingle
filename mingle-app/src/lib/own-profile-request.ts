import { buildClientApiPath } from '@/lib/api-contract'

let inFlight: Promise<Response> | null = null

/**
 * GET /profile for the parts of a page that each ask for it as the app opens
 * (the dormant account screen, the missing basics, the reader's languages, the
 * profile card): it went out three or four times within a second (2026-12-29).
 * While one is on its way the others share its answer. Nothing is kept after
 * that, so a profile that was just saved is always read anew.
 */
export function fetchOwnProfile(): Promise<Response> {
  inFlight ??= fetch(buildClientApiPath('/profile'), { cache: 'no-store' }).finally(() => { inFlight = null })
  return inFlight.then((response) => response.clone())
}
