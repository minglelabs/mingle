'use client'
import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { buildClientApiPath } from '@/lib/api-contract'
import { resolveVoiceMessageCopy } from '@/i18n/voice-message-copy'
import { voiceMessageBubbleWidthPx, voiceMessageSeconds, type VoiceMessage } from '@/lib/voice-message'
import { getVoicePlaybackState, isVoiceMessageHeard, registerVoiceBubble, stopVoicePlayback, subscribeVoicePlayback, toggleVoicePlayback, type PlayableVoice } from '@/lib/voice-message-player'
import CopyableBubbleSurface from './CopyableBubbleSurface'

const VoiceMessageSrc = createContext<((message: VoiceMessage) => string) | null>(null)
/** Where recordings are loaded from; the staff inbox has its own address, as for photos. */
export const VoiceMessageSrcProvider = VoiceMessageSrc.Provider

const IDLE = { messageId: null, status: 'idle' } as const

/** WeChat's sound mark: a dot and two arcs, which light up in turn while it plays. */
function SoundMark({ playing }: { playing: boolean }) {
  const arc = (index: number) => ({ animation: playing ? `voice-message-arc 1.2s steps(1) ${index * 0.3}s infinite` : undefined })
  return (
    <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <style>{'@keyframes voice-message-arc{0%{opacity:1}75%{opacity:.15}}'}</style>
      <circle cx="4.5" cy="10" r="1.4" fill="currentColor" stroke="none" />
      <path d="M8.6 6.4a5.1 5.1 0 0 1 0 7.2" style={arc(1)} />
      <path d="M12.4 3.4a9.3 9.3 0 0 1 0 13.2" style={arc(2)} />
    </svg>
  )
}

export default function VoiceMessageBubble({ message, createdAtMs, isOwnMessage, locale }: {
  message: VoiceMessage
  createdAtMs: number
  isOwnMessage: boolean
  locale: string
}) {
  const copy = resolveVoiceMessageCopy(locale)
  const resolveSrc = useContext(VoiceMessageSrc)
  const playback = useSyncExternalStore(subscribeVoicePlayback, getVoicePlaybackState, () => IDLE)
  const heard = useSyncExternalStore(subscribeVoicePlayback, () => isVoiceMessageHeard(message.messageId), () => true)
  const { conversationId, messageId, durationMs } = message
  const voice = useMemo<PlayableVoice>(() => ({
    conversationId,
    messageId,
    createdAtMs,
    own: isOwnMessage,
    src: resolveSrc?.({ conversationId, messageId, durationMs })
      ?? buildClientApiPath(`/conversations/${encodeURIComponent(conversationId)}/voice-messages/${encodeURIComponent(messageId)}`),
  }), [conversationId, createdAtMs, durationMs, isOwnMessage, messageId, resolveSrc])
  useEffect(() => registerVoiceBubble(voice), [voice])
  // Leaving the room (or the sender unsending it) ends its playback.
  useEffect(() => () => { if (getVoicePlaybackState().messageId === messageId) stopVoicePlayback() }, [messageId])
  const toggle = useCallback(() => {
    void toggleVoicePlayback(voice).then((ok) => { if (!ok) toast(copy.playFailed) })
  }, [copy.playFailed, voice])

  const status = playback.messageId === messageId ? playback.status : 'idle'
  const seconds = voiceMessageSeconds(durationMs)
  return (
    <div className={`flex min-w-0 items-center gap-1.5 ${isOwnMessage ? 'flex-row-reverse' : ''}`}>
      <CopyableBubbleSurface
        text=""
        onActivate={toggle}
        role="button"
        aria-label={`${status === 'playing' ? copy.pause : copy.play}, ${seconds}″`}
        aria-pressed={status === 'playing'}
        data-voice-message={messageId}
        data-voice-message-status={status}
        style={{ width: voiceMessageBubbleWidthPx(durationMs) }}
        className={`flex h-10 max-w-full shrink cursor-pointer items-center gap-1.5 rounded-2xl border border-gray-200 px-3 text-slate-700 shadow-sm active:opacity-70 ${
          isOwnMessage ? 'flex-row-reverse rounded-ss-2xl bg-amber-50/80' : 'rounded-ss-none bg-white'
        }`}
      >
        <span className={`inline-flex ${isOwnMessage ? '-scale-x-100 rtl:scale-x-100' : 'rtl:-scale-x-100'}`}>
          {status === 'loading' ? <Loader2 className="h-5 w-5 animate-spin text-slate-400" aria-hidden="true" /> : <SoundMark playing={status === 'playing'} />}
        </span>
        <span className="text-[15px] tabular-nums" aria-hidden="true">{seconds}″</span>
      </CopyableBubbleSurface>
      {!isOwnMessage && !heard ? <span data-voice-message-unheard aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-red-500" /> : null}
    </div>
  )
}
