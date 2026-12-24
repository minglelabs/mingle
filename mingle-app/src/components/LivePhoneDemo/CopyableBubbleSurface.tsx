'use client'

import { Copy, Download, Volume2 } from 'lucide-react'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type TouchEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { MessageReactionPicker } from './MessageReactions'
import { MessageRecallMenuItem } from './MessageRecall'
import { MessageReplyMenuItem } from './MessageReply'
import { MessageRetranslateMenuItem } from './MessageRetranslate'
import { cn } from '@/lib/utils'
import { copyTextWithFeedback } from './live-phone-demo.copy'
import { registerNativeBackHandler } from '@/lib/native-back-handler'

const LONG_PRESS_COPY_DELAY_MS = 450
const LONG_PRESS_CANCEL_DISTANCE_PX = 10
const DOUBLE_TAP_MAX_DELAY_MS = 300
const DOUBLE_TAP_MAX_DISTANCE_PX = 30
const TOOLTIP_GAP_PX = 8
// 버블 top이 이 값(px) 미만이면 툴팁을 버블 아래에 표시
const TOOLTIP_ESTIMATED_MAX_HEIGHT_PX = 320

interface CopyableBubbleSurfaceProps extends ComponentPropsWithoutRef<'div'> {
  text: string
  allText?: string
  /** Left out where there is no text to copy (a voice message). */
  copyBubbleLabel?: string
  copyAllBubblesLabel?: string
  playPronunciationLabel?: string
  onPlayPronunciation?: () => void
  /** A "save" row (chat photos), shown when both are set. */
  saveLabel?: string
  onSave?: () => void
  /** The translation language this surface shows; offers "translate again" inside a MessageRetranslateScope. */
  retranslateLanguage?: string
  onActivate?: () => void
  /** What a double tap does (a chat bubble: fold or unfold); otherwise it reads aloud, or copies. */
  onDoubleTap?: () => void
}

export function didLongPressQualify(
  startedAtMs: number | null,
  endedAtMs: number,
): boolean {
  return startedAtMs !== null && (endedAtMs - startedAtMs) >= LONG_PRESS_COPY_DELAY_MS
}

export type TooltipPos =
  | { side: 'above'; bottom: number; left: number }
  | { side: 'below'; top: number; left: number }

export function chooseTooltipSide(aboveSpace: number, belowSpace: number): 'above' | 'below' {
  const availableAbove = Math.max(0, aboveSpace)
  const availableBelow = Math.max(0, belowSpace)
  return availableAbove >= TOOLTIP_ESTIMATED_MAX_HEIGHT_PX || availableAbove >= availableBelow
    ? 'above'
    : 'below'
}

/** The bubble has scrolled wholly above or below the screen. */
export function isBubbleOffScreen(rect: { top: number; bottom: number }, viewportHeight: number): boolean {
  return rect.bottom <= 0 || rect.top >= viewportHeight
}

export function isSameTooltipPos(left: TooltipPos | null, right: TooltipPos | null): boolean {
  if (!left || !right) return left === right
  if (left.side !== right.side || Math.abs(left.left - right.left) >= 0.5) return false
  return left.side === 'above' && right.side === 'above'
    ? Math.abs(left.bottom - right.bottom) < 0.5
    : left.side === 'below' && right.side === 'below' && Math.abs(left.top - right.top) < 0.5
}

/**
 * True where bubbles are read with a mouse (the admin inbox on a PC): the text
 * can be dragged over and copied, a double-click picks a word, and the
 * right-click menu is the browser's own. The app keeps selection off: there a
 * press and hold opens the bubble menu instead.
 *
 * A class on a wrapper cannot do this: the surface turns selection off with
 * inline styles, which beat any stylesheet rule (the admin's `select-text`
 * wrapper never worked for that reason).
 */
const BubbleTextSelectableContext = createContext(false)
export const BubbleTextSelectableProvider = BubbleTextSelectableContext.Provider

/** The surface's selection styles: off in the app, on where text is read with a mouse. */
export function bubbleSelectionStyle(selectable: boolean): { WebkitTouchCallout?: 'none'; WebkitUserSelect: 'none' | 'text'; userSelect: 'none' | 'text' } {
  return selectable
    ? { WebkitUserSelect: 'text', userSelect: 'text' }
    : { WebkitTouchCallout: 'none', WebkitUserSelect: 'none', userSelect: 'none' }
}

