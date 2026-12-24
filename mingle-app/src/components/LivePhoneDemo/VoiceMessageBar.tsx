'use client'
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { Check, CircleAlert, Keyboard, Loader2, Mic, X } from 'lucide-react'
import { toast } from 'sonner'
import { buildClientApiPath } from '@/lib/api-contract'
import { resolveVoiceMessageCopy } from '@/i18n/voice-message-copy'
import { VOICE_MESSAGE_MAX_MS, VOICE_MESSAGE_MIN_MS } from '@/lib/voice-message'
import { askVoiceMicrophone, startVoiceRecorder, type VoiceRecorder, type VoiceRecording } from '@/lib/voice-message-recorder'
import { stopVoicePlayback } from '@/lib/voice-message-player'
import { createImageClientMessageId } from './image-client-message-id'

const BARS = 27
/** The lit area at the bottom of the screen: a finger let go inside it sends, above it cancels. */
const SEND_ZONE_PX = 150
const COUNTDOWN_FROM_S = 10
const TOO_SHORT_NOTICE_MS = 900
/** "Keep holding" stays this long into the recording: the words on the button are under the dimmed screen, and people let go at once. */
const KEEP_HOLDING_S = 2
const SENT_NOTICE_MS = 1_600
const FAILED_NOTICE_MS = 4_000
const BAR_COLORS = {
  idle: 'border-gray-200 bg-gray-50 text-gray-800',
  starting: 'border-gray-300 bg-gray-300 text-gray-700',
  recording: 'border-[#7fd957] bg-[#95ec69] text-black/80',
  sending: 'border-blue-500 bg-blue-500 text-white',
  sent: 'border-emerald-500 bg-emerald-500 text-white',
  failed: 'border-red-500 bg-red-500 text-white',
}
const SEND_TIMEOUT_MS = 45_000

type Hold = { abort: AbortController; recorder: VoiceRecorder | null; startedAt: number; pointerId: number; cancelling: boolean }

export function isVoiceCancelPoint(clientY: number, viewportHeight: number): boolean {
  return clientY < viewportHeight - SEND_ZONE_PX
}

function vibrate(ms: number): void {
  try { navigator.vibrate?.(ms) } catch { /* not on this phone */ }
}

async function upload(conversationId: string, recording: VoiceRecording, clientMessageId: string): Promise<void> {
  const body = new FormData()
  body.set('file', new File([recording.wav], 'voice.wav', { type: 'audio/wav' }))
  body.set('clientMessageId', clientMessageId)
  const response = await fetch(buildClientApiPath(`/conversations/${encodeURIComponent(conversationId)}/voice-messages`), { method: 'POST', body, signal: AbortSignal.timeout?.(SEND_TIMEOUT_MS) })
  if (!response.ok) throw new Error('voice_send_failed')
}

/**
 * The voice message bar, after WeChat: it takes the text box's place with one
 * wide "hold to talk" button. While held, the screen dims and shows a green
 * bubble moving with the voice; letting go sends it, sliding up to the × first
 * cancels it.
 *
 * The lit area under the finger first says to keep holding, then that letting
 * go sends it (owner, 2026-12-25).
 *
 * Each state has its own color and words (owner, 2026-12-24: "지금 인식 되고
 * 있는지, 뗐을때 이제 안되는지가 약간 불명확"): gray while the microphone opens,
 * green with a red dot and a running clock while it records, red to cancel,
 * then on the button blue while it is sent, green once sent, red when it failed.
 */
