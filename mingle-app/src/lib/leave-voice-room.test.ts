import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { keepVoiceRoom, leaveVoiceRoom, leaveVoiceRoomAfter, VOICE_ROOM_LEFT_EVENT } from '@/lib/leave-voice-room'

const fetchMock = vi.fn(async () => new Response('{}'))
const dispatched: string[] = []

beforeEach(() => {
  vi.useFakeTimers()
  fetchMock.mockClear()
  dispatched.length = 0
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal('window', { setTimeout, clearTimeout, dispatchEvent: (event: Event) => dispatched.push(event.type) })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('leaving a voice room', () => {
  it('leaves the talk and the room in one request, then tells the lists', async () => {
    await leaveVoiceRoom('room 1')
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toContain('/conversations/room%201/voice/leave')
    expect(JSON.parse(String(init.body))).toEqual({ leaveRoom: true })
    expect(init.keepalive).toBe(true)
    expect(dispatched).toEqual([VOICE_ROOM_LEFT_EVENT])
  })

  it('waits for "undo" after leaving from the bubble, and stays when it was pressed', async () => {
    leaveVoiceRoomAfter('a', 5000)
    keepVoiceRoom('a')
    leaveVoiceRoomAfter('b', 5000)
    await vi.advanceTimersByTimeAsync(5000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toContain('/conversations/b/voice/leave')
  })
})
