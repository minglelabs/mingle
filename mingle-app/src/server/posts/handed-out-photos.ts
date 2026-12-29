import { postImageVersion } from '@/server/posts/post-image-keys'

/**
 * The photos of the posts a reader was handed a moment ago.
 *
 * The list the posts came in has just checked that this reader may see them,
 * and the app asks for each photo right after: the same question to the
 * database once more for every photo on screen, several trips over the network
 * each (2026-12-29). A photo is let through without it for two minutes; the
 * reader's own browser keeps it far longer than that anyway.
 */
const HANDED_OUT_MS = 2 * 60_000
const MAX_KEPT = 20_000

type HandedOut = { objectKey: string; until: number }
const handedOut = new Map<string, HandedOut>()

const keyOf = (viewerId: string | null, postId: string, index: number) => `${viewerId ?? ''}|${postId}|${index}`

export function rememberHandedOutPhoto(viewerId: string | null, postId: string, index: number, objectKey: string, now = Date.now()): void {
  const key = keyOf(viewerId, postId, index)
  // Written anew at the end, so the oldest are always first.
  handedOut.delete(key)
  handedOut.set(key, { objectKey, until: now + HANDED_OUT_MS })
  for (const [oldest, { until }] of handedOut) {
    if (until > now && handedOut.size <= MAX_KEPT) break
    handedOut.delete(oldest)
  }
}

/** Only for the version of the photo the address names: a photo replaced since then is looked up. */
export function findHandedOutPhoto(
  viewerId: string | null,
  postId: string,
  index: number,
  version: string | null,
  now = Date.now(),
): string | null {
  const photo = handedOut.get(keyOf(viewerId, postId, index))
  return photo && photo.until > now && version === postImageVersion(photo.objectKey) ? photo.objectKey : null
}

export function __resetHandedOutPhotos(): void {
  handedOut.clear()
}