export default function VoiceMessageBar({ conversationId, locale, onSent, onClose }: {
  conversationId: string
  locale: string
  onSent: () => void
  /** The keyboard button: back to the usual bar. */
  onClose: () => void
}) {
  const copy = resolveVoiceMessageCopy(locale)
  const [phase, setPhase] = useState<'idle' | 'starting' | 'recording' | 'too_short'>('idle')
  const [cancelling, setCancelling] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState(VOICE_MESSAGE_MAX_MS / 1000)
  const [levels, setLevels] = useState<number[]>(() => Array(BARS).fill(0))
  const [seconds, setSeconds] = useState(0)
  const [sending, setSending] = useState(0)
  const [result, setResult] = useState<'sent' | 'failed' | null>(null)
  const resultTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const hold = useRef<Hold | null>(null)
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mounted = useRef(true)

  const send = useCallback((recording: VoiceRecording, clientMessageId = createImageClientMessageId().replace(/^image-/, 'voice-')) => {
    const show = (next: 'sent' | 'failed') => {
      if (!mounted.current) return
      if (resultTimer.current) clearTimeout(resultTimer.current)
      setResult(next)
      resultTimer.current = setTimeout(() => setResult(null), next === 'sent' ? SENT_NOTICE_MS : FAILED_NOTICE_MS)
    }
    setSending((count) => count + 1)
    upload(conversationId, recording, clientMessageId)
      .then(() => { show('sent'); onSent() })
      // The recording is kept in the notice: the same id never sends it twice.
      .catch(() => { show('failed'); toast(copy.failed, { duration: 15_000, action: { label: copy.retry, onClick: () => send(recording, clientMessageId) } }) })
      .finally(() => { if (mounted.current) setSending((count) => count - 1) })
  }, [conversationId, copy.failed, copy.retry, onSent])

  const end = useCallback((outcome: 'release' | 'cancel') => {
    const current = hold.current
    if (!current) return
    hold.current = null
    current.abort.abort()
    setCancelling(false)
    if (outcome === 'cancel' || current.cancelling) {
      current.recorder?.cancel()
      setPhase('idle')
      return
    }
    const recording = current.recorder?.finish() ?? null
    if (!recording || recording.durationMs < VOICE_MESSAGE_MIN_MS) {
      setPhase('too_short')
      noticeTimer.current = setTimeout(() => setPhase('idle'), TOO_SHORT_NOTICE_MS)
      return
    }
    setPhase('idle')
    vibrate(15)
    send(recording)
  }, [send])

  const start = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (hold.current || (event.pointerType === 'mouse' && event.button !== 0)) return
    event.preventDefault()
    try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* the window listeners follow it anyway */ }
    if (noticeTimer.current) clearTimeout(noticeTimer.current)
    stopVoicePlayback()
    const mine: Hold = { abort: new AbortController(), recorder: null, startedAt: 0, pointerId: event.pointerId, cancelling: false }
    hold.current = mine
    setLevels(Array(BARS).fill(0))
    setSecondsLeft(VOICE_MESSAGE_MAX_MS / 1000)
    setSeconds(0)
    setResult(null)
    setPhase('starting')
    startVoiceRecorder({
      signal: mine.abort.signal,
      onLevel: (level) => { if (hold.current === mine) setLevels((previous) => [...previous.slice(1), level]) },
    }).then((recorder) => {
      if (hold.current !== mine) { recorder.cancel(); return }
      mine.recorder = recorder
      mine.startedAt = Date.now()
      setPhase('recording')
      vibrate(15)
    }).catch(() => {
      if (hold.current !== mine) return
      hold.current = null
      setPhase('idle')
      toast(copy.noMicrophone)
    })
  }

  const held = phase === 'starting' || phase === 'recording'
  // On the window, not the button: the dimmed screen lies over the button.
  useEffect(() => {
    if (!held) return
    const move = (event: PointerEvent) => {
      const current = hold.current
      if (!current || event.pointerId !== current.pointerId) return
      const next = isVoiceCancelPoint(event.clientY, window.innerHeight)
      if (next === current.cancelling) return
      current.cancelling = next
      setCancelling(next)
      vibrate(8)
    }
    const up = (event: PointerEvent) => { if (event.pointerId === hold.current?.pointerId) end('release') }
    const drop = () => end('cancel')
    const hidden = () => { if (document.hidden) end('cancel') }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', drop)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', drop)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [end, held])

  // At a minute it is sent as it is, like WeChat.
  useEffect(() => {
    if (phase !== 'recording') return
    const timer = setInterval(() => {
      const left = VOICE_MESSAGE_MAX_MS - (Date.now() - (hold.current?.startedAt ?? Date.now()))
      setSecondsLeft(Math.max(0, Math.ceil(left / 1000)))
      setSeconds(Math.floor((VOICE_MESSAGE_MAX_MS - left) / 1000))
      if (left <= 0) end('release')
    }, 200)
    return () => clearInterval(timer)
  }, [end, phase])

  // The system's microphone question comes when the bar opens, not under the first hold.
  const noMicrophoneRef = useRef(copy.noMicrophone)
  useEffect(() => {
    mounted.current = true
    let live = true
    void askVoiceMicrophone().then((allowed) => { if (live && !allowed) toast(noMicrophoneRef.current) })
    return () => {
      live = false
      mounted.current = false
      if (noticeTimer.current) clearTimeout(noticeTimer.current)
      if (resultTimer.current) clearTimeout(resultTimer.current)
      const current = hold.current
      hold.current = null
      current?.abort.abort()
      current?.recorder?.cancel()
    }
  }, [])

  const barState = held ? phase : sending > 0 ? 'sending' : result ?? 'idle'
  const counting = phase === 'recording' && secondsLeft <= COUNTDOWN_FROM_S
  return (
    <div data-qa="voice-message-bar" className="flex items-center gap-2">
      <button
        type="button"
        data-qa="voice-message-keyboard"
        aria-label={copy.keyboard}
        onClick={onClose}
        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-gray-600 active:scale-95"
      >
        <Keyboard size={23} strokeWidth={2} />
      </button>
      <button
        type="button"
        data-qa="voice-message-hold"
        onPointerDown={start}
        onContextMenu={(event) => event.preventDefault()}
        data-state={barState}
        className={`flex h-10 min-w-0 flex-1 select-none items-center justify-center gap-2 rounded-lg border px-3 text-[15px] font-semibold transition-colors duration-150 ${BAR_COLORS[barState]}`}
        style={{ touchAction: 'none', WebkitTouchCallout: 'none', WebkitUserSelect: 'none' }}
      >
        {barState === 'sending' ? <Loader2 size={17} className="shrink-0 animate-spin" aria-hidden="true" />
          : barState === 'sent' ? <Check size={18} strokeWidth={2.8} className="shrink-0" aria-hidden="true" />
            : barState === 'failed' ? <CircleAlert size={17} className="shrink-0" aria-hidden="true" />
              : <Mic size={17} className="shrink-0" aria-hidden="true" />}
        <span role="status" className="truncate">
          {barState === 'sending' ? copy.sending : barState === 'sent' ? copy.sent : barState === 'failed' ? copy.failed
            : barState === 'recording' ? copy.recording : barState === 'starting' ? copy.starting : copy.holdToTalk}
        </span>
      </button>
      {phase !== 'idle' && typeof document !== 'undefined' ? createPortal(
        <div data-qa="voice-message-overlay" data-cancelling={cancelling || undefined} className="fixed inset-0 z-[10020] select-none bg-black/60" style={{ touchAction: 'none' }}>
          {phase === 'too_short' ? (
            <div className="absolute inset-0 flex items-center justify-center">
              <div role="status" className="rounded-xl bg-black/75 px-5 py-4 text-[15px] font-medium text-white">{copy.tooShort}</div>
            </div>
          ) : (
            <>
              <div className="absolute inset-x-0 flex flex-col items-center gap-3" style={{ bottom: SEND_ZONE_PX + 170 }}>
                <div role="status" data-qa="voice-message-state" className="flex h-8 items-center gap-2 rounded-full bg-black/55 px-4 text-[15px] font-semibold text-white">
                  {phase === 'starting' ? copy.starting : cancelling ? copy.releaseToCancel : (
                    <>
                      <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" aria-hidden="true" />
                      {copy.recording}
                      <span className="tabular-nums" aria-hidden="true">{`0:${String(seconds).padStart(2, '0')}`}</span>
                    </>
                  )}
                </div>
                <div className={`relative flex h-[76px] items-center justify-center rounded-2xl transition-all duration-150 ${cancelling ? 'w-[110px] bg-[#fa5151]' : phase === 'starting' ? 'w-[210px] bg-gray-300' : 'w-[210px] bg-[#95ec69]'}`}>
                  {counting ? (
                    <span role="status" className="px-3 text-center text-[15px] font-semibold text-black/70">{copy.secondsLeft.replace('{n}', String(secondsLeft))}</span>
                  ) : phase === 'starting' ? (
                    <Loader2 size={22} className="animate-spin text-black/40" aria-hidden="true" />
                  ) : (
                    <span className="flex h-8 items-center gap-[2.5px]" aria-hidden="true">
                      {(cancelling ? levels.slice(-11) : levels).map((level, index) => (
                        <span key={index} className="w-[2.5px] rounded-full bg-black/55" style={{ height: 5 + level * 27 }} />
                      ))}
                    </span>
                  )}
                  <span className={`absolute -bottom-[7px] h-4 w-4 rotate-45 rounded-[3px] ${cancelling ? 'bg-[#fa5151]' : phase === 'starting' ? 'bg-gray-300' : 'bg-[#95ec69]'}`} aria-hidden="true" />
                </div>
              </div>
              <div className="absolute inset-x-0 flex flex-col items-center gap-2" style={{ bottom: SEND_ZONE_PX + 24 }}>
                <span className="text-[13px] text-white/80">{copy.cancel}</span>
                <span className={`flex items-center justify-center rounded-full transition-all duration-150 ${cancelling ? 'h-[78px] w-[78px] bg-white text-gray-900' : 'h-[66px] w-[66px] bg-white/20 text-white'}`}>
                  <X size={28} strokeWidth={2.2} aria-hidden="true" />
                </span>
              </div>
              <div className="absolute inset-x-0 bottom-0 overflow-hidden" style={{ height: SEND_ZONE_PX }}>
                <div className={`absolute left-1/2 top-0 h-[420px] w-[170%] -translate-x-1/2 rounded-[50%] ${cancelling ? 'bg-[#4b4b4b]' : phase === 'starting' ? 'bg-gray-300' : 'bg-[#95ec69]'}`} />
                <div data-qa="voice-message-zone" className={`relative flex h-full items-center justify-center px-6 pb-3 text-center text-[16px] font-semibold ${cancelling ? 'text-white/50' : 'text-black/75'}`}>
                  {cancelling ? null : phase === 'starting' || seconds < KEEP_HOLDING_S ? copy.keepHolding : copy.releaseToSend}
                </div>
              </div>
            </>
          )}
        </div>,
        document.body,
      ) : null}
    </div>
  )
}
