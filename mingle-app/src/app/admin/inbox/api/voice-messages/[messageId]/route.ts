import { requireAdminApi } from '@/server/admin/guard'
import { voiceMessageResponse } from '@/server/api/controllers/shared/conversation-voice-message-controller'
import { resolveInboxPhotoObjectKey } from '@/server/operator-inbox/inbox'
import { inboxError } from '../../_lib/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** A voice message for the admin inbox, with the same limits as its photo proxy (../../images). */
export async function GET(_request: Request, context: { params: Promise<{ messageId: string }> }) {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response
  const objectKey = await resolveInboxPhotoObjectKey((await context.params).messageId, 'voice')
  return objectKey ? voiceMessageResponse(objectKey) : inboxError('not_found', 404)
}
