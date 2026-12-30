import { KPOP_PLAYLIST } from '@/lib/kpop-playlist'
import { prisma } from '@/lib/prisma'
import {
  currentPositionMs, isYoutubeVideoId, parseYoutubeLink, readDurationMs, resolveWatchView, songAt, songOffsetMs,
  SONG_GAP_MS, type WatchResponse, type WatchState,
} from '@/lib/watch-together'
import { resolveRoyceRoomHost } from '@/server/voice/royce-room'

/**
 * Who may change what is on: anyone in a chat between friends, only the host
 * in an open room (strangers come and go there). Nothing is on by itself: the
 * K-pop list that ran in Royce's room for two days kept nobody longer, and the
 * owner had it taken out (2026-12-28).
 */
type WatchRoom = { hostUserId: string | null }

export type WatchAction =
  | { action: 'play_link'; link: string }
  | { action: 'play_songs'; videoId?: string }
  | { action: 'pause' | 'resume' | 'stop' }
  | { action: 'next'; videoId: string }
  | { action: 'duration'; videoId: string; durationMs: number }

export type WatchActionError = 'forbidden' | 'invalid_action' | 'invalid_link' | 'not_playable' | 'nothing_on'

export async function readWatchRoom(conversationId: string): Promise<WatchRoom | null> {
  const channel = await prisma.appConversationChannel.findUnique({
    where: { id: conversationId },
    select: { isPublic: true, isDuoCall: true, ownerUserId: true },
  })
  // The screen of a 1:1 voice talk from a post is the call.
  if (!channel || channel.isDuoCall) return null
  if (!channel.isPublic) return { hostUserId: null }
  const royce = await resolveRoyceRoomHost(conversationId)
  return { hostUserId: royce ?? channel.ownerUserId }
}

async function readState(conversationId: string): Promise<WatchState | null> {
  const row = await prisma.appWatchSession.findUnique({ where: { channelId: conversationId } })
  if (!row) return null
  return {
    kind: row.kind === 'program' || row.kind === 'video' ? row.kind : 'off',
    videoId: row.videoId,
    title: row.title,
    durationMs: row.durationMs,
    positionMs: row.positionMs,
    playing: row.playing,
    startedByUserId: row.startedByUserId,
    anchorAtMs: row.anchorAt.getTime(),
  }
}

/** What the room is watching, and the state it comes from. */
async function readCurrent(conversationId: string, now: number) {
  const state = await readState(conversationId)
  const view = state && resolveWatchView(state, KPOP_PLAYLIST, now)
  return state && view ? { state, view } : null
}

export async function readWatch(conversationId: string, room: WatchRoom, viewerUserId: string, now: number = Date.now()): Promise<WatchResponse> {
  const canControl = room.hostUserId === null || room.hostUserId === viewerUserId
  const current = await readCurrent(conversationId, now)
  if (!current) return { watch: null, canControl }
  const byName = (await prisma.user.findUnique({ where: { id: current.state.startedByUserId }, select: { name: true } }))?.name ?? null
  return { watch: { ...current.view, byName, byUserId: current.state.startedByUserId }, canControl }
}

/** YouTube's own answer on whether other apps may show the video, with its title. */
async function lookUpVideo(videoId: string): Promise<{ playable: boolean; title: string | null }> {
  try {
    const watchUrl = encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)
    const response = await fetch(`https://www.youtube.com/oembed?format=json&url=${watchUrl}`, { signal: AbortSignal.timeout(4_000) })
    if ([400, 401, 403, 404].includes(response.status)) return { playable: false, title: null }
    if (!response.ok) return { playable: true, title: null }
    const body = await response.json() as { title?: unknown }
    return { playable: true, title: typeof body.title === 'string' ? body.title.slice(0, 200) : null }
  } catch {
    // YouTube did not answer in time: the player says so if it cannot play it.
    return { playable: true, title: null }
  }
}

