/**
 * Calls `onTap` when the screen is tapped anywhere but in `inside`, the way a
 * tap beside the text field puts the keyboard away. A scroll, a drag and a
 * long press are not taps. The tap still does what it was on.
 *
 * Pointer events, not clicks: iPhones send no click for a tap on plain text or
 * empty space. It waits for the click of the same tap, which would land on
 * something else once the screen has moved.
 */
const MOVE_MAX_PX = 10
const PRESS_MAX_MS = 450
const AFTER_CLICK_MS = 40

export function listenForTapOutside(inside: () => Element | null, onTap: () => void, target: EventTarget = document): () => void {
  let start: { id: number; x: number; y: number; at: number } | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  const down = (raw: Event) => {
    const event = raw as PointerEvent
    const isInside = event.target instanceof Node && Boolean(inside()?.contains(event.target))
    // A second finger is a pinch.
    start = isInside || start ? null : { id: event.pointerId, x: event.clientX, y: event.clientY, at: Date.now() }
  }
  const up = (raw: Event) => {
    const event = raw as PointerEvent
    const from = start
    start = null
    if (!from || from.id !== event.pointerId || Date.now() - from.at > PRESS_MAX_MS
      || Math.hypot(event.clientX - from.x, event.clientY - from.y) > MOVE_MAX_PX) return
    timer ??= setTimeout(onTap, AFTER_CLICK_MS)
  }
  const cancel = () => { start = null }
  target.addEventListener('pointerdown', down, true)
  target.addEventListener('pointerup', up, true)
  target.addEventListener('pointercancel', cancel, true)
  return () => {
    if (timer) clearTimeout(timer)
    target.removeEventListener('pointerdown', down, true)
    target.removeEventListener('pointerup', up, true)
    target.removeEventListener('pointercancel', cancel, true)
  }
}
