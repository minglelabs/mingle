import { isMessageReactionKind } from '@/lib/message-reactions'
import { requireAdminApi } from '@/server/admin/guard'
import { normalizeInboxId, setInboxMessageReaction } from '@/server/operator-inbox/inbox'
import { inboxAccessErrorStatus, inboxError, inboxJson, readInboxJsonBody } from '../../../_lib/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type RouteContext = { params: Promise<{ conversationId: string }> }

/**
 * React to a message as the operator account: `{ messageId, kind, as }`, with
 * `kind` one of the app's reactions or null to take the account's reaction
 * back. Answers the message's reactions as that account sees them. Audited.
 */
export async function POST(request: Request, context: RouteContext) {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response

  const { conversationId: rawConversationId } = await context.params
  const conversationId = normalizeInboxId(rawConversationId)
  if (!conversationId) return inboxError('not_found', 404)

  const body = await readInboxJsonBody(request)
  const messageId = normalizeInboxId(body?.messageId)
  if (!messageId) return inboxError('invalid_message_id', 400)
  const kind = body?.kind ?? null
  if (kind !== null && !isMessageReactionKind(kind)) return inboxError('invalid_reaction', 400)
  const operatorUserId = normalizeInboxId(body?.as)
  if (!operatorUserId) return inboxError('operator_not_in_room', 403)

  const result = await setInboxMessageReaction({ ctx: auth.ctx, conversationId, operatorUserId, messageId, kind })
  if (!result.ok) {
    if (result.error === 'message_not_found') return inboxError(result.error, 404)
    if (result.error === 'blocked' || result.error === 'operator_required') return inboxError(result.error, 403)
    return inboxError(result.error, inboxAccessErrorStatus(result.error))
  }
  return inboxJson({ ok: true, messageId: result.messageId, reactions: result.reactions })
}
