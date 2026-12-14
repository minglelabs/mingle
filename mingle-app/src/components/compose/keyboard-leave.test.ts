import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  KEYBOARD_LEAVE_MAX_WAIT_MS,
  blurActiveField,
  isKeyboardSqueezingPage,
  leaveAfterKeyboard,
  type KeyboardLeaveWindow,
} from './keyboard-leave'

/** A page whose height the test changes, with timers it runs by hand. */
function fakeWindow(innerHeight: number) {
  const resizeListeners = new Set<() => void>()
  const timers = new Map<number, { handler: () => void; timeout: number }>()
  let nextTimer = 1
  const win: KeyboardLeaveWindow = {
    innerHeight,
    addEventListener: (_type, listener) => { resizeListeners.add(listener) },
    removeEventListener: (_type, listener) => { resizeListeners.delete(listener) },
    setTimeout: (handler, timeout) => {
      timers.set(nextTimer, { handler, timeout })
      return nextTimer++
    },
    clearTimeout: (id) => { timers.delete(id as number) },
  }
  return {
    win,
    resizeTo(height: number) {
      win.innerHeight = height
      for (const listener of [...resizeListeners]) listener()
    },
    runTimers() {
      for (const [id, timer] of [...timers]) {
        timers.delete(id)
        timer.handler()
      }
    },
    timeouts: () => [...timers.values()].map((timer) => timer.timeout),
    listening: () => resizeListeners.size,
  }
}

// QA 12-12 (Galaxy S9): Cancel with the keyboard up showed the feed squeezed above the keyboard.
describe('leaving the write screen with the keyboard up', () => {
  it('knows a page squeezed by the keyboard from one that only lost a toolbar', () => {
    expect(isKeyboardSqueezingPage(668, 376)).toBe(true)
    expect(isKeyboardSqueezingPage(668, 668)).toBe(false)
    expect(isKeyboardSqueezingPage(668, 612)).toBe(false)
    // Never measured (0): nothing to compare with, so nothing to wait for.
    expect(isKeyboardSqueezingPage(0, 376)).toBe(false)
  })

  it('leaves at once when the page is at its full height (iOS, or no keyboard)', () => {
    const page = fakeWindow(812)
    const leave = vi.fn()
    const closeKeyboard = vi.fn()
    leaveAfterKeyboard(leave, { tallestPx: 812, win: page.win, closeKeyboard })
    expect(leave).toHaveBeenCalledTimes(1)
    expect(closeKeyboard).not.toHaveBeenCalled()
    expect(page.listening()).toBe(0)
  })

  it('puts the keyboard away first and leaves once the page is tall again', () => {
    const page = fakeWindow(376)
    const leave = vi.fn()
    const closeKeyboard = vi.fn()
    leaveAfterKeyboard(leave, { tallestPx: 668, win: page.win, closeKeyboard })
    expect(closeKeyboard).toHaveBeenCalledTimes(1)
    expect(leave).not.toHaveBeenCalled()
    // Still squeezed (the suggestion bar went first): keep waiting.
    page.resizeTo(420)
    expect(leave).not.toHaveBeenCalled()
    page.resizeTo(668)
    expect(leave).toHaveBeenCalledTimes(1)
    // Nothing left behind: the later timeout or another resize must not leave twice.
    expect(page.listening()).toBe(0)
    page.runTimers()
    page.resizeTo(668)
    expect(leave).toHaveBeenCalledTimes(1)
  })

  it('never hangs: leaves after a short wait when the page does not grow back', () => {
    const page = fakeWindow(376)
    const leave = vi.fn()
    leaveAfterKeyboard(leave, { tallestPx: 668, win: page.win, closeKeyboard: () => undefined })
    expect(page.timeouts()).toEqual([KEYBOARD_LEAVE_MAX_WAIT_MS])
    expect(KEYBOARD_LEAVE_MAX_WAIT_MS).toBeLessThanOrEqual(500)
    page.runTimers()
    expect(leave).toHaveBeenCalledTimes(1)
    page.resizeTo(668)
    expect(leave).toHaveBeenCalledTimes(1)
  })

  it('takes focus off the field being typed in', () => {
    const blur = vi.fn()
    blurActiveField({ activeElement: { blur } })
    expect(blur).toHaveBeenCalledTimes(1)
    expect(() => blurActiveField({ activeElement: null })).not.toThrow()
  })

  it('is how the write screen closes on Cancel and after Post, and how it goes back to the kinds', () => {
    const screen = readFileSync(join(process.cwd(), 'src/components/compose/compose-screen.tsx'), 'utf8')
    // Cancel and the publish hand-off both go through the keyboard-first close.
    expect(screen.match(/closeScreen\(\(\) => \{/g)).toHaveLength(2)
    expect(screen).toContain('leaveAfterKeyboard(close, {')
    // QA 12-12 (iPhone): back to the choice of kind left the caption focused and the keyboard over the rows.
    expect(screen).toMatch(/const reopenCategoryChoice = useCallback\(\(\) => \{\s*blurActiveField\(document\)\s*setCategoryChosen\(false\)/)
    expect(screen).toContain('reopenCategoryChoice()\n        return true')
    expect(screen).toContain('onReopen={reopenCategoryChoice}')
  })
})
