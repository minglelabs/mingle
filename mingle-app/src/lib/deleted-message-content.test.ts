import { describe, expect, it } from 'vitest'
import { mergeServerHydrationUtteranceIntoStoreState, normalizeConversationHydrationUtterances, type UtteranceStoreState } from '@/components/LivePhoneDemo/use-realtime-stt'
import { deletedMessageTranslation, normalizeDeletedMessageContent } from './deleted-message-content'

const deletedContent = { text: 'sorry', language: 'en', translations: { ko: '미안' } }
const store = (utterances: UtteranceStoreState['utterances']): UtteranceStoreState => ({ utterances, translationPriorities: new Map(), pendingTranslationUpdates: new Map() } as unknown as UtteranceStoreState)

describe('the words of an unsent message in the app', () => {
  it('reach a bubble that was already blanked, and stay there', () => {
    const [incoming] = normalizeConversationHydrationUtterances([{ id: 'a', recalled: true, originalText: '', originalLang: 'en', createdAtMs: 5, deletedContent }])
    expect(incoming).toMatchObject({ recalled: true, originalText: '', deletedContent })
    const blanked = store([{ id: 'a', recalled: true, originalText: '', originalLang: 'en', translations: {}, createdAtMs: 1 }])
    const merged = mergeServerHydrationUtteranceIntoStoreState(blanked, incoming)
    expect(merged.utterances[0]).toMatchObject({ recalled: true, originalText: '', createdAtMs: 1, deletedContent })
    expect(mergeServerHydrationUtteranceIntoStoreState(merged, incoming)).toBe(merged)
    // Still on screen as it was when the unsending arrives with the words.
    const live = store([{ id: 'a', originalText: 'sorry', originalLang: 'en', translations: {}, createdAtMs: 1 }])
    expect(mergeServerHydrationUtteranceIntoStoreState(live, incoming).utterances[0]).toMatchObject({ recalled: true, originalText: '', deletedContent })
  })

  it('are only taken with the deleted mark', () => {
    const [plain] = normalizeConversationHydrationUtterances([{ id: 'a', originalText: 'hi', originalLang: 'en', createdAtMs: 5, deletedContent }])
    expect(plain).not.toHaveProperty('deletedContent')
    expect(normalizeDeletedMessageContent({ text: ' ' })).toBeUndefined()
  })

  it('come with the reader’s language when it is another one', () => {
    expect(deletedMessageTranslation(deletedContent, 'ko')).toBe('미안')
    expect(deletedMessageTranslation(deletedContent, 'en')).toBeNull()
    expect(deletedMessageTranslation(deletedContent, 'ja')).toBeNull()
  })
})
