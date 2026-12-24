import { postCallInterpretsByDefault } from '@/lib/post-call'

// How a call starts (owner, 2026-12-24): translation (the lines in writing) on
// by itself once somebody in it speaks another language, the translations
// read aloud off. Once per join: kept for the browser session, so opening the
// room again never undoes what the viewer switched.
type VoiceTalkDefault = 'translate' | 'quiet'
const voiceTalkDefaultKey = (kind: VoiceTalkDefault, conversationId: string) => `mingle.voice-talk.default-${kind}:${conversationId}`

/** True the first time in a join; false when done already (or when it cannot be remembered). */
export function takeVoiceTalkDefault(kind: VoiceTalkDefault, conversationId: string): boolean {
  try {
    const key = voiceTalkDefaultKey(kind, conversationId)
    if (window.sessionStorage.getItem(key)) return false
    window.sessionStorage.setItem(key, '1')
    return true
  } catch {
    return false
  }
}

/** This phone is out of the call: the app starts the next one afresh, so its defaults are due again. */
export function forgetVoiceTalkDefaults(conversationId: string): void {
  try {
    window.sessionStorage.removeItem(voiceTalkDefaultKey('translate', conversationId))
    window.sessionStorage.removeItem(voiceTalkDefaultKey('quiet', conversationId))
  } catch {
    // Nothing was remembered either.
  }
}

/** Whether translation starts on by itself: somebody else in the call speaks another language. */
export function voiceTalkTranslatesByDefault(myLanguage: string, seats: ReadonlyArray<{ isLocal: boolean; lang: string }>): boolean {
  return seats.some((seat) => !seat.isLocal && postCallInterpretsByDefault(myLanguage, seat.lang))
}
