'use client'

import { useLayoutEffect, useRef, useState, type RefObject } from 'react'

/**
 * How much of the chat's top the voice room's stage takes. It only grows while
 * the stage is there: folding the stage moves the stage alone, and the messages
 * stay where they are, like a background (owner, 2026-12-30: "메시지는 메시지고
 * 배경처럼 가만히 있어야하고 패널만 움직여야하는데"). Gone with the stage (0).
 */
export function nextRoomTopHeight(held: number, measured: number): number {
  return measured <= 0 ? 0 : Math.max(held, measured)
}

export function useHeldRoomTopHeight(measured: number, off = false): number {
  const [held, setHeld] = useState(0)
  const next = off ? measured : nextRoomTopHeight(held, measured)
  if (next !== held) setHeld(next)
  return next
}

/** Where the list is scrolled to after the space above its rows went from `before` to `after`, so that the rows on screen do not move. */
export function stillScrollTop(input: { before: number; after: number; scrollTop: number; maxScrollTop: number }): number {
  return Math.min(Math.max(0, input.scrollTop + input.after - input.before), Math.max(0, input.maxScrollTop))
}

/**
 * Keeps the messages on screen still when the space above them changes: the
 * list scrolls by the same amount before the frame is drawn. A list too short
 * to scroll moves down as far as the stage needs, and no further.
 */
export function useStillRowsUnderRoomTop(chatRef: RefObject<HTMLElement | null>, roomTopPx: number): void {
  const beforeRef = useRef(roomTopPx)
  useLayoutEffect(() => {
    const before = beforeRef.current
    beforeRef.current = roomTopPx
    const node = chatRef.current
    if (!node || before === roomTopPx || node.clientHeight <= 0) return
    const target = stillScrollTop({ before, after: roomTopPx, scrollTop: node.scrollTop, maxScrollTop: node.scrollHeight - node.clientHeight })
    if (Math.abs(target - node.scrollTop) >= 1) node.scrollTop = target
  }, [chatRef, roomTopPx])
}
