import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listenForTapOutside } from './tap-outside'

class FakeNode {}
const bar = { contains: (node: unknown) => node === inBar } as unknown as Element
const inBar = new FakeNode(), chat = new FakeNode()
let target: EventTarget, onTap: ReturnType<typeof vi.fn>, stop: () => void
const fire = (type: string, x = 100, y = 100, on: unknown = chat, pointerId = 1) => {
  const event = Object.assign(new Event(type), { clientX: x, clientY: y, pointerId })
  Object.defineProperty(event, 'target', { value: on })
  target.dispatchEvent(event)
}
beforeEach(() => {
  vi.useFakeTimers(); vi.stubGlobal('Node', FakeNode)
  target = new EventTarget(); onTap = vi.fn(); stop = listenForTapOutside(() => bar, onTap, target)
})
afterEach(() => { stop(); vi.useRealTimers(); vi.unstubAllGlobals() })

describe('listenForTapOutside', () => {
  it('hears a tap on the chat, after the tap\'s own click', () => {
    fire('pointerdown'); fire('pointerup', 103, 102)
    expect(onTap).not.toHaveBeenCalled()
    vi.runAllTimers(); expect(onTap).toHaveBeenCalledTimes(1)
  })
  it.each([
    ['a tap in the bar', () => { fire('pointerdown', 1, 1, inBar); fire('pointerup', 1, 1, inBar) }],
    ['a drag', () => { fire('pointerdown'); fire('pointerup', 100, 160) }],
    ['a scroll', () => { fire('pointerdown'); fire('pointercancel'); fire('pointerup') }],
    ['a long press', () => { fire('pointerdown'); vi.advanceTimersByTime(600); fire('pointerup') }],
    ['a pinch', () => { fire('pointerdown'); fire('pointerdown', 200, 200, chat, 2); fire('pointerup', 200, 200, chat, 2); fire('pointerup') }],
  ])('ignores %s', (_name, act) => { act(); vi.runAllTimers(); expect(onTap).not.toHaveBeenCalled() })
  it('stops listening', () => { fire('pointerdown'); fire('pointerup'); stop(); vi.runAllTimers(); expect(onTap).not.toHaveBeenCalled() })
})
