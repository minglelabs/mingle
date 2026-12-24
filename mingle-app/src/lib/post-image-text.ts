import { normalizeImageTextLanguageList } from '@/lib/conversation-image-text'

/** A post photo is read by everyone, so one request asks for few languages. */
export const POST_IMAGE_TEXT_MAX_LANGUAGES = 2

/** Which photo of which post an image address of the feed points at; null for any other address. */
export function parsePostImageUrl(src: string): { postId: string; index: number } | null {
  const match = /^\/api\/(?:[^?#]*\/)?posts\/([^/?#]+)\/image(?:\?([^#]*))?$/.exec(src)
  if (!match) return null
  const index = Number(new URLSearchParams(match[2] ?? '').get('index') ?? '0')
  if (!Number.isInteger(index) || index < 0) return null
  try {
    return { postId: decodeURIComponent(match[1]), index }
  } catch {
    return null
  }
}

/** API path (without the namespace prefix; wrap with buildClientApiPath on the client). */
export function buildPostImageTextEndpoint(postId: string, index: number, languages: readonly string[]): string {
  const list = normalizeImageTextLanguageList(languages).slice(0, POST_IMAGE_TEXT_MAX_LANGUAGES)
  return `/posts/${encodeURIComponent(postId)}/image-text?index=${index}&languages=${list.map(encodeURIComponent).join(',')}`
}
