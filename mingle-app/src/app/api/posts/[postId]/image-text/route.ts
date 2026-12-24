import { after, type NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { getAuthOptions } from '@/lib/auth-options'
import { normalizeImageTextLanguageList, type ConversationImageTextResponse } from '@/lib/conversation-image-text'
import { POST_IMAGE_TEXT_MAX_LANGUAGES } from '@/lib/post-image-text'
import {
  isConversationImageTextEnabled,
  readPostImageTextState,
  runPostImageTextJob,
  runPostImageTextTranslations,
} from '@/server/conversation-image-text'
import { findReadablePostImageKey } from '@/server/posts/post-image-access'
import { rateLimitGuard } from '@/server/rate-limit/rate-limit'

export const runtime = 'nodejs'

const MAX_LANGUAGES_PARAM_LENGTH = 256

function json(payload: object, init?: ResponseInit): NextResponse {
  return NextResponse.json(payload, { ...init, headers: { 'Cache-Control': 'private, no-store', ...init?.headers } })
}

type RouteContext = { params: Promise<{ postId: string }> }

/**
 * GET /posts/{postId}/image-text?index=N&languages=ko
 *
 * The text in the post's N-th photo and its translations, in the shape the chat
 * photo viewer uses. The first signed-in viewer's request starts the work (after()
 * plus a DB claim, so polling is idempotent); everyone after reads the stored
 * result. Free for the viewer, like the translation of a post's text.
 */
export async function GET(request: NextRequest, context: RouteContext) {
  const { postId } = await context.params
  const session = await getServerSession(getAuthOptions())
  const viewerId = typeof session?.user?.id === 'string' ? session.user.id.trim() : ''
  if (!viewerId) return json({ error: 'unauthorized' }, { status: 401 })

  const rawLanguages = request.nextUrl.searchParams.get('languages') ?? ''
  const languages = rawLanguages.length > MAX_LANGUAGES_PARAM_LENGTH
    ? []
    : normalizeImageTextLanguageList(rawLanguages).slice(0, POST_IMAGE_TEXT_MAX_LANGUAGES)
  if (!languages.length) return json({ error: 'invalid_languages' }, { status: 400 })

  const imageKey = await findReadablePostImageKey(postId, viewerId, request.nextUrl.searchParams.get('index'))
  if (!imageKey) return json({ error: 'not_found' }, { status: 404 })
  if (!isConversationImageTextEnabled()) {
    return json({ status: 'disabled', blocks: [], translations: [] } satisfies ConversationImageTextResponse)
  }

  let state
  try {
    state = await readPostImageTextState(imageKey, languages)
  } catch (error) {
    console.error('[post-image-text] read failed', error instanceof Error ? error.name : 'unknown')
    return json({ error: 'image_text_unavailable' }, { status: 503 })
  }

  if (state.runImageJob || state.translateLanguages.length) {
    // Only new work costs anything, so only new work is limited.
    const limited = rateLimitGuard('translate_post', viewerId)
    if (limited) return limited
    const { translateLanguages } = state
    if (state.runImageJob) after(() => runPostImageTextJob({ imageKey, postId, languages }))
    else after(() => runPostImageTextTranslations({ imageKey, languages: translateLanguages }))
  }
  return json(state.response)
}
