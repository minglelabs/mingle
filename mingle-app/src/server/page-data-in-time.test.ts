import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PAGE_DATA_WAIT_MS, pageDataInTime } from '@/server/page-data-in-time'

const after = <T>(ms: number, value: T) => new Promise<T>((resolve) => { setTimeout(() => resolve(value), ms) })
const failAfter = (ms: number) => new Promise<never>((_, reject) => { setTimeout(() => reject(new Error('no database')), ms) })

describe('pageDataInTime', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  beforeEach(() => { vi.useFakeTimers(); warn.mockClear() })
  afterEach(() => { vi.useRealTimers() })

  it('gives the data when it comes in time, and leaves no timer behind', async () => {
    const data = pageDataInTime('conversations', after(300, ['room']))
    await vi.advanceTimersByTimeAsync(300)
    await expect(data).resolves.toEqual(['room'])
    expect(vi.getTimerCount()).toBe(0)
    expect(warn).not.toHaveBeenCalled()
  })

  it('sends the page without data that takes longer than a moment (13 s on 2026-12-24)', async () => {
    const data = pageDataInTime('conversations', after(13_000, ['room']))
    await vi.advanceTimersByTimeAsync(PAGE_DATA_WAIT_MS)
    await expect(data).resolves.toBeNull()
    expect(warn).toHaveBeenCalledWith('[page-data] sent_without', { page: 'conversations', waitMs: PAGE_DATA_WAIT_MS })
    expect(PAGE_DATA_WAIT_MS).toBeLessThanOrEqual(1000)
  })

  it('sends the page when the data cannot be read, instead of an error page', async () => {
    const data = pageDataInTime('mypage', failAfter(100))
    await vi.advanceTimersByTimeAsync(100)
    await expect(data).resolves.toBeNull()
    expect(warn).toHaveBeenCalledWith('[page-data] failed', { page: 'mypage', error: 'Error' })
  })

  it('handles a failure that comes after the page has gone out', async () => {
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    const data = pageDataInTime('conversations', failAfter(5_000))
    await vi.advanceTimersByTimeAsync(PAGE_DATA_WAIT_MS)
    await expect(data).resolves.toBeNull()
    await vi.advanceTimersByTimeAsync(5_000)
    vi.useRealTimers()
    await new Promise((resolve) => setTimeout(resolve, 0))
    process.off('unhandledRejection', unhandled)
    expect(unhandled).not.toHaveBeenCalled()
  })
})
