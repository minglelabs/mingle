'use client'

import Link from 'next/link'
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
} from 'react'
import { MessageReplyComposerBar, MessageReplyProvider } from '@/components/LivePhoneDemo/MessageReply'
import type { MessageReplyReference } from '@/lib/message-reply'
import { ArrowDown, ChevronLeft, ImagePlus, Loader2, MoreVertical, SendHorizontal, SmilePlus, Trash2 } from 'lucide-react'
import { MESSAGE_REACTIONS, type MessageReactionKind, type MessageReactionSummary } from '@/lib/message-reactions'
import { MessageReactionsHostProvider } from '@/components/LivePhoneDemo/MessageReactions'
import ChatBubble from '@/components/LivePhoneDemo/ChatBubble'
import { BubbleTextSelectableProvider } from '@/components/LivePhoneDemo/CopyableBubbleSurface'
import {
  ConversationImageSrcProvider,
  type ConversationImageSrcResolver,
} from '@/components/LivePhoneDemo/ConversationImageBubble'
import { accountBadgeCopy } from '@/i18n/account-badge-copy'
import type { ConversationHydrationCursor } from '@/lib/app-conversations'
import type { InboxRoomView } from '@/server/operator-inbox/inbox'
import type { SendOperatorMessageResult } from '@/server/operator-inbox/send'
import { inboxCounterpartTitle, inboxLanguageName, inboxPersonLabel } from '../_lib/inbox-format'
import {
  createReplyRequestId,
  describeReplyError,
  isRetryableReplyError,
  reconcilePendingReplies,
  removePendingReply,
  upsertPendingReply,
  type PendingReply,
} from '../_lib/reply-outbox'
import {
  STAFF_KOREAN,
  buildRoomTimeline,
  isRevealedUnsent,
  mergeUtterancePages,
  staffKoreanCandidateId,
  toBubbleUtterance,
  upsertUtterance,
  withStaffKorean,
  type RoomTimelineItem,
  type RoomUtterance,
} from '../_lib/room-timeline'
import { MessageReadReceiptsStaticProvider } from '@/components/LivePhoneDemo/MessageReadReceipts'
import { InboxAvatar, KoreanViewSwitch } from './inbox-ui'
import { InboxModerationSheet } from './inbox-moderation-sheet'
import { useAdminInboxRealtime } from './use-admin-inbox-realtime'
import { useStaffKoreanView } from './use-staff-korean-view'
import { useVisualViewportBox } from './use-visual-viewport-box'
import { useIsDesktop } from '../../_components/use-is-desktop'
import { VoiceMessageSrcProvider } from '@/components/LivePhoneDemo/VoiceMessageBubble'
import type { VoiceMessage } from '@/lib/voice-message'
import { useEdgeSwipeBack } from '../../_components/use-edge-swipe-back'

const KO_BADGE_COPY = accountBadgeCopy('ko')
const REPLY_MAX_LENGTH = 2000
const TRANSLATE_BATCH_SIZE = 50
const NEAR_BOTTOM_PX = 120
const COMPOSER_MAX_HEIGHT_PX = 144
const ADMIN_INBOX_UPDATED_EVENT = 'mingle:admin-inbox-updated'

// The admin reads chat photos through its own proxy (it has no member session).
const resolveInboxImageSrc: ConversationImageSrcResolver = (image) => `/admin/inbox/api/images/${encodeURIComponent(image.messageId)}`
const resolveInboxVoiceSrc = (message: VoiceMessage) => `/admin/inbox/api/voice-messages/${encodeURIComponent(message.messageId)}`

/** A bubble's photo opens that member's app profile in a new tab, keeping the room open. */
function openMemberProfile(userId: string): void {
  window.open(`/ko/users/${encodeURIComponent(userId)}`, '_blank', 'noopener')
}

function goToLogin(): void {
  window.location.assign(`/admin?next=${encodeURIComponent(`${window.location.pathname}${window.location.search}`)}`)
}

function dispatchAdminInboxUpdated(): void {
  window.dispatchEvent(new CustomEvent(ADMIN_INBOX_UPDATED_EVENT))
}

const UNAVAILABLE_COPY = {
  blocked: '상대방과 차단 관계라 답장할 수 없습니다.',
  no_recipients: '상대방이 대화방을 나가 답장할 수 없습니다.',
  operator_inactive: '비활성화된 운영 계정이라 답장할 수 없습니다.',
} as const

