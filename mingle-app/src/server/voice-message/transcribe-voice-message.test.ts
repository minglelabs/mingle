import { beforeEach, describe, expect, it, vi } from 'vitest'
const m = vi.hoisted(() => ({ transcribe: vi.fn(), languages: vi.fn(), findUnique: vi.fn(), update: vi.fn(), updateContents: vi.fn(), notify: vi.fn(), backfill: vi.fn(), order: [] as string[] }))
vi.mock('./soniox-transcribe', () => ({ transcribeVoiceRecording: m.transcribe }))
vi.mock('@/lib/app-conversations', () => ({ listChannelMemberUserIdsBySessionKey: async () => ['a', 'b'], listConversationTranslationLanguagesBySessionKey: m.languages }))
vi.mock('@/server/conversation-realtime', () => ({ notifyConversationMessage: m.notify }))
vi.mock('@/server/translation/backfill-message-translations', () => ({ backfillMessageTranslations: m.backfill }))
vi.mock('@/lib/prisma', () => {
  const tx = { $queryRaw: vi.fn(async () => []), appMessage: { findUnique: m.findUnique, update: m.update }, appMessageContent: { updateMany: m.updateContents } }
  return { prisma: { $transaction: async (run: (t: typeof tx) => unknown) => run(tx) } }
})
import { transcribeVoiceMessage } from './transcribe-voice-message'

const voiceMessage = { objectKey: 'conversation-voice/k.wav', sha256: 's', durationMs: 2000, transcript: 'pending' }
const run = () => transcribeVoiceMessage({ messageId: 'msg', sessionKey: 'room', clientMessageId: 'voice-1', bytes: new Uint8Array(4) })
beforeEach(() => {
  vi.resetAllMocks(); m.order.length = 0
  vi.spyOn(console, 'error').mockImplementation(() => {})
  m.languages.mockResolvedValue({ languages: ['ko', 'en', 'ja'], viewerDisplayLanguage: null })
  m.findUnique.mockResolvedValue({ isDeleted: null, metadata: { voiceMessage } })
  m.notify.mockImplementation(async () => { m.order.push('notify') }); m.backfill.mockImplementation(async () => { m.order.push('translate') })
})

describe('transcribeVoiceMessage', () => {
  it('puts the words in the message, shows them, then translates into the room\'s other languages', async () => {
    m.transcribe.mockResolvedValue({ text: '밥 먹을래요?', language: 'ko' })
    await run()
    expect(m.transcribe).toHaveBeenCalledWith(expect.any(Uint8Array), ['ko', 'en', 'ja'])
    expect(m.updateContents).toHaveBeenCalledWith({ where: { messageId: 'msg', contentType: 'SOURCE' }, data: { text: '밥 먹을래요?', language: 'ko' } })
    expect(m.update.mock.calls[0][0].data).toMatchObject({ sourceLanguage: 'ko', metadata: { voiceMessage: { objectKey: voiceMessage.objectKey, transcript: 'ready' }, translationTargetLanguages: ['en', 'ja'] } })
    expect(m.backfill).toHaveBeenCalledWith({ messageId: 'msg', sessionKey: 'room', targetLanguages: ['en', 'ja'] })
    expect(m.order).toEqual(['notify', 'translate'])
  })
  it('never keeps a bare Chinese code', async () => {
    m.transcribe.mockResolvedValue({ text: '你好', language: 'zh' })
    await run()
    expect(m.update.mock.calls[0][0].data.sourceLanguage).toMatch(/^zh-(CN|TW)$/)
  })
  it.each([['nobody was heard', async () => ({ text: '', language: null })], ['it failed', async () => { throw new Error('x') }]])('stays a recording only when %s', async (_name, result) => {
    m.transcribe.mockImplementation(result)
    await run()
    expect(m.updateContents).not.toHaveBeenCalled(); expect(m.backfill).not.toHaveBeenCalled()
    expect(m.update.mock.calls[0][0].data).toEqual({ metadata: { voiceMessage: { ...voiceMessage, transcript: 'none' } } })
    expect(m.notify).toHaveBeenCalledTimes(1)
  })
  it.each([[{ isDeleted: true, metadata: { voiceMessage } }], [{ isDeleted: null, metadata: { voiceMessage, recalledAtMs: 5 } }]])('writes nothing to a message unsent meanwhile', async (row) => {
    m.transcribe.mockResolvedValue({ text: 'hi', language: 'en' }); m.findUnique.mockResolvedValue(row)
    await run()
    expect(m.updateContents).not.toHaveBeenCalled(); expect(m.notify).not.toHaveBeenCalled()
  })
})
