'use client'

import { useEffect, useState } from 'react'
import { Loader2, UserRound } from 'lucide-react'
import OnBody from '@/components/on-body'
import ProfileNationalityBadge from '@/components/profile-nationality-badge'
import { groupInviteMutualOnlyMessage } from '@/i18n/group-invite-mutual-copy'
import { leftPersonCopy } from '@/i18n/left-person-copy'
import { resolveVoiceRoomInviteCopy } from '@/i18n/voice-room-invite-copy'
import { buildClientApiPath } from '@/lib/api-contract'
import { isNotMutualFollowRefusal, sendPassingFirstMessageGate } from '@/lib/first-message-send'
import { registerNativeBackHandler } from '@/lib/native-back-handler'

export type LeftPerson = {
  userId: string
  name: string
  image?: string | null
  country?: string | null
  /** The line they tapped: "<name> left". */
  line: string
}

/**
 * Behind "<name> left" (owner, 2026-12-30: "나갔습니다 메시지 누르면 모달띄워서
 * 프로필도 볼 수 있고 다시 초대하기 버튼도 띄워줘"). Somebody who is back in the room
 * meanwhile is not invited again.
 */
export default function LeftPersonDialog({ person, conversationId, uiLocale, canInvite, onOpenProfile, onClose }: {
  person: LeftPerson
  conversationId: string | null
  uiLocale: string
  canInvite: boolean
  onOpenProfile: (userId: string) => void
  onClose: () => void
}) {
  const copy = leftPersonCopy(uiLocale)
  const [state, setState] = useState<'idle' | 'busy' | 'added' | 'sent'>('idle')
  const [error, setError] = useState<string | null>(null)
  useEffect(() => registerNativeBackHandler(() => { onClose(); return true }, 100), [onClose])

  const invite = async () => {
    if (!conversationId || state !== 'idle') return
    setState('busy')
    setError(null)
    try {
      const response = await sendPassingFirstMessageGate(() => fetch(buildClientApiPath(`/conversations/${encodeURIComponent(conversationId)}/members`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inviteeUserIds: [person.userId] }),
      }))
      if (response.ok) {
        const body = await response.json().catch(() => null) as { invitationSent?: unknown } | null
        setState(body?.invitationSent === true ? 'sent' : 'added')
        return
      }
      setError(response.status === 403 && await isNotMutualFollowRefusal(response) ? groupInviteMutualOnlyMessage(uiLocale) : copy.failed)
    } catch {
      setError(copy.failed)
    }
    setState('idle')
  }

  return (
    <OnBody>
      <div data-qa="left-person-dialog" role="dialog" aria-modal="true" aria-label={person.line} className="fixed inset-0 z-[150] flex items-center justify-center px-6">
        <button type="button" tabIndex={-1} aria-hidden="true" className="absolute inset-0 bg-black/45" onClick={onClose} />
        <div className="relative w-full max-w-[19rem] rounded-2xl bg-white px-5 pb-5 pt-6 text-center shadow-xl">
          <span className="relative mx-auto block h-[72px] w-[72px]">
            <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-gray-100 text-gray-400">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {person.image ? <img src={person.image} alt="" className="h-full w-full object-cover" /> : <UserRound size={34} aria-hidden="true" />}
            </span>
            <ProfileNationalityBadge country={person.country} size={72} />
          </span>
          <p className="mt-3 truncate text-[17px] font-bold text-slate-900">{person.name}</p>
          <p className="mt-1 text-[13px] leading-snug text-gray-500">{person.line}</p>
          <button
            type="button"
            data-qa="left-person-profile"
            onClick={() => { onClose(); onOpenProfile(person.userId) }}
            className="mt-5 flex h-11 w-full items-center justify-center rounded-xl border border-gray-200 bg-white text-[14px] font-semibold text-slate-800 active:bg-gray-100"
          >
            {copy.viewProfile}
          </button>
          {canInvite && conversationId ? (
            <button
              type="button"
              data-qa="left-person-invite"
              data-invite-state={state}
              disabled={state !== 'idle'}
              onClick={() => void invite()}
              className="mt-2 flex h-11 w-full items-center justify-center rounded-xl bg-slate-950 text-[14px] font-semibold text-white active:bg-slate-800 disabled:bg-gray-200 disabled:text-gray-500"
            >
              {state === 'busy' ? <Loader2 size={17} className="animate-spin" aria-label={copy.inviteAgain} />
                : state === 'sent' ? resolveVoiceRoomInviteCopy(uiLocale).sent
                : state === 'added' ? copy.invited
                : copy.inviteAgain}
            </button>
          ) : null}
          {error ? <p role="alert" className="mt-2 text-[12.5px] leading-snug text-red-500">{error}</p> : null}
        </div>
      </div>
    </OnBody>
  )
}
