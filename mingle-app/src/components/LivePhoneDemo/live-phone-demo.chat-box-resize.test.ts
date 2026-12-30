import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { didExistingRowsReflow, resolveChatBoxResizeScrollTop, resolveRowReflowScrollTop } from './live-phone-demo.scroll.logic'

const liveDemoSource = readFileSync(new URL('./LivePhoneDemo.tsx', import.meta.url), 'utf8')

// QA 12-12 (Galaxy S9, iPhone 11 Pro): opening the keyboard shrank the chat
// box by ~300pt but kept the scroll offset, so the latest messages sat behind
// the keyboard with no jump-to-latest button.
describe('the chat box changes height with no scroll', () => {
  it('does not pull back a view on its way to the latest message', () => {
    const grown = { previousBottomEdge: 734, clientHeight: 481, scrollTop: 308, scrollHeight: 1190 }
    expect(resolveChatBoxResizeScrollTop(grown)).toBe(253)
    expect(resolveChatBoxResizeScrollTop({ ...grown, jumpingToLatest: true })).toBeNull()
  })

  it('keeps the latest message in view when the keyboard opens at the bottom', () => {
    // 1329 tall, box 560 -> 268: the view was at the very bottom (769 + 560).
    expect(resolveChatBoxResizeScrollTop({ previousBottomEdge: 1329, clientHeight: 268, scrollTop: 769, scrollHeight: 1329 })).toBe(1061)
  })

  it('keeps the line a reader of the history was on at the bottom edge', () => {
    expect(resolveChatBoxResizeScrollTop({ previousBottomEdge: 760, clientHeight: 268, scrollTop: 200, scrollHeight: 1329 })).toBe(492)
  })

  it('gives the room back when the keyboard closes, without leaving the content', () => {
    expect(resolveChatBoxResizeScrollTop({ previousBottomEdge: 760, clientHeight: 560, scrollTop: 492, scrollHeight: 1329 })).toBe(200)
    // Near the top there is not that much above: stop at the first message.
    expect(resolveChatBoxResizeScrollTop({ previousBottomEdge: 388, clientHeight: 560, scrollTop: 120, scrollHeight: 1329 })).toBe(0)
  })

  it('does nothing when the browser already clamped a box that grew at the end', () => {
    // The resize is seen first: the edge is still the old one.
    expect(resolveChatBoxResizeScrollTop({ previousBottomEdge: 1329, clientHeight: 560, scrollTop: 769, scrollHeight: 1329 })).toBeNull()
  })

  it('does not move the view a second time when the clamp was seen as a scroll first (Galaxy S9: 769 became 615)', () => {
    // "+" panel closes, 406 -> 560: the browser clamps 923 to 769. Its scroll event is
    // not recorded (the box is not at its handled height), so the edge is still 923 + 406.
    expect(resolveChatBoxResizeScrollTop({ previousBottomEdge: 923 + 406, clientHeight: 560, scrollTop: 769, scrollHeight: 1329 })).toBeNull()
  })

  it('keeps the latest message when an older scroll is seen after the box got shorter (Galaxy S9: 52pt lost)', () => {
    // Keyboard up, "+" pressed: the box is 216 while the offset is still 1061.
    // The edge stays 1061 + 268, so the view goes to the end.
    expect(resolveChatBoxResizeScrollTop({ previousBottomEdge: 1061 + 268, clientHeight: 216, scrollTop: 1061, scrollHeight: 1329 })).toBe(1113)
  })

  it('ignores a hidden box and a view that has not stood anywhere yet', () => {
    expect(resolveChatBoxResizeScrollTop({ previousBottomEdge: 1329, clientHeight: 0, scrollTop: 0, scrollHeight: 0 })).toBeNull()
    expect(resolveChatBoxResizeScrollTop({ previousBottomEdge: 0, clientHeight: 560, scrollTop: 0, scrollHeight: 1329 })).toBeNull()
  })

  it('is wired to the chat box, and the jump-to-latest button is worked out again', () => {
    const start = liveDemoSource.indexOf('const isChatBoxMounted = headerMode')
    const block = liveDemoSource.slice(start, start + 2100)
    // The box is not drawn while a room's stored transcript is read: looked for again after.
    expect(block).toContain("const isChatBoxMounted = headerMode !== 'conversation' || isStorageHydrated")
    expect(block).toContain('}, [isChatBoxMounted, updateScrollDerivedState])')
    expect(block).toContain('new ResizeObserver(')
    expect(block).toContain('if (clientHeight <= 0) return')
    expect(block).toContain('resolveChatBoxResizeScrollTop({')
    expect(block).toContain('previousBottomEdge: lastChatBottomEdgeRef.current')
    expect(block).toContain('lastChatBottomEdgeRef.current = node.scrollTop + clientHeight')
    // Every scroll records where the view stands, the browser's own clamp included.
    // ...but only at the height the last resize was handled for: a scroll that is
    // seen before the resize it belongs to would pair the new height with the old offset.
    expect(liveDemoSource).toContain('if (node.clientHeight === chatBoxClientHeightRef.current) {\n        lastChatBottomEdgeRef.current = node.scrollTop + node.clientHeight')
    expect(block).toContain('updateScrollDerivedState()')
  })

  it('the jump-to-latest button keeps the composer focused, so the keyboard stays up', () => {
    const start = liveDemoSource.indexOf('onClick={handleScrollToBottom}')
    const before = liveDemoSource.slice(start - 260, start)
    expect(before).toContain('onPointerDown={(event) => event.preventDefault()}')
    expect(before).toContain('onMouseDown={(event) => event.preventDefault()}')
  })
})

