'use client'

import { useEffect, useRef } from 'react'
import { WATCH_DRIFT_MS } from '@/lib/watch-together'

/**
 * YouTube's own player, held at the room's second. Nothing may be drawn over
 * it and it may not play unseen (YouTube's rules for its player), so it is at
 * least 200 px tall and stops while the app is in the background.
 */
type YT = {
  loadVideoById: (input: { videoId: string; startSeconds: number }) => void
  playVideo: () => void
  pauseVideo: () => void
  seekTo: (seconds: number, allowSeekAhead: boolean) => void
  setVolume: (volume: number) => void
  getCurrentTime: () => number
  getDuration: () => number
  getPlayerState: () => number
  getVideoData?: () => { video_id?: string; isLive?: boolean }
  destroy: () => void
}
type YTApi = { Player: new (element: HTMLElement, options: { events: Record<string, (event: { data: number; target: YT }) => void> }) => YT }
type YTWindow = Window & { YT?: Partial<YTApi>; onYouTubeIframeAPIReady?: () => void; __MINGLE_YOUTUBE_OPENS_OUTSIDE__?: boolean }

const ENDED = 0
const PLAYING = 1
const BUFFERING = 3
const SYNC_INTERVAL_MS = 4_000
const AUTOPLAY_WAIT_MS = 5_000

/**
 * App builds before 2026-12-26 would put a YouTube page (the player's title
 * or logo, the terms) in the app's place, and the room would be gone.
 */
export function opensOutside(): boolean {
  const target = window as YTWindow & { ReactNativeWebView?: unknown }
  return !target.ReactNativeWebView || target.__MINGLE_YOUTUBE_OPENS_OUTSIDE__ === true
}

let apiPromise: Promise<YTApi> | null = null
function loadYoutubeApi(): Promise<YTApi> {
  apiPromise ??= new Promise<YTApi>((resolve, reject) => {
    const target = window as YTWindow
    if (target.YT?.Player) return resolve(target.YT as YTApi)
    const previous = target.onYouTubeIframeAPIReady
    target.onYouTubeIframeAPIReady = () => {
      previous?.()
      resolve(target.YT as YTApi)
    }
    const script = document.createElement('script')
    script.src = 'https://www.youtube.com/iframe_api'
    script.onerror = () => {
      apiPromise = null
      script.remove()
      reject(new Error('youtube_api_failed'))
    }
    document.head.appendChild(script)
  })
  return apiPromise
}

export type YoutubePlayerProps = {
  videoId: string
  playing: boolean
  volume: number
  /** When the room last said where it is: checked against it at once, then every few seconds. */
  saidAtMs: number
  /** Where the room is now, in ms. */
  expectedMs: () => number
  onUnavailable: (videoId: string) => void
  /** The phone did not let it start by itself (true), or it is running (false). */
  onNeedsTap: (needed: boolean) => void
  onDuration: (videoId: string, durationMs: number) => void
}

