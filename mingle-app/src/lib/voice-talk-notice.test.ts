import { describe, expect, it } from 'vitest'
import { buildVoiceCaptionClientMessageId, voiceCaptionLineStartedAtMs } from '@/lib/voice-caption'
import { awaitedVoiceCallMessageId, buildVoiceCallInviteMessageClientId, normalizeVoiceCallMessage, resolveVoiceCallMessageState, voiceCallMessageOf } from '@/lib/voice-call-message'
import { mergeVoiceTalkNotices, normalizeVoiceTalkNotices, visibleVoiceTalkNotices, voiceTalkNoticesSinceJoining, type VoiceTalkNotice } from '@/lib/voice-talk-notice'
import { compareUtteranceOrder } from '@/components/LivePhoneDemo/utterance-order'
import { localizeFixedMessagePreview } from '@/i18n/fixed-message-preview-copy'
import { newLineId } from '../../../mingle-voice-agent/app-report'

const notice = (id: string, kind: 'joined' | 'left', atMs: number, userId = 'u'): VoiceTalkNotice => ({ id, callId: 'c', userId, name: 'Mina', kind, atMs })

describe('voice talk notices', () => {
  it('leaves out a connection that dropped and came back', () => {
    const list = [notice('1', 'joined', 1000), notice('2', 'left', 50_000), notice('3', 'joined', 55_000), notice('4', 'left', 90_000), notice('5', 'joined', 200_000)]
    expect(visibleVoiceTalkNotices(list).map((n) => n.id)).toEqual(['1', '4', '5'])
    expect(visibleVoiceTalkNotices([notice('1', 'left', 1000), notice('2', 'joined', 2000, 'other')])).toHaveLength(2)
  })
  it('shows somebody who left with the button and came straight back, invited again say', () => {
    const list = [{ ...notice('1', 'left', 1000), byChoice: true as const }, notice('2', 'joined', 4000)]
    expect(visibleVoiceTalkNotices(list).map((n) => n.id)).toEqual(['1', '2'])
    expect(normalizeVoiceTalkNotices(list)[0].byChoice).toBe(true)
    // The mark may come after the line itself: the newer copy wins.
    expect(mergeVoiceTalkNotices([notice('1', 'left', 1000)], [list[0]])[0].byChoice).toBe(true)
  })
  it('draws the two lines about an invitation to the stage, whatever came before', () => {
    const declined: VoiceTalkNotice = { ...notice('2', 'left', 3000), kind: 'stage_declined' }
    expect(visibleVoiceTalkNotices(normalizeVoiceTalkNotices([notice('1', 'left', 1000), declined, { ...declined, id: '3', kind: 'stage_missed', atMs: 4000 }])).map((n) => n.kind)).toEqual(['left', 'stage_declined', 'stage_missed'])
    expect(normalizeVoiceTalkNotices([{ ...declined, kind: 'other' }])).toEqual([])
  })
  it('leaves out the drop of someone alone, whose return starts a new call', () => {
    expect(visibleVoiceTalkNotices([notice('1', 'left', 1000), { ...notice('2', 'joined', 4000), callId: 'd' }])).toEqual([])
  })
  it('shows a visitor of a voice room who comes and goes from their own coming in on', () => {
    const list = [notice('1', 'joined', 1, 'x'), notice('2', 'joined', 2, 'me'), notice('3', 'left', 3, 'x'), notice('4', 'joined', 4, 'me'), notice('5', 'joined', 5, 'y')]
    expect(voiceTalkNoticesSinceJoining(list, 'me').map((n) => n.id)).toEqual(['4', '5'])
    expect(voiceTalkNoticesSinceJoining(list, 'stranger')).toEqual([])
  })
  it('keeps older notices when a newer page of the room comes', () => {
    const old = [notice('1', 'joined', 1000)]
    expect(mergeVoiceTalkNotices(old, [])).toBe(old)
    expect(mergeVoiceTalkNotices(old, [notice('1', 'joined', 1000)])).toBe(old)
    expect(mergeVoiceTalkNotices([notice('2', 'left', 3000)], old).map((n) => n.id)).toEqual(['1', '2'])
    expect(normalizeVoiceTalkNotices([{ id: 'x' }, null, notice('1', 'left', 5)])).toHaveLength(1)
  })
})

