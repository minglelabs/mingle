'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { buildClientApiPath } from '@/lib/api-contract'
import { MESSAGE_REACTIONS_REFRESH_EVENT } from '@/lib/message-reactions'
import type { WatchResponse, WatchView } from '@/lib/watch-together'

const REFRESH_WHILE_ON_MS = 20_000
/** Every event of the room asks again (a message too), but not more often than this. */
const EVENT_GAP_MS = 1_500

export type WatchNow = WatchView & { receivedAtMs: number }
export type WatchPost = { action: 'play_link'; link: string } | { action: 'play_songs'; videoId?: string } | { action: 'pause' | 'resume' | 'stop' } | { action: 'next'; videoId: string } | { action: 'duration'; videoId: string; durationMs: number }

/** Where the room is now, by this phone's clock since the server's answer. */
export function expectedWatchMs(watch: Pick<WatchNow, 'positionMs' | 'playing' | 'receivedAtMs'>, now: number): number {
  return watch.positionMs + (watch.playing ? Math.max(0, now - watch.receivedAtMs) : 0)
}

/** What this room is watching, kept up to date while the room is on screen. */
export function useWatchTogether(conversationId: string | null, visible: boolean) {
  const [state, setState] = useState<{ conversationId: string; watch: WatchNow | null; canControl: boolean } | null>(null)
  const orderRef = useRef(0)
  // Bumped after each timed read, so one that failed is followed by another.
  const [reads, setReads] = useState(0)
  const path = conversationId ? buildClientApiPath(`/conversations/${encodeURIComponent(conversationId)}/watch`) : null

  const apply = useCallback(async (response: Response, order: number) => {
    const body = await response.json() as WatchResponse
    // An older answer never replaces a newer one.
    if (order !== orderRef.current || !conversationId) return
    setState({ conversationId, canControl: body.canControl === true, watch: body.watch ? { ...body.watch, receivedAtMs: Date.now() } : null })
  }, [conversationId])

  const refresh = useCallback(async () => {
    if (!path) return
    const order = ++orderRef.current
    try {
      const response = await fetch(path, { cache: 'no-store' })
      if (response.ok) await apply(response, order)
    } catch {
      // Asked again by the next event or the timer.
    }
  }, [apply, path])

  /** null: done. Otherwise the server's reason. */
  const send = useCallback(async (body: WatchPost): Promise<string | null> => {
    if (!path) return 'failed'
    const order = ++orderRef.current
    try {
      const response = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      if (response.ok) {
        await apply(response, order)
        return null
      }
      const failure = await response.json().catch(() => null) as { error?: unknown } | null
      return typeof failure?.error === 'string' ? failure.error : 'failed'
    } catch {
      return 'failed'
    }
  }, [apply, path])

  const current = state && state.conversationId === conversationId ? state : null
  const watch = current?.watch ?? null

  useEffect(() => {
    if (!visible || !conversationId) return
    let last = Date.now()
    let timer: number | undefined = window.setTimeout(() => void refresh(), 0)
    const soon = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        last = Date.now()
        void refresh()
      }, Math.max(0, last + EVENT_GAP_MS - Date.now()))
    }
    const onRoomEvent = (event: Event) => { if ((event as CustomEvent<unknown>).detail === conversationId) soon() }
    const onVisibility = () => { if (!document.hidden) void refresh() }
    window.addEventListener(MESSAGE_REACTIONS_REFRESH_EVENT, onRoomEvent)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener(MESSAGE_REACTIONS_REFRESH_EVENT, onRoomEvent)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [conversationId, refresh, visible])

  // While something is on: at its end (the next song, or nothing), and now and then.
  useEffect(() => {
    if (!visible || !watch) return
    const left = watch.playing && watch.durationMs !== null ? watch.durationMs - expectedWatchMs(watch, Date.now()) + 1_600 : REFRESH_WHILE_ON_MS
    const timer = window.setTimeout(() => { if (!document.hidden) void refresh().then(() => setReads((count) => count + 1)) }, Math.min(REFRESH_WHILE_ON_MS, Math.max(700, left)))
    return () => window.clearTimeout(timer)
  }, [reads, refresh, visible, watch])

  return { watch, canControl: current?.canControl ?? false, send }
}
