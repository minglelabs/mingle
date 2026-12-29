import { prisma } from '@/lib/prisma'
import { INBOX_ACCOUNT_USER_WHERE } from '@/server/operator-inbox/inbox-accounts'
import { resolveAccountBadge, withAccountBadgeLabel } from '@/lib/account-badge'
import { publishAdminInboxEvent } from '@/server/conversation-realtime'
import { sendPushToUsers } from '@/server/push-notifications'
import { encodeOperatorInboxActorLabel } from '@/server/operator-inbox/push-copy'

/**
 * Operator-inbox notify seam (contract §4). Called once per new message in a
 * room: next to the message push in the text path (never on a
 * translationUpdate), inside the photo path's `after()`, and by the admin
 * send path for operator replies.
 *
 * When the room has an active operator member (a materialized membership that
 * has not left, on a non-deleted operator account):
 * - publishes the admin inbox realtime topic (content-free), so an open
 *   `/admin/inbox` refetches;
 * - when the sender is NOT an operator, pushes `operator_inbox_message` to
 *   every AdminNotifyTarget (staff's own HashChat accounts) except the sender,
 *   once per batch of messages (see OPERATOR_INBOX_BATCH_GAP_MS). The tap
 *   opens `/admin/inbox/<id>`.
 * Rooms without an operator cost one indexed lookup and nothing else. It
 * never throws, and every call site still wraps it so a failure can never
 * affect the send.
 */
export type OperatorInboxActivity = {
  sessionKey: string
  /** Channel id when the caller knows it (the photo path does, the text path does not). */
  conversationId?: string | null
  senderUserId: string | null
  /** Room members at send time, sender included. */
  memberUserIds: string[]
  messageId: string
  /** The message's source text; null for a photo or a voice message. */
  preview: string | null
  kind: 'text' | 'photo' | 'voice'
}

/**
 * Staff get one alert per "batch" of user messages in a room. A message starts
 * a new batch when the room's previous user message is at least this old, or
 * when an operator replied since then. Messages inside a batch only refresh
 * the inbox, however long the batch runs.
 */
export const OPERATOR_INBOX_BATCH_GAP_MS = 5 * 60_000

const ADMIN_INBOX_PUBLISH_TIMEOUT_MS = 2_000
// A process-local window is enough: the app runs as one long-lived service
// (the realtime bus is single-instance too).
const lastInboundAtByRoom = new Map<string, number>()
const MAX_TRACKED_ROOMS = 1_000

/**
 * Records a user message in the room and returns true when it starts a new
 * batch (and so should alert staff).
 */
function startsNewBatch(roomId: string, now: number): boolean {
  const lastInboundAt = lastInboundAtByRoom.get(roomId)
  // Re-insert so the map stays ordered oldest activity first.
  lastInboundAtByRoom.delete(roomId)
  lastInboundAtByRoom.set(roomId, now)
  if (lastInboundAtByRoom.size > MAX_TRACKED_ROOMS) {
    for (const [trackedRoomId, at] of lastInboundAtByRoom) {
      if (lastInboundAtByRoom.size <= MAX_TRACKED_ROOMS && now - at < OPERATOR_INBOX_BATCH_GAP_MS) break
      if (trackedRoomId !== roomId) lastInboundAtByRoom.delete(trackedRoomId)
    }
  }
  return lastInboundAt === undefined || now - lastInboundAt >= OPERATOR_INBOX_BATCH_GAP_MS
}

/** An operator reply closes the batch: the user's next message alerts again. */
function closeBatch(roomId: string): void {
  lastInboundAtByRoom.delete(roomId)
}

function displayName(user: { name: string | null; handle: string | null } | null | undefined): string {
  return user?.name?.trim() || (user?.handle ? `@${user.handle}` : '')
}

async function findRoomWithOperators(activity: OperatorInboxActivity) {
  const sessionKey = typeof activity.sessionKey === 'string' ? activity.sessionKey.trim() : ''
  const conversationId = typeof activity.conversationId === 'string' ? activity.conversationId.trim() : ''
  if (!sessionKey && !conversationId) return null
  return prisma.appConversationChannel.findFirst({
    where: {
      ...(conversationId ? { id: conversationId } : {}),
      ...(sessionKey ? { sessionKey } : {}),
      OR: [{ isDeleted: false }, { isDeleted: null }],
    },
    select: {
      id: true,
      members: {
        // Materialized members only: a pending invitee has no row yet.
        where: { leftAt: null, user: INBOX_ACCOUNT_USER_WHERE },
        orderBy: { joinedAt: 'asc' },
        select: { userId: true, user: { select: { name: true, handle: true } } },
      },
    },
  })
}

async function notify(activity: OperatorInboxActivity): Promise<void> {
  const room = await findRoomWithOperators(activity)
  if (!room || room.members.length === 0) return

  await publishAdminInboxEvent({ timeoutMs: ADMIN_INBOX_PUBLISH_TIMEOUT_MS })

  const senderUserId = typeof activity.senderUserId === 'string' && activity.senderUserId.trim()
    ? activity.senderUserId.trim()
    : null
  // An operator reply (the admin send path) only refreshes the inbox.
  if (senderUserId && room.members.some((member) => member.userId === senderUserId)) {
    closeBatch(room.id)
    return
  }
  const sender = senderUserId
    ? await prisma.user.findUnique({
        where: { id: senderUserId },
        select: { name: true, handle: true, image: true, isOfficial: true, isOperator: true },
      })
    : null
  if (sender?.isOperator) return
  // Track every user message, even when no staff target is set up yet.
  if (!startsNewBatch(room.id, Date.now())) return

  const targets = await prisma.adminNotifyTarget.findMany({
    where: {
      ...(senderUserId ? { userId: { not: senderUserId } } : {}),
      user: { isActive: true, isDeleted: false, deletedAt: null, withdrawnAt: null, isOperator: false },
    },
    select: { userId: true },
  })
  if (targets.length === 0) return

  const operatorNames = room.members.map((member) => displayName(member.user)).filter(Boolean)
  const senderName = displayName(sender)
  const senderBadge = resolveAccountBadge(sender)
  const navigationUrl = `/admin/inbox/${encodeURIComponent(room.id)}`
  await sendPushToUsers(targets.map((target) => target.userId), ({ language }) => ({
    // Distinct from the member-facing message push, whose id is the message id.
    notificationId: `operator-inbox:${activity.messageId}`,
    type: 'operator_inbox_message',
    actorId: senderUserId ?? '',
    actorLabel: encodeOperatorInboxActorLabel({
      operatorNames,
      senderLabel: senderName ? withAccountBadgeLabel(senderName, senderBadge, language) : '',
      kind: activity.kind,
    }),
    actorImage: sender?.image,
    recipientLanguage: language,
    ...(activity.kind === 'text' && activity.preview ? { messagePreview: activity.preview } : {}),
    conversationId: room.id,
    navigationUrl,
  }))
}

export async function notifyOperatorInboxActivity(activity: OperatorInboxActivity): Promise<void> {
  try {
    await notify(activity)
  } catch (error) {
    console.error('[operator-inbox] notify_failed', {
      kind: activity?.kind ?? null,
      error: error instanceof Error ? error.name : 'unknown',
    })
  }
}
