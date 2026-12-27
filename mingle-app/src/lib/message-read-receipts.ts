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

export type MessageReadMark =
  | { kind: 'word'; word: 'sent' | 'read' | null }
  | { kind: 'count'; unread: number }

/**
 * What stands beside a message. With one other person in the room it is a word
 * on the reader's own messages ("Sent", then "Read"): only people used to
 * KakaoTalk know what a bare 1 means (owner, 2026-12-28). The other person's
 * messages get nothing, as the reader is looking at them. With more people it is
 * how many have not read it, then a check.
 */
export function resolveMessageReadMark(input: {
  members: ReadonlyArray<MessageReadReceiptMember>
  senderUserId: string
  createdAtMs: number
  viewerUserId: string | null
  /** The server has the message; before that it is not "Sent" yet. */
  stored: boolean
}): MessageReadMark | null {
  const unread = countMessageUnreadMembers(input)
  if (input.members.length > 2) return { kind: 'count', unread }
  if (input.senderUserId !== input.viewerUserId) return null
  if (input.members.length < 2) return null
  return { kind: 'word', word: !input.stored ? null : unread > 0 ? 'sent' : 'read' }
}

export type MessageReadReceiptCopy = {
  // Under the reader's own message in a 1:1 room until the other person reads it.
  sent: string
  read: string
  // Accessible label for the numeric badge; {count} is replaced.
  unreadLabel: string
}

const MESSAGE_READ_RECEIPT_COPY_BY_LOCALE = {
  ko: { sent: '전송됨', read: '읽음', unreadLabel: '{count}명 안 읽음' },
  en: { sent: 'Sent', read: 'Read', unreadLabel: '{count} unread' },
  ja: { sent: '送信済み', read: '既読', unreadLabel: '未読 {count}人' },
  'zh-CN': { sent: '已发送', read: '已读', unreadLabel: '{count}人未读' },
  'zh-TW': { sent: '已傳送', read: '已讀', unreadLabel: '{count}人未讀' },
  fr: { sent: 'Envoyé', read: 'Lu', unreadLabel: '{count} non lu(s)' },
  de: { sent: 'Gesendet', read: 'Gelesen', unreadLabel: '{count} ungelesen' },
  es: { sent: 'Enviado', read: 'Leído', unreadLabel: '{count} sin leer' },
  pt: { sent: 'Enviada', read: 'Lida', unreadLabel: '{count} não leram' },
  it: { sent: 'Inviato', read: 'Letto', unreadLabel: '{count} non letto' },
  ru: { sent: 'Отправлено', read: 'Прочитано', unreadLabel: 'Не прочитали: {count}' },
  ar: { sent: 'تم الإرسال', read: 'تمت القراءة', unreadLabel: 'لم يقرأها {count}' },
  hi: { sent: 'भेजा गया', read: 'पढ़ा गया', unreadLabel: '{count} ने नहीं पढ़ा' },
  th: { sent: 'ส่งแล้ว', read: 'อ่านแล้ว', unreadLabel: 'ยังไม่อ่าน {count} คน' },
  vi: { sent: 'Đã gửi', read: 'Đã xem', unreadLabel: '{count} người chưa xem' },
} satisfies Record<LegalDocumentLocale, MessageReadReceiptCopy>

export function resolveMessageReadReceiptCopy(uiLocale: string): MessageReadReceiptCopy {
  const supportedLocale = resolveSupportedLocaleTag(uiLocale) ?? DEFAULT_LOCALE
  return MESSAGE_READ_RECEIPT_COPY_BY_LOCALE[resolveLegalDocumentLocale(supportedLocale)]
    ?? MESSAGE_READ_RECEIPT_COPY_BY_LOCALE.en
}
