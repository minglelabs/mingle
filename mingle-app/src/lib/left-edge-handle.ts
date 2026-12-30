/**
 * Where the live room bubble rests on the left edge (from top to bottom, in
 * pixels), or null. The strip that guards the iOS back swipe leaves that part
 * free, so the bubble can be taken hold of (owner, 2026-12-31).
 */
export type LeftEdgeHandle = { top: number; bottom: number }

let handle: LeftEdgeHandle | null = null
const listeners = new Set<() => void>()

export function setLeftEdgeHandle(next: LeftEdgeHandle | null): void {
  if (handle?.top === next?.top && handle?.bottom === next?.bottom) return
  handle = next
  for (const listener of listeners) listener()
}

export function getLeftEdgeHandle(): LeftEdgeHandle | null {
  return handle
}

export function subscribeLeftEdgeHandle(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
