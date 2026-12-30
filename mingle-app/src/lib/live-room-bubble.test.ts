import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { LEGAL_DOCUMENT_LOCALES } from '@/i18n/config'
import { liveRoomBubbleCopy } from '@/i18n/live-room-bubble-copy'
import {
  isTouchAtScreenEdge,
  BUBBLE_EDGE_GAP,
  BUBBLE_HANDLE_WIDTH,
  applyNativeVoiceEvent,
  bubbleDropPoint,
  bubbleLeft,
  clampBubbleY,
  getLiveRoomBubbleForTests,
  getRememberedLiveRoom,
  isOverBubbleDrop,
  publishLiveStt,
  publishVisibleRoom,
  rememberLiveRoom,
  resetLiveRoomBubbleForTests,
  setLiveRoomOwnCall,
  restBubble,
} from './live-room-bubble'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const bubbleSource = read('../components/live-room-bubble.tsx')
const tabBarSource = read('../components/bottom-tab-bar.tsx')
const listSource = read('../components/conversation-list.tsx')
const panelSource = read('../components/LivePhoneDemo/VoiceTalkPanel.tsx')

const member = (userId: string, patch: Partial<{ name: string; isLocal: boolean; isSpeaking: boolean }> = {}) => ({
  userId, name: patch.name ?? userId, isLocal: patch.isLocal === true, isSpeaking: patch.isSpeaking === true,
})
const room = (conversationId: string, members: ReturnType<typeof member>[]) => ({ type: 'room', conversationId, snapshot: { members } })

/** The server's word on a voice room's call: it has a host. A private chat's call has no stage. */
const voiceRoom = (conversationId: string) => ({ type: 'status', conversationId, call: { participants: [], stage: { hostUserId: 'host' } } })

beforeEach(() => resetLiveRoomBubbleForTests())

