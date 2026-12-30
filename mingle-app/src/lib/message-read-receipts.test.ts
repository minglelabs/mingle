import { describe, expect, it } from 'vitest'
import { PRIMARY_UI_LOCALES } from '@/i18n/mingle-locales'
import { countMessageUnreadMembers, resolveMessageReadMark, resolveMessageReadReceiptCopy } from './message-read-receipts'

describe('message read receipts', () => {
  const members = [
    { userId: 'me', joinedAtMs: 0, lastReadAtMs: 0 },
    { userId: 'sender', joinedAtMs: 0, lastReadAtMs: null },
    { userId: 'read', joinedAtMs: 0, lastReadAtMs: 2000 },
    { userId: 'behind', joinedAtMs: 0, lastReadAtMs: 500 },
    { userId: 'never', joinedAtMs: 0, lastReadAtMs: null },
    { userId: 'late-joiner', joinedAtMs: 1500, lastReadAtMs: null },
  ]

  it('counts members who have not read the message, excluding sender, viewer and later joiners', () => {
    expect(countMessageUnreadMembers({ members, senderUserId: 'sender', createdAtMs: 1000, viewerUserId: 'me' })).toBe(2)
    expect(countMessageUnreadMembers({ members, senderUserId: 'sender', createdAtMs: 3000, viewerUserId: 'me' })).toBe(4)
  })

  it('reports zero once everyone has read', () => {
    expect(countMessageUnreadMembers({
      members: [{ userId: 'me', joinedAtMs: 0, lastReadAtMs: null }, { userId: 'a', joinedAtMs: 0, lastReadAtMs: 5000 }],
      senderUserId: 'b', createdAtMs: 4000, viewerUserId: 'me',
    })).toBe(0)
  })

  it('says Unread, then Read, on one\'s own messages with one other person, and nothing on theirs', () => {
    const room = (lastReadAtMs: number | null) => [{ userId: 'me', joinedAtMs: 0, lastReadAtMs: null }, { userId: 'a', joinedAtMs: 0, lastReadAtMs }]
    const mine = { senderUserId: 'me', createdAtMs: 1000, viewerUserId: 'me', stored: true }
    expect(resolveMessageReadMark({ ...mine, members: room(500) })).toEqual({ word: 'unread', unread: null })
    expect(resolveMessageReadMark({ ...mine, members: room(1500) })).toEqual({ word: 'read', unread: null })
    // Still on its way: nothing yet.
    expect(resolveMessageReadMark({ ...mine, stored: false, members: room(500) })).toEqual({ word: null, unread: null })
    expect(resolveMessageReadMark({ ...mine, senderUserId: 'a', members: room(1500) })).toBeNull()
    // The other person left: nobody to read it.
    expect(resolveMessageReadMark({ ...mine, members: room(1500).slice(0, 1) })).toBeNull()
    // Said before the other person came: nobody was there to read it.
    expect(resolveMessageReadMark({ ...mine, members: room(1500).map((member, i) => i ? { ...member, joinedAtMs: mine.createdAtMs + 1 } : member) })).toBeNull()
  })

  it('adds how many in a group, on every message', () => {
    expect(resolveMessageReadMark({ members, senderUserId: 'sender', createdAtMs: 1000, viewerUserId: 'me', stored: true })).toEqual({ word: 'unread', unread: 2 })
    expect(resolveMessageReadMark({ members: members.slice(0, 3), senderUserId: 'sender', createdAtMs: 1000, viewerUserId: 'me', stored: false })).toEqual({ word: 'read', unread: 0 })
  })

  it('defines read copy for all 15 primary UI locales', () => {
    expect(resolveMessageReadReceiptCopy('ko').read).toBe('읽음')
    for (const locale of PRIMARY_UI_LOCALES) {
      const copy = resolveMessageReadReceiptCopy(locale)
      expect(copy.read.trim(), locale).not.toBe('')
      expect(copy.unread.trim(), locale).not.toBe('')
      expect(copy.unread, locale).not.toBe(copy.read)
    }
  })
})
