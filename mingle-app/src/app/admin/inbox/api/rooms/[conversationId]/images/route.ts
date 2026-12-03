import { requireAdminApi } from '@/server/admin/guard'
import { CONVERSATION_IMAGE_MAX_BYTES } from '@/lib/conversation-image'
import { normalizeInboxId, resolveInboxRoomAccess } from '@/server/operator-inbox/inbox'
import { isStaffAnsweredOfficialId, requireInboxAccount } from '@/server/operator-inbox/inbox-accounts'
import { OperatorSendError } from '@/server/operator-inbox/send'
import { sendOperatorImage } from '@/server/operator-inbox/send-image'
import { OperatorAccountRequiredError, requireOperatorAccount } from '@/server/operators/operator-guard'
import { inboxAccessErrorStatus, inboxError, inboxJson } from '../../../_lib/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type RouteContext = { params: Promise<{ conversationId: string }> }

/**
 * Send a photo AS the room's operator account (or Hamzzi). Multipart body:
 * `file` (JPEG, PNG or WebP, up to 10 MB), `as`, `clientRequestId`. A retry
 * with the same `clientRequestId` returns the stored photo (200).
 */
export async function POST(request: Request, context: RouteContext) {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response

  const { conversationId: rawConversationId } = await context.params
  const conversationId = normalizeInboxId(rawConversationId)
  if (!conversationId) return inboxError('not_found', 404)
  if (Number(request.headers.get('content-length')) > CONVERSATION_IMAGE_MAX_BYTES + 65536) return inboxError('image_too_large', 413)

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return inboxError('invalid_body', 400)
  }
  const file = form.get('file')
  const clientRequestId = form.get('clientRequestId')
  const as = form.get('as')
  if (!(file instanceof File) || typeof clientRequestId !== 'string') return inboxError('invalid_body', 400)
  const requestedOperator = typeof as === 'string' && as ? normalizeInboxId(as) : null
  if (typeof as === 'string' && as && !requestedOperator) return inboxError('operator_not_in_room', 403)

  const access = await resolveInboxRoomAccess({ conversationId, operatorUserId: requestedOperator, requireExplicitOperator: true })
  if (!access.ok) return inboxError(access.error, inboxAccessErrorStatus(access.error))

  try {
    const operatorUserId = access.room.operator.userId
    const operator = isStaffAnsweredOfficialId(operatorUserId)
      ? await requireInboxAccount(operatorUserId)
      : await requireOperatorAccount(operatorUserId)
    const result = await sendOperatorImage(auth.ctx, {
      operator,
      conversationId: access.room.conversationId,
      bytes: Buffer.from(await file.arrayBuffer()),
      contentType: file.type,
      clientRequestId,
    })
    return inboxJson({ message: result }, result.duplicate ? 200 : 201)
  } catch (error) {
    if (error instanceof OperatorAccountRequiredError) return inboxError('operator_required', 403)
    if (error instanceof OperatorSendError) return inboxError(error.code, error.status, { retryable: error.retryable })
    console.error('[admin-inbox] photo_failed', { error: error instanceof Error ? error.name : 'unknown' })
    return inboxError('send_failed', 500, { retryable: true })
  }
}
