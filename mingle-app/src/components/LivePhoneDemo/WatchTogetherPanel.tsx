'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronUp, ListVideo, Pause, Play, SkipForward, X } from 'lucide-react'
import { watchTogetherCopy } from '@/i18n/watch-together-copy'
import type { KpopSong } from '@/lib/kpop-playlist'
import { useReaderNames } from '@/lib/reader-names'
import { expectedWatchMs, type WatchNow, type WatchPost } from './use-watch-together'
import YoutubePlayer, { opensOutside } from './YoutubePlayer'

/**
 * Watching YouTube together (owner, 2026-12-26), under the room's top bar and
 * above its voice talk: the player, and one line under it with what is on and
 * the buttons. Closed on one phone it is a thin line, and nothing plays there.
 */
export type WatchTogetherPanelProps = {
  uiLocale: string
  topOffset: string
  watch: WatchNow | null
  canControl: boolean
  /** The room is the screen being looked at: a player that is not seen does not play. */
  visible: boolean
  hidden: boolean
  onHiddenChange: (hidden: boolean) => void
  sheetOpen: boolean
  onSheetOpenChange: (open: boolean) => void
  send: (body: WatchPost) => Promise<string | null>
  /** The keyboard (or the "+" panel) is up: only the picture stays, so the chat has room. */
  typing: boolean
  /** In a voice talk: the video is quieter, so people are heard. */
  inVoiceTalk: boolean
  /** The microphone is open with no earphones on: it hears the video. */
  micHearsVideo: boolean
  onHeightChange: (heightPx: number) => void
}