// QA 12-12 (both phones): after a change of bubble layout the view sat 225 to
// 300pt above the latest message. Each bubble takes the new layout in its own
// effect, a commit later, and the rule that keeps a reader's row in place then
// moved a view that was at the end.
describe('rows change height with no scroll', () => {
  const row = (utteranceId: string, offsetTop: number, offsetHeight: number) => ({ utteranceId, createdAtMs: 0, offsetTop, offsetHeight })
  const separate = [row('a', 0, 400), row('b', 400, 400), row('c', 800, 529)]
  const combined = [row('a', 0, 300), row('b', 300, 300), row('c', 600, 429)]

  it('is a re-flow when rows that were there changed height, not when rows came or went', () => {
    expect(didExistingRowsReflow(separate, combined)).toBe(true)
    expect(didExistingRowsReflow(separate, separate)).toBe(false)
    // A new message: its own follow rule decides.
    expect(didExistingRowsReflow(separate, [...separate, row('d', 1329, 80)])).toBe(false)
    // Older messages loaded above.
    expect(didExistingRowsReflow(separate.slice(1), separate)).toBe(false)
    expect(didExistingRowsReflow(separate, separate.slice(1))).toBe(false)
  })

  it('keeps a view that follows the latest message at the end', () => {
    // Separate -> combined: the browser clamped to 469, the row rule asks for 244.
    expect(resolveRowReflowScrollTop({ isFollowingLatest: true, rowsReflowed: true, anchorScrollTop: 244, currentScrollTop: 469, maxScrollTop: 469 })).toBeNull()
    // Combined -> separate: 300pt of new height below the view.
    expect(resolveRowReflowScrollTop({ isFollowingLatest: true, rowsReflowed: true, anchorScrollTop: 469, currentScrollTop: 469, maxScrollTop: 769 })).toBe(769)
    // Already moved off the end by the row rule in an earlier pass: back to it.
    expect(resolveRowReflowScrollTop({ isFollowingLatest: true, rowsReflowed: true, anchorScrollTop: null, currentScrollTop: 244, maxScrollTop: 469 })).toBe(469)
  })

  it('leaves a follower alone when no row changed height', () => {
    expect(resolveRowReflowScrollTop({ isFollowingLatest: true, rowsReflowed: false, anchorScrollTop: null, currentScrollTop: 400, maxScrollTop: 469 })).toBeNull()
  })

  it('keeps a reader of the history on their row, as before', () => {
    expect(resolveRowReflowScrollTop({ isFollowingLatest: false, rowsReflowed: true, anchorScrollTop: 244, currentScrollTop: 469, maxScrollTop: 469 })).toBe(244)
    expect(resolveRowReflowScrollTop({ isFollowingLatest: false, rowsReflowed: true, anchorScrollTop: null, currentScrollTop: 200, maxScrollTop: 469 })).toBeNull()
  })

  it('every row takes a new bubble layout in the render that brings it, and the room measures after', () => {
    const bubbleSource = readFileSync(new URL('./ChatBubble.tsx', import.meta.url), 'utf8')
    expect(bubbleSource).toContain('if (syncedBubbleDisplayMode !== bubbleDisplayMode) {\n    setSyncedBubbleDisplayMode(bubbleDisplayMode)\n    setIsBubbleExpanded(bubbleDisplayMode === \'expanded\')')
    // Not in an effect: that re-flowed the rows a commit after the room had looked.
    expect(bubbleSource).not.toContain('useEffect(() => {\n    setIsBubbleExpanded(bubbleDisplayMode')
    const start = liveDemoSource.indexOf('  useLayoutEffect(() => {\n    refreshScrollDateLabelAnchors()')
    const deps = liveDemoSource.slice(start, start + 260)
    expect(deps).toContain('bubbleDisplayMode,')
    expect(deps).toContain('chatBubbleTextClassName,')
  })

  it('is decided where the rows are measured, from the distance before they changed', () => {
    const start = liveDemoSource.indexOf('const refreshScrollDateLabelAnchors = useCallback(() => {')
    const block = liveDemoSource.slice(start, liveDemoSource.indexOf('const applyScrollMetricsState = useCallback', start))
    expect(block).toContain('const adjustedScrollTop = resolveRowReflowScrollTop({')
    expect(block).toContain('&& !userDetachedFromBottomRef.current')
    expect(block).toContain('&& lastDistanceToBottomRef.current <= AUTO_SCROLL_BOTTOM_THRESHOLD_PX')
    expect(block).toContain('rowsReflowed: didExistingRowsReflow(previousAnchors, nextAnchors)')
  })
})
