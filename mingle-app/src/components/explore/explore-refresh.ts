/**
 * The explore tab opens on the list kept from the last visit (no loading), and
 * that list used to stay as it was until someone pulled to refresh. Now a kept
 * list older than this is read again behind the screen (owner, 2026-12-02).
 */
export const EXPLORE_REFRESH_AFTER_MS = 2 * 60_000;

/** Further down than this, the list is not swapped under the reader. */
export const EXPLORE_SWAP_MAX_SCROLL_PX = 40;

export function isExplorePageStale(fetchedAt: number | undefined, now: number): boolean {
  return fetchedAt === undefined || now - fetchedAt >= EXPLORE_REFRESH_AFTER_MS;
}

/** The fresh list replaces the kept one only while the reader is still at the top. */
export function canSwapExplorePage(scrollTop: number): boolean {
  return scrollTop <= EXPLORE_SWAP_MAX_SCROLL_PX;
}