function PendingReplyRow({ reply, onRetry, onDiscard }: {
  reply: PendingReply
  onRetry: (reply: PendingReply) => void
  onDiscard: (requestId: string) => void
}) {
  const failed = reply.status === 'failed'
  return (
    <div className="flex justify-end px-3 py-1">
      <div className="flex max-w-[82%] flex-col items-end">
        <div
          className={`whitespace-pre-wrap break-words rounded-2xl rounded-tr-md px-3 py-2 text-[15px] leading-6 ${
            failed ? 'bg-rose-50 text-rose-900 ring-1 ring-rose-200' : 'bg-amber-50/80 text-slate-500'
          }`}
        >
          {reply.text}
        </div>
        {failed ? (
          <div className="mt-1 flex flex-col items-end gap-1">
            <p role="alert" className="max-w-full break-words text-right text-xs text-rose-700">{describeReplyError(reply.error)}</p>
            <div className="flex gap-2">
              {isRetryableReplyError(reply.error) ? (
                <button
                  type="button"
                  onClick={() => onRetry(reply)}
                  className="min-h-11 rounded-full bg-white px-4 text-sm font-medium text-sky-700 ring-1 ring-sky-200 active:bg-sky-50"
                >
                  다시 보내기
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => onDiscard(reply.requestId)}
                className="min-h-11 rounded-full bg-white px-4 text-sm text-slate-600 ring-1 ring-slate-200 active:bg-slate-100"
              >
                삭제
              </button>
            </div>
          </div>
        ) : (
          <p className="mt-1 flex items-center gap-1 text-xs text-slate-500" role="status">
            <Loader2 size={12} className="animate-spin" aria-hidden="true" /> 번역해서 보내는 중…
          </p>
        )}
      </div>
    </div>
  )
}

type MessageListProps = {
  timeline: RoomTimelineItem[]
  korean: boolean
  koById: Record<string, string | null>
  displayLanguage: string | undefined
  languageOrder: readonly string[]
  viewerUserId: string
  /** userId -> the member's own language, for the avatar flag. */
  ownCountries: Readonly<Record<string, string>>
  /** Operator accounts of the room: their messages get a 삭제 button. */
  operatorIds: ReadonlySet<string>
  onDeleteMessage: (messageId: string) => Promise<boolean>
  /** Server message id -> reactions (`mine` = the acting operator's). */
  reactions: Readonly<Record<string, MessageReactionSummary[]>>
  /** Null when the room takes no reactions (blocked): what is there still shows. */
  onReact: ((messageId: string, kind: MessageReactionKind | null) => Promise<boolean>) | null
}

/**
 * A message's reactions, and the operator account's own: tap a chip to add or
 * take back that reaction, or the smiley to pick one of the app's five.
 */
function ReactionRow({ messageId, alignRight, reactions, onReact }: {
  messageId: string
  alignRight: boolean
  reactions: readonly MessageReactionSummary[]
  onReact: ((messageId: string, kind: MessageReactionKind | null) => Promise<boolean>) | null
}) {
  const [open, setOpen] = useState(false)
  const [state, setState] = useState<'idle' | 'pending' | 'failed'>('idle')
  useEffect(() => {
    if (state !== 'failed') return
    const timer = window.setTimeout(() => setState('idle'), 4000)
    return () => window.clearTimeout(timer)
  }, [state])
  const react = useCallback((kind: MessageReactionKind | null) => {
    if (!onReact || state === 'pending') return
    setOpen(false)
    setState('pending')
    void onReact(messageId, kind).then((ok) => setState(ok ? 'idle' : 'failed'))
  }, [messageId, onReact, state])
  if (!onReact && reactions.length === 0) return null
  const mine = reactions.find((reaction) => reaction.mine)?.kind ?? null
  return (
    <div data-qa="inbox-reactions" className={`mt-0.5 flex flex-wrap items-center gap-1 ${alignRight ? 'justify-end pr-1' : 'pl-12'}`}>
      {reactions.map((reaction) => (
        <button
          key={reaction.kind}
          type="button"
          disabled={!onReact || state === 'pending'}
          onClick={() => react(reaction.mine ? null : reaction.kind)}
          aria-pressed={reaction.mine}
          aria-label={`${reaction.kind} ${reaction.count}`}
          className={`inline-flex min-h-8 items-center gap-1 rounded-full px-2 text-xs ${
            reaction.mine ? 'bg-sky-50 font-semibold text-sky-700 ring-1 ring-sky-300' : 'bg-slate-100 text-slate-600'
          }`}
        >
          <span aria-hidden="true">{MESSAGE_REACTIONS.find((item) => item.kind === reaction.kind)?.emoji}</span>
          {reaction.count}
        </button>
      ))}
      {onReact ? (
        open ? (
          <span className="inline-flex items-center gap-0.5 rounded-full bg-white px-1 ring-1 ring-slate-200">
            {MESSAGE_REACTIONS.map((item) => (
              <button
                key={item.kind}
                type="button"
                data-qa={`inbox-reaction-${item.kind}`}
                onClick={() => react(mine === item.kind ? null : item.kind)}
                aria-label={item.kind}
                aria-pressed={mine === item.kind}
                className={`flex h-8 w-8 items-center justify-center rounded-full text-base ${mine === item.kind ? 'bg-sky-100' : 'active:bg-slate-100'}`}
              >
                {item.emoji}
              </button>
            ))}
          </span>
        ) : (
          <button
            type="button"
            data-qa="inbox-reaction-open"
            onClick={() => setOpen(true)}
            disabled={state === 'pending'}
            aria-label="리액션"
            className="inline-flex h-8 min-w-8 items-center justify-center gap-1 rounded-full px-1.5 text-xs text-slate-400 active:bg-slate-100"
          >
            {state === 'pending' ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <SmilePlus size={14} aria-hidden="true" />}
            {state === 'failed' ? <span className="font-semibold text-rose-600">실패 · 다시</span> : null}
          </button>
        )
      ) : null}
    </div>
  )
}

/** 삭제 under an operator's message: tap, then tap again within 4 s to delete it for everyone. */
function DeleteMessageButton({ messageId, alignRight, onDelete }: {
  messageId: string
  alignRight: boolean
  onDelete: (messageId: string) => Promise<boolean>
}) {
  const [state, setState] = useState<'idle' | 'confirm' | 'pending' | 'failed'>('idle')
  useEffect(() => {
    if (state !== 'confirm' && state !== 'failed') return
    const timer = window.setTimeout(() => setState('idle'), 4000)
    return () => window.clearTimeout(timer)
  }, [state])
  const onClick = useCallback(() => {
    if (state === 'pending') return
    if (state !== 'confirm') { setState('confirm'); return }
    setState('pending')
    void onDelete(messageId).then((ok) => setState(ok ? 'idle' : 'failed'))
  }, [messageId, onDelete, state])
  const label = state === 'confirm' ? '한 번 더 눌러 모두에게서 삭제'
    : state === 'pending' ? '삭제하는 중…'
      : state === 'failed' ? '삭제하지 못했어요 · 다시 누르기' : '삭제'
  return (
    <div className={`mt-0.5 flex ${alignRight ? 'justify-end pr-1' : 'pl-12'}`}>
      <button
        type="button"
        onClick={onClick}
        disabled={state === 'pending'}
        className={`inline-flex min-h-8 items-center gap-1 rounded-full px-2 text-xs ${
          state === 'confirm' || state === 'failed' ? 'bg-rose-50 font-semibold text-rose-600 ring-1 ring-rose-200' : 'text-slate-400 active:bg-slate-100'
        }`}
      >
        {state === 'pending' ? <Loader2 size={12} className="animate-spin" aria-hidden="true" /> : <Trash2 size={12} aria-hidden="true" />}
        {label}
      </button>
    </div>
  )
}

const NO_REACTIONS: readonly MessageReactionSummary[] = []

/** The bubbles, through the app's own ChatBubble with the operator as viewer. Memoized: typing never re-renders it. */
const RoomMessageList = memo(function RoomMessageList({
  timeline,
  korean,
  koById,
  displayLanguage,
  languageOrder,
  viewerUserId,
  ownCountries,
  operatorIds,
  onDeleteMessage,
  reactions,
  onReact,
}: MessageListProps) {
  // A long press on a bubble opens the app's own menu; with these it starts with the five reactions (owner, 2026-12-11).
  const messageIdByBubbleId = useMemo(() => {
    const map: Record<string, string> = {}
    for (const item of timeline) {
      if (item.kind !== 'message' || !item.utterance.serverMessageId || item.utterance.recalled || isRevealedUnsent(item.utterance)) continue
      map[item.utterance.id] = item.utterance.serverMessageId
    }
    return map
  }, [timeline])
  const reactionsByBubbleId = useMemo(() => {
    const map: Record<string, MessageReactionSummary[]> = {}
    for (const [bubbleId, messageId] of Object.entries(messageIdByBubbleId)) {
      const rows = reactions[messageId]
      if (rows?.length) map[bubbleId] = rows
    }
    return map
  }, [messageIdByBubbleId, reactions])
  const reactFromMenu = useCallback(async (bubbleId: string, kind: MessageReactionKind) => {
    const messageId = messageIdByBubbleId[bubbleId]
    if (!messageId || !onReact) return
    const mine = (reactions[messageId] ?? NO_REACTIONS).some((row) => row.kind === kind && row.mine)
    await onReact(messageId, mine ? null : kind)
  }, [messageIdByBubbleId, onReact, reactions])
  return (
    <ConversationImageSrcProvider resolve={resolveInboxImageSrc}>
    <VoiceMessageSrcProvider value={resolveInboxVoiceSrc}>
      <BubbleTextSelectableProvider value>
      <MessageReactionsHostProvider reactions={reactionsByBubbleId} messageIds={messageIdByBubbleId} onSelect={onReact ? reactFromMenu : null}>
      {timeline.map((item) => {
        if (item.kind === 'notice') {
          return <p key={item.key} className="px-6 py-2 text-center text-xs text-slate-500 break-words">{item.text}</p>
        }
        const speakerId = item.utterance.speakerUserId
        const bubble = toBubbleUtterance(item.utterance, speakerId ? ownCountries[speakerId] : null)
        const koId = korean ? staffKoreanCandidateId(item.utterance) : null
        const deleted = isRevealedUnsent(item.utterance)
        return (
          // Staff on a PC drag over messages and copy them as they are (owner, 2026-12-08 and
          // again 12-10): BubbleTextSelectableProvider around the list turns the bubble's selection on.
          <div key={item.key} data-utterance-id={item.utterance.id} className="px-3 py-1">
            <ChatBubble
              deletedForOthers={deleted}
              utterance={koId ? withStaffKorean(bubble, koById[koId], !(koId in koById)) : bubble}
              uiLocale="ko"
              defaultDisplayLanguage={displayLanguage}
              preferredDisplayLanguage={displayLanguage}
              languageOrder={languageOrder}
              viewerUserId={viewerUserId}
              onOpenProfile={openMemberProfile}
              shouldAnimateEntrance={false}
              bubbleTextClassName="text-[15px]"
            />
            {deleted ? (
              // Under the bubble, on its side (staff, 2026-12-03: the line on the left looked off under a right bubble).
              <p className={`mt-0.5 flex items-center gap-1 text-xs font-medium text-rose-600 ${speakerId === viewerUserId ? 'justify-end pr-1' : 'pl-12'}`}>
                <Trash2 size={12} aria-hidden="true" />
                삭제한 메시지 · 상대에겐 안 보여요
              </p>
            ) : null}
            {item.utterance.serverMessageId && !item.utterance.recalled && !deleted ? (
              <ReactionRow
                messageId={item.utterance.serverMessageId}
                alignRight={speakerId === viewerUserId}
                reactions={reactions[item.utterance.serverMessageId] ?? NO_REACTIONS}
                onReact={onReact}
              />
            ) : null}
            {speakerId && operatorIds.has(speakerId) && item.utterance.serverMessageId && !item.utterance.recalled ? (
              <DeleteMessageButton
                messageId={item.utterance.serverMessageId}
                alignRight={speakerId === viewerUserId}
                onDelete={onDeleteMessage}
              />
            ) : null}
          </div>
        )
      })}
      </MessageReactionsHostProvider>
      </BubbleTextSelectableProvider>
    </VoiceMessageSrcProvider>
    </ConversationImageSrcProvider>
  )
})

const PASTABLE_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']

/** The first JPEG, PNG or WebP image on the clipboard (a copied image or a pasted screenshot). */
export function pastedImageFile(data: DataTransfer | null): File | null {
  if (!data) return null
  for (const item of Array.from(data.items ?? [])) {
    if (item.kind === 'file' && PASTABLE_IMAGE_TYPES.includes(item.type)) {
      const file = item.getAsFile()
      if (file) return file
    }
  }
  return Array.from(data.files ?? []).find((file) => PASTABLE_IMAGE_TYPES.includes(file.type)) ?? null
}

/** The reply box. Owns its draft, so typing re-renders only this. */
function ReplyComposer({ hint, keyboardOpen, onSend, onSendPhoto, photoStatus, replyKey, replyBar }: {
  hint: string
  keyboardOpen: boolean
  onSend: (text: string, translate: boolean) => void
  /** Sends a photo as the operator account (staff, 2026-12-03). */
  onSendPhoto: (file: File) => void
  /** 'sending' while a photo uploads; an error code when the last one failed. */
  photoStatus: string | null
  /** Id of the message being answered; picking one puts the cursor in the box. */
  replyKey: string | null
  /** "Replying to …" strip, above the box. */
  replyBar: ReactNode
}) {
  const [draft, setDraft] = useState('')
  // 자동 번역: on by default; off sends the text exactly as typed. Stays as set between messages.
  const [translate, setTranslate] = useState(true)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const photoInputRef = useRef<HTMLInputElement>(null)
  const trimmedLength = draft.trim().length
  const tooLong = trimmedLength > REPLY_MAX_LENGTH
  useEffect(() => {
    if (replyKey) textareaRef.current?.focus()
  }, [replyKey])

  const submit = useCallback(() => {
    const text = draft.trim()
    if (!text || text.length > REPLY_MAX_LENGTH) return
    onSend(text, translate)
    setDraft('')
    const textarea = textareaRef.current
    if (textarea) textarea.style.height = ''
  }, [draft, onSend, translate])

  const onChange = useCallback((event: ChangeEvent<HTMLTextAreaElement>) => {
    setDraft(event.target.value)
    const textarea = event.target
    textarea.style.height = 'auto'
    textarea.style.height = `${Math.min(textarea.scrollHeight, COMPOSER_MAX_HEIGHT_PX)}px`
  }, [])

  const onSubmit = useCallback((event: FormEvent) => {
    event.preventDefault()
    submit()
  }, [submit])

  return (
    <form
      onSubmit={onSubmit}
      className="shrink-0 border-t border-slate-200 bg-white px-3 pt-2"
      style={{ paddingBottom: keyboardOpen ? 8 : 'max(env(safe-area-inset-bottom), 8px)' }}
    >
      <div className="mb-1.5 flex items-start justify-between gap-2">
        <p className="min-w-0 break-words text-xs text-slate-500">{hint}</p>
        <label className="flex shrink-0 items-center gap-1.5 text-xs font-medium text-slate-600">
          <input
            type="checkbox"
            data-testid="admin-inbox-translate"
            checked={translate}
            onChange={(event) => setTranslate(event.target.checked)}
            className="h-4 w-4 accent-sky-500"
          />
          자동 번역
        </label>
      </div>
      {replyBar}
      {photoStatus ? (
        <p className={`mb-1.5 text-xs ${photoStatus === 'sending' ? 'text-slate-500' : 'text-rose-700'}`}>
          {photoStatus === 'sending' ? '사진 보내는 중…' : `사진을 보내지 못했습니다 (${photoStatus})`}
        </p>
      ) : null}
      <div className="flex items-end gap-2">
        <input
          ref={photoInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          data-testid="admin-inbox-photo-input"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) onSendPhoto(file)
          }}
        />
        <button
          type="button"
          aria-label="사진 보내기"
          disabled={photoStatus === 'sending'}
          onClick={() => photoInputRef.current?.click()}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-600 active:bg-slate-100 disabled:opacity-50"
        >
          {photoStatus === 'sending' ? <Loader2 size={20} className="animate-spin" aria-hidden="true" /> : <ImagePlus size={20} aria-hidden="true" />}
        </button>
        <label htmlFor="admin-inbox-reply" className="sr-only">답장 입력</label>
        <textarea
          id="admin-inbox-reply"
          ref={textareaRef}
          value={draft}
          onChange={onChange}
          // A pasted photo is sent like one picked with the photo button (staff, 2026-12-03).
          onPaste={(event) => {
            const file = pastedImageFile(event.clipboardData)
            if (!file || photoStatus === 'sending') return
            event.preventDefault()
            onSendPhoto(file)
          }}
          onKeyDown={(event) => {
            // Enter adds a line (phones); Cmd/Ctrl+Enter sends (desktop). Not while a Korean
            // syllable is still composing: the IME commits it after the send, into the emptied box,
            // and the next Cmd+Enter sent that last syllable alone (staff, 2026-12-03: "요").
            if (event.nativeEvent.isComposing || event.keyCode === 229) return
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault()
              submit()
            }
          }}
          rows={1}
          placeholder={translate ? '어떤 언어로 써도 번역해서 보냅니다' : '쓴 그대로 보냅니다 (번역 안 함)'}
          className="max-h-36 min-h-11 flex-1 resize-none rounded-2xl border border-slate-300 bg-white px-3 py-2.5 text-base leading-6 text-slate-900 placeholder:text-slate-400 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-200"
        />
        <button
          type="submit"
          disabled={trimmedLength === 0 || tooLong}
          aria-label="보내기"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sky-500 text-white active:bg-sky-600 disabled:bg-slate-300"
        >
          <SendHorizontal size={20} aria-hidden="true" />
        </button>
      </div>
      {trimmedLength > REPLY_MAX_LENGTH - 200 ? (
        <p className={`mt-1 text-right text-xs ${tooLong ? 'text-rose-700' : 'text-slate-500'}`}>
          {trimmedLength.toLocaleString('ko-KR')}/{REPLY_MAX_LENGTH.toLocaleString('ko-KR')}
        </p>
      ) : null}
    </form>
  )
}

