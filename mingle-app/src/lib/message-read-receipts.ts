import {
  DEFAULT_LOCALE,
  resolveLegalDocumentLocale,
  resolveSupportedLocaleTag,
  type LegalDocumentLocale,
} from '@/i18n/config'

export const MESSAGE_READ_RECEIPTS_REFRESH_EVENT = 'mingle:message-read-receipts-refresh'

export type MessageReadReceiptMember = {
  userId: string
  joinedAtMs: number
  lastReadAtMs: number | null
}

// KakaoTalk-style unread count for one message: active members other than
// the sender who were already in the room when it was sent and whose read
// cursor is still before it. The viewer has the room open, so they count as
// having read everything regardless of their (possibly lagging) server cursor.
export function countMessageUnreadMembers(input: {
  members: ReadonlyArray<MessageReadReceiptMember>
  senderUserId: string
  createdAtMs: number
  viewerUserId: string | null
}): number {
  let unread = 0
  for (const member of input.members) {
    if (member.userId === input.senderUserId || member.userId === input.viewerUserId) continue
    if (member.joinedAtMs > input.createdAtMs) continue
    if (member.lastReadAtMs === null || member.lastReadAtMs < input.createdAtMs) unread += 1
  }
  return unread
}

/** `unread`: how many have not read it, null when that is the one other person. `word` null: nothing yet, still being sent. */
export type MessageReadMark = { word: 'unread' | 'read' | null; unread: number | null }

/**
 * What stands beside a message: "Unread" / "Read", and in a group how many have
 * not read it ("Unread 3"). A bare number means something only to people used
 * to KakaoTalk (owner, 2026-12-28). In a room with one other person that
 * person's messages get nothing, as the reader is looking at them.
 */
export function resolveMessageReadMark(input: {
  members: ReadonlyArray<MessageReadReceiptMember>
  senderUserId: string
  createdAtMs: number
  viewerUserId: string | null
  /** The server has the message; before that one's own message says nothing. */
  stored: boolean
}): MessageReadMark | null {
  const isGroup = input.members.length > 2
  const isOwn = input.senderUserId === input.viewerUserId
  if (!isGroup && (!isOwn || input.members.length < 2)) return null
  // Said while nobody else was there yet: there is nobody who could have read it.
  if (isOwn && !input.members.some((member) => member.userId !== input.senderUserId && member.joinedAtMs <= input.createdAtMs)) return null
  const unread = countMessageUnreadMembers(input)
  return {
    word: isOwn && !input.stored ? null : unread > 0 ? 'unread' : 'read',
    unread: isGroup ? unread : null,
  }
}

export type MessageReadReceiptCopy = {
  // Until everyone it was sent to has read it; a group adds how many have not.
  unread: string
  read: string
}

const MESSAGE_READ_RECEIPT_COPY_BY_LOCALE = {
  ko: { unread: '안 읽음', read: '읽음' },
  en: { unread: 'Unread', read: 'Read' },
  ja: { unread: '未読', read: '既読' },
  'zh-CN': { unread: '未读', read: '已读' },
  'zh-TW': { unread: '未讀', read: '已讀' },
  fr: { unread: 'Non lu', read: 'Lu' },
  de: { unread: 'Ungelesen', read: 'Gelesen' },
  es: { unread: 'No leído', read: 'Leído' },
  pt: { unread: 'Não lida', read: 'Lida' },
  it: { unread: 'Non letto', read: 'Letto' },
  ru: { unread: 'Не прочитано', read: 'Прочитано' },
  ar: { unread: 'لم تُقرأ', read: 'تمت القراءة' },
  hi: { unread: 'नहीं पढ़ा', read: 'पढ़ा गया' },
  th: { unread: 'ยังไม่อ่าน', read: 'อ่านแล้ว' },
  vi: { unread: 'Chưa xem', read: 'Đã xem' },
} satisfies Record<LegalDocumentLocale, MessageReadReceiptCopy>

export function resolveMessageReadReceiptCopy(uiLocale: string): MessageReadReceiptCopy {
  const supportedLocale = resolveSupportedLocaleTag(uiLocale) ?? DEFAULT_LOCALE
  return MESSAGE_READ_RECEIPT_COPY_BY_LOCALE[resolveLegalDocumentLocale(supportedLocale)]
    ?? MESSAGE_READ_RECEIPT_COPY_BY_LOCALE.en
}