describe('live room bubble: when it shows', () => {
  it('shows a call in a room that is not on screen, and hides it for the room on screen', () => {
    rememberLiveRoom('r1', { title: 'Seoul trip', lang: 'ko' })
    applyNativeVoiceEvent({ type: 'state', phase: 'connected', conversationId: 'r1' })
    applyNativeVoiceEvent(voiceRoom('r1'))
    expect(getLiveRoomBubbleForTests()).toMatchObject({ kind: 'voice', conversationId: 'r1', title: 'Seoul trip' })
    publishVisibleRoom('r1')
    expect(getLiveRoomBubbleForTests()).toBeNull()
    publishVisibleRoom('other')
    expect(getLiveRoomBubbleForTests()?.conversationId).toBe('r1')
  })

  it('goes away when the phone leaves the call', () => {
    applyNativeVoiceEvent(voiceRoom('r1'))
    applyNativeVoiceEvent(room('r1', [member('me', { isLocal: true })]))
    expect(getLiveRoomBubbleForTests()).not.toBeNull()
    applyNativeVoiceEvent({ type: 'state', phase: 'left', conversationId: 'r1' })
    expect(getLiveRoomBubbleForTests()).toBeNull()
  })

  // Owner, 2026-12-24: never over the chat itself, but there once the chat is
  // left, like speech recognition.
  it('shows a chat’s voice talk only after the chat is left, with the chat’s photo', () => {
    publishVisibleRoom('chat')
    rememberLiveRoom('chat', { title: 'Minnya', members: [{ userId: 'b', image: 'b.jpg' }] })
    applyNativeVoiceEvent({ type: 'state', phase: 'connecting', conversationId: 'chat' })
    applyNativeVoiceEvent({ type: 'status', conversationId: 'chat', call: { participants: [{ userId: 'b', image: 'b.jpg' }], stage: null } })
    applyNativeVoiceEvent(room('chat', [member('me', { isLocal: true, isSpeaking: true }), member('b')]))
    expect(getLiveRoomBubbleForTests()).toBeNull()
    publishVisibleRoom(null)
    expect(getLiveRoomBubbleForTests()).toMatchObject({
      kind: 'voice', isVoiceRoom: false, conversationId: 'chat', title: 'Minnya', count: 2,
      members: [{ userId: 'b', image: 'b.jpg' }], face: { userId: 'b', speaking: false },
    })
    applyNativeVoiceEvent(room('chat', [member('me', { isLocal: true }), member('b', { isSpeaking: true })]))
    expect(getLiveRoomBubbleForTests()?.face?.speaking).toBe(true)
    publishVisibleRoom('chat')
    expect(getLiveRoomBubbleForTests()).toBeNull()
  })

  it('stays away from the room on screen when an older list goes away late', () => {
    applyNativeVoiceEvent(room('chat', [member('me', { isLocal: true }), member('b', { name: 'Bo' })]))
    publishVisibleRoom('chat', 'old list')
    publishVisibleRoom('chat', 'new list')
    publishVisibleRoom(null, 'old list')
    expect(getLiveRoomBubbleForTests()).toBeNull()
    publishVisibleRoom(null, 'new list')
    // A page loaded during the call does not know the room's name: the people in it name it.
    expect(getLiveRoomBubbleForTests()?.title).toBe('Bo')
  })

  it('never shows for a 1:1 voice talk from a post, also while the app is still leaving it', () => {
    setLiveRoomOwnCall('post-call')
    applyNativeVoiceEvent(room('post-call', [member('me', { isLocal: true }), member('b')]))
    expect(getLiveRoomBubbleForTests()).toBeNull()
  })

  it('shows live speech recognition when no call is on, and a call wins over it', () => {
    publishLiveStt({ conversationId: 's1', title: 'Notes' })
    expect(getLiveRoomBubbleForTests()).toMatchObject({ kind: 'stt', conversationId: 's1', title: 'Notes', face: null, members: [] })
  })

  it('shows whose room is being listened to, and follows a changed photo', () => {
    publishLiveStt({ conversationId: 's1', title: 'Minnya', members: [{ userId: 'm', image: 'a.jpg' }] })
    const first = getLiveRoomBubbleForTests()
    expect(first?.members).toEqual([{ userId: 'm', image: 'a.jpg' }])
    // The list publishes on every change of its rooms: the same photos draw nothing again.
    publishLiveStt({ conversationId: 's1', title: 'Minnya', members: [{ userId: 'm', image: 'a.jpg' }] })
    expect(getLiveRoomBubbleForTests()).toBe(first)
    publishLiveStt({ conversationId: 's1', title: 'Minnya', members: [{ userId: 'm', image: 'b.jpg' }, { userId: 'n', image: null }] })
    expect(getLiveRoomBubbleForTests()?.members).toHaveLength(2)
  })

  it('shows the host of the room, in the call or not, and how many people are in it', () => {
    applyNativeVoiceEvent({ type: 'state', phase: 'connected', conversationId: 'r9' })
    applyNativeVoiceEvent({ type: 'status', conversationId: 'r9', call: { participants: [{ userId: 'h', image: 'h.jpg' }], stage: { hostUserId: 'h' } } })
    applyNativeVoiceEvent({ type: 'room', conversationId: 'r9', snapshot: { members: [
      { userId: 'me', name: 'Me', isLocal: true, isSpeaking: false },
      { userId: 'b', name: 'Bo', isLocal: false, isSpeaking: true },
      { userId: 'h', name: 'Host', isLocal: false, isSpeaking: false },
    ] } })
    expect(getLiveRoomBubbleForTests()).toMatchObject({ count: 3, face: { userId: 'h', name: 'Host', image: 'h.jpg', speaking: false } })
    // The host is not in the call: still the host's photo.
    applyNativeVoiceEvent({ type: 'room', conversationId: 'r9', snapshot: { members: [
      { userId: 'me', name: 'Me', isLocal: true, isSpeaking: false },
      { userId: 'b', name: 'Bo', isLocal: false, isSpeaking: true },
    ] } })
    expect(getLiveRoomBubbleForTests()).toMatchObject({ count: 2, face: { userId: 'h', image: 'h.jpg', speaking: false } })
  })

  // Owner, 2026-12-31: "Royce만 프사로 보여주면 안되고 스테이지에 올라 있는 사람들 여럿이면 여러명".
  it('shows everybody on the stage of a voice room, the host first, lit up while they speak', () => {
    const person = (userId: string, role: string) => ({ userId, role, image: `${userId}.jpg` })
    const status = (participants: unknown[]) => applyNativeVoiceEvent({ type: 'status', conversationId: 'r9', call: { participants, stage: { hostUserId: 'h' } } })
    applyNativeVoiceEvent(room('r9', [member('me', { isLocal: true }), member('b', { isSpeaking: true }), member('c'), member('h')]))
    status([person('me', 'listener'), person('b', 'speaker'), person('c', 'listener'), person('h', 'speaker')])
    expect(getLiveRoomBubbleForTests()?.members).toEqual([{ userId: 'h', image: 'h.jpg' }, { userId: 'b', image: 'b.jpg', speaking: true }])
    // The host's card in the list of voice rooms still shows the host.
    expect(getLiveRoomBubbleForTests()?.face?.userId).toBe('h')
    // Somebody steps down.
    status([person('me', 'listener'), person('b', 'listener'), person('c', 'listener'), person('h', 'speaker')])
    expect(getLiveRoomBubbleForTests()?.members.map((photo) => photo.userId)).toEqual(['h'])
    // Nobody but me: the host stands for the room.
    status([person('me', 'speaker'), person('b', 'listener')])
    expect(getLiveRoomBubbleForTests()).toMatchObject({ members: [], face: { userId: 'h' } })
  })

  // Owner, 2026-12-31: "보이스톡은 (1:1, 단톡 전부) 일반방도 보이스룸처럼".
  it('shows everybody in a chat’s voice talk, me last, and the chat’s photo while I am alone', () => {
    const person = (userId: string) => ({ userId, role: 'speaker', image: `${userId}.jpg` })
    const status = (ids: string[]) => applyNativeVoiceEvent({ type: 'status', conversationId: 'chat', call: { participants: ids.map(person), stage: null } })
    rememberLiveRoom('chat', { title: 'Trip', members: [{ userId: 'z', image: 'z.jpg' }] })
    applyNativeVoiceEvent(room('chat', [member('me', { isLocal: true })]))
    status(['me'])
    expect(getLiveRoomBubbleForTests()?.members).toEqual([{ userId: 'z', image: 'z.jpg' }])
    applyNativeVoiceEvent(room('chat', [member('me', { isLocal: true }), member('b', { isSpeaking: true })]))
    status(['me', 'b'])
    expect(getLiveRoomBubbleForTests()).toMatchObject({ isVoiceRoom: false, members: [{ userId: 'b', image: 'b.jpg', speaking: true }, { userId: 'me', image: 'me.jpg' }] })
  })

  it('is a rounded square with a leave button tall enough to hit', () => {
    const source = readFileSync(join(process.cwd(), 'src/components/live-room-bubble.tsx'), 'utf8')
    expect(source).toContain('const BOX = { width: 124, height: 150 };')
    expect(source).toContain('const LEAVE_HEIGHT_PX = 40;')
    // The photo, then one line (the count and the name, one size), then the leave button.
    const photo = source.indexOf('h-[72px] w-[72px]')
    const line = source.indexOf('data-qa="live-room-bubble-line"')
    const leave = source.indexOf('data-qa="live-room-bubble-leave"')
    expect(photo).toBeGreaterThan(0)
    expect(line).toBeGreaterThan(photo)
    expect(leave).toBeGreaterThan(line)
    expect(source.indexOf('data-qa="live-room-bubble-count"')).toBeGreaterThan(line)
    expect(source.indexOf('data-qa="live-room-bubble-title"')).toBeGreaterThan(line)
    applyNativeVoiceEvent(voiceRoom('r1'))
    applyNativeVoiceEvent(room('r1', [member('me', { isLocal: true })]))
    expect(getLiveRoomBubbleForTests()?.kind).toBe('voice')
    publishLiveStt(null)
    applyNativeVoiceEvent({ type: 'state', phase: 'left', conversationId: 'r1' })
    expect(getLiveRoomBubbleForTests()).toBeNull()
  })

  it('remembers the title and the language a call was joined in, for undo', () => {
    rememberLiveRoom('r1', { title: 'Seoul trip', lang: 'ko' })
    rememberLiveRoom('r1', { title: '' })
    expect(getRememberedLiveRoom('r1')).toEqual({ title: 'Seoul trip', lang: 'ko' })
    expect(panelSource).toContain('rememberLiveRoom(input.conversationId, { title: input.title, lang: input.lang })')
  })
})