export function readWatchAction(body: unknown): WatchAction | null {
  const input = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  switch (input.action) {
    case 'pause': case 'resume': case 'stop': return { action: input.action }
    case 'play_link': return typeof input.link === 'string' ? { action: 'play_link', link: input.link } : null
    case 'play_songs':
      if (input.videoId === undefined) return { action: 'play_songs' }
      return isYoutubeVideoId(input.videoId) ? { action: 'play_songs', videoId: input.videoId } : null
    case 'next': return isYoutubeVideoId(input.videoId) ? { action: 'next', videoId: input.videoId } : null
    case 'duration': {
      const durationMs = readDurationMs(input.durationMs)
      return isYoutubeVideoId(input.videoId) && durationMs !== null ? { action: 'duration', videoId: input.videoId, durationMs } : null
    }
    default: return null
  }
}

async function save(conversationId: string, state: WatchState) {
  const data = {
    kind: state.kind, videoId: state.videoId, title: state.title, durationMs: state.durationMs,
    positionMs: state.positionMs, playing: state.playing, startedByUserId: state.startedByUserId, anchorAt: new Date(state.anchorAtMs),
  }
  await prisma.appWatchSession.upsert({ where: { channelId: conversationId }, create: { channelId: conversationId, ...data }, update: data })
}

/** `changed`: the others in the room have something new to load. */
export async function changeWatch(input: { conversationId: string; room: WatchRoom; userId: string; action: WatchAction; now?: number }): Promise<{ ok: true; changed: boolean } | { ok: false; error: WatchActionError }> {
  const { conversationId, room, userId, action } = input
  const now = input.now ?? Date.now()

  // Any phone in the room: how long the video is, once, so the server knows when it is over.
  if (action.action === 'duration') {
    const { count } = await prisma.appWatchSession.updateMany({
      where: { channelId: conversationId, kind: 'video', videoId: action.videoId, durationMs: null },
      data: { durationMs: action.durationMs },
    })
    return { ok: true, changed: count > 0 }
  }
  if (room.hostUserId !== null && room.hostUserId !== userId) return { ok: false, error: 'forbidden' }

  const fresh = { videoId: null, title: null, durationMs: null, positionMs: 0, playing: true, startedByUserId: userId, anchorAtMs: now }
  if (action.action === 'play_link') {
    const link = parseYoutubeLink(action.link)
    if (!link) return { ok: false, error: 'invalid_link' }
    const video = await lookUpVideo(link.videoId)
    if (!video.playable) return { ok: false, error: 'not_playable' }
    await save(conversationId, { ...fresh, kind: 'video', videoId: link.videoId, title: video.title, positionMs: link.startMs, anchorAtMs: input.now ?? Date.now() })
    return { ok: true, changed: true }
  }
  if (action.action === 'play_songs') {
    // With no song asked for, a different one each time.
    const videoId = action.videoId ?? KPOP_PLAYLIST[now % KPOP_PLAYLIST.length]?.id
    const positionMs = videoId ? songOffsetMs(KPOP_PLAYLIST, videoId) : null
    if (positionMs === null) return { ok: false, error: 'invalid_action' }
    await save(conversationId, { ...fresh, kind: 'program', positionMs })
    return { ok: true, changed: true }
  }
  if (action.action === 'stop') {
    await prisma.appWatchSession.deleteMany({ where: { channelId: conversationId } })
    return { ok: true, changed: true }
  }

  const current = await readCurrent(conversationId, now)
  if (!current) return { ok: false, error: 'nothing_on' }
  const { state } = current
  if (action.action === 'next') {
    const at = state.kind === 'program' ? songAt(KPOP_PLAYLIST, currentPositionMs(state, now)) : null
    // Pressed twice, or by two people: only the song they saw is skipped.
    if (!at || at.song.id !== action.videoId) return { ok: true, changed: false }
    const positionMs = (songOffsetMs(KPOP_PLAYLIST, at.song.id) ?? 0) + at.song.ms + SONG_GAP_MS
    await save(conversationId, { ...fresh, kind: 'program', positionMs: at.index + 1 === KPOP_PLAYLIST.length ? 0 : positionMs })
    return { ok: true, changed: true }
  }
  const playing = action.action === 'resume'
  if (state.playing === playing) return { ok: true, changed: false }
  // Within the song, not since 1970: the column is a 32-bit number.
  const songStart = state.kind === 'program' ? songOffsetMs(KPOP_PLAYLIST, current.view.videoId) ?? 0 : 0
  await save(conversationId, { ...state, positionMs: songStart + current.view.positionMs, playing, anchorAtMs: now })
  return { ok: true, changed: true }
}