export default function WatchTogetherPanel(props: WatchTogetherPanelProps) {
  const { watch, canControl, hidden, send } = props
  const copy = watchTogetherCopy(props.uiLocale)
  const nameOf = useReaderNames(props.uiLocale)
  const [needsTap, setNeedsTap] = useState(false)
  const [unavailableId, setUnavailableId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const watchRef = useRef(watch)
  // Before the player's own effects: it starts at the room's second, not at 0.
  useLayoutEffect(() => { watchRef.current = watch }, [watch])
  const expectedMs = useCallback(() => (watchRef.current ? expectedWatchMs(watchRef.current, Date.now()) : 0), [])

  // The voice talk and the chat start below it.
  const onHeightChangeRef = useRef(props.onHeightChange)
  useEffect(() => { onHeightChangeRef.current = props.onHeightChange }, [props.onHeightChange])
  const shown = watch !== null && props.visible
  useEffect(() => {
    const element = rootRef.current
    if (!shown || !element) return
    const report = () => onHeightChangeRef.current(Math.round(element.getBoundingClientRect().height))
    report()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(report)
    observer?.observe(element)
    return () => {
      observer?.disconnect()
      onHeightChangeRef.current(0)
    }
  }, [shown])

  const reportedRef = useRef<string | null>(null)
  const onDuration = useCallback((videoId: string, durationMs: number) => {
    const now = watchRef.current
    if (!now || now.kind !== 'video' || now.videoId !== videoId || now.durationMs !== null || reportedRef.current === videoId) return
    reportedRef.current = videoId
    void send({ action: 'duration', videoId, durationMs })
  }, [send])

  const act = async (body: WatchPost) => {
    if (busy) return
    setBusy(true)
    await send(body)
    setBusy(false)
  }

  const sheet = props.sheetOpen
    ? <WatchTogetherSheet uiLocale={props.uiLocale} on={watch !== null} send={send} onClose={() => props.onSheetOpenChange(false)} onStarted={() => { props.onHiddenChange(false); props.onSheetOpenChange(false) }} />
    : null
  if (!shown || !watch) return sheet

  const line = !hidden && unavailableId === watch.videoId
    ? copy.unavailable
    : !hidden && needsTap
      ? copy.tapToPlay
      : !hidden && props.micHearsVideo
        ? copy.earphones
        : watch.byName ? copy.pickedBy(nameOf(watch.byUserId, watch.byName)) : copy.name
  const button = 'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-600 active:bg-slate-100 disabled:opacity-40'
  return (
    <>
      {sheet}
      <div ref={rootRef} data-qa="watch-together" data-hidden={hidden ? 'true' : 'false'} className="absolute inset-x-0 z-30 border-b border-gray-100 bg-white" style={{ top: props.topOffset }}>
        {hidden ? null : (
          <YoutubePlayer
            videoId={watch.videoId}
            playing={watch.playing}
            volume={props.inVoiceTalk ? 45 : 100}
            saidAtMs={watch.receivedAtMs}
            expectedMs={expectedMs}
            onUnavailable={setUnavailableId}
            onNeedsTap={setNeedsTap}
            onDuration={onDuration}
          />
        )}
        <div className={`items-center gap-0.5 py-1 pl-3 pr-1.5 ${props.typing && !hidden ? 'hidden' : 'flex'}`}>
          <div className="min-w-0 flex-1 pr-1">
            <p data-qa="watch-title" className="truncate text-[0.82rem] font-semibold leading-tight text-slate-900">{watch.title ?? copy.name}</p>
            <p data-qa="watch-line" className="truncate text-[0.7rem] leading-tight text-slate-500">{line}</p>
          </div>
          {hidden ? (
            <button type="button" data-qa="watch-show" onClick={() => props.onHiddenChange(false)} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-amber-400 px-3 text-[0.8rem] font-bold text-white active:bg-amber-500">
              <Play size={13} fill="currentColor" aria-hidden="true" />
              {copy.show}
            </button>
          ) : (
            <>
              {canControl ? (
                <>
                  <button type="button" data-qa="watch-pause" className={button} disabled={busy} aria-label={watch.playing ? copy.pause : copy.resume} onClick={() => void act({ action: watch.playing ? 'pause' : 'resume' })}>
                    {watch.playing ? <Pause size={19} /> : <Play size={19} />}
                  </button>
                  {watch.kind === 'program' ? (
                    <button type="button" data-qa="watch-next" className={button} disabled={busy} aria-label={copy.next} onClick={() => void act({ action: 'next', videoId: watch.videoId })}>
                      <SkipForward size={19} />
                    </button>
                  ) : null}
                  <button type="button" data-qa="watch-change" className={button} aria-label={copy.change} onClick={() => props.onSheetOpenChange(true)}>
                    <ListVideo size={19} />
                  </button>
                </>
              ) : null}
              <button type="button" data-qa="watch-hide" className={button} aria-label={copy.hide} onClick={() => { setNeedsTap(false); props.onHiddenChange(true) }}>
                <ChevronUp size={20} />
              </button>
            </>
          )}
        </div>
      </div>
    </>
  )
}

/** Puts something on for the room: a pasted link, or the K-pop list from any song. */
function WatchTogetherSheet(props: { uiLocale: string; on: boolean; send: (body: WatchPost) => Promise<string | null>; onClose: () => void; onStarted: () => void }) {
  const copy = watchTogetherCopy(props.uiLocale)
  const [link, setLink] = useState('')
  const [find, setFind] = useState('')
  const [songs, setSongs] = useState<readonly KpopSong[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // 235 songs: loaded only by those who open this.
  useEffect(() => {
    let closed = false
    void import('@/lib/kpop-playlist').then((module) => { if (!closed) setSongs(module.KPOP_PLAYLIST) }).catch(() => undefined)
    return () => { closed = true }
  }, [])

  const start = async (body: WatchPost) => {
    if (busy) return
    setBusy(true)
    setError(null)
    const failure = await props.send(body)
    setBusy(false)
    if (failure === null) return props.onStarted()
    setError(failure === 'invalid_link' ? copy.invalidLink : failure === 'not_playable' ? copy.notPlayable : copy.failed)
  }
  const wanted = find.trim().toLowerCase()
  const listed = wanted ? songs.filter((song) => song.title.toLowerCase().includes(wanted)) : songs
  const field = 'h-11 w-full min-w-0 rounded-xl bg-slate-100 px-3 text-[16px] text-slate-900 outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-amber-300'
  return (
    <div className="fixed inset-0 z-[140] flex items-end justify-center" role="dialog" aria-modal="true" aria-label={copy.name} data-qa="watch-sheet">
      <button type="button" className="absolute inset-0 bg-black/45" aria-label={copy.hide} onClick={props.onClose} />
      <div className="relative flex max-h-[78dvh] w-full max-w-md flex-col rounded-t-[24px] bg-white px-4 pt-4 text-slate-950" style={{ paddingBottom: 'calc(12px + env(safe-area-inset-bottom, 0px))' }}>
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-[17px] font-bold">{copy.name}</h2>
            <p className="mt-0.5 text-[13px] text-slate-500">{copy.hint}</p>
          </div>
          <button type="button" onClick={props.onClose} aria-label={copy.hide} className="flex h-9 w-9 items-center justify-center rounded-full text-gray-500 active:bg-gray-100">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <form className="mt-3 flex gap-2" onSubmit={(event) => { event.preventDefault(); void start({ action: 'play_link', link }) }}>
          <input data-qa="watch-link" className={field} value={link} onChange={(event) => setLink(event.target.value)} placeholder={copy.linkPlaceholder} inputMode="url" autoCapitalize="off" autoCorrect="off" />
          <button type="submit" data-qa="watch-link-play" disabled={busy || !link.trim()} className="h-11 shrink-0 rounded-xl bg-amber-400 px-4 text-[15px] font-bold text-white active:bg-amber-500 disabled:opacity-40">{copy.play}</button>
        </form>
        {error ? <p role="alert" className="mt-2 text-[13px] text-rose-600">{error}</p> : null}
        <div className="mt-4 flex items-center justify-between gap-2">
          <h3 className="text-[15px] font-bold">K-pop</h3>
          <button type="button" data-qa="watch-songs-play" disabled={busy} onClick={() => void start({ action: 'play_songs' })} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-slate-900 px-3.5 text-[13px] font-bold text-white disabled:opacity-40">
            <Play size={13} fill="currentColor" aria-hidden="true" />
            {copy.playSongs}
          </button>
        </div>
        <input data-qa="watch-find" className={`${field} mt-2 shrink-0`} value={find} onChange={(event) => setFind(event.target.value)} placeholder={copy.findSong} autoCapitalize="off" autoCorrect="off" />
        <ul className="mt-1 min-h-[120px] flex-1 overflow-y-auto overscroll-contain">
          {listed.map((song) => (
            <li key={song.id}>
              <button type="button" data-qa="watch-song" disabled={busy} onClick={() => void start({ action: 'play_songs', videoId: song.id })} className="flex w-full items-center gap-2 border-b border-slate-100 py-2.5 text-left active:bg-slate-50 disabled:opacity-50">
                <span className="min-w-0 flex-1 truncate text-[14px]">{song.title}</span>
                <span className="shrink-0 text-[12px] tabular-nums text-slate-400">{Math.floor(song.ms / 60_000)}:{String(Math.floor(song.ms / 1000) % 60).padStart(2, '0')}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="flex items-center justify-between gap-2 pt-2 text-[11px] text-slate-400">
          <span className="min-w-0 truncate">
            {opensOutside() ? (
              <>
                <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer" className="underline">{copy.youtubeTerms}</a>
                {' · '}
                <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer" className="underline">{copy.googlePrivacy}</a>
              </>
            ) : 'youtube.com/t/terms · policies.google.com/privacy'}
          </span>
          {props.on ? (
            <button type="button" data-qa="watch-stop" disabled={busy} onClick={() => void start({ action: 'stop' })} className="shrink-0 text-[13px] font-semibold text-rose-600">{copy.stop}</button>
          ) : null}
        </div>
      </div>
    </div>
  )
}
