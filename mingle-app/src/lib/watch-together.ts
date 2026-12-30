import type { KpopSong } from './kpop-playlist'

/**
 * Watching YouTube together in a room (owner, 2026-12-26: "방 안에서 같이
 * 컨텐츠 보기 기능"). The sound and picture always come from YouTube's own
 * player on each phone; a room only keeps which video it is and where it is.
 * Pure rules shared by the server and the room screen.
 */
export type WatchState = {
  kind: 'video' | 'program' | 'off'
  videoId: string | null
  title: string | null
  durationMs: number | null
  positionMs: number
  playing: boolean
  startedByUserId: string
  /** When the video (or the list) was at `positionMs`. */
  anchorAtMs: number
}

/** What a phone shows now. */
export type WatchView = {
  kind: 'video' | 'program'
  videoId: string
  title: string | null
  positionMs: number
  durationMs: number | null
  playing: boolean
  /** Who put it on. */
  byName: string | null
  /** Whose name that is, for the viewer's spelling of it. */
  byUserId?: string
}

export type WatchResponse = { watch: WatchView | null; canControl: boolean }

/** Between two songs of the list, so a phone that is a little ahead does not start the old one again. */
export const SONG_GAP_MS = 1_000
/** A video is over this long after its end. */
const VIDEO_OVER_MS = 1_500
const MAX_DURATION_MS = 12 * 60 * 60_000
/** How far a phone may be from the room before it jumps. */
export const WATCH_DRIFT_MS = 2_500

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/

export function isYoutubeVideoId(value: unknown): value is string {
  return typeof value === 'string' && VIDEO_ID.test(value)
}

function readStartSeconds(raw: string | null): number {
  if (!raw) return 0
  if (/^\d+$/.test(raw)) return Number(raw)
  const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(raw)
  return match ? Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0) : 0
}

/** The video a pasted YouTube link (or the text shared with it) names. */
export function parseYoutubeLink(input: unknown): { videoId: string; startMs: number } | null {
  if (typeof input !== 'string') return null
  // Not a lookbehind: iOS before 16.4 cannot read one.
  const found = /(?:^|[^\w./@-])((?:https?:\/\/)?(?:[a-z0-9-]+\.)*(?:youtube\.com|youtube-nocookie\.com|youtu\.be)\/[^\s<>"']+)/i.exec(input.slice(0, 2000))
  if (!found) return null
  let url: URL
  try {
    url = new URL(/^https?:/i.test(found[1]) ? found[1] : `https://${found[1]}`)
  } catch {
    return null
  }
  const host = url.hostname.toLowerCase()
  const isShort = host === 'youtu.be'
  if (!isShort && !/(^|\.)youtube(-nocookie)?\.com$/.test(host)) return null
  const parts = url.pathname.split('/').filter(Boolean)
  const videoId = isShort
    ? parts[0]
    : url.searchParams.get('v') ?? (['shorts', 'live', 'embed', 'v'].includes(parts[0] ?? '') ? parts[1] : undefined)
  if (!isYoutubeVideoId(videoId)) return null
  const startMs = readStartSeconds(url.searchParams.get('t') ?? url.searchParams.get('start')) * 1000
  return { videoId, startMs: Math.min(startMs, MAX_DURATION_MS) }
}

export function readDurationMs(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1_000 && value <= MAX_DURATION_MS ? Math.round(value) : null
}

function programLengthMs(songs: readonly KpopSong[]): number {
  return songs.reduce((sum, song) => sum + song.ms + SONG_GAP_MS, 0)
}

/** Where a song starts in the list; null for one that is not in it. */
export function songOffsetMs(songs: readonly KpopSong[], videoId: string): number | null {
  let offset = 0
  for (const song of songs) {
    if (song.id === videoId) return offset
    offset += song.ms + SONG_GAP_MS
  }
  return null
}

/** The song the list is at, which goes round for ever. */
export function songAt(songs: readonly KpopSong[], positionMs: number): { song: KpopSong; index: number; positionMs: number } | null {
  const length = programLengthMs(songs)
  if (length <= 0) return null
  let rest = ((positionMs % length) + length) % length
  for (const [index, song] of songs.entries()) {
    if (rest < song.ms + SONG_GAP_MS) return { song, index, positionMs: Math.min(rest, song.ms) }
    rest -= song.ms + SONG_GAP_MS
  }
  return null
}

/** Into the video (or the list) now. */
export function currentPositionMs(state: Pick<WatchState, 'positionMs' | 'playing' | 'anchorAtMs'>, now: number): number {
  return state.positionMs + (state.playing ? Math.max(0, now - state.anchorAtMs) : 0)
}

/** What to show now; null when nothing is on or the video is over. */
export function resolveWatchView(state: WatchState, songs: readonly KpopSong[], now: number): Omit<WatchView, 'byName' | 'byUserId'> | null {
  if (state.kind === 'off') return null
  const positionMs = currentPositionMs(state, now)
  if (state.kind === 'program') {
    const at = songAt(songs, positionMs)
    return at && { kind: 'program', videoId: at.song.id, title: at.song.title, positionMs: at.positionMs, durationMs: at.song.ms, playing: state.playing }
  }
  if (!state.videoId || (state.durationMs !== null && positionMs > state.durationMs + VIDEO_OVER_MS)) return null
  return { kind: 'video', videoId: state.videoId, title: state.title, positionMs, durationMs: state.durationMs, playing: state.playing }
}
