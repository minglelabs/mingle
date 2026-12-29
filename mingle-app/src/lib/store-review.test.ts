import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NATIVE_SHELL_CAPABILITIES_STATE_KEY } from '@/lib/native-device-audio'
import { STORE_REVIEW_AFTER_ROOM_DELAY_MS, requestStoreReviewAfterRoom, resetStoreReviewForTest, shellSupportsStoreReview } from './store-review'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const postMessage = vi.fn()
const fetchMock = vi.fn()
const answer = (body: object) => fetchMock.mockResolvedValueOnce({ ok: true, json: async () => body })

describe('store rating after a room', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    postMessage.mockReset()
    fetchMock.mockReset().mockResolvedValue({ ok: true, json: async () => ({}) })
    resetStoreReviewForTest()
    vi.stubGlobal('window', {
      setTimeout, clearTimeout, navigator: { userAgent: 'iPhone' }, location: { pathname: '/ko/conversations' },
      ReactNativeWebView: { postMessage }, [NATIVE_SHELL_CAPABILITIES_STATE_KEY]: { storeReview: true },
    })
    vi.stubGlobal('document', { visibilityState: 'visible' })
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })
  const settle = () => vi.advanceTimersByTimeAsync(STORE_REVIEW_AFTER_ROOM_DELAY_MS)

  it('opens the store sheet once when the server says it is due', async () => {
    answer({ due: true, asked: false })
    requestStoreReviewAfterRoom('room 1')
    await settle()
    expect(fetchMock.mock.calls[0][0]).toContain('/account/store-review?conversationId=room%201')
    expect(postMessage.mock.calls).toEqual([[JSON.stringify({ type: 'native_store_review_request' })]])
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: 'POST', body: JSON.stringify({ platform: 'ios' }) })
    requestStoreReviewAfterRoom('room 2')
    await settle()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('looks again after the next room when nobody has answered yet, and stops once asked before', async () => {
    answer({ due: false, asked: false })
    requestStoreReviewAfterRoom('a')
    await settle()
    answer({ due: false, asked: true })
    requestStoreReviewAfterRoom('b')
    await settle()
    requestStoreReviewAfterRoom('c')
    await settle()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(postMessage).not.toHaveBeenCalled()
  })

  it('never comes up over a room opened meanwhile', async () => {
    requestStoreReviewAfterRoom('a')()
    await settle()
    expect(fetchMock).not.toHaveBeenCalled()
    let reply: (value: unknown) => void = () => {}
    fetchMock.mockReturnValueOnce(new Promise((resolve) => { reply = resolve }))
    const cancel = requestStoreReviewAfterRoom('a')
    await settle()
    cancel()
    reply({ ok: true, json: async () => ({ due: true, asked: false }) })
    await vi.advanceTimersByTimeAsync(0)
    expect(postMessage).not.toHaveBeenCalled()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('only asks app builds that can show the sheet', () => {
    expect(shellSupportsStoreReview({ type: 'capabilities', storeReview: true })).toBe(true)
    expect(shellSupportsStoreReview({ type: 'capabilities' })).toBe(false)
  })

  it('is wired to leaving a room, after the notification sheet and the contact screen', () => {
    const list = read('../components/conversation-list.tsx')
    const effect = list.slice(list.indexOf('const lastOpenRoomIdRef'), list.indexOf('}, [openRoomId]);'))
    expect(effect.indexOf('requestStoreReviewAfterRoom(leftRoomId)')).toBeGreaterThan(effect.indexOf('requestPushPrompt()'))
    expect(effect).toContain('if (!isDiscoveryPromptDue()) {')
    expect(read('../app/layout.tsx')).not.toContain('StoreReview')
  })
})
