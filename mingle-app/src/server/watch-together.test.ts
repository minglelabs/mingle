import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ row: null as Record<string, unknown> | null, channel: vi.fn(), royce: vi.fn(), operators: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: {
  appConversationChannel: { findUnique: m.channel },
  user: { findUnique: async ({ where }: { where: { id: string } }) => ({ name: `name-${where.id}` }) },
  appWatchSession: {
    findUnique: async () => m.row,
    upsert: async ({ create, update }: { create: Record<string, unknown>; update: Record<string, unknown> }) => { m.row = m.row ? { ...m.row, ...update } : create },
    deleteMany: async () => { m.row = null },
    updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
      const hit = m.row && Object.entries(where).every(([key, value]) => m.row![key] === value)
      if (hit) m.row = { ...m.row, ...data }
      return { count: hit ? 1 : 0 }
    },
  },
} }))
vi.mock('@/server/voice/royce-room', () => ({ resolveRoyceRoomHost: m.royce }))
vi.mock('@/server/voice/royce-room-operator', () => ({ readOperatorsInRoyceRoom: m.operators }))

import { KPOP_PLAYLIST } from '@/lib/kpop-playlist'
import { changeWatch, readWatch, readWatchAction, readWatchRoom } from './watch-together'

const NOW = Date.parse('2026-12-26T12:00:00Z')
const chat = { hostUserId: null, alwaysOn: false }
const open = { hostUserId: 'host', alwaysOn: false }
const royce = { hostUserId: 'royce', alwaysOn: true }
const change = (room: typeof chat | typeof open | typeof royce, userId: string, action: Parameters<typeof changeWatch>[0]['action'], now = NOW) => changeWatch({ conversationId: 'c', room, userId, action, now })

beforeEach(() => {
  m.row = null
  m.operators.mockResolvedValue([])
  m.royce.mockResolvedValue(null)
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ title: 'A video' })))
})

describe('who may change it', () => {
  it('knows the kinds of room', async () => {
    m.channel.mockResolvedValue({ isPublic: false, isDuoCall: false, ownerUserId: 'o' })
    expect(await readWatchRoom('c')).toEqual(chat)
    m.channel.mockResolvedValue({ isPublic: true, isDuoCall: false, ownerUserId: 'host' })
    expect(await readWatchRoom('c')).toEqual(open)
    m.royce.mockResolvedValue('royce')
    expect(await readWatchRoom('c')).toEqual(royce)
    m.channel.mockResolvedValue({ isPublic: false, isDuoCall: true, ownerUserId: 'o' })
    expect(await readWatchRoom('c')).toBeNull()
  })
  it('only the host in an open room, anyone in a chat', async () => {
    expect(await change(open, 'guest', { action: 'play_songs' })).toEqual({ ok: false, error: 'forbidden' })
    expect(await change(open, 'guest', { action: 'stop' })).toEqual({ ok: false, error: 'forbidden' })
    expect(await change(open, 'host', { action: 'play_songs' })).toMatchObject({ ok: true })
    expect(await change(chat, 'anyone', { action: 'play_songs' })).toMatchObject({ ok: true })
  })
})

describe('a pasted video', () => {
  it('starts where the link says, is paused and goes on from there', async () => {
    await change(chat, 'a', { action: 'play_link', link: 'https://youtu.be/9bZkp7q19f0?t=10' })
    expect((await readWatch('c', chat, 'b', NOW + 5_000)).watch).toMatchObject({ kind: 'video', title: 'A video', positionMs: 15_000, playing: true, byName: 'name-a' })
    await change(chat, 'b', { action: 'pause' }, NOW + 5_000)
    expect((await readWatch('c', chat, 'b', NOW + 60_000)).watch).toMatchObject({ positionMs: 15_000, playing: false })
    await change(chat, 'b', { action: 'resume' }, NOW + 60_000)
    expect((await readWatch('c', chat, 'b', NOW + 61_000)).watch).toMatchObject({ positionMs: 16_000, playing: true })
  })
  it('ends once a phone has said how long it is, which only counts the first time', async () => {
    await change(chat, 'a', { action: 'play_link', link: 'https://youtu.be/9bZkp7q19f0' })
    expect(await change(chat, 'b', { action: 'duration', videoId: '9bZkp7q19f0', durationMs: 20_000 })).toEqual({ ok: true, changed: true })
    expect(await change(chat, 'b', { action: 'duration', videoId: '9bZkp7q19f0', durationMs: 5_000 })).toEqual({ ok: true, changed: false })
    expect((await readWatch('c', chat, 'b', NOW + 19_000)).watch).not.toBeNull()
    expect((await readWatch('c', chat, 'b', NOW + 30_000)).watch).toBeNull()
  })
  it('refuses what is no link and what YouTube does not let others show', async () => {
    expect(await change(chat, 'a', { action: 'play_link', link: 'hello' })).toEqual({ ok: false, error: 'invalid_link' })
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 401 })))
    expect(await change(chat, 'a', { action: 'play_link', link: 'https://youtu.be/9bZkp7q19f0' })).toEqual({ ok: false, error: 'not_playable' })
    expect(m.row).toBeNull()
  })
})

