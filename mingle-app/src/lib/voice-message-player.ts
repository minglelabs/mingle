/**
 * Plays voice messages, one at a time for the whole app. When one the viewer
 * had not heard ends, the next unheard one of the room follows by itself, as
 * in WeChat. What was heard is kept on this phone (the red dot).
 */
export type VoicePlaybackState = { messageId: string | null; status: 'idle' | 'loading' | 'playing' }

export type PlayableVoice = {
  conversationId: string
  messageId: string
  src: string
  createdAtMs: number
  own: boolean
}

const HEARD_KEY = 'mingle_heard_voice_messages_v1'
const HEARD_MAX = 500

let state: VoicePlaybackState = { messageId: null, status: 'idle' }
let heard: Set<string> | null = null
let audio: HTMLAudioElement | null = null
let objectUrl: string | null = null
let turn = 0
const listeners = new Set<() => void>()
/** The voice bubbles on screen, by message id. */
const bubbles = new Map<string, PlayableVoice>()

function emit(next?: VoicePlaybackState): void {
  if (next) state = next
  for (const listener of [...listeners]) listener()
}

export function subscribeVoicePlayback(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
export const getVoicePlaybackState = (): VoicePlaybackState => state

function heardIds(): Set<string> {
  if (heard) return heard
  let stored: unknown = null
  try { stored = JSON.parse(window.localStorage.getItem(HEARD_KEY) ?? '[]') } catch { /* starts empty */ }
  heard = new Set(Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string') : [])
  return heard
}
export function isVoiceMessageHeard(messageId: string): boolean {
  return typeof window === 'undefined' || heardIds().has(messageId)
}
function markHeard(messageId: string): void {
  const ids = heardIds()
  if (ids.has(messageId)) return
  ids.add(messageId)
  heard = new Set([...ids].slice(-HEARD_MAX))
  try { window.localStorage.setItem(HEARD_KEY, JSON.stringify([...heard])) } catch { /* only until the app closes */ }
}

/**
 * A voice bubble is on screen. When it goes (the room is left, or the message
 * was unsent) its playback ends, unless the same message is drawn again at
 * once: its bubble is a new one when its words arrive.
 */
export function registerVoiceBubble(voice: PlayableVoice): () => void {
  bubbles.set(voice.messageId, voice)
  return () => {
    if (bubbles.get(voice.messageId) !== voice) return
    bubbles.delete(voice.messageId)
    setTimeout(() => { if (state.messageId === voice.messageId && !bubbles.has(voice.messageId)) stopVoicePlayback() }, 0)
  }
}

/** The next voice message someone else sent after this one that was not heard yet. */
export function nextUnheardVoice(current: PlayableVoice, all: Iterable<PlayableVoice>, isHeard: (id: string) => boolean): PlayableVoice | null {
  let next: PlayableVoice | null = null
  for (const voice of all) {
    if (voice.own || voice.conversationId !== current.conversationId || voice.createdAtMs <= current.createdAtMs || isHeard(voice.messageId)) continue
    if (!next || voice.createdAtMs < next.createdAtMs) next = voice
  }
  return next
}

export function stopVoicePlayback(): void {
  turn += 1
  if (audio) { audio.onended = null; audio.onerror = null; audio.pause(); audio.removeAttribute('src') }
  if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null }
  if (state.messageId) emit({ messageId: null, status: 'idle' })
}

/** Plays a voice message, or stops it when it is the one playing. False when it could not be played. */
export async function toggleVoicePlayback(voice: PlayableVoice): Promise<boolean> {
  if (state.messageId === voice.messageId) { stopVoicePlayback(); return true }
  stopVoicePlayback()
  const mine = turn
  const followOn = !voice.own && !isVoiceMessageHeard(voice.messageId)
  emit({ messageId: voice.messageId, status: 'loading' })
  try {
    const response = await fetch(voice.src)
    if (!response.ok) throw new Error('voice_load_failed')
    const blob = await response.blob()
    if (mine !== turn) return true
    objectUrl = URL.createObjectURL(blob)
    audio ??= new Audio()
    audio.src = objectUrl
    audio.onended = () => {
      if (mine !== turn) return
      const next = followOn ? nextUnheardVoice(voice, bubbles.values(), isVoiceMessageHeard) : null
      stopVoicePlayback()
      if (next) void toggleVoicePlayback(next)
    }
    audio.onerror = () => { if (mine === turn) stopVoicePlayback() }
    await audio.play()
    if (mine !== turn) return true
    if (!voice.own) markHeard(voice.messageId)
    emit({ messageId: voice.messageId, status: 'playing' })
    return true
  } catch {
    if (mine !== turn) return true
    stopVoicePlayback()
    return false
  }
}
