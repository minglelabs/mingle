import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { applyNativeVoiceEvent } from '@/lib/live-room-bubble'
import { takeVoiceTalkDefault, voiceTalkTranslatesByDefault } from '@/lib/voice-talk-defaults'

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

describe('how a voice talk starts', () => {
  beforeEach(() => {
    const kept = new Map<string, string>()
    vi.stubGlobal('window', {
      sessionStorage: {
        getItem: (key: string) => kept.get(key) ?? null,
        setItem: (key: string, value: string) => { kept.set(key, value) },
        removeItem: (key: string) => { kept.delete(key) },
      },
    })
  })

  it('translates by itself once somebody else is in it, also in the same language', () => {
    expect(voiceTalkTranslatesByDefault([])).toBe(false)
    expect(voiceTalkTranslatesByDefault([{ isLocal: true }])).toBe(false)
    expect(voiceTalkTranslatesByDefault([{ isLocal: true }, { isLocal: false }])).toBe(true)
    // A voice room: from the start, also alone (owner, 2026-12-25).
    expect(voiceTalkTranslatesByDefault([{ isLocal: true }], true)).toBe(true)
  })

  it('applies once per call, and again after the call is left', () => {
    applyNativeVoiceEvent({ type: 'state', phase: 'connected', conversationId: 'a' })
    expect(takeVoiceTalkDefault('translate', 'a')).toBe(true)
    expect(takeVoiceTalkDefault('quiet', 'a')).toBe(true)
    // The room opened again while the call goes on, or a dropped signal.
    applyNativeVoiceEvent({ type: 'state', phase: 'connecting', conversationId: 'a' })
    applyNativeVoiceEvent({ type: 'state', phase: 'connected', conversationId: 'a' })
    applyNativeVoiceEvent({ type: 'state', phase: 'idle', conversationId: 'b' })
    expect(takeVoiceTalkDefault('translate', 'a')).toBe(false)
    applyNativeVoiceEvent({ type: 'state', phase: 'left', conversationId: 'a' })
    expect(takeVoiceTalkDefault('translate', 'a')).toBe(true)
    expect(takeVoiceTalkDefault('quiet', 'a')).toBe(true)
    // Straight into another room's call.
    applyNativeVoiceEvent({ type: 'state', phase: 'connected', conversationId: 'a' })
    applyNativeVoiceEvent({ type: 'state', phase: 'connected', conversationId: 'b' })
    expect(takeVoiceTalkDefault('translate', 'a')).toBe(true)
    applyNativeVoiceEvent({ type: 'state', phase: 'left', conversationId: 'b' })
  })

  it('never reads aloud unasked', () => {
    const room = read('src/components/LivePhoneDemo/LivePhoneDemo.tsx')
    expect(room).toContain('const [voiceTalkListenOn, setVoiceTalkListenOn] = useState(false)')
    expect(room).toContain('onListenDefaultOff={handleVoiceTalkListenDefaultOff}')
    const call = read('src/components/post-call/use-post-call-session.ts')
    expect(call).toContain('applyInterpret(true, false, true)')
    expect(call).toContain('applyInterpret(!interpretOn, false)')
    // Only the read-aloud button itself turns reading on.
    expect(call.split('applyInterpret(true, true)').length - 1).toBe(1)
  })
})