describe('the message of an ended voice talk', () => {
  it('is never joinable, even while the room still lists the call as live', () => {
    const message = normalizeVoiceCallMessage({ callId: 'c', ended: true, durationSec: 204 })!
    expect(message).toEqual({ callId: 'c', ended: true, durationSec: 204 })
    expect(resolveVoiceCallMessageState({ message, liveCallId: 'c', joined: false })).toBe('ended')
    expect(normalizeVoiceCallMessage({ callId: 'c' })).toEqual({ callId: 'c' })
  })
  it('is an end also in a copy an older page kept without the mark', () => {
    expect(voiceCallMessageOf({ id: 'voice-call-ended-c', voiceCall: { callId: 'c' } })).toEqual({ callId: 'c', ended: true })
    expect(voiceCallMessageOf({ id: 'voice-call-c', voiceCall: { callId: 'c' } })).toEqual({ callId: 'c' })
    expect(voiceCallMessageOf({ id: 'voice-call-ended-c' })).toBeNull()
  })
  it('shows in the list in the viewer’s language', () => {
    expect(localizeFixedMessagePreview('📞 Voice talk ended', 'ko')).toBe('📞 종료된 보이스톡')
  })
})

describe('the call message an open room waits for', () => {
  const now = 1_000_000_000
  it('is the start of a call that just began, also right after another one ended', () => {
    expect(awaitedVoiceCallMessageId({ previousCallId: null, call: { id: 'b', startedAtMs: now - 500 }, now })).toBe('voice-call-b')
    expect(awaitedVoiceCallMessageId({ previousCallId: 'a', call: { id: 'b', startedAtMs: now - 500 }, now })).toBe('voice-call-b')
  })
  it('is the end of the call that was live', () => {
    expect(awaitedVoiceCallMessageId({ previousCallId: 'a', call: null, now })).toBe('voice-call-ended-a')
    expect(awaitedVoiceCallMessageId({ previousCallId: null, call: null, now })).toBeNull()
  })
  it('is none for a call that was on before the room was opened, or that has not changed', () => {
    expect(awaitedVoiceCallMessageId({ previousCallId: null, call: { id: 'b', startedAtMs: now - 600_000 }, now })).toBeNull()
    expect(awaitedVoiceCallMessageId({ previousCallId: 'b', call: { id: 'b', startedAtMs: now }, now })).toBeNull()
  })
})

describe('an invitation to the voice talk', () => {
  it('has the Join button while the call is live, and one goes out for a double press', () => {
    const message = normalizeVoiceCallMessage({ callId: 'c', invite: true })!
    expect(message).toEqual({ callId: 'c', invite: true })
    expect(resolveVoiceCallMessageState({ message, liveCallId: 'c', joined: false })).toBe('joinable')
    expect(resolveVoiceCallMessageState({ message, liveCallId: null, joined: false })).toBe('ended')
    expect(buildVoiceCallInviteMessageClientId('c', 'u', 100_000)).toBe(buildVoiceCallInviteMessageClientId('c', 'u', 100_400))
    expect(buildVoiceCallInviteMessageClientId('c', 'u', 100_000)).not.toBe(buildVoiceCallInviteMessageClientId('c', 'u', 111_000))
    expect(localizeFixedMessagePreview('📞 Join the voice talk!', 'ko')).toBe('📞 보이스톡에 들어오세요!')
  })
})

describe('the place of a line said in a voice talk', () => {
  it('is when its first words were written, the same live and saved', () => {
    const at = Date.UTC(2026, 11, 24, 14, 0, 0)
    const first = newLineId('voice-abc-mjk3x1', at)
    const second = newLineId('voice-abc-mjk3x1', at + 400)
    expect(voiceCaptionLineStartedAtMs(first)).toBe(at)
    expect(voiceCaptionLineStartedAtMs('voice-abc-3f2b8c1e-1111-4222-8333-444455556666')).toBeNull()
    expect(buildVoiceCaptionClientMessageId(first).length).toBeLessThan(190)
    // The second line reached this phone first, and was finished and saved first.
    const saved = { id: buildVoiceCaptionClientMessageId(second), createdAtMs: at + 9000, serverCreatedAtMs: voiceCaptionLineStartedAtMs(second)! }
    const live = { id: buildVoiceCaptionClientMessageId(first), createdAtMs: at + 5000, serverCreatedAtMs: voiceCaptionLineStartedAtMs(first)! }
    expect([saved, live].sort(compareUtteranceOrder)).toEqual([live, saved])
  })
})
