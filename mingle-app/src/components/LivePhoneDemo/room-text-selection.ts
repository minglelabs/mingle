import { useEffect } from 'react'

export const ROOM_OPEN_ATTRIBUTE = 'data-chat-room-open'

let openRooms = 0

/** Marks the page while a room is on screen; two overlap while one replaces the other. */
export function markRoomOpen(root: HTMLElement): () => void {
  openRooms += 1
  root.setAttribute(ROOM_OPEN_ATTRIBUTE, 'true')
  let open = true
  return () => {
    if (!open) return
    open = false
    openRooms -= 1
    if (openRooms === 0) root.removeAttribute(ROOM_OPEN_ATTRIBUTE)
  }
}

/**
 * A long press on a bubble opens our own menu. Where the bubble's text cannot
 * be selected, iOS selects the nearest text that can: the "Stop" bar, the
 * header, the chat list under the room. So nothing on the page can be, on a
 * touch screen, while a room is open (globals.css); fields still can.
 */
export function useNoTextSelectionInRoom(): void {
  useEffect(() => markRoomOpen(document.documentElement), [])
}
