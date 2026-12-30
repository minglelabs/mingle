'use client'

import { ArrowUp, Clock, Hand, X } from 'lucide-react'
import FlagEmoji from '@/components/flag-emoji'
import { countryFlagEmoji } from '@/lib/nationality'

export type VoiceListener = {
  userId: string
  name: string | null
  image: string | null
  /** 국적 for the flag on the photo. None = no flag. */
  country?: string | null
  handRaised: boolean
  /** Asked up by the host, no answer yet. */
  invited?: boolean
  inviteResult?: 'declined' | 'missed'
  /** Shown listening, not connected to the call: nobody to invite. */
  away?: boolean
}

/** The small flag at the lower left of a small round photo (owner, 2026-12-30), as on the seats. */
export function SmallFaceFlag({ country }: { country?: string | null }) {
  if (!country) return null
  return (
    <span aria-hidden="true" data-qa="voice-listener-flag" className="pointer-events-none absolute -bottom-0.5 -left-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-white px-[1.5px] ring-1 ring-amber-100">
      <FlagEmoji emoji={countryFlagEmoji(country)} className="text-[9px] leading-none" />
    </span>
  )
}

/**
 * Somebody who only listens, in the voice room's stage and in an open chat
 * room's panel. The face opens their profile, for the host too; the host asks
 * them up with the button under it (owner, 2026-12-30: "작은 프로필 누르면 프로필
 * 볼수있게 하고 스테이지 초대는 좀 다르게 누를 수 있게").
 */
export default function VoiceListenerItem(props: {
  qa: 'voice-room' | 'voice-stage'
  listener: VoiceListener
  isMe: boolean
  /** This viewer is the host. */
  isHost: boolean
  busy: boolean
  labels: { listening: string; toStage: string; invited: string; inviteShort: string; hand?: string }
  onInvite: (userId: string) => void
  onOpenProfile?: (userId: string) => void
}) {
  const { listener, labels, qa } = props
  const canInvite = props.isHost && !props.isMe && !listener.away
  const inviteLabel = listener.invited ? labels.invited : labels.toStage
  const InviteIcon = listener.inviteResult ? X : listener.invited ? Clock : ArrowUp
  return (
    <span className="flex shrink-0 flex-col items-center">
      <button
        type="button"
        data-qa={`${qa}-listener`}
        aria-label={listener.name || labels.listening}
        disabled={props.isMe || !props.onOpenProfile}
        onClick={() => props.onOpenProfile?.(listener.userId)}
        className="relative inline-flex h-10 w-10 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
      >
        <span className="inline-flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-amber-100 text-[0.8rem] font-bold text-amber-800">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {listener.image ? <img src={listener.image} alt="" className="h-full w-full object-cover" /> : (Array.from((listener.name || '').trim())[0] ?? '?').toUpperCase()}
        </span>
        <SmallFaceFlag country={listener.country} />
        {listener.handRaised ? (
          <span data-qa={`${qa}-hand`} aria-label={labels.hand} className="absolute -right-1 -top-1 inline-flex h-[18px] w-[18px] items-center justify-center rounded-full bg-amber-400 text-white ring-2 ring-white">
            <Hand size={10} strokeWidth={2.6} />
          </span>
        ) : null}
      </button>
      {canInvite ? (
        <button
          type="button"
          data-qa={`${qa}-invite`}
          data-invited={listener.invited ? '1' : '0'}
          data-invite-result={listener.inviteResult}
          aria-label={`${inviteLabel}: ${listener.name || ''}`}
          title={inviteLabel}
          disabled={props.busy}
          onClick={() => props.onInvite(listener.userId)}
          className="group -mb-1 flex min-h-9 min-w-12 items-center justify-center px-0.5 disabled:opacity-50"
        >
          <span className={`inline-flex h-6 items-center gap-0.5 whitespace-nowrap rounded-full px-2 text-[0.68rem] font-bold text-white ${listener.inviteResult ? 'bg-rose-500' : listener.invited ? 'bg-slate-400' : 'bg-emerald-500 group-active:bg-emerald-600'}`}>
            <InviteIcon size={11} strokeWidth={3} aria-hidden="true" />
            {labels.inviteShort}
          </span>
        </button>
      ) : null}
    </span>
  )
}
