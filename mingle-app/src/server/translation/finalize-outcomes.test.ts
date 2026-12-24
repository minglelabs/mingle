import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FINALIZE_ANSWER_WAIT_MS, FINALIZE_ARRIVAL_WAIT_MS, beginFinalize, waitForFinalize } from './finalize-outcomes'

const result = { sourceText: '你好', sourceLanguage: 'zh-CN', translations: { ko: '안녕' }, provider: 'p', model: 'm' }

describe('the outcome of a message’s own translation request', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })
  const timed = async (promise: Promise<unknown>, ms: number) => {
    let value: unknown = 'waiting'
    void promise.then((v) => { value = v })
    await vi.advanceTimersByTimeAsync(ms)
    return value
  }

  it('is there as soon as the server has answered, whatever the phone receives', async () => {
    const settle = beginFinalize('s', 'a')
    const waiting = waitForFinalize('s', 'a', '你好 ')
    expect(await timed(waiting, 1000)).toBe('waiting')
    settle(result)
    expect(await timed(waiting, 1)).toEqual(result)
  })
  it('a refused or failed request is not waited for', async () => {
    beginFinalize('s', 'b')(null)
    expect(await timed(waitForFinalize('s', 'b', '你好'), 1)).toBeNull()
  })
  it('a request that never comes, or never ends, is given up', async () => {
    expect(await timed(waitForFinalize('s', 'c', '你好'), FINALIZE_ARRIVAL_WAIT_MS + 200)).toBeNull()
    beginFinalize('s', 'd')
    expect(await timed(waitForFinalize('s', 'd', '你好'), FINALIZE_ANSWER_WAIT_MS + 1)).toBeNull()
  })
  it('never lends a translation of other words, or another room’s', async () => {
    beginFinalize('s', 'e')(result)
    expect(await timed(waitForFinalize('s', 'e', '再见'), 1)).toBeNull()
    expect(await timed(waitForFinalize('other', 'e', '你好'), FINALIZE_ARRIVAL_WAIT_MS + 200)).toBeNull()
  })
})