describe('the K-pop list', () => {
  it('goes on to the next song, once for two presses, and round from the last', async () => {
    await change(chat, 'a', { action: 'play_songs', videoId: KPOP_PLAYLIST[3].id })
    expect((await readWatch('c', chat, 'a', NOW)).watch).toMatchObject({ videoId: KPOP_PLAYLIST[3].id, positionMs: 0 })
    await change(chat, 'a', { action: 'next', videoId: KPOP_PLAYLIST[3].id })
    expect(await change(chat, 'b', { action: 'next', videoId: KPOP_PLAYLIST[3].id })).toEqual({ ok: true, changed: false })
    expect((await readWatch('c', chat, 'a', NOW)).watch).toMatchObject({ videoId: KPOP_PLAYLIST[4].id, positionMs: 0 })
    const last = KPOP_PLAYLIST.at(-1)!
    await change(chat, 'a', { action: 'play_songs', videoId: last.id })
    await change(chat, 'a', { action: 'next', videoId: last.id })
    expect((await readWatch('c', chat, 'a', NOW)).watch).toMatchObject({ videoId: KPOP_PLAYLIST[0].id })
  })
})

describe("Royce's room", () => {
  it('always has the list on, the same for everyone, which guests cannot change', async () => {
    const [one, two] = await Promise.all([readWatch('c', royce, 'guest', NOW), readWatch('c', royce, 'royce', NOW)])
    expect(one).toMatchObject({ canControl: false, watch: { kind: 'program', playing: true, byName: 'name-royce' } })
    expect(two.canControl).toBe(true)
    expect(two.watch).toEqual(one.watch)
    expect(m.row).toBeNull()
  })
  it('names the operator account that sits there', async () => {
    m.operators.mockResolvedValue([{ userId: 'op', name: '하은' }])
    expect((await readWatch('c', royce, 'guest', NOW)).watch?.byName).toBe('하은')
  })
  it('stays off once Royce turns it off, until Royce plays the list again', async () => {
    await change(royce, 'royce', { action: 'stop' })
    expect((await readWatch('c', royce, 'guest', NOW + 9e7)).watch).toBeNull()
    await change(royce, 'royce', { action: 'play_songs' })
    expect((await readWatch('c', royce, 'guest', NOW)).watch).not.toBeNull()
  })
  it('pauses in the song it is at, with a number the column can hold', async () => {
    const before = (await readWatch('c', royce, 'royce', NOW)).watch
    await change(royce, 'royce', { action: 'pause' })
    expect(m.row!.positionMs as number).toBeLessThan(2 ** 31 - 1)
    expect((await readWatch('c', royce, 'royce', NOW + 500_000)).watch).toMatchObject({ videoId: before!.videoId, positionMs: before!.positionMs, playing: false })
  })
  it('goes back to the list when a video of Royce is over', async () => {
    await change(royce, 'royce', { action: 'play_link', link: 'https://youtu.be/9bZkp7q19f0' })
    await change(royce, 'guest', { action: 'duration', videoId: '9bZkp7q19f0', durationMs: 10_000 })
    expect((await readWatch('c', royce, 'guest', NOW + 5_000)).watch?.kind).toBe('video')
    expect((await readWatch('c', royce, 'guest', NOW + 60_000)).watch?.kind).toBe('program')
  })
})

it('reads only whole actions', () => {
  expect(readWatchAction({ action: 'next' })).toBeNull()
  expect(readWatchAction({ action: 'play_songs', videoId: 'x' })).toBeNull()
  expect(readWatchAction({ action: 'duration', videoId: '9bZkp7q19f0', durationMs: -4 })).toBeNull()
  expect(readWatchAction({ action: 'nope' })).toBeNull()
  expect(readWatchAction(null)).toBeNull()
})