describe('live room bubble: where it rests', () => {
  const box = { width: 156, height: 72 }
  const area = { width: 375, height: 812, top: 64, bottom: 86 }

  it('rests on the nearer side', () => {
    expect(restBubble({ x: 40, y: 300 }, box, area)).toEqual({ side: 'left', y: 300, folded: false })
    expect(restBubble({ x: 200, y: 300 }, box, area)).toEqual({ side: 'right', y: 300, folded: false })
    expect(bubbleLeft({ side: 'left', y: 300, folded: false }, box, area)).toBe(BUBBLE_EDGE_GAP)
    expect(bubbleLeft({ side: 'right', y: 300, folded: false }, box, area)).toBe(375 - 156 - BUBBLE_EDGE_GAP)
  })

  it('stays clear of the top and of the tab bar', () => {
    expect(clampBubbleY(0, box, area)).toBe(64 + BUBBLE_EDGE_GAP)
    expect(clampBubbleY(9999, box, area)).toBe(812 - 86 - 72 - BUBBLE_EDGE_GAP)
  })

  it('moves up when the keyboard takes the bottom of the screen', () => {
    const withKeyboard = { ...area, height: 500 }
    expect(clampBubbleY(600, box, withKeyboard)).toBe(500 - 86 - 72 - BUBBLE_EDGE_GAP)
  })

  it('folds into a handle when thrown past an edge', () => {
    expect(restBubble({ x: -60, y: 300 }, box, area)).toMatchObject({ side: 'left', folded: true })
    expect(restBubble({ x: 375 - 156 + 60, y: 300 }, box, area)).toMatchObject({ side: 'right', folded: true })
    expect(bubbleLeft({ side: 'right', y: 300, folded: true }, box, area)).toBe(375 - BUBBLE_HANDLE_WIDTH)
    expect(bubbleLeft({ side: 'left', y: 300, folded: true }, box, area)).toBe(0)
  })

  it('knows when it is over the leave circle at the bottom centre', () => {
    const drop = bubbleDropPoint(area)
    expect(drop.x).toBe(375 / 2)
    expect(isOverBubbleDrop({ x: drop.x - box.width / 2, y: drop.y - box.height / 2 }, box, area)).toBe(true)
    expect(isOverBubbleDrop({ x: 8, y: 100 }, box, area)).toBe(false)
  })
})