function missingKoreanIds(utterances: RoomUtterance[], known: Record<string, string | null>, requested: Set<string>): string[] {
  const ids: string[] = []
  for (const utterance of utterances) {
    const id = staffKoreanCandidateId(utterance)
    if (id && !(id in known) && !requested.has(id)) ids.push(id)
  }
  return ids
}

/**
 * One operator room, read exactly as the operator account sees it and
 * answered as that account. Covers the admin shell (a chat hides the tabs),
 * sized to the visual viewport so the composer stays above the iOS keyboard.
 */
export function InboxRoomView({ initialView }: { initialView: InboxRoomView }) {
  const conversationId = initialView.room.conversationId
  const [room, setRoom] = useState(initialView.room)
  const [conversation, setConversation] = useState(initialView.hydration.conversation)
  const [notices, setNotices] = useState({
    leave: initialView.hydration.leaveNotices,
    invite: initialView.hydration.inviteNotices,
  })
  const [utterances, setUtterances] = useState<RoomUtterance[]>(initialView.hydration.utterances)
  const [readReceiptMembers, setReadReceiptMembers] = useState(initialView.readReceiptMembers)
  const [reactions, setReactions] = useState<Record<string, MessageReactionSummary[]>>(initialView.reactions ?? {})
  const [olderCursor, setOlderCursor] = useState<ConversationHydrationCursor | null>(initialView.hydration.oldestMessageCursor)
  const [hasMoreOlder, setHasMoreOlder] = useState(initialView.hydration.hasMoreUtterances)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [olderFailed, setOlderFailed] = useState(false)
  const [roomGone, setRoomGone] = useState(false)
  const [refreshFailed, setRefreshFailed] = useState(false)
  const [pending, setPending] = useState<PendingReply[]>([])
  const [korean, setKorean] = useStaffKoreanView()
  const [koById, setKoById] = useState<Record<string, string | null>>({})
  const [atBottom, setAtBottom] = useState(true)
  const box = useVisualViewportBox()
  // From `lg` up the room fills the detail pane beside the list instead of the whole screen.
  const desktop = useIsDesktop()
  // On a phone, a swipe from the left edge leaves the room like the back button.
  const rootRef = useRef<HTMLDivElement>(null)
  const backLinkRef = useRef<HTMLAnchorElement>(null)
  const goBackToList = useCallback(() => backLinkRef.current?.click(), [])
  useEdgeSwipeBack(rootRef, !desktop, goBackToList)

  const operator = room.operator
  const operatorId = operator.userId
  const scrollerRef = useRef<HTMLDivElement>(null)
  const atBottomRef = useRef(true)
  const restoreFromBottomRef = useRef<number | null>(null)
  const scrollToBottomRef = useRef(true)
  const koRequestedRef = useRef(new Set<string>())

  // The room covers the whole screen; the page behind it must not scroll.
  useEffect(() => {
    const { style } = document.body
    const previous = { overflow: style.overflow, overscrollBehavior: style.overscrollBehavior }
    style.overflow = 'hidden'
    style.overscrollBehavior = 'none'
    return () => {
      style.overflow = previous.overflow
      style.overscrollBehavior = previous.overscrollBehavior
    }
  }, [])

  const refresh = useCallback(async () => {
    const response = await fetch(
      `/admin/inbox/api/rooms/${encodeURIComponent(conversationId)}?as=${encodeURIComponent(operatorId)}`,
      { cache: 'no-store', credentials: 'same-origin' },
    )
    if (response.status === 401) {
      goToLogin()
      return
    }
    if (response.status === 404 || response.status === 403) {
      setRoomGone(true)
      return
    }
    if (!response.ok) {
      setRefreshFailed(true)
      throw new Error(`inbox_room_${response.status}`)
    }
    const next = await response.json() as InboxRoomView
    setRoom(next.room)
    setReadReceiptMembers(next.readReceiptMembers)
    setReactions((current) => ({ ...current, ...(next.reactions ?? {}) }))
    setConversation(next.hydration.conversation)
    setNotices({ leave: next.hydration.leaveNotices, invite: next.hydration.inviteNotices })
    setUtterances((current) => mergeUtterancePages(current, next.hydration.utterances))
    setPending((current) => reconcilePendingReplies(current, next.hydration.utterances.map((utterance) => utterance.id)))
    setRefreshFailed(false)
    setRoomGone(false)
    dispatchAdminInboxUpdated()
  }, [conversationId, operatorId])

  useAdminInboxRealtime(refresh)

  // Reading the room clears its unread for this operator, like opening it in the app.
  const unreadCount = operator.unreadCount
  useEffect(() => {
    if (unreadCount <= 0 || document.visibilityState !== 'visible') return
    let cancelled = false
    void fetch(`/admin/inbox/api/rooms/${encodeURIComponent(conversationId)}/read`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ as: operatorId }),
    }).then((response) => {
      if (cancelled || !response.ok) return
      setRoom((current) => (current.operator.userId === operatorId
        ? { ...current, operator: { ...current.operator, unreadCount: 0 } }
        : current))
      dispatchAdminInboxUpdated()
    }, () => {})
    return () => {
      cancelled = true
    }
  }, [conversationId, operatorId, unreadCount])

  // Staff-only Korean, fetched in batches for bubbles that lack it; never stored in the room.
  useEffect(() => {
    if (!korean) return
    const ids = missingKoreanIds(utterances, koById, koRequestedRef.current)
    if (ids.length === 0) return
    for (const id of ids) koRequestedRef.current.add(id)
    void (async () => {
      for (let index = 0; index < ids.length; index += TRANSLATE_BATCH_SIZE) {
        const batch = ids.slice(index, index + TRANSLATE_BATCH_SIZE)
        let translations: Record<string, unknown> = {}
        try {
          const response = await fetch(`/admin/inbox/api/rooms/${encodeURIComponent(conversationId)}/translate`, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ messageIds: batch }),
          })
          if (response.ok) {
            const payload = await response.json() as { translations?: Record<string, unknown> }
            translations = payload.translations ?? {}
          }
        } catch {
          // Shown in the original; switching Korean off and on retries.
        }
        setKoById((current) => {
          const next = { ...current }
          for (const id of batch) {
            const text = translations[id]
            next[id] = typeof text === 'string' && text ? text : null
          }
          return next
        })
        for (const id of batch) koRequestedRef.current.delete(id)
      }
    })()
  }, [conversationId, koById, korean, utterances])

  const toggleKorean = useCallback((next: boolean) => {
    // Turning it back on retries the earlier failures.
    if (next) setKoById((current) => Object.fromEntries(Object.entries(current).filter(([, text]) => text !== null)))
    setKorean(next)
  }, [setKorean])

  const timeline = useMemo(() => buildRoomTimeline({
    utterances,
    leaveNotices: notices.leave,
    inviteNotices: notices.invite,
    hasMoreHistory: hasMoreOlder,
  }), [hasMoreOlder, notices, utterances])

  const displayLanguage = korean
    ? STAFF_KOREAN
    : (conversation.defaultDisplayLanguage || operator.personaLanguage || undefined)
  const selectedLanguages = conversation.selectedLanguages
  const languageOrder = useMemo(() => {
    const languages = selectedLanguages ?? []
    return korean && !languages.includes(STAFF_KOREAN) ? [...languages, STAFF_KOREAN] : languages
  }, [selectedLanguages, korean])

  const lastItemKey = `${timeline.at(-1)?.key ?? ''}:${pending.length}`
  useLayoutEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    if (restoreFromBottomRef.current !== null) {
      // Older messages were prepended: keep the same message under the thumb.
      scroller.scrollTop = scroller.scrollHeight - restoreFromBottomRef.current
      restoreFromBottomRef.current = null
      return
    }
    if (scrollToBottomRef.current || atBottomRef.current) {
      scroller.scrollTop = scroller.scrollHeight
      scrollToBottomRef.current = false
    }
  }, [lastItemKey, utterances.length, box?.height])

  const onScroll = useCallback(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const next = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < NEAR_BOTTOM_PX
    if (next === atBottomRef.current) return
    atBottomRef.current = next
    setAtBottom(next)
  }, [])

  const scrollToBottom = useCallback(() => {
    const scroller = scrollerRef.current
    if (scroller) scroller.scrollTo({ top: scroller.scrollHeight, behavior: 'smooth' })
  }, [])

  const loadOlder = useCallback(async () => {
    if (!olderCursor || loadingOlder) return
    setLoadingOlder(true)
    setOlderFailed(false)
    try {
      const params = new URLSearchParams({
        as: operatorId,
        beforeMs: String(olderCursor.createdAtMs),
        beforeId: olderCursor.messageId,
      })
      const response = await fetch(`/admin/inbox/api/rooms/${encodeURIComponent(conversationId)}?${params.toString()}`, {
        cache: 'no-store',
        credentials: 'same-origin',
      })
      if (response.status === 401) {
        goToLogin()
        return
      }
      if (!response.ok) throw new Error(`inbox_older_${response.status}`)
      const next = await response.json() as InboxRoomView
      const scroller = scrollerRef.current
      restoreFromBottomRef.current = scroller ? scroller.scrollHeight - scroller.scrollTop : null
      setUtterances((current) => mergeUtterancePages(next.hydration.utterances, current))
      setReactions((current) => ({ ...(next.reactions ?? {}), ...current }))
      setOlderCursor(next.hydration.oldestMessageCursor)
      setHasMoreOlder(next.hydration.hasMoreUtterances)
    } catch {
      setOlderFailed(true)
    } finally {
      setLoadingOlder(false)
    }
  }, [conversationId, loadingOlder, olderCursor, operatorId])

  const sendReply = useCallback(async (reply: PendingReply) => {
    setPending((current) => upsertPendingReply(current, { ...reply, status: 'sending', error: null }))
    try {
      const response = await fetch(`/admin/inbox/api/rooms/${encodeURIComponent(conversationId)}/messages`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          text: reply.text, as: operatorId, clientRequestId: reply.requestId, translate: reply.translate !== false,
          ...(reply.replyTo ? { replyTo: { id: reply.replyTo.id } } : {}),
        }),
      })
      const payload = await response.json().catch(() => null) as { message?: SendOperatorMessageResult; error?: string } | null
      if (!response.ok || !payload?.message) {
        const error = response.status === 401 ? 'unauthorized' : (payload?.error ?? 'send_failed')
        setPending((current) => upsertPendingReply(current, { ...reply, status: 'failed', error }))
        return
      }
      const stored = payload.message.utterance
      setUtterances((current) => upsertUtterance(current, stored))
      setPending((current) => removePendingReply(current, reply.requestId))
    } catch {
      setPending((current) => upsertPendingReply(current, { ...reply, status: 'failed', error: 'network' }))
    }
  }, [conversationId, operatorId])

  // 사진 보내기 (staff, 2026-12-03): uploads as the operator account, then the room reloads.
  const [photoStatus, setPhotoStatus] = useState<string | null>(null)
  const onSendPhoto = useCallback(async (file: File) => {
    if (file.size > 10 * 1024 * 1024) {
      setPhotoStatus('10MB 초과')
      return
    }
    setPhotoStatus('sending')
    scrollToBottomRef.current = true
    try {
      const form = new FormData()
      form.set('file', file)
      form.set('as', operatorId)
      form.set('clientRequestId', createReplyRequestId())
      const response = await fetch(`/admin/inbox/api/rooms/${encodeURIComponent(conversationId)}/images`, {
        method: 'POST',
        credentials: 'same-origin',
        body: form,
      })
      if (response.status === 401) {
        goToLogin()
        return
      }
      if (!response.ok) {
        const payload = await response.json().catch(() => null) as { error?: string } | null
        setPhotoStatus(payload?.error ?? `HTTP ${response.status}`)
        return
      }
      setPhotoStatus(null)
      await refresh().catch(() => {})
    } catch {
      setPhotoStatus('network')
    }
  }, [conversationId, operatorId, refresh])

  // 답장: the message picked from a bubble's menu; the next reply quotes it (staff, 2026-12-03).
  const [replyTarget, setReplyTarget] = useState<MessageReplyReference | null>(null)
  const onSend = useCallback((text: string, translate: boolean) => {
    scrollToBottomRef.current = true
    void sendReply({ requestId: createReplyRequestId(), text, createdAtMs: Date.now(), status: 'sending', error: null, translate, replyTo: replyTarget })
    setReplyTarget(null)
  }, [replyTarget, sendReply])
  const jumpToMessage = useCallback((id: string) => {
    const row = scrollerRef.current?.querySelector<HTMLElement>(`[data-utterance-id="${CSS.escape(id)}"]`)
    if (!row) return
    row.scrollIntoView({ block: 'center', behavior: 'smooth' })
    row.animate?.(
      [{ backgroundColor: 'rgba(251, 191, 36, 0.28)' }, { backgroundColor: 'rgba(251, 191, 36, 0)' }],
      { duration: 1400, easing: 'ease-out' },
    )
  }, [])
  const recalledIds = useMemo(
    () => new Set(utterances.filter((utterance) => utterance.recalled).map((utterance) => utterance.id)),
    [utterances],
  )
  const replyRoom = useMemo(() => ({
    locale: 'ko',
    viewerUserId: operatorId,
    displayLanguages: [displayLanguage],
    recalledIds,
    onReply: setReplyTarget,
    onJumpTo: jumpToMessage,
  }), [displayLanguage, jumpToMessage, operatorId, recalledIds])

  const discardReply = useCallback((requestId: string) => {
    setPending((current) => removePendingReply(current, requestId))
  }, [])

  const retryReply = useCallback((reply: PendingReply) => {
    void sendReply(reply)
  }, [sendReply])

  const counterpartTitle = inboxCounterpartTitle(room.counterparts)
  const ownCountries = useMemo(() => {
    const map: Record<string, string> = {}
    for (const person of [...room.operators, ...room.counterparts]) {
      if (person.country) map[person.userId] = person.country
    }
    return map
  }, [room.operators, room.counterparts])
  const operatorIds = useMemo(() => new Set(room.operators.map((candidate) => candidate.userId)), [room.operators])
  const deleteMessage = useCallback(async (messageId: string) => {
    try {
      const response = await fetch(`/admin/inbox/api/rooms/${encodeURIComponent(conversationId)}/delete-message`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messageId }),
      })
      if (response.status === 401) { goToLogin(); return false }
      if (!response.ok) return false
    } catch {
      return false
    }
    await refresh().catch(() => {})
    dispatchAdminInboxUpdated()
    return true
  }, [conversationId, refresh])
  const reactToMessage = useCallback(async (messageId: string, kind: MessageReactionKind | null) => {
    try {
      const response = await fetch(`/admin/inbox/api/rooms/${encodeURIComponent(conversationId)}/reactions`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messageId, kind, as: operatorId }),
      })
      if (response.status === 401) { goToLogin(); return false }
      if (!response.ok) return false
      const payload = await response.json() as { reactions?: MessageReactionSummary[] }
      setReactions((current) => ({ ...current, [messageId]: payload.reactions ?? [] }))
      return true
    } catch {
      return false
    }
  }, [conversationId, operatorId])
  const [moderationOpen, setModerationOpen] = useState(false)
  const moderate = useCallback(async (body: Record<string, unknown>) => {
    try {
      const response = await fetch(`/admin/inbox/api/rooms/${encodeURIComponent(conversationId)}/moderate`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...body, as: operatorId }),
      })
      if (response.status === 401) { goToLogin(); return { ok: false } }
      if (!response.ok) return { ok: false }
      const payload = await response.json() as { status?: string }
      if (body.action !== 'report') {
        await refresh().catch(() => {})
        dispatchAdminInboxUpdated()
      }
      return { ok: true, status: payload.status }
    } catch {
      return { ok: false }
    }
  }, [conversationId, operatorId, refresh])
  const operatorName = inboxPersonLabel(operator)
  const personaLanguageName = inboxLanguageName(operator.personaLanguage)
  const unavailable = roomGone
    ? '이 대화방을 더 이상 볼 수 없습니다.'
    : room.replyUnavailableReason ? UNAVAILABLE_COPY[room.replyUnavailableReason] : null

  return (
    <MessageReplyProvider value={replyRoom}>
    <div
      ref={rootRef}
      className="fixed inset-x-0 z-[60] flex flex-col bg-slate-50 text-slate-900 lg:absolute lg:inset-0 lg:z-0"
      style={desktop ? undefined : box ? { top: box.top, height: box.height } : { top: 0, bottom: 0 }}
    >
      <header
        className="flex shrink-0 items-center gap-1 border-b border-slate-200 bg-white px-1 pb-1 lg:px-3"
        style={{ paddingTop: 'max(env(safe-area-inset-top), 4px)' }}
      >
        <Link
          ref={backLinkRef}
          href="/admin/inbox"
          prefetch={false}
          aria-label="인박스로 돌아가기"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-700 active:bg-slate-100 lg:hidden"
        >
          <ChevronLeft size={24} aria-hidden="true" />
        </Link>
        <Link
          href={`/admin/operators/${encodeURIComponent(operator.userId)}${operator.isOfficial ? '/profile' : ''}`}
          prefetch={false}
          aria-label={`${operatorName} 운영 계정 상세`}
          className="shrink-0 rounded-full active:opacity-70"
        >
          <InboxAvatar person={operator} size={32} />
        </Link>
        <div className="min-w-0 flex-1 pl-1">
          <p className="flex min-w-0 items-center gap-1 text-[15px] font-semibold leading-5">
            <span className="min-w-0 truncate">{operatorName}</span>
            <span aria-hidden="true" className="shrink-0 text-slate-400">↔</span>
            <span className="sr-only">대화 상대</span>
            <span className="min-w-0 truncate">{counterpartTitle}</span>
          </p>
          <p className="truncate text-xs leading-4 text-sky-700">
            {operator.isOfficial ? KO_BADGE_COPY.official : KO_BADGE_COPY.operator} · 답장 언어 {personaLanguageName}
          </p>
        </div>
        <KoreanViewSwitch enabled={korean} onChange={toggleKorean} />
        {room.counterparts.length > 0 ? (
          <button
            type="button"
            onClick={() => setModerationOpen(true)}
            aria-label="차단·신고"
            className="flex h-11 w-9 shrink-0 items-center justify-center rounded-full text-slate-600 active:bg-slate-100"
          >
            <MoreVertical size={20} aria-hidden="true" />
          </button>
        ) : null}
      </header>
      {moderationOpen ? (
        <InboxModerationSheet
          counterparts={room.counterparts}
          blockedIds={room.blockedByOperator ?? []}
          operatorName={operatorName}
          onModerate={moderate}
          onClose={() => setModerationOpen(false)}
        />
      ) : null}

      {room.operators.length > 1 ? (
        <nav aria-label="답장할 운영 계정" className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-slate-200 bg-white px-3 py-1">
          <span className="shrink-0 text-xs text-slate-500">답장 계정</span>
          {room.operators.map((candidate) => (
            <Link
              key={candidate.userId}
              href={`/admin/inbox/${encodeURIComponent(conversationId)}?as=${encodeURIComponent(candidate.userId)}`}
              prefetch={false}
              aria-current={candidate.userId === operatorId ? 'true' : undefined}
              className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm ${
                candidate.userId === operatorId ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              <InboxAvatar person={candidate} size={22} />
              {inboxPersonLabel(candidate)}
            </Link>
          ))}
        </nav>
      ) : null}

      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollerRef}
          onScroll={onScroll}
          className="h-full overflow-y-auto overscroll-contain py-2"
          aria-label="대화 내용"
        >
          {hasMoreOlder ? (
            <div className="flex justify-center px-3 py-2">
              <button
                type="button"
                onClick={() => void loadOlder()}
                disabled={loadingOlder}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-4 text-sm text-slate-700 ring-1 ring-slate-200 active:bg-slate-100 disabled:opacity-60"
              >
                {loadingOlder ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : null}
                {olderFailed ? '다시 시도' : '이전 메시지 보기'}
              </button>
            </div>
          ) : null}
          {refreshFailed ? (
            <p role="status" className="mx-3 mb-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-200 break-words">
              새 메시지를 불러오지 못했습니다. 잠시 후 자동으로 다시 시도합니다.
            </p>
          ) : null}
          {timeline.length === 0 && pending.length === 0 ? (
            <p className="px-6 py-10 text-center text-sm text-slate-500">아직 메시지가 없습니다.</p>
          ) : null}
          <MessageReadReceiptsStaticProvider members={readReceiptMembers} viewerUserId={operatorId}>
          <RoomMessageList
            timeline={timeline}
            korean={korean}
            koById={koById}
            displayLanguage={displayLanguage}
            languageOrder={languageOrder}
            viewerUserId={operatorId}
            ownCountries={ownCountries}
            operatorIds={operatorIds}
            onDeleteMessage={deleteMessage}
            reactions={reactions}
            onReact={room.blocked ? null : reactToMessage}
          />
          </MessageReadReceiptsStaticProvider>
          {pending.map((reply) => (
            <PendingReplyRow key={reply.requestId} reply={reply} onRetry={retryReply} onDiscard={discardReply} />
          ))}
        </div>
        {!atBottom ? (
          <button
            type="button"
            onClick={scrollToBottom}
            aria-label="맨 아래로"
            className="absolute bottom-3 right-3 flex h-11 w-11 items-center justify-center rounded-full bg-white text-slate-700 shadow-md ring-1 ring-slate-200 active:bg-slate-100"
          >
            <ArrowDown size={20} aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {unavailable ? (
        <div
          className="shrink-0 border-t border-slate-200 bg-white px-4 pt-3 text-center text-sm text-slate-600 break-words"
          style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 12px)' }}
          role="status"
        >
          {unavailable}
        </div>
      ) : (
        <ReplyComposer
          hint={`${operatorName} 이름으로 전송 · ${personaLanguageName} 번역`}
          keyboardOpen={box?.keyboardOpen === true}
          onSend={onSend}
          onSendPhoto={(file) => { void onSendPhoto(file) }}
          photoStatus={photoStatus}
          replyKey={replyTarget?.id ?? null}
          replyBar={replyTarget ? <MessageReplyComposerBar reference={replyTarget} onCancel={() => setReplyTarget(null)} /> : null}
        />
      )}
    </div>
    </MessageReplyProvider>
  )
}
