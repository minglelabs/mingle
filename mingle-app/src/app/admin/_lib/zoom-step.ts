/**
 * ← / → in a full-screen photo of the operator tool (staff, 2026-12-02): the
 * previous or next photo on the page. Every photo that opens full screen
 * carries `data-zoom-src`; the step closes the open one and taps the next in
 * page order, so it walks across cards too (candidate, reference, post photos).
 */
export const ZOOM_SRC_ATTR = 'data-zoom-src'

export function stepZoomablePhoto(currentSrc: string, direction: 1 | -1, close: () => void): boolean {
  if (typeof document === 'undefined' || !currentSrc) return false
  const all = Array.from(document.querySelectorAll<HTMLElement>(`[${ZOOM_SRC_ATTR}]`))
  const index = all.findIndex((element) => element.getAttribute(ZOOM_SRC_ATTR) === currentSrc)
  if (index < 0) return false
  // Skip a neighbour showing the same photo again (the same image twice on a card).
  let next = index + direction
  while (all[next] && all[next].getAttribute(ZOOM_SRC_ATTR) === currentSrc) next += direction
  const target = all[next]
  if (!target) return false
  close()
  target.scrollIntoView({ block: 'center', inline: 'center' })
  target.click()
  return true
}