describe('live room bubble: wiring', () => {
  it('is drawn with the tab bar, so it is on every tab', () => {
    expect(tabBarSource).toContain('<LiveRoomBubble')
  })

  it('leaves a call without asking and offers undo; a tap goes to the room', () => {
    expect(bubbleSource).toContain('postToApp({ type: "native_voice_close" });')
    expect(bubbleSource).toContain('data-qa="live-room-bubble-undo"')
    expect(bubbleSource).toContain('type: "native_voice_open"')
    expect(bubbleSource).toContain('replaceWithConversationListThenPush(router, conversationListHref, view.conversationId);')
    expect(bubbleSource).not.toContain('window.confirm')
  })

  it('gets the room on screen and the live speech recognition from the chat list', () => {
    expect(listSource).toContain('publishVisibleRoom(activeConversationIdForBubble, bubbleSource);')
    expect(listSource).toContain('publishLiveStt(liveConversationId ? {')
    expect(listSource).toContain('members: bubblePhotos(liveConversationMembers, liveConversationBlocked)')
    expect(listSource).toContain('members: bubblePhotos(activeConversationMembers, activeConversationBlocked)')
    expect(listSource).toContain('image: blocked ? null : image')
    expect(listSource).toContain('setLiveRoomHandlers(null);')
  })

  it('has its words in all 15 languages', () => {
    for (const locale of LEGAL_DOCUMENT_LOCALES) {
      for (const value of Object.values(liveRoomBubbleCopy(locale))) expect(value).toBeTruthy()
    }
    expect(liveRoomBubbleCopy('ko').undo).toBe('되돌리기')
  })
})

describe('taking hold of the bubble by the edge of the screen', () => {
  it('keeps the phone swipe out only near a side', () => {
    expect(isTouchAtScreenEdge(374, 375)).toBe(true)
    expect(isTouchAtScreenEdge(3, 375)).toBe(true)
    expect(isTouchAtScreenEdge(300, 375)).toBe(false)
  })
})
