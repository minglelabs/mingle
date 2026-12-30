// The live room bubble: while a voice talk call (or live speech recognition) is
// running in a room that is not on screen, a small floating bubble shows it and
// leads back to the room (docs/home-explore-rooms-plan.md §5). Not system
// picture-in-picture: it is drawn by the page.
//
// The call runs in the app shell (LiveKit) and reports to whatever page is
// loaded through the `mingle:native-voice` window event, so this store hears
// about it on every tab. Live speech recognition is reported by the chat list,
// which owns it, so its bubble exists only on the Chats tab.

import { useSyncExternalStore } from 'react'
import { forgetVoiceTalkDefaults } from '@/lib/voice-talk-defaults'

export const NATIVE_VOICE_EVENT_NAME = 'mingle:native-voice'

export type LiveRoomMember = { userId: string; name: string; isLocal: boolean; isSpeaking: boolean }

/** One of a room's other members, with the photo the chat list shows (components/room-member-photos.tsx). */
export type LiveRoomPhoto = { userId: string; image: string | null; /** Lit up while they speak. */ speaking?: boolean; imageCropScale?: number | null; imageCropX?: number | null; imageCropY?: number | null }

export type LiveSttRoom = {
  conversationId: string
  title: string
  /** The room's other members, at most four: whose photos stand for the room. */
  members?: readonly LiveRoomPhoto[]
}

export type LiveRoomState = {
  /** The call this phone is in. */
  voice: { conversationId: string; members: LiveRoomMember[] } | null
  /** The room whose speech recognition is running (Chats tab only). */
  stt: LiveSttRoom | null
  /** The room on screen now, if any. */
  visibleRoomId: string | null
}

export type LiveRoomBubbleView = {
  kind: 'voice' | 'stt'
  conversationId: string
  title: string
  /**
   * A voice room's host (owner, 2026-11-25), in the call or not; in a chat's
   * voice talk whoever is speaking, else somebody else in it. Drawn when
   * `members` is empty.
   */
  face: { userId: string; name: string; image: string | null; speaking: boolean } | null
  /** How many people are in the call (0 for speech recognition). */
  count: number
  /**
   * Whose photos to show, overlapping: a voice room's stage, the host first
   * (owner, 2026-12-31: "Royce만 프사로 보여주면 안되고 스테이지에 올라 있는
   * 사람들 여럿이면 여러명"), and in a chat's voice talk whoever is in the call
   * (same day: "일반방도 보이스룸처럼"). Until that is known, or while nobody
   * else is in, and for speech recognition: the chat's own photo.
   */
  members: readonly LiveRoomPhoto[]
  /** A voice room's call (it has a host), not a voice talk in a chat. */
  isVoiceRoom: boolean
}

type Remembered = { title: string; lang: string; members?: readonly LiveRoomPhoto[] }

let state: LiveRoomState = { voice: null, stt: null, visibleRoomId: null }
const remembered = new Map<string, Remembered>()
const images = new Map<string, string>()
/** Room id → the host of its call (open rooms have one). */
const hosts = new Map<string, string>()
/** Room id → who may speak in its call: a voice room's stage, everybody in a chat's. */
const stages = new Map<string, readonly LiveRoomPhoto[]>()
const listeners = new Set<() => void>()
let view: LiveRoomBubbleView | null = null
let listening = false

/**
 * What the bubble shows for a state, or null for no bubble. The room on screen
 * never gets one; a call wins over speech recognition. A voice talk in a chat
 * has one too once the chat is left, like speech recognition (owner,
 * 2026-12-24, replacing "never" of the same day).
 */
