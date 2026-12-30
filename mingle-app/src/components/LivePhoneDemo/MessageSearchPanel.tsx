'use client'

import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, Loader2, Search } from 'lucide-react'
import SearchClearButton, { NO_BROWSER_CLEAR_CLASS } from '@/components/search/search-clear-button'
import { useReaderNames } from '@/lib/reader-names'
import { messageSearchCopy } from '@/i18n/message-search-copy'
import { buildClientApiPath } from '@/lib/api-contract'
import { MESSAGE_SEARCH_MAX_QUERY_LENGTH, normalizeMessageSearchQuery, parseMessageSearchHits, splitAroundHit, type MessageSearchHit } from '@/lib/message-search'

const SEARCH_AFTER_TYPING_MS = 300

function formatWhen(sentAtMs: number, locale: string): string {
  const date = new Date(sentAtMs)
  const sameYear = date.getFullYear() === new Date().getFullYear()
  try {
    return new Intl.DateTimeFormat(locale, { ...(sameYear ? {} : { year: 'numeric' }), month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(date)
  } catch {
    return date.toLocaleString()
  }
}

/** One result: who, when, and the line around the words that were found. */
export function MessageSearchRow({ hit, query, uiLocale, meLabel, isMe, onPick }: {
  hit: MessageSearchHit
  query: string
  uiLocale: string
  meLabel: string
  isMe: boolean
  onPick: (hit: MessageSearchHit) => void
}) {
  const readerNameOf = useReaderNames(uiLocale)
  const parts = splitAroundHit(hit.text, query)
  return (
    <button
      type="button"
      data-qa="message-search-hit"
      onClick={() => onPick(hit)}
      className="block w-full border-b border-gray-100 px-4 py-3 text-start transition-colors active:bg-gray-100"
    >
      <span className="flex items-baseline justify-between gap-3">
        <span dir="auto" className="min-w-0 truncate text-[13px] font-semibold text-gray-900">{isMe ? meLabel : readerNameOf(hit.speakerUserId, hit.speakerName)}</span>
        <span className="shrink-0 text-[11.5px] tabular-nums text-gray-400">{formatWhen(hit.sentAtMs, uiLocale)}</span>
      </span>
      <span dir="auto" className="mt-0.5 line-clamp-2 break-words text-[14px] leading-5 text-gray-600">
        {parts ? <>{parts.before}<mark className="rounded-[3px] bg-amber-200 text-gray-950">{parts.hit}</mark>{parts.after}</> : hit.text}
      </span>
    </button>
  )
}

/**
 * Search in one room (owner, 2026-12-30), a page of the room's menu: the words
 * as typed, in the originals and all translations. A result closes the menu and
 * goes to its message.
 */
export default function MessageSearchPanel({ active, conversationId, uiLocale, viewerUserId, backLabel, onBack, onPick }: {
  active: boolean
  conversationId: string
  uiLocale: string
  viewerUserId?: string | null
  backLabel: string
  onBack: () => void
  onPick: (hit: MessageSearchHit) => void
}) {
  const copy = messageSearchCopy(uiLocale)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [typed, setTyped] = useState('')
  const [answer, setAnswer] = useState<{ query: string; hits: MessageSearchHit[] } | null>(null)
  const [failed, setFailed] = useState(false)
  const query = normalizeMessageSearchQuery(typed)

  useEffect(() => {
    if (!active) return
    // After the page has slid in: a keyboard in the middle of it makes it jump.
    const timer = window.setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 320)
    return () => window.clearTimeout(timer)
  }, [active])

  useEffect(() => {
    if (!active || !query) return
    const aborter = new AbortController()
    const timer = window.setTimeout(() => {
      void fetch(`${buildClientApiPath(`/conversations/${encodeURIComponent(conversationId)}/messages/search`)}?q=${encodeURIComponent(query)}`, { cache: 'no-store', signal: aborter.signal })
        .then(async (response) => {
          if (!response.ok) throw new Error('search_failed')
          const hits = parseMessageSearchHits(await response.json())
          if (aborter.signal.aborted) return
          setFailed(false)
          setAnswer({ query, hits })
        })
        .catch(() => { if (!aborter.signal.aborted) setFailed(true) })
    }, SEARCH_AFTER_TYPING_MS)
    return () => {
      window.clearTimeout(timer)
      aborter.abort()
    }
  }, [active, conversationId, query])

  const shown = query && answer ? answer : null
  const searching = !!query && !failed && answer?.query !== query

  return (
    <>
      <div
        className="flex shrink-0 items-center gap-1 border-b border-gray-200 pe-4 ps-2"
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)', height: 'calc(55px + env(safe-area-inset-top, 0px))' }}
      >
        <button
          type="button"
          aria-label={backLabel}
          onClick={onBack}
          className="inline-flex h-[38px] w-10 shrink-0 items-center justify-center text-gray-700 transition active:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
        >
          <ChevronLeft className="rtl:-scale-x-100" size={22} strokeWidth={2.2} />
        </button>
        <div className="relative min-w-0 flex-1">
          <Search size={16} strokeWidth={2.2} aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            ref={inputRef}
            type="search"
            enterKeyHint="search"
            data-qa="message-search-input"
            value={typed}
            maxLength={MESSAGE_SEARCH_MAX_QUERY_LENGTH}
            placeholder={copy.placeholder}
            aria-label={copy.title}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            onChange={(event) => { setFailed(false); setTyped(event.target.value) }}
            onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur() }}
            className={`h-10 w-full rounded-xl bg-gray-100 pe-11 ps-9 text-[16px] text-gray-950 outline-none placeholder:text-gray-400 ${NO_BROWSER_CLEAR_CLASS}`}
          />
          {typed ? <SearchClearButton label={copy.clear} inputRef={inputRef} onClear={() => { setTyped(''); setFailed(false) }} /> : null}
        </div>
      </div>
      <div
        data-qa="message-search-results"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[calc(1rem+env(safe-area-inset-bottom,0px))]"
        // The finger that scrolls the results puts the keyboard away.
        onTouchMove={() => { if (document.activeElement === inputRef.current) inputRef.current?.blur() }}
      >
        {failed ? <p role="alert" className="px-8 pt-10 text-center text-[14px] leading-relaxed text-red-500">{copy.failed}</p>
          : !query ? <p className="px-8 pt-10 text-center text-[14px] leading-relaxed text-gray-500">{copy.hint}</p>
          : shown && shown.hits.length > 0 ? shown.hits.map((hit) => (
              <MessageSearchRow key={hit.id} hit={hit} query={shown.query} uiLocale={uiLocale} meLabel={copy.me} isMe={!!viewerUserId && hit.speakerUserId === viewerUserId} onPick={onPick} />
            ))
          : searching ? <p className="flex justify-center pt-10 text-gray-400"><Loader2 size={22} className="animate-spin" aria-hidden="true" /></p>
          : <p data-qa="message-search-empty" className="px-8 pt-10 text-center text-[14px] leading-relaxed text-gray-500">{copy.empty}</p>}
      </div>
    </>
  )
}
