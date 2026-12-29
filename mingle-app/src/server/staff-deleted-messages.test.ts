import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ findMany: vi.fn(), staff: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: { appMessage: { findMany: m.findMany } } }))
vi.mock('@/server/staff-viewer', () => ({ isStaffViewer: m.staff }))

import type { ConversationHydrationUtterance } from '@/lib/app-conversations'
import { mayReadMessageFile, revealDeletedMessagesForStaff } from './staff-deleted-messages'

const utterance = (over: Partial<ConversationHydrationUtterance>) => ({
  id: 'a', serverMessageId: 'm1', originalText: '', originalLang: 'en', targetLanguages: [], translations: {}, ...over,
}) as unknown as ConversationHydrationUtterance
const row = (over = {}) => ({
  id: 'm1', sourceLanguage: 'en', metadata: { recalledAtMs: 5 },
  contents: [{ contentType: 'SOURCE', language: 'en', text: 'sorry, wrong chat' }, { contentType: 'TRANSLATION_FINAL', language: 'ko', text: '미안, 잘못 보냈어' }],
  ...over,
})
const reveal = (utterances: ConversationHydrationUtterance[]) => revealDeletedMessagesForStaff({ conversationId: 'c1', viewerId: 'u1', utterances })

// Owner, 2026-12-29: "운영진은 상대가 대화방에서 메시지 삭제해도 메시지 뭔지 볼 수 있게 해줘".
describe('unsent messages for staff', () => {
  beforeEach(() => { vi.clearAllMocks(); m.staff.mockResolvedValue(true); m.findMany.mockResolvedValue([row()]) })

  it('gives staff the words next to the placeholder, which stays marked as deleted', async () => {
    const [shown] = await reveal([utterance({ recalled: true })])
    expect(shown).toMatchObject({ recalled: true, originalText: '', deletedContent: { text: 'sorry, wrong chat', language: 'en', translations: { ko: '미안, 잘못 보냈어' } } })
  })

  it('gives another member nothing, and reads nothing for them', async () => {
    m.staff.mockResolvedValue(false)
    const [shown] = await reveal([utterance({ recalled: true })])
    expect(shown).not.toHaveProperty('deletedContent')
    expect(m.findMany).not.toHaveBeenCalled()
  })

  it('asks nothing in a room without an unsent message of the other side', async () => {
    await reveal([utterance({ originalText: 'hi' }), utterance({ recalled: true, sentByViewer: true })])
    expect(m.staff).not.toHaveBeenCalled()
    expect(m.findMany).not.toHaveBeenCalled()
  })

  it('shows a photo and a recording without their stand-in text or where they are stored', async () => {
    m.findMany.mockResolvedValue([
      row({ metadata: { image: { objectKey: 'secret', width: 10, height: 20 } }, contents: [{ contentType: 'SOURCE', language: 'en', text: '📷 Photo' }] }),
      row({ id: 'm2', metadata: { voiceMessage: { objectKey: 'secret', durationMs: 3000 } }, contents: [{ contentType: 'SOURCE', language: 'en', text: '🎤 Voice message' }] }),
    ])
    const shown = await reveal([utterance({ recalled: true }), utterance({ id: 'b', serverMessageId: 'm2', recalled: true })])
    expect(shown[0].deletedContent).toMatchObject({ text: '', image: { conversationId: 'c1', messageId: 'm1', width: 10, height: 20 } })
    expect(shown[1].deletedContent).toMatchObject({ text: '', voiceMessage: { messageId: 'm2', durationMs: 3000 } })
    expect(JSON.stringify(shown)).not.toContain('secret')
  })

  it('opens an unsent photo or recording for staff only', async () => {
    const unsent = { isDeleted: true, metadata: { recalledAtMs: 5 } }
    expect(await mayReadMessageFile(unsent, 'u1')).toBe(true)
    // Deleted some other way (an account's history cleared): nobody.
    expect(await mayReadMessageFile({ isDeleted: true, metadata: {} }, 'u1')).toBe(false)
    m.staff.mockClear()
    expect(await mayReadMessageFile({ isDeleted: null, metadata: {} }, 'u1')).toBe(true)
    expect(m.staff).not.toHaveBeenCalled()
    m.staff.mockResolvedValue(false)
    expect(await mayReadMessageFile(unsent, 'u1')).toBe(false)
    expect(await mayReadMessageFile(null, 'u1')).toBe(false)
  })
})