export default function CopyableBubbleSurface({
  text,
  allText,
  copyBubbleLabel,
  copyAllBubblesLabel,
  playPronunciationLabel,
  onPlayPronunciation,
  saveLabel,
  onSave,
  retranslateLanguage,
  onActivate,
  onDoubleTap,
  children,
  className,
  style,
  onContextMenu,
  onKeyDown,
  onDoubleClick,
  onTouchCancel,
  onTouchEnd,
  onTouchMove,
  onTouchStart,
  ...props
}: CopyableBubbleSurfaceProps) {
  const surfaceRef = useRef<HTMLDivElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const touchOriginRef = useRef<{ x: number, y: number } | null>(null)
  const lastTapRef = useRef<{ time: number, x: number, y: number } | null>(null)
  // 터치 더블탭 이후 dblclick 이벤트가 중복 발동하는 것을 방지
  const touchDoubleTapFiredRef = useRef(false)
  const textSelectable = useContext(BubbleTextSelectableContext)
  const [isCopyMenuOpen, setIsCopyMenuOpen] = useState(false)
  const [tooltipPos, setTooltipPos] = useState<TooltipPos | null>(null)

  const clearLongPressTimer = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      clearTimeout(longPressTimerRef.current)
      longPressTimerRef.current = null
    }
    touchOriginRef.current = null
  }, [])

  useEffect(() => () => clearLongPressTimer(), [clearLongPressTimer])

  const calcTooltipPos = useCallback((): TooltipPos | null => {
    const rect = surfaceRef.current?.getBoundingClientRect()
    if (!rect) return null
    const left = Math.max(120, Math.min(window.innerWidth - 120, rect.left + rect.width / 2))
    const side = chooseTooltipSide(rect.top - TOOLTIP_GAP_PX, window.innerHeight - rect.bottom - TOOLTIP_GAP_PX)
    if (side === 'above') {
      return {
        side: 'above',
        bottom: window.innerHeight - rect.top + TOOLTIP_GAP_PX,
        left,
      }
    }
    return {
      side: 'below',
      top: rect.bottom + TOOLTIP_GAP_PX,
      left,
    }
  }, [])

  const openMenu = useCallback(() => {
    const pos = calcTooltipPos()
    setTooltipPos(pos)
    setIsCopyMenuOpen(true)
  }, [calcTooltipPos])

  const closeMenu = useCallback(() => {
    setIsCopyMenuOpen(false)
    setTooltipPos(null)
  }, [])

  // 외부 클릭으로 메뉴 닫기
  // 핵심: portal로 렌더된 menuRef도 "내부"로 간주해야 듣기 버튼 작동
  // The room moving does not close it (owner, 2026-12-09): a new message, a
  // bubble growing as its text streams in or the keyboard all scroll or
  // resize the list, and the menu closed under the finger reaching for a
  // reaction. It follows its bubble instead (see the effect below).
  useEffect(() => {
    if (!isCopyMenuOpen) return

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node)) { closeMenu(); return }
      const insideSurface = surfaceRef.current?.contains(target) ?? false
      const insideMenu = menuRef.current?.contains(target) ?? false
      if (!insideSurface && !insideMenu) {
        closeMenu()
      }
    }

    const handleEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') closeMenu() }
    document.addEventListener('keydown', handleEscape)
    document.addEventListener('pointerdown', handlePointerDown, true)

    return () => {
      document.removeEventListener('keydown', handleEscape)
      document.removeEventListener('pointerdown', handlePointerDown, true)
    }
  }, [isCopyMenuOpen, closeMenu])

  // While open, the menu stays on its bubble: each frame its place is read
  // again, so a scroll, a resize or a bubble changing size moves the menu
  // with it. It closes only once the bubble has left the screen.
  useEffect(() => {
    if (!isCopyMenuOpen) return
    let frame = 0
    const follow = () => {
      const rect = surfaceRef.current?.getBoundingClientRect()
      if (!rect || isBubbleOffScreen(rect, window.innerHeight)) {
        closeMenu()
        return
      }
      const next = calcTooltipPos()
      if (next) setTooltipPos((current) => (isSameTooltipPos(current, next) ? current : next))
      frame = window.requestAnimationFrame(follow)
    }
    frame = window.requestAnimationFrame(follow)
    return () => window.cancelAnimationFrame(frame)
  }, [isCopyMenuOpen, calcTooltipPos, closeMenu])

  // Android back closes the open menu only; the room stays.
  useEffect(() => {
    if (!isCopyMenuOpen) return
    return registerNativeBackHandler(() => {
      closeMenu()
      return true
    }, 70)
  }, [isCopyMenuOpen, closeMenu])

  const handleCopy = useCallback((targetText: string) => {
    closeMenu()
    void copyTextWithFeedback(targetText)
  }, [closeMenu])

  const handlePlayPronunciation = useCallback(() => {
    closeMenu()
    onPlayPronunciation?.()
  }, [onPlayPronunciation, closeMenu])

  const getPrimaryTouchPoint = useCallback((event: TouchEvent<HTMLDivElement>) => {
    return event.touches[0] ?? event.changedTouches[0] ?? null
  }, [])

  const showAllCopyButton = Boolean(allText && copyAllBubblesLabel)
  const showPlayPronunciationButton = Boolean(playPronunciationLabel && onPlayPronunciation)
  const showSaveButton = Boolean(saveLabel && onSave)

  const tooltipFixedStyle: React.CSSProperties = tooltipPos
    ? tooltipPos.side === 'above'
      ? { position: 'fixed', bottom: tooltipPos.bottom, left: tooltipPos.left, transform: 'translateX(-50%)', zIndex: 9999 }
      : { position: 'fixed', top: tooltipPos.top, left: tooltipPos.left, transform: 'translateX(-50%)', zIndex: 9999 }
    : {}

  const tooltipNode = isCopyMenuOpen && tooltipPos && typeof document !== 'undefined' ? createPortal(
    <div
      ref={menuRef}
      data-copyable-bubble-menu
      style={tooltipFixedStyle}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
      onTouchCancel={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="max-h-[calc(100dvh-16px)] w-[230px] max-w-[calc(100vw-16px)] overflow-y-auto rounded-2xl border border-[#e5e7eb] bg-white shadow-[0_8px_32px_rgba(15,23,42,0.13),0_2px_10px_rgba(15,23,42,0.07)]">
        <MessageReactionPicker onSelect={closeMenu} />
        {copyBubbleLabel ? <button
          type="button"
          data-copyable-bubble-menu-button
          aria-label={copyBubbleLabel}
          onClick={(event) => {
            event.preventDefault()
            event.stopPropagation()
            handleCopy(text)
          }}
          className={`flex w-full items-center justify-between px-4 py-3 text-[14px] font-medium text-slate-700 transition hover:bg-slate-50 active:bg-slate-100 ${(showAllCopyButton || showPlayPronunciationButton || showSaveButton) ? 'rounded-t-2xl' : 'rounded-2xl'}`}
        >
          <span>{copyBubbleLabel}</span>
          <Copy className="h-4 w-4 shrink-0 text-slate-400" />
        </button> : null}
        {showSaveButton && (
          <>
            <div className="h-px bg-gray-100" />
            <button
              type="button"
              data-copyable-bubble-save-button
              aria-label={saveLabel}
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
                closeMenu()
                onSave?.()
              }}
              className={`flex w-full items-center justify-between px-4 py-3 text-[14px] font-medium text-slate-700 transition hover:bg-slate-50 active:bg-slate-100 ${(showAllCopyButton || showPlayPronunciationButton) ? '' : 'rounded-b-2xl'}`}
            >
              <span>{saveLabel}</span>
              <Download className="h-4 w-4 shrink-0 text-slate-400" />
            </button>
          </>
        )}
        {showAllCopyButton && (
          <>
            <div className="h-px bg-gray-100" />
            <button
              type="button"
              aria-label={copyAllBubblesLabel}
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
                handleCopy(allText!)
              }}
              className={`flex w-full items-center justify-between px-4 py-3 text-[14px] font-medium text-slate-700 transition hover:bg-slate-50 active:bg-slate-100 ${showPlayPronunciationButton ? '' : 'rounded-b-2xl'}`}
            >
              <span>{copyAllBubblesLabel}</span>
              <Copy className="h-4 w-4 shrink-0 text-slate-400" />
            </button>
          </>
        )}
        {showPlayPronunciationButton && (
          <>
            <div className="h-px bg-gray-100" />
            <button
              type="button"
              aria-label={playPronunciationLabel}
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
                handlePlayPronunciation()
              }}
              className="flex w-full items-center justify-between rounded-b-2xl px-4 py-3 text-[14px] font-medium text-slate-700 transition hover:bg-slate-50 active:bg-slate-100"
            >
              <span>{playPronunciationLabel}</span>
              <Volume2 className="h-4 w-4 shrink-0 text-slate-400" />
            </button>
          </>
        )}
        <MessageRetranslateMenuItem language={retranslateLanguage} onDone={closeMenu} />
        <MessageReplyMenuItem onDone={closeMenu} />
        <MessageRecallMenuItem onDone={closeMenu} />
      </div>
    </div>,
    document.body,
  ) : null

  return (
    <div
      ref={surfaceRef}
      {...props}
      data-copyable-bubble
      data-copyable-bubble-double-tap-action={onDoubleTap ? 'toggle' : showPlayPronunciationButton ? 'play-pronunciation' : 'copy'}
      tabIndex={0}
      onClick={(event) => {
        props.onClick?.(event)
        if (!event.defaultPrevented && !isCopyMenuOpen) onActivate?.()
      }}
      onKeyDown={(event) => {
        onKeyDown?.(event)
        if (event.defaultPrevented || event.target !== event.currentTarget) return
        if (event.key === 'Enter' && onActivate) {
          event.preventDefault(); onActivate(); return
        }
        if (event.key === 'Enter' || event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
          event.preventDefault()
          openMenu()
        } else if (event.key === 'Escape') closeMenu()
      }}
      onContextMenu={(event) => {
        onContextMenu?.(event)
        if (event.defaultPrevented) return
        // With a mouse the browser's own menu (Copy) is the one wanted.
        if (textSelectable) return
        event.preventDefault()
        openMenu()
      }}
      onDoubleClick={(event) => {
        onDoubleClick?.(event)
        if (onActivate) return
        if (event.defaultPrevented) return
        // A double-click picks a word; copying the whole bubble would replace that.
        if (textSelectable) return
        // 터치 더블탭으로 이미 처리된 경우 dblclick 중복 발동 방지
        if (touchDoubleTapFiredRef.current) {
          touchDoubleTapFiredRef.current = false
          return
        }
        if (onDoubleTap) {
          onDoubleTap()
          return
        }
        if (showPlayPronunciationButton) {
          handlePlayPronunciation()
          return
        }
        handleCopy(text)
      }}
      onTouchStart={(event) => {
        onTouchStart?.(event)
        if (event.defaultPrevented) return
        const touchPoint = getPrimaryTouchPoint(event)
        if (!touchPoint) return

        // 터치 기반 더블탭 감지 (모바일 웹뷰에서 dblclick 미발생 대응)
        const now = Date.now()
        const last = lastTapRef.current
        if (last !== null && !onActivate) {
          const timeDiff = now - last.time
          const distX = Math.abs(touchPoint.clientX - last.x)
          const distY = Math.abs(touchPoint.clientY - last.y)
          if (
            timeDiff <= DOUBLE_TAP_MAX_DELAY_MS &&
            distX <= DOUBLE_TAP_MAX_DISTANCE_PX &&
            distY <= DOUBLE_TAP_MAX_DISTANCE_PX
          ) {
            clearLongPressTimer()
            lastTapRef.current = null
            // 이후 발생할 dblclick 이벤트가 중복 처리되지 않도록 플래그 세팅
            touchDoubleTapFiredRef.current = true
            // 브라우저 dblclick 이벤트 억제 시도
            event.preventDefault()
            if (onDoubleTap) {
              onDoubleTap()
            } else if (showPlayPronunciationButton) {
              handlePlayPronunciation()
            } else {
              handleCopy(text)
            }
            return
          }
        }
        lastTapRef.current = { time: now, x: touchPoint.clientX, y: touchPoint.clientY }

        clearLongPressTimer()
        closeMenu()
        touchOriginRef.current = { x: touchPoint.clientX, y: touchPoint.clientY }
        longPressTimerRef.current = setTimeout(() => {
          longPressTimerRef.current = null
          touchOriginRef.current = null
          openMenu()
        }, LONG_PRESS_COPY_DELAY_MS)
      }}
      onTouchMove={(event) => {
        onTouchMove?.(event)
        if (event.defaultPrevented) return
        if (longPressTimerRef.current === null || touchOriginRef.current === null) return
        const touchPoint = getPrimaryTouchPoint(event)
        if (!touchPoint) { clearLongPressTimer(); return }

        const movedX = Math.abs(touchPoint.clientX - touchOriginRef.current.x)
        const movedY = Math.abs(touchPoint.clientY - touchOriginRef.current.y)
        if (movedX > LONG_PRESS_CANCEL_DISTANCE_PX || movedY > LONG_PRESS_CANCEL_DISTANCE_PX) {
          clearLongPressTimer()
        }
      }}
      onTouchEnd={(event) => {
        onTouchEnd?.(event)
        clearLongPressTimer()
      }}
      onTouchCancel={(event) => {
        onTouchCancel?.(event)
        clearLongPressTimer()
        lastTapRef.current = null
        touchDoubleTapFiredRef.current = false
      }}
      className={cn('relative touch-manipulation overflow-visible', textSelectable ? 'select-text cursor-text' : 'select-none', className)}
      draggable={false}
      style={{ ...style, ...bubbleSelectionStyle(textSelectable) }}
    >
      {children}
      {tooltipNode}
    </div>
  )
}