export default function YoutubePlayer(props: YoutubePlayerProps) {
  const holderRef = useRef<HTMLDivElement | null>(null)
  const playerRef = useRef<YT | null>(null)
  const loadedRef = useRef<string | null>(null)
  const syncRef = useRef<() => void>(() => undefined)
  const latest = useRef(props)
  useEffect(() => { latest.current = props })

  useEffect(() => {
    const holder = holderRef.current
    if (!holder) return
    let closed = false
    let tapTimer: number | undefined

    const isLive = (player: YT) => player.getVideoData?.().isLive === true
    const startSeconds = () => Math.max(0, Math.floor(latest.current.expectedMs() / 1000))
    const sync = () => {
      const player = playerRef.current
      if (!player || document.hidden || !latest.current.playing || player.getPlayerState() !== PLAYING || isLive(player)) return
      const expected = latest.current.expectedMs()
      if (Math.abs(player.getCurrentTime() * 1000 - expected) > WATCH_DRIFT_MS) player.seekTo(expected / 1000, true)
    }
    syncRef.current = sync
    const watchForAutoplay = () => {
      window.clearTimeout(tapTimer)
      latest.current.onNeedsTap(false)
      tapTimer = window.setTimeout(() => {
        const state = playerRef.current?.getPlayerState()
        if (!document.hidden && latest.current.playing && state !== undefined && state !== PLAYING && state !== BUFFERING && state !== ENDED) latest.current.onNeedsTap(true)
      }, AUTOPLAY_WAIT_MS)
    }

    const frame = document.createElement('iframe')
    const first = latest.current
    const query = new URLSearchParams({
      enablejsapi: '1', origin: window.location.origin, autoplay: first.playing ? '1' : '0', playsinline: '1', rel: '0', fs: '0', start: String(startSeconds()),
    })
    frame.src = `https://www.youtube.com/embed/${first.videoId}?${query}`
    frame.title = 'YouTube'
    frame.allow = 'autoplay; encrypted-media; picture-in-picture'
    frame.referrerPolicy = 'strict-origin-when-cross-origin'
    if (!opensOutside()) frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation')
    frame.style.cssText = 'width:100%;height:100%;border:0;display:block'
    holder.appendChild(frame)
    loadedRef.current = first.videoId

    loadYoutubeApi().then((api) => {
      if (closed) return
      new api.Player(frame, {
        events: {
          onReady: ({ target: player }) => {
            if (closed) return
            playerRef.current = player
            player.setVolume(latest.current.volume)
            // The room may have gone on to another video while this one loaded.
            if (loadedRef.current !== latest.current.videoId) {
              loadedRef.current = latest.current.videoId
              player.loadVideoById({ videoId: latest.current.videoId, startSeconds: startSeconds() })
            }
            if (latest.current.playing) player.playVideo()
            watchForAutoplay()
          },
          onStateChange: ({ data, target: player }) => {
            if (closed) return
            if (data === PLAYING) {
              window.clearTimeout(tapTimer)
              latest.current.onNeedsTap(false)
              if (!latest.current.playing || document.hidden) return player.pauseVideo()
              const durationMs = player.getDuration() * 1000
              const videoId = player.getVideoData?.().video_id ?? loadedRef.current
              if (videoId && durationMs > 0 && !isLive(player)) latest.current.onDuration(videoId, durationMs)
              sync()
            }
          },
          onError: () => {
            if (closed) return
            window.clearTimeout(tapTimer)
            latest.current.onUnavailable(loadedRef.current ?? latest.current.videoId)
          },
        },
      })
    }).catch(() => { if (!closed) latest.current.onUnavailable(first.videoId) })

    const onVisibility = () => {
      const player = playerRef.current
      if (!player) return
      if (document.hidden) player.pauseVideo()
      else if (latest.current.playing) {
        player.playVideo()
        watchForAutoplay()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    const timer = window.setInterval(sync, SYNC_INTERVAL_MS)
    return () => {
      closed = true
      window.clearInterval(timer)
      window.clearTimeout(tapTimer)
      document.removeEventListener('visibilitychange', onVisibility)
      try { playerRef.current?.destroy() } catch { /* already gone */ }
      playerRef.current = null
      holder.replaceChildren()
    }
  }, [])

  useEffect(() => {
    const player = playerRef.current
    if (!player || loadedRef.current === props.videoId) return
    loadedRef.current = props.videoId
    latest.current.onNeedsTap(false)
    player.loadVideoById({ videoId: props.videoId, startSeconds: Math.max(0, latest.current.expectedMs() / 1000) })
  }, [props.videoId])

  useEffect(() => {
    const player = playerRef.current
    if (!player) return
    if (!props.playing) {
      player.pauseVideo()
    } else if (!document.hidden) {
      player.seekTo(latest.current.expectedMs() / 1000, true)
      player.playVideo()
    }
  }, [props.playing])

  useEffect(() => { syncRef.current() }, [props.saidAtMs])

  useEffect(() => { playerRef.current?.setVolume(props.volume) }, [props.volume])

  return <div ref={holderRef} data-qa="watch-player" className="w-full bg-black" style={{ height: 'max(200px, min(56.25vw, 320px))' }} />
}
