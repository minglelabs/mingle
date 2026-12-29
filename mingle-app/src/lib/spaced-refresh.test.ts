import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSpacedRefresh } from './spaced-refresh'

describe('createSpacedRefresh', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('runs the first request at once and the ones right after it as one', () => {
    const refresh = vi.fn()
    const spaced = createSpacedRefresh(refresh, () => 1000)
    spaced.request()
    expect(refresh).toHaveBeenCalledTimes(1)
    for (let i = 0; i < 20; i += 1) spaced.request()
    expect(refresh).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(999)
    expect(refresh).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    expect(refresh).toHaveBeenCalledTimes(2)
    // Nothing asked for since: nothing more runs.
    vi.advanceTimersByTime(10_000)
    expect(refresh).toHaveBeenCalledTimes(2)
    spaced.request()
    expect(refresh).toHaveBeenCalledTimes(3)
  })

  it('takes the gap that holds when it is asked', () => {
    const refresh = vi.fn()
    let gap = 3000
    const spaced = createSpacedRefresh(refresh, () => gap)
    spaced.request()
    gap = 100
    vi.advanceTimersByTime(100)
    spaced.request()
    expect(refresh).toHaveBeenCalledTimes(2)
  })

  it('runs nothing after it was cancelled', () => {
    const refresh = vi.fn()
    const spaced = createSpacedRefresh(refresh, () => 1000)
    spaced.request()
    spaced.request()
    spaced.cancel()
    vi.advanceTimersByTime(5000)
    expect(refresh).toHaveBeenCalledTimes(1)
  })
})
