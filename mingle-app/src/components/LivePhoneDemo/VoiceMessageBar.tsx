'use client'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Loader2, Mic, Pause, X } from 'lucide-react'
import { toast } from 'sonner'
import { resolveVoiceMessageCopy } from '@/i18n/voice-message-copy'
import { VOICE_MESSAGE_MAX_MS, VOICE_MESSAGE_MIN_MS } from '@/lib/voice-message'
import { startVoiceRecorder, type VoiceRecorder, type VoiceRecording } from '@/lib/voice-message-recorder'
import { getVoicePlaybackState, stopVoicePlayback, subscribeVoicePlayback } from '@/lib/voice-message-player'

/** More than any phone is wide: the newest ones show, the rest are cut off. */
const BARS = 64
const COUNTDOWN_FROM_S = 10

function vibrate(ms: number): void {
  try { navigator.vibrate?.(ms) } catch { /* not on this phone */ }
}

export function formatVoiceClock(ms: number): string {
  const seconds = Math.floor(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/**
 * A voice message being recorded, after HelloTalk (owner, 2026-12-30: holding
 * a second button down was hard). It takes the message box's place and records
 * from the tap that opened it: × throws it away, the pill pauses and goes on,
 * the arrow sends it. Orange with a moving wave while it hears, gray when paused.
 *
 * It never sends by itself: at a minute it stops and waits for the arrow, and
 * with the app in the background it pauses.
 */
export default function VoiceMessageBar({ locale, sendLabel, onSend, onClose }: {
  locale: string
  sendLabel: string
  onSend: (recording: VoiceRecording) => void
  /** Back to the message box; the recording is gone or handed to `onSend`. */
  onClose: () => void
}) {
  const copy = resolveVoiceMessageCopy(locale)
  const [phase, setPhase] = useState<'starting' | 'recording' | 'paused'>('starting')
  const [levels, setLevels] = useState<number[]>(() => Array(BARS).fill(0))
  const [elapsedMs, setElapsedMs] = useState(0)
  const recorder = useRef<VoiceRecorder | null>(null)
  const resuming = useRef(false)
  const refused = useRef(() => {})
  useEffect(() => { refused.current = () => { toast(copy.noMicrophone); onClose() } }, [copy.noMicrophone, onClose])

  // Before paint, so it still runs inside the tap: iPhones only let a tap start sound.
  useLayoutEffect(() => {
    const abort = new AbortController()
    stopVoicePlayback()
    startVoiceRecorder({
      signal: abort.signal,
      onLevel: (level) => setLevels((previous) => [...previous.slice(1), level]),
    }).then((started) => {
      if (abort.signal.aborted) { started.cancel(); return }
      recorder.current = started
      setPhase('recording')
      vibrate(15)
    }).catch(() => { if (!abort.signal.aborted) refused.current() })
    return () => {
      abort.abort()
      recorder.current?.cancel()
      recorder.current = null
    }
  }, [])

  const pause = useCallback(() => {
    if (!recorder.current) return
    recorder.current.pause()
    setPhase('paused')
  }, [])

  const resume = () => {
    const current = recorder.current
    if (!current || resuming.current) return
    resuming.current = true
    stopVoicePlayback()
    current.resume()
      .then(() => { if (recorder.current === current) { setPhase('recording'); vibrate(8) } })
      // What was said so far can still be sent.
      .catch(() => { if (recorder.current === current) toast(copy.noMicrophone) })
      .finally(() => { resuming.current = false })
  }

  // The clock is what was really recorded, not the time since the tap.
  useEffect(() => {
    if (phase !== 'recording') return
    const timer = setInterval(() => {
      const elapsed = recorder.current?.elapsedMs() ?? 0
      setElapsedMs(elapsed)
      if (elapsed >= VOICE_MESSAGE_MAX_MS) { pause(); vibrate(30) }
    }, 100)
    return () => clearInterval(timer)
  }, [pause, phase])

  // Out of the app, or another voice message played: nothing of that belongs in it.
  useEffect(() => {
    const hidden = () => { if (document.hidden) pause() }
    document.addEventListener('visibilitychange', hidden)
    const unsubscribe = subscribeVoicePlayback(() => { if (getVoicePlaybackState().status !== 'idle') pause() })
    return () => { document.removeEventListener('visibilitychange', hidden); unsubscribe() }
  }, [pause])

  const full = elapsedMs >= VOICE_MESSAGE_MAX_MS
  const sendable = elapsedMs >= VOICE_MESSAGE_MIN_MS
  const send = () => {
    const current = recorder.current
    if (!current) return
    // Still recording: the next second may be what they wanted to say.
    if (current.elapsedMs() < VOICE_MESSAGE_MIN_MS) { toast(copy.tooShort); return }
    const recording = current.finish()
    recorder.current = null
    vibrate(15)
    if (recording) onSend(recording)
    onClose()
  }

  const secondsLeft = Math.max(1, Math.ceil((VOICE_MESSAGE_MAX_MS - elapsedMs) / 1000))
  const counting = phase === 'recording' && secondsLeft <= COUNTDOWN_FROM_S
  const stateLabel = phase === 'starting' ? copy.starting : phase === 'paused' ? copy.paused : copy.recording
  return (
    <div data-qa="voice-message-bar" data-state={phase} className="flex select-none items-center gap-1.5" style={{ WebkitTouchCallout: 'none' }}>
      <button
        type="button"
        data-qa="voice-message-cancel"
        aria-label={copy.cancel}
        onClick={onClose}
        className="-ms-1.5 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-gray-700 active:scale-95"
      >
        <X size={24} strokeWidth={2.2} aria-hidden="true" />
      </button>
      <div
        data-qa="voice-message-pill"
        className={`flex h-11 min-w-0 flex-1 items-center rounded-full pe-4 text-white transition-colors duration-150 ${
          phase === 'recording' ? 'bg-gradient-to-r from-amber-400 to-orange-500' : 'bg-gray-400'
        }`}
      >
        {phase === 'starting' ? (
          <span className="inline-flex h-11 w-12 shrink-0 items-center justify-center"><Loader2 size={19} className="animate-spin" aria-hidden="true" /></span>
        ) : (
          <button
            type="button"
            data-qa="voice-message-pause"
            aria-label={phase === 'recording' ? copy.pause : copy.resume}
            disabled={full}
            onClick={phase === 'recording' ? pause : resume}
            className="inline-flex h-11 w-12 shrink-0 items-center justify-center rounded-full active:scale-95 disabled:opacity-40"
          >
            {phase === 'recording'
              ? <Pause size={20} strokeWidth={1.5} className="fill-current" aria-hidden="true" />
              : <Mic size={21} strokeWidth={2.2} aria-hidden="true" />}
          </button>
        )}
        <span role="status" className="sr-only">{stateLabel}</span>
        {phase === 'starting' || counting ? (
          <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">
            {counting ? copy.secondsLeft.replace('{n}', String(secondsLeft)) : copy.starting}
          </span>
        ) : (
          <span dir="ltr" className={`flex h-7 min-w-0 flex-1 items-center justify-end gap-[3px] overflow-hidden ${phase === 'paused' ? 'opacity-60' : ''}`} aria-hidden="true">
            {levels.map((level, index) => (
              <span key={index} className="w-[3px] shrink-0 rounded-full bg-white" style={{ height: 4 + level * 22 }} />
            ))}
          </span>
        )}
        <span data-qa="voice-message-clock" className="shrink-0 ps-3 text-[15px] font-semibold tabular-nums" aria-hidden="true">{formatVoiceClock(elapsedMs)}</span>
      </div>
      <button
        type="button"
        data-qa="voice-message-send"
        aria-label={sendLabel}
        aria-disabled={!sendable}
        onClick={send}
        className={`-me-1.5 inline-flex h-11 w-11 shrink-0 items-center justify-center active:scale-95 ${sendable ? '' : 'opacity-40'}`}
      >
        <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-amber-400 to-orange-500 text-white">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 18.5V6.5" />
            <path d="M7.75 10.75L12 6.5l4.25 4.25" />
          </svg>
        </span>
      </button>
    </div>
  )
}
