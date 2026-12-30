'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2, RotateCcw, X } from 'lucide-react'
import { toast } from 'sonner'
import { resolveVoiceMessageCopy } from '@/i18n/voice-message-copy'
import { buildClientApiPath } from '@/lib/api-contract'
import type { MessageReplyReference } from '@/lib/message-reply'
import { voiceMessageBubbleWidthPx, voiceMessageSeconds } from '@/lib/voice-message'
import type { VoiceRecording } from '@/lib/voice-message-recorder'
import { createImageClientMessageId } from './image-client-message-id'
import { MessageReplyQuote } from './MessageReply'

const SEND_TIMEOUT_MS = 45_000
/** The stored message takes the bubble's place; if the room never shows it, the bubble goes after this long. */
const SENT_KEEP_MS = 10_000

/** `replyTo`: the message it answers; it stays with the recording, so one sent again is still a reply. */
type OutgoingVoice = { id: string; conversationId: string; recording: VoiceRecording; replyTo: MessageReplyReference | null; status: 'sending' | 'sent' | 'failed' }

export async function uploadVoiceMessage({ id, conversationId, recording, replyTo }: Omit<OutgoingVoice, 'status'>): Promise<void> {
  const body = new FormData()
  body.set('file', new File([recording.wav], 'voice.wav', { type: 'audio/wav' }))
  body.set('clientMessageId', id)
  if (replyTo) body.set('replyToId', replyTo.id)
  const response = await fetch(buildClientApiPath(`/conversations/${encodeURIComponent(conversationId)}/voice-messages`), { method: 'POST', body, signal: AbortSignal.timeout?.(SEND_TIMEOUT_MS) })
  if (!response.ok) throw new Error('voice_send_failed')
}

/** The ones to draw: this room's, without those whose stored message is already there (it has the same id). */
export function outgoingVoicesToShow<T extends { id: string; conversationId: string }>(voices: readonly T[], conversationId: string | null | undefined, storedIds: ReadonlySet<string>): T[] {
  return voices.filter((voice) => voice.conversationId === conversationId && !storedIds.has(voice.id))
}

/**
 * Voice messages on their way: each has its bubble in the room from the tap on
 * send, before the server has it. One that failed keeps its recording and can
 * be sent again; the same id never makes two messages.
 */
export function useOutgoingVoiceMessages({ locale, onSent }: { locale: string; onSent: () => void }) {
  const [voices, setVoices] = useState<OutgoingVoice[]>([])
  const mounted = useRef(true)
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>())
  const latest = useRef({ onSent, locale })
  useEffect(() => { latest.current = { onSent, locale } }, [locale, onSent])
  useEffect(() => {
    mounted.current = true
    const pending = timers.current
    return () => { mounted.current = false; for (const timer of pending) clearTimeout(timer) }
  }, [])

  const deliverRef = useRef<(voice: OutgoingVoice) => void>(() => {})
  const discard = useCallback((id: string) => setVoices((current) => current.filter((voice) => voice.id !== id)), [])
  const deliver = useCallback((voice: OutgoingVoice) => {
    const mark = (status: OutgoingVoice['status']) => setVoices((current) => [...current.filter((other) => other.id !== voice.id), { ...voice, status }])
    if (mounted.current) mark('sending')
    uploadVoiceMessage(voice).then(() => {
      if (!mounted.current) return
      setVoices((current) => current.map((other) => other.id === voice.id ? { ...other, status: 'sent' } : other))
      latest.current.onSent()
      const timer = setTimeout(() => { timers.current.delete(timer); discard(voice.id) }, SENT_KEEP_MS)
      timers.current.add(timer)
    }).catch(() => {
      if (mounted.current) { setVoices((current) => current.map((other) => other.id === voice.id ? { ...other, status: 'failed' } : other)); return }
      // The room was left: its bubble is gone, so the notice carries the way to send it.
      const copy = resolveVoiceMessageCopy(latest.current.locale)
      toast(copy.failed, { duration: 15_000, action: { label: copy.retry, onClick: () => deliverRef.current(voice) } })
    })
  }, [discard])
  useEffect(() => { deliverRef.current = deliver }, [deliver])
  const send = useCallback((conversationId: string, recording: VoiceRecording, replyTo: MessageReplyReference | null) => {
    deliver({ id: createImageClientMessageId().replace(/^image-/, 'voice-'), conversationId, recording, replyTo, status: 'sending' })
  }, [deliver])
  return { voices, send, retry: deliver, discard }
}

export function OutgoingVoiceMessageRows({ voices, locale, onRetry, onDiscard }: {
  voices: readonly OutgoingVoice[]
  locale: string
  onRetry: (voice: OutgoingVoice) => void
  onDiscard: (id: string) => void
}) {
  const copy = resolveVoiceMessageCopy(locale)
  return voices.map((voice) => (
    <div key={voice.id} data-qa="outgoing-voice-message" data-status={voice.status} className="mt-1.5 flex flex-col items-end gap-1 px-2.5">
      {voice.replyTo ? <MessageReplyQuote reference={voice.replyTo} align="right" /> : null}
      <div
        style={{ minWidth: voiceMessageBubbleWidthPx(voice.recording.durationMs) }}
        className={`flex h-10 items-center justify-end gap-2 rounded-2xl border px-3 text-[15px] tabular-nums text-slate-700 shadow-sm ${voice.status === 'failed' ? 'border-red-200 bg-red-50' : 'border-gray-200 bg-amber-50/80'}`}
      >
        <span aria-hidden="true">{voiceMessageSeconds(voice.recording.durationMs)}″</span>
        {voice.status === 'failed' ? null : <Loader2 size={18} className="animate-spin text-slate-400" aria-hidden="true" />}
      </div>
      {voice.status === 'failed' ? (
        <div role="status" className="flex max-w-full items-center gap-1 text-[12px] text-red-500">
          <span className="min-w-0 truncate">{copy.failed}</span>
          <button type="button" data-qa="outgoing-voice-retry" onClick={() => onRetry(voice)} className="inline-flex min-h-11 shrink-0 items-center gap-1 px-2 font-semibold underline">
            <RotateCcw size={13} aria-hidden="true" />{copy.retry}
          </button>
          <button type="button" data-qa="outgoing-voice-discard" aria-label={copy.cancel} onClick={() => onDiscard(voice.id)} className="inline-flex h-11 w-9 shrink-0 items-center justify-center text-gray-400">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      ) : (
        <span role="status" className="text-[11px] text-slate-400">{copy.sending}</span>
      )}
    </div>
  ))
}
