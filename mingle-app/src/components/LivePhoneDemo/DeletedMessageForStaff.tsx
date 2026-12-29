'use client'

import ConversationImageBubble from './ConversationImageBubble'
import VoiceMessageBubble from './VoiceMessageBubble'
import { deletedMessageStaffNote, deletedMessageTranslation, type DeletedMessageContent } from '@/lib/deleted-message-content'

/** Inside the "deleted message" bubble, for staff only: what it said (owner, 2026-12-29). */
export default function DeletedMessageForStaff({ content, createdAtMs, locale }: {
  content: DeletedMessageContent
  createdAtMs: number
  locale: string
}) {
  const translation = deletedMessageTranslation(content, locale)
  return (
    <div data-qa="deleted-message-content" className="mt-1.5 border-t border-dashed border-slate-300 pt-1.5 not-italic">
      {content.image ? <ConversationImageBubble image={content.image} locale={locale} /> : null}
      {content.voiceMessage ? <VoiceMessageBubble message={content.voiceMessage} createdAtMs={createdAtMs} isOwnMessage={false} locale={locale} /> : null}
      {content.text ? <p dir="auto" className="whitespace-pre-wrap text-[15px] leading-snug text-slate-700 [overflow-wrap:anywhere]">{content.text}</p> : null}
      {translation ? <p dir="auto" className="mt-1 whitespace-pre-wrap text-[14px] leading-snug text-slate-500 [overflow-wrap:anywhere]">{translation}</p> : null}
      <p className="mt-1 text-[11px] font-semibold text-rose-500">{deletedMessageStaffNote(locale)}</p>
    </div>
  )
}
