import type { ConversationHydrationUtterance } from '@/lib/app-conversations'
import { normalizeDeletedMessageContent } from '@/lib/deleted-message-content'
import { readMessageRecalledAtMs } from '@/lib/message-recall'
import { prisma } from '@/lib/prisma'
import { VOICE_MESSAGE_TEXT } from '@/lib/voice-message'
import { isStaffViewer } from '@/server/staff-viewer'

const objectOf = (value: unknown): Record<string, unknown> => (
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
)

/**
 * Staff read what the other side unsent, in their own rooms (owner,
 * 2026-12-29). Every other member keeps the empty placeholder. Rooms without
 * an unsent message, nearly all of them, cost nothing: the staff check and
 * the read run only when there is one.
 */
export async function revealDeletedMessagesForStaff(args: {
  conversationId: string
  viewerId: string
  utterances: ConversationHydrationUtterance[]
}): Promise<ConversationHydrationUtterance[]> {
  const ids = args.utterances.flatMap((utterance) => (
    utterance.recalled && !utterance.sentByViewer && utterance.serverMessageId ? [utterance.serverMessageId] : []
  ))
  if (ids.length === 0 || !(await isStaffViewer(args.viewerId))) return args.utterances
  const rows = await prisma.appMessage.findMany({
    where: { id: { in: ids } },
    select: {
      id: true, sourceLanguage: true, metadata: true,
      contents: { orderBy: { createdAt: 'asc' }, select: { contentType: true, language: true, text: true } },
    },
  })
  const contentById = new Map(rows.map((row) => {
    const metadata = objectOf(row.metadata)
    const place = { conversationId: args.conversationId, messageId: row.id }
    const image = metadata.image ? { ...objectOf(metadata.image), ...place } : undefined
    const voiceMessage = metadata.voiceMessage ? { durationMs: objectOf(metadata.voiceMessage).durationMs, ...place } : undefined
    const sources = row.contents.filter((content) => content.contentType === 'SOURCE')
    const source = sources.find((content) => content.language === row.sourceLanguage) ?? sources[0]
    // A photo or a recording not written down has a stand-in text ("📷 Photo").
    const standIn = Boolean(image) || (Boolean(voiceMessage) && source?.text.trim() === VOICE_MESSAGE_TEXT)
    return [row.id, normalizeDeletedMessageContent({
      text: standIn ? '' : source?.text,
      language: source?.language,
      translations: standIn ? {} : Object.fromEntries(row.contents
        .filter((content) => content.contentType === 'TRANSLATION_FINAL')
        .map((content) => [content.language, content.text])),
      image, voiceMessage,
    })] as const
  }))
  return args.utterances.map((utterance) => {
    const deletedContent = utterance.recalled && utterance.serverMessageId ? contentById.get(utterance.serverMessageId) : undefined
    return deletedContent ? { ...utterance, deletedContent } : utterance
  })
}

/**
 * Whether a member may open the photo or recording of this row: any that is
 * still there, and for staff also one that was unsent.
 */
export async function mayReadMessageFile(
  message: { isDeleted: boolean | null; metadata: unknown } | null,
  viewerId: string,
): Promise<boolean> {
  if (!message) return false
  if (!message.isDeleted) return true
  return readMessageRecalledAtMs(message.metadata) !== null && isStaffViewer(viewerId)
}