export function resolveLiveRoomBubble(input: {
  state: LiveRoomState
  titleOf: (conversationId: string) => string
  imageOf: (userId: string) => string | null
  /** The host of a room's call, when the server said who it is; a private chat's call has none. */
  hostOf: (conversationId: string) => string | null
  /** Who may speak in a room's call. */
  stageOf?: (conversationId: string) => readonly LiveRoomPhoto[]
  /** The chat's photo in the list. */
  photosOf?: (conversationId: string) => readonly LiveRoomPhoto[]
}): LiveRoomBubbleView | null {
  const { voice, stt, visibleRoomId } = input.state
  const hostId = voice ? input.hostOf(voice.conversationId) : null
  const localId = voice?.members.find((member) => member.isLocal)?.userId ?? null
  /** Those who speak in the call, the host first and me last; nobody when it would be my face alone. */
  const callFaces = (call: { conversationId: string; members: LiveRoomMember[] }): LiveRoomPhoto[] => {
    const speaking = new Set(call.members.filter((member) => member.isSpeaking).map((member) => member.userId))
    const rank = (userId: string) => (userId === hostId ? 0 : userId === localId ? 2 : 1)
    const people = [...(input.stageOf?.(call.conversationId) ?? [])].sort((left, right) => rank(left.userId) - rank(right.userId))
    if (people.length === 1 && people[0].userId === localId && localId !== hostId) return []
    return people.map((person) => (speaking.has(person.userId) ? { ...person, speaking: true } : person))
  }
  if (voice && hostId && voice.conversationId !== visibleRoomId) {
    // The host's photo, whether or not the host is in the call right now.
    const host = voice.members.find((member) => member.userId === hostId) ?? null
    return {
      kind: 'voice',
      conversationId: voice.conversationId,
      title: input.titleOf(voice.conversationId),
      face: { userId: hostId, name: host?.name ?? '', image: input.imageOf(hostId), speaking: host?.isSpeaking === true },
      count: voice.members.length,
      members: callFaces(voice),
      isVoiceRoom: true,
    }
  }
  if (voice && !hostId && voice.conversationId !== visibleRoomId) {
    const others = voice.members.filter((member) => !member.isLocal)
    const speaker = others.find((member) => member.isSpeaking) ?? null
    const face = speaker ?? others[0] ?? null
    const faces = callFaces(voice)
    return {
      kind: 'voice',
      conversationId: voice.conversationId,
      title: input.titleOf(voice.conversationId) || others.map((member) => member.name).filter(Boolean).join(', '),
      face: face ? { userId: face.userId, name: face.name, image: input.imageOf(face.userId), speaking: speaker !== null } : null,
      count: voice.members.length,
      members: faces.length > 0 ? faces : input.photosOf?.(voice.conversationId) ?? [],
      isVoiceRoom: false,
    }
  }
  if (stt && stt.conversationId !== visibleRoomId) {
    return { kind: 'stt', conversationId: stt.conversationId, title: stt.title, face: null, count: 0, members: stt.members ?? [], isVoiceRoom: false }
  }
  return null
}

function samePhotos(left: readonly LiveRoomPhoto[] = [], right: readonly LiveRoomPhoto[] = []): boolean {
  return left === right || JSON.stringify(left) === JSON.stringify(right)
}

function sameView(left: LiveRoomBubbleView | null, right: LiveRoomBubbleView | null): boolean {
  if (!left || !right) return left === right
  return left.kind === right.kind && left.isVoiceRoom === right.isVoiceRoom && left.conversationId === right.conversationId && left.title === right.title
    && left.face?.userId === right.face?.userId && left.face?.name === right.face?.name
    && left.face?.image === right.face?.image && left.face?.speaking === right.face?.speaking
    && left.count === right.count && samePhotos(left.members, right.members)
}

/**
 * A 1:1 voice talk from a post has its own bubble (src/components/post-call):
 * its call never gets this one (src/components/post-call/use-post-call-session.ts),
 * also while the app is still leaving it after that screen has closed.
 */
const ownCallRoomIds = new Set<string>()
export function setLiveRoomOwnCall(conversationId: string): void {
  if (ownCallRoomIds.has(conversationId)) return
  ownCallRoomIds.add(conversationId)
  refresh()
}

function refresh(): void {
  const next = resolveLiveRoomBubble({
    state: state.voice && ownCallRoomIds.has(state.voice.conversationId) ? { ...state, voice: null } : state,
    titleOf: (conversationId) => remembered.get(conversationId)?.title ?? '',
    imageOf: (userId) => images.get(userId) ?? null,
    hostOf: (conversationId) => hosts.get(conversationId) ?? null,
    stageOf: (conversationId) => stages.get(conversationId) ?? [],
    photosOf: (conversationId) => remembered.get(conversationId)?.members ?? [],
  })
  if (sameView(view, next)) return
  view = next
  for (const listener of listeners) listener()
}

function readMembers(raw: unknown): LiveRoomMember[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((entry): LiveRoomMember[] => {
    const member = entry as Partial<LiveRoomMember> | null
    if (!member || typeof member.userId !== 'string' || !member.userId) return []
    return [{ userId: member.userId, name: typeof member.name === 'string' ? member.name : '', isLocal: member.isLocal === true, isSpeaking: member.isSpeaking === true }]
  })
}

