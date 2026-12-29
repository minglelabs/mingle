import { buildClientApiPath } from '@/lib/api-contract'
import { NATIVE_SHELL_CAPABILITIES_STATE_KEY } from '@/lib/native-device-audio'

/** The list is back on screen before the store's sheet comes up. */
export const STORE_REVIEW_AFTER_ROOM_DELAY_MS = 1200

export function shellSupportsStoreReview(capabilities: unknown): boolean {
  return Boolean(capabilities && typeof capabilities === 'object' && (capabilities as { storeReview?: unknown }).storeReview === true)
}

/** Asked already (now, or in the last 90 days as the server knows): no more requests until the page is loaded again. */
let settled = false

export function resetStoreReviewForTest(): void {
  settled = false
}

/**
 * A one-to-one room was left for the chat list: if the other person has
 * answered there, asks the store for its rating sheet (the server decides:
 * src/server/store-review.ts; owner, 2026-12-29). App builds that announce
 * `storeReview` only; nothing on the web. Returns a function that drops it,
 * for when another room is opened meanwhile.
 */
export function requestStoreReviewAfterRoom(conversationId: string): () => void {
  if (settled || typeof window === 'undefined') return () => {}
  const shell = window as unknown as Record<string, unknown>
  const bridge = window.ReactNativeWebView
  if (typeof bridge?.postMessage !== 'function' || !shellSupportsStoreReview(shell[NATIVE_SHELL_CAPABILITIES_STATE_KEY])) return () => {}
  let cancelled = false
  const timer = window.setTimeout(async () => {
    try {
      const path = buildClientApiPath('/account/store-review')
      const res = await fetch(`${path}?conversationId=${encodeURIComponent(conversationId)}`, { cache: 'no-store' })
      if (!res.ok) return
      const { due, asked } = (await res.json()) as { due?: boolean; asked?: boolean }
      if (asked) settled = true
      if (!due || cancelled || settled || document.visibilityState !== 'visible') return
      settled = true
      bridge.postMessage?.(JSON.stringify({ type: 'native_store_review_request' }))
      await fetch(path, {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform: /android/i.test(window.navigator.userAgent) ? 'android' : 'ios' }),
      })
    } catch {
      // asked again after another room
    }
  }, STORE_REVIEW_AFTER_ROOM_DELAY_MS)
  return () => {
    cancelled = true
    window.clearTimeout(timer)
  }
}
