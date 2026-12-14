/**
 * Leaving the write screen with the keyboard up (QA 12-12, Galaxy S9).
 *
 * Android makes the page itself shorter while the keyboard is up, so the
 * screen behind the write screen is laid out in the strip above the keyboard.
 * Sliding the write screen away at that moment showed it like that: the feed
 * squeezed, its tab bar sitting on the keyboard. The keyboard goes first; the
 * write screen leaves once the page is tall again, or after a short wait at
 * the latest so a tap on Cancel never hangs. iOS keeps the page's height
 * under the keyboard, so there it leaves at once.
 */

/** How much shorter than its tallest the page must be to count as squeezed by the keyboard. */
export const KEYBOARD_SQUEEZE_MIN_PX = 120
/** The longest a leave waits for the keyboard to go. */
export const KEYBOARD_LEAVE_MAX_WAIT_MS = 400

export function isKeyboardSqueezingPage(tallestPx: number, currentPx: number): boolean {
  return tallestPx - currentPx >= KEYBOARD_SQUEEZE_MIN_PX
}

export type KeyboardLeaveWindow = {
  innerHeight: number
  addEventListener: (type: 'resize', listener: () => void) => void
  removeEventListener: (type: 'resize', listener: () => void) => void
  setTimeout: (handler: () => void, timeout: number) => unknown
  clearTimeout: (id: never) => void
}

/**
 * Runs `leave` once the keyboard no longer squeezes the page. `tallestPx` is
 * the tallest the page has been while the screen was open; `closeKeyboard`
 * takes focus off the field being typed in.
 */
export function leaveAfterKeyboard(
  leave: () => void,
  options: { tallestPx: number; win: KeyboardLeaveWindow; closeKeyboard: () => void },
): void {
  const { tallestPx, win } = options
  if (!isKeyboardSqueezingPage(tallestPx, win.innerHeight)) {
    leave()
    return
  }
  let left = false
  const finish = () => {
    if (left) return
    left = true
    win.removeEventListener('resize', onResize)
    win.clearTimeout(timer as never)
    leave()
  }
  const onResize = () => {
    if (!isKeyboardSqueezingPage(tallestPx, win.innerHeight)) finish()
  }
  win.addEventListener('resize', onResize)
  const timer = win.setTimeout(finish, KEYBOARD_LEAVE_MAX_WAIT_MS)
  options.closeKeyboard()
}

/** Takes focus off whatever is being typed in, which puts the keyboard away. */
export function blurActiveField(doc: { activeElement: unknown }): void {
  const active = doc.activeElement as { blur?: () => void } | null
  if (active && typeof active.blur === 'function') active.blur()
}