/** One `mingle:native-voice` event (see rn/src/voice/voiceBridge.ts for the shapes). */
export function applyNativeVoiceEvent(detail: unknown): void {
  const event = detail as { type?: unknown; phase?: unknown; conversationId?: unknown; snapshot?: { members?: unknown }; call?: { participants?: unknown; stage?: { hostUserId?: unknown } | null } | null } | null
  if (!event || typeof event.type !== 'string') return
  const conversationId = typeof event.conversationId === 'string' ? event.conversationId : ''
  if (event.type === 'room' && conversationId) {
    const members = readMembers(event.snapshot?.members)
    state = { ...state, voice: { conversationId, members } }
  } else if (event.type === 'state') {
    if (event.phase === 'connecting' || event.phase === 'connected') {
      if (conversationId && state.voice?.conversationId !== conversationId) {
        if (state.voice) forgetVoiceTalkDefaults(state.voice.conversationId)
        state = { ...state, voice: { conversationId, members: [] } }
      }
    } else {
      const over = conversationId || state.voice?.conversationId
      if (over) forgetVoiceTalkDefaults(over)
    }
    const out = event.phase !== 'connecting' && event.phase !== 'connected'
    if (out && (!conversationId || state.voice?.conversationId === conversationId)) {
      // left, error or idle: this phone is out of the call.
      state = { ...state, voice: null }
    }
  } else if (event.type === 'status') {
    // The server's list has the photos; keep them for the bubble's face.
    const participants = Array.isArray(event.call?.participants) ? event.call.participants : []
    const onStage: LiveRoomPhoto[] = []
    for (const entry of participants as Array<{ userId?: unknown; image?: unknown; role?: unknown }>) {
      if (typeof entry?.userId !== 'string') continue
      const image = typeof entry.image === 'string' && entry.image ? entry.image : null
      if (image) images.set(entry.userId, image)
      if (entry.role === 'speaker') onStage.push({ userId: entry.userId, image })
    }
    if (conversationId && event.call) stages.set(conversationId, onStage)
    const hostUserId = event.call?.stage?.hostUserId
    if (conversationId && typeof hostUserId === 'string' && hostUserId) {
      hosts.set(conversationId, hostUserId)
      // A host who is not in the call is not in the list above: read the photo once.
      if (!images.has(hostUserId)) loadHostImage(hostUserId)
    } else if (conversationId && event.call) hosts.delete(conversationId)
  } else {
    return
  }
  refresh()
}

const hostImageAsked = new Set<string>()
let hostImageLoader: ((userId: string) => Promise<string | null>) | null = null

/** How a host's photo is read when the call's list does not have it (set by the bubble; a test may replace it). */
export function setLiveRoomHostImageLoader(loader: ((userId: string) => Promise<string | null>) | null): void {
  hostImageLoader = loader
}

function loadHostImage(userId: string): void {
  if (!hostImageLoader || hostImageAsked.has(userId)) return
  hostImageAsked.add(userId)
  void hostImageLoader(userId).then((image) => {
    if (!image) return
    images.set(userId, image)
    refresh()
  }).catch(() => {
    hostImageAsked.delete(userId)
  })
}

function startListening(): void {
  if (listening || typeof window === 'undefined') return
  listening = true
  window.addEventListener(NATIVE_VOICE_EVENT_NAME, (event) => applyNativeVoiceEvent((event as CustomEvent).detail))
}

/**
 * The room on screen (null: none). Its own bubble is hidden while it is. Each
 * chat list speaks for itself (`source`): one that goes away late must not
 * take back the room another one has on screen, or that room's bubble comes up
 * over it.
 */
const visibleRooms = new Map<unknown, string>()
export function publishVisibleRoom(conversationId: string | null, source: unknown = 'list'): void {
  visibleRooms.delete(source)
  if (conversationId) visibleRooms.set(source, conversationId)
  const visibleRoomId = [...visibleRooms.values()].at(-1) ?? null
  if (state.visibleRoomId === visibleRoomId) return
  state = { ...state, visibleRoomId }
  refresh()
}

/** The room whose speech recognition is running (null: none). Reported by the chat list. */
export function publishLiveStt(room: LiveSttRoom | null): void {
  if (state.stt?.conversationId === room?.conversationId && state.stt?.title === room?.title && samePhotos(state.stt?.members, room?.members)) return
  state = { ...state, stt: room }
  refresh()
}

/** A room's title and photo, and the language its call was joined in (for "undo" after leaving from the bubble). */
export function rememberLiveRoom(conversationId: string, room: { title?: string | null; lang?: string | null; members?: readonly LiveRoomPhoto[] }): void {
  if (!conversationId) return
  const current = remembered.get(conversationId)
  remembered.set(conversationId, { title: room.title?.trim() || current?.title || '', lang: room.lang || current?.lang || '', ...(room.members ?? current?.members ? { members: room.members ?? current?.members } : {}) })
  refresh()
}

export function getRememberedLiveRoom(conversationId: string): Remembered | null {
  return remembered.get(conversationId) ?? null
}

type LiveRoomHandlers = {
  /** Stop the running speech recognition. */
  stopStt?: (conversationId: string) => void
}
let handlers: LiveRoomHandlers = {}

