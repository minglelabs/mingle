import { describe, expect, it } from 'vitest'
import {
  buildVoiceCallMessageClientId,
  normalizeVoiceCallMessage,
  resolveJoiningVoiceCallId,
  resolveVoiceCallMessageState,
} from './voice-call-message'

describe('voice call message', () => {
  it('reads the call id and rejects anything else', () => {
    expect(normalizeVoiceCallMessage({ callId: ' c1 ' })).toEqual({ callId: 'c1' })
    expect(normalizeVoiceCallMessage({ callId: '' })).toBeNull()
    expect(normalizeVoiceCallMessage({})).toBeNull()
    expect(normalizeVoiceCallMessage(null)).toBeNull()
    expect(normalizeVoiceCallMessage(['c1'])).toBeNull()
  })

  it('has one client id per call', () => {
    expect(buildVoiceCallMessageClientId('c1')).toBe('voice-call-c1')
  })

  it('can be joined only while its own call is live and this phone is not in it', () => {
    const message = { callId: 'c1' }
    expect(resolveVoiceCallMessageState({ message, liveCallId: 'c1', joined: false })).toBe('joinable')
    expect(resolveVoiceCallMessageState({ message, liveCallId: 'c1', joined: true })).toBe('joined')
    // The call ended, or a later call is live now.
    expect(resolveVoiceCallMessageState({ message, liveCallId: null, joined: false })).toBe('ended')
    expect(resolveVoiceCallMessageState({ message, liveCallId: 'c2', joined: true })).toBe('ended')
  })
})

describe('the call this phone is joining', () => {
  const joinStartedAtMs = 1_000_000
  const old = { callId: 'old', createdAtMs: joinStartedAtMs - 600_000 }
  const mine = { callId: 'mine', createdAtMs: joinStartedAtMs + 400 }

  it('is the announcement the join just left, while the status does not call it live yet', () => {
    expect(resolveJoiningVoiceCallId({ joined: true, liveCallId: null, joinStartedAtMs, announcements: [old, mine] })).toBe('mine')
    // The server clock may run a little behind the phone's.
    expect(resolveJoiningVoiceCallId({
      joined: true, liveCallId: null, joinStartedAtMs,
      announcements: [old, { callId: 'mine', createdAtMs: joinStartedAtMs - 5_000 }],
    })).toBe('mine')
  })

  it('never brings back an old call, also before the new announcement has arrived', () => {
    expect(resolveJoiningVoiceCallId({ joined: true, liveCallId: null, joinStartedAtMs, announcements: [old] })).toBeNull()
    expect(resolveJoiningVoiceCallId({ joined: true, liveCallId: null, joinStartedAtMs, announcements: [] })).toBeNull()
    expect(resolveJoiningVoiceCallId({ joined: true, liveCallId: null, joinStartedAtMs, announcements: [{ callId: 'x', createdAtMs: null }] })).toBeNull()
  })

  it('steps aside once the status knows the call, and when this phone is not joining', () => {
    expect(resolveJoiningVoiceCallId({ joined: true, liveCallId: 'live', joinStartedAtMs, announcements: [mine] })).toBeNull()
    expect(resolveJoiningVoiceCallId({ joined: false, liveCallId: null, joinStartedAtMs: null, announcements: [mine] })).toBeNull()
  })
})