/** The chat list registers how to stop its speech recognition; it clears this when it goes away. */
export function setLiveRoomHandlers(next: LiveRoomHandlers | null): void {
  handlers = next ?? {}
}

export function getLiveRoomHandlers(): LiveRoomHandlers {
  return handlers
}

function subscribe(listener: () => void): () => void {
  startListening()
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Whether a room is on screen now (for the bubble's "shown" record). */
export function isLiveRoomOnScreen(): boolean {
  return state.visibleRoomId !== null
}

/** The same, for a component that must know when it changes. */
export function useIsLiveRoomOnScreen(): boolean {
  return useSyncExternalStore(subscribe, isLiveRoomOnScreen, () => false)
}

/** The bubble to draw, or null. */
export function useLiveRoomBubble(): LiveRoomBubbleView | null {
  return useSyncExternalStore(subscribe, () => view, () => null)
}

export function resetLiveRoomBubbleForTests(): void {
  hosts.clear()
  stages.clear()
  ownCallRoomIds.clear()
  visibleRooms.clear()
  hostImageAsked.clear()
  state = { voice: null, stt: null, visibleRoomId: null }
  remembered.clear()
  images.clear()
  listeners.clear()
  view = null
  handlers = {}
}

export function getLiveRoomBubbleForTests(): LiveRoomBubbleView | null {
  return view
}

// ── Where the bubble rests ──────────────────────────────────────────────────

export type BubbleBox = { width: number; height: number }
export type BubbleArea = {
  width: number
  height: number
  /** Kept clear at the top (status bar, header). */
  top: number
  /** Kept clear at the bottom (tab bar, keyboard). */
  bottom: number
}
export type BubbleRest = { side: 'left' | 'right'; y: number; folded: boolean }

export const BUBBLE_EDGE_GAP = 8
/** Thrown this far past an edge, the bubble folds into a thin handle there. */
export const BUBBLE_FOLD_OVERSHOOT = 28
export const BUBBLE_HANDLE_WIDTH = 18
/** The folded handle is thin: a finger this close to it takes hold of it too. */
export const BUBBLE_HANDLE_REACH = 28
/** A touch this close to a side of the screen can start the iPhone's own back or forward swipe. */
const SCREEN_EDGE_PX = 40

/** Whether a touch on the bubble could also be the start of the phone's back or forward swipe. */
export function isTouchAtScreenEdge(x: number, screenWidth: number): boolean {
  return x <= SCREEN_EDGE_PX || x >= screenWidth - SCREEN_EDGE_PX
}

/** The "let go here to leave" circle, at the bottom centre while dragging. */
export const BUBBLE_DROP_RADIUS = 44

export function clampBubbleY(y: number, box: BubbleBox, area: BubbleArea): number {
  const min = area.top + BUBBLE_EDGE_GAP
  const max = Math.max(min, area.height - area.bottom - box.height - BUBBLE_EDGE_GAP)
  return Math.min(max, Math.max(min, y))
}

/** Where a dragged bubble comes to rest: the nearer side, folded when it was thrown past that edge. */
export function restBubble(drop: { x: number; y: number }, box: BubbleBox, area: BubbleArea): BubbleRest {
  const centre = drop.x + box.width / 2
  const side = centre < area.width / 2 ? 'left' : 'right'
  const folded = side === 'left' ? drop.x < -BUBBLE_FOLD_OVERSHOOT : drop.x + box.width > area.width + BUBBLE_FOLD_OVERSHOOT
  return { side, y: clampBubbleY(drop.y, box, area), folded }
}

/** The left offset a resting bubble is drawn at. */
export function bubbleLeft(rest: BubbleRest, box: BubbleBox, area: BubbleArea): number {
  if (rest.folded) return rest.side === 'left' ? 0 : area.width - BUBBLE_HANDLE_WIDTH
  return rest.side === 'left' ? BUBBLE_EDGE_GAP : area.width - box.width - BUBBLE_EDGE_GAP
}

/** The centre of the leave circle. */
export function bubbleDropPoint(area: BubbleArea): { x: number; y: number } {
  return { x: area.width / 2, y: area.height - area.bottom - BUBBLE_DROP_RADIUS - 12 }
}

/** Whether a bubble dragged to `position` is over the leave circle. */
export function isOverBubbleDrop(position: { x: number; y: number }, box: BubbleBox, area: BubbleArea): boolean {
  const target = bubbleDropPoint(area)
  const dx = position.x + box.width / 2 - target.x
  const dy = position.y + box.height / 2 - target.y
  return Math.hypot(dx, dy) <= BUBBLE_DROP_RADIUS + 14
}
