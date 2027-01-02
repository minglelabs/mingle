'use client'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type MutableRefObject, type PointerEvent as ReactPointerEvent, type TouchEvent as ReactTouchEvent } from 'react'
import LanguageFlag from '@/components/language-flag'
import { Crop, FlipHorizontal2, Headphones, Image as Photo, Keyboard, Loader2, Phone, PictureInPicture2, Plus, RotateCcw, Volume2, X } from 'lucide-react'
import { buildClientApiPath } from '@/lib/api-contract'
import { resolveConversationImageCopy } from '@/i18n/conversation-image-copy'
import { CONVERSATION_IMAGE_MAX_BYTES } from '@/lib/conversation-image'
import { createPortal } from 'react-dom'
import MessageMediaDialog from './MessageMediaDialog'
import { toast } from 'sonner'
import { chooseTooltipSide } from './CopyableBubbleSurface'
import { asRestorableTextControl, captureRestorableFocus, scheduleFocusRestore } from './picker-focus-restore'
import { createImageClientMessageId } from './image-client-message-id'
import PhotoCropScreen from '@/components/compose/photo-crop-screen'
import { photoCropCopy } from '@/i18n/photo-crop-copy'
import { mirrorEdit, turnEditLeft, UNEDITED, type PhotoEdit } from '@/lib/photo-crop'
import { applyPhotoEdit, isUneditedPhoto, loadPhoto } from '@/lib/photo-edit-file'
import { decodeNativeShareImage, getPendingNativeShareVersion, subscribePendingNativeShare, takePendingNativeShareImage } from '@/lib/native-share-inbox'

// ── Diagnostic constants ──────────────────────────────────────────────
const DIAG_LS_KEY = '__mingle_diag_v1__'
const DIAG_LONG_PRESS_MS = 2000
const DIAG_EXPIRY_MS = 24 * 60 * 60 * 1000 // 24 hours
const DIAG_MOVE_CANCEL_PX = 10
// ── End diagnostic constants ──────────────────────────────────────────

function isDiagActiveInitial(): boolean {
  try {
    if (typeof window === 'undefined') return false
    // 1. Fallback via URL query parameter (?diag=1)
    if (new URLSearchParams(window.location.search).has('diag')) return true
    // 2. Local storage with 24-hour expiration
    const raw = localStorage.getItem(DIAG_LS_KEY)
    if (!raw) return false
    const expiry = Number(raw)
    if (Number.isNaN(expiry) || Date.now() > expiry) {
      localStorage.removeItem(DIAG_LS_KEY)
      return false
    }
    return true
  } catch { return false }
}

export type ConversationImageComposerEarphoneMode = {
  enabled: boolean
  // On, but no earphones connected: nothing is read yet.
  waiting: boolean
  // Speaker mode (reads aloud without earphones): the row shows a speaker.
  speaker?: boolean
  // The language it reads aloud while on; null when off.
  readLanguage?: string | null
  label: string
  stateLabel: string
  waitingLabel: string
  // In a voice talk the call decides what is read aloud: the row is shown
  // dimmed and does nothing.
  disabled?: boolean
  onToggle: () => void
}

// Keyboard mode only: opens the room's voice talk panel (same as the bottom-bar
// phone button in voice mode). `active`: a call is live in this room.
export type ConversationImageComposerVoiceTalk = {
  label: string
  active: boolean
  onSelect: () => void
}

// Keyboard mode only: puts the room in a picture-in-picture window (iOS app).
export type ConversationImageComposerPip = {
  label: string
  onSelect: () => void
}

export default function ConversationImageComposer({ conversationId, locale, onSent, onCloseKeyboard, onMenuOpenChange, voiceButtonSize = 33, earphoneMode, voiceTalk, pip, allowPhoto = true, acceptSharedPhoto = false, hideTrigger = false, photoPickerRef, replyToId = null }: {
  conversationId: string; locale: string; onSent: () => void; onCloseKeyboard?: () => void; onMenuOpenChange?: (open: boolean) => void; voiceButtonSize?: number
  // Keyboard mode only: an "earphone mode" row between the photo and voice-mode rows.
  earphoneMode?: ConversationImageComposerEarphoneMode
  // Keyboard mode only: a "voice talk" row after the earphone row.
  voiceTalk?: ConversationImageComposerVoiceTalk
  // Keyboard mode only: a "picture in picture" row after the voice talk row.
  pip?: ConversationImageComposerPip
  // false = no photo row (a room without a sendable conversation still gets the menu).
  allowPhoto?: boolean
  // true while this room is on screen: a photo shared to HashChat from another
  // app (system share sheet) opens here in the usual preview, ready to send.
  acceptSharedPhoto?: boolean
  // The bottom bar's action panel owns the "+": this draws no button and
  // opens the photo chooser through photoPickerRef (called inside the tap,
  // which iOS requires for a file chooser).
  hideTrigger?: boolean
  photoPickerRef?: MutableRefObject<((restoreTo?: unknown) => void) | null>
  // The message chosen to answer: the photo is a reply to it.
  replyToId?: string | null
}) {
  const copy = resolveConversationImageCopy(locale)
  const [anchor, setAnchor] = useState<{ side: 'above'; bottom: number; left: number } | { side: 'below'; top: number; left: number }>({ side: 'above', bottom: 48, left: 120 })
  const input = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [chosen, setChosen] = useState<{ file: File; url: string; id: string } | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Turn / flip / crop in the preview; `edited` is the baked file shown and sent.
  const [edit, setEdit] = useState<PhotoEdit>(UNEDITED)
  const [cropping, setCropping] = useState(false)
  const [edited, setEdited] = useState<{ file: File; url: string; id: string; edit: PhotoEdit } | null>(null)
  const [editing, setEditing] = useState(false)
  const request = useRef<AbortController | null>(null)
  const mounted = useRef(true)

  // ── Diagnostic instrumentation ──────────────────────────────────────
  const [diagEnabled, setDiagEnabled] = useState(isDiagActiveInitial)
  const [diagLog, setDiagLog] = useState<string[]>([])
  const [diagFlash, setDiagFlash] = useState<string | null>(null)
  const diagT0Ref = useRef(0)
  const diagLongPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const diagSuppressClickRef = useRef(false)
  const diagTouchStartPosRef = useRef<{ x: number; y: number } | null>(null)
  const attachmentPointerActivationRef = useRef(false)
  const attachmentClickSuppressionRef = useRef(false)
  const attachmentClickSuppressionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Keyboard mode: the text control that owned focus when the menu opened, and
  // the one to refocus once the native file chooser flow ends.
  const menuFocusOwnerRef = useRef<ReturnType<typeof captureRestorableFocus>>(null)
  const pickerFocusRestoreRef = useRef<ReturnType<typeof captureRestorableFocus>>(null)
  const cancelFocusRestoreRef = useRef<(() => void) | null>(null)
  // An invalid pick reopens the menu with an error; its focus restore waits for
  // that menu to close so the keyboard does not rise under a menu positioned
  // from pre-keyboard coordinates.
  const errorMenuFocusRestorePendingRef = useRef(false)

  const pushDiag = useCallback((tag: string) => {
    if (!diagT0Ref.current) diagT0Ref.current = Date.now()
    const elapsed = Date.now() - diagT0Ref.current
    setDiagLog(prev => [...prev.slice(-11), `${tag}:+${elapsed}ms`])
  }, [])

  // Expose global fallback toggle on window for WebKit remote console or native injection
  useEffect(() => {
    if (typeof window === 'undefined') return
    const g = window as unknown as { __mingle_toggle_diag__?: () => boolean }
    g.__mingle_toggle_diag__ = () => {
      setDiagEnabled(prev => {
        const next = !prev
        if (next) {
          try { localStorage.setItem(DIAG_LS_KEY, String(Date.now() + DIAG_EXPIRY_MS)) } catch { /* ignore */ }
        } else {
          try { localStorage.removeItem(DIAG_LS_KEY) } catch { /* ignore */ }
        }
        setDiagFlash(next ? 'DIAG ON' : 'DIAG OFF')
        setTimeout(() => setDiagFlash(null), 1500)
        return next
      })
      return true
    }
    return () => { delete g.__mingle_toggle_diag__ }
  }, [])

  // Track open state changes
  useEffect(() => {
    if (diagEnabled) pushDiag(open ? 'ST:open' : 'ST:closed')
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only fire on open change when diag is on
  }, [open, diagEnabled])

  // Long-press handlers
  const cancelLongPress = useCallback(() => {
    if (diagLongPressTimerRef.current) {
      clearTimeout(diagLongPressTimerRef.current)
      diagLongPressTimerRef.current = null
    }
    diagTouchStartPosRef.current = null
  }, [])

  const handleLongPressStart = useCallback((event?: ReactTouchEvent<HTMLButtonElement>) => {
    if (!onCloseKeyboard) return // voice mode — no diag activation
    if (event?.touches?.[0]) {
      diagTouchStartPosRef.current = { x: event.touches[0].clientX, y: event.touches[0].clientY }
    }
    diagLongPressTimerRef.current = setTimeout(() => {
      diagLongPressTimerRef.current = null
      diagSuppressClickRef.current = true // prevent subsequent click from opening menu
      diagTouchStartPosRef.current = null
      const next = !diagEnabled
      setDiagEnabled(next)
      setDiagLog([])
      diagT0Ref.current = 0
      setDiagFlash(next ? 'DIAG ON' : 'DIAG OFF')
      setTimeout(() => setDiagFlash(null), 1500)
      try {
        if (next) {
          localStorage.setItem(DIAG_LS_KEY, String(Date.now() + DIAG_EXPIRY_MS))
        } else {
          localStorage.removeItem(DIAG_LS_KEY)
        }
      } catch { /* ignore */ }
    }, DIAG_LONG_PRESS_MS)
  }, [onCloseKeyboard, diagEnabled])

  const handleTouchMove = useCallback((event: ReactTouchEvent<HTMLButtonElement>) => {
    if (!diagLongPressTimerRef.current || !diagTouchStartPosRef.current || !event.touches[0]) return
    const touch = event.touches[0]
    const dx = Math.abs(touch.clientX - diagTouchStartPosRef.current.x)
    const dy = Math.abs(touch.clientY - diagTouchStartPosRef.current.y)
    if (dx > DIAG_MOVE_CANCEL_PX || dy > DIAG_MOVE_CANCEL_PX) {
      cancelLongPress()
    }
  }, [cancelLongPress])

  // Clean up long-press timer on unmount
  useEffect(() => () => { cancelLongPress() }, [cancelLongPress])

  // Log the rendered menu's position — measured at 3 key intervals (immediate, rAF, 250ms)
  const attachmentMenuRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!diagEnabled || !open || chosen || !attachmentMenuRef.current) return
    const node = attachmentMenuRef.current

    // MR1: immediate mount
    const r1 = node.getBoundingClientRect()
    pushDiag(`MR1:${Math.round(r1.top)},${Math.round(r1.bottom)},${Math.round(r1.left)},${Math.round(r1.right)}`)

    // MR2: next animation frame
    const frameId = requestAnimationFrame(() => {
      if (!node.isConnected) return
      const r2 = node.getBoundingClientRect()
      pushDiag(`MR2:${Math.round(r2.top)},${Math.round(r2.bottom)},${Math.round(r2.left)},${Math.round(r2.right)}`)
    })

    // MR3: settled after keyboard transition (~250ms)
    const settleTimerId = setTimeout(() => {
      if (!node.isConnected) return
      const r3 = node.getBoundingClientRect()
      pushDiag(`MR3:${Math.round(r3.top)},${Math.round(r3.bottom)},${Math.round(r3.left)},${Math.round(r3.right)}`)
    }, 250)

    return () => {
      cancelAnimationFrame(frameId)
      clearTimeout(settleTimerId)
    }
  }, [open, chosen, diagEnabled, pushDiag])
  // ── End diagnostic hooks ────────────────────────────────────────────

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      request.current?.abort()
      if (attachmentClickSuppressionTimerRef.current) {
        clearTimeout(attachmentClickSuppressionTimerRef.current)
      }
      cancelFocusRestoreRef.current?.()
    }
  }, [])
  useEffect(() => {
    onMenuOpenChange?.(open)
    return () => onMenuOpenChange?.(false)
  }, [onMenuOpenChange, open])
  useEffect(() => () => { if (chosen) URL.revokeObjectURL(chosen.url) }, [chosen])
  useEffect(() => () => { if (edited) URL.revokeObjectURL(edited.url) }, [edited])
  // A new pick starts upright and whole.
  useEffect(() => { setEdit(UNEDITED); setCropping(false); setEdited(null) }, [chosen])
  useEffect(() => {
    if (!chosen || isUneditedPhoto(edit)) { setEdited(null); setEditing(false); return }
    let cancelled = false
    setEditing(true)
    loadPhoto(chosen.url).then(image => applyPhotoEdit(chosen.file, image, edit)).then(({ file }) => {
      if (cancelled) return
      setEdited({ file, url: URL.createObjectURL(file), id: chosen.id, edit })
    }).catch(() => {
      if (!cancelled) setError(copy.error)
    }).finally(() => {
      if (!cancelled) setEditing(false)
    })
    return () => { cancelled = true }
  }, [chosen, copy.error, edit])
  const close = useCallback(() => { if (!request.current) { setOpen(false); setChosen(null); setError(null) } }, [])
  const pendingShareVersion = useSyncExternalStore(subscribePendingNativeShare, getPendingNativeShareVersion, () => '')
  useEffect(() => {
    if (!pendingShareVersion || !acceptSharedPhoto || !allowPhoto || !conversationId || request.current) return
    const image = takePendingNativeShareImage(conversationId)
    if (!image) return
    let file: File
    try { file = decodeNativeShareImage(image) } catch { return }
    if (!file.size || file.size > CONVERSATION_IMAGE_MAX_BYTES) { if (hideTrigger) { toast.error(copy.invalid); return } setError(copy.invalid); setOpen(true); return }
    setError(null); setChosen({ file, url: URL.createObjectURL(file), id: createImageClientMessageId() }); setOpen(true)
  }, [acceptSharedPhoto, allowPhoto, conversationId, copy.invalid, hideTrigger, pendingShareVersion])
  useEffect(() => {
    if (!open || chosen) return

    const handleOutsidePointerDown = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node)) {
        close()
        return
      }
      if (attachmentMenuRef.current?.contains(target)) return
      close()
    }
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }

    document.addEventListener('pointerdown', handleOutsidePointerDown, true)
    document.addEventListener('keydown', handleEscape)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointerDown, true)
      document.removeEventListener('keydown', handleEscape)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [chosen, close, open])
  const openAttachmentMenu = useCallback((trigger: HTMLButtonElement) => {
    const rect = trigger.getBoundingClientRect()
    const vp = window.visualViewport

    if (diagEnabled) {
      pushDiag(`R:${Math.round(rect.top)},${Math.round(rect.bottom)},${Math.round(rect.left)},${Math.round(rect.right)}`)
      pushDiag(`IH:${window.innerHeight} VH:${Math.round(vp?.height ?? 0)} VO:${Math.round(vp?.offsetTop ?? 0)}`)
    }

    const left = Math.max(120, Math.min(window.innerWidth - 120, rect.left + rect.width / 2))
    const side = chooseTooltipSide(rect.top - 8, window.innerHeight - rect.bottom - 8)
    setAnchor(side === 'above'
      ? { side, bottom: window.innerHeight - rect.top + 8, left }
      : { side, top: rect.bottom + 8, left })
    menuFocusOwnerRef.current = captureRestorableFocus(document)
    setOpen(true)
  }, [diagEnabled, pushDiag])

  const openFilePicker = useCallback((restoreTo?: unknown) => {
    // A new chooser flow owns the restore (cancel / preview close).
    errorMenuFocusRestorePendingRef.current = false
    // The room's + panel took the keyboard before its photo item opens the
    // chooser, so nothing is focused here: it names the text control to give the
    // keyboard back to. Otherwise only keyboard mode restores focus; voice mode
    // has no text control.
    pickerFocusRestoreRef.current = asRestorableTextControl(restoreTo) ?? (onCloseKeyboard
      ? captureRestorableFocus(document) ?? menuFocusOwnerRef.current
      : null)
    input.current?.click()
  }, [onCloseKeyboard])

  useEffect(() => {
    if (!photoPickerRef) return
    photoPickerRef.current = allowPhoto && conversationId ? openFilePicker : null
    return () => { photoPickerRef.current = null }
  }, [allowPhoto, conversationId, openFilePicker, photoPickerRef])

  const restorePickerFocus = useCallback(() => {
    const element = pickerFocusRestoreRef.current
    pickerFocusRestoreRef.current = null
    if (!element) return
    cancelFocusRestoreRef.current?.()
    cancelFocusRestoreRef.current = scheduleFocusRestore(element, { doc: document, timers: window })
  }, [])

  // Runs the restore deferred by an invalid pick once the error menu closes.
  // Unmounting does not re-run this effect, so no refocus fires after unmount.
  useEffect(() => {
    if (open || !errorMenuFocusRestorePendingRef.current) return
    errorMenuFocusRestorePendingRef.current = false
    restorePickerFocus()
  }, [open, restorePickerFocus])

  // Cancelling the chooser fires `cancel` (no `change`); give the keyboard back.
  useEffect(() => {
    const node = input.current
    if (!node) return
    node.addEventListener('cancel', restorePickerFocus)
    return () => node.removeEventListener('cancel', restorePickerFocus)
  }, [restorePickerFocus])

  const closePreview = useCallback(() => {
    if (request.current) return
    close()
    restorePickerFocus()
  }, [close, restorePickerFocus])
  const handleAttachmentClick = useCallback((event: MouseEvent<HTMLButtonElement>) => {
    // If a long-press just toggled diag mode, suppress the trailing click.
    if (diagSuppressClickRef.current) {
      diagSuppressClickRef.current = false
      if (diagEnabled) pushDiag('SUPPRESS_CLICK')
      return
    }

    // Pointer-up opens the menu when pointer-down is prevented to keep the
    // software keyboard focused. Consume only its compatibility click; a
    // keyboard/assistive-technology click (detail === 0) still opens it.
    if (event.detail > 0 && attachmentClickSuppressionRef.current) {
      attachmentClickSuppressionRef.current = false
      if (attachmentClickSuppressionTimerRef.current) {
        clearTimeout(attachmentClickSuppressionTimerRef.current)
        attachmentClickSuppressionTimerRef.current = null
      }
      return
    }

    if (!onCloseKeyboard) {
      if (allowPhoto) openFilePicker()
      return
    }

    openAttachmentMenu(event.currentTarget)
  }, [allowPhoto, onCloseKeyboard, openAttachmentMenu, openFilePicker, diagEnabled, pushDiag])

  // ── Diagnostic touch/pointer event handlers ─────────────────────────
  const handleDiagTouchStart = useCallback(() => { pushDiag('TS') }, [pushDiag])
  const handleDiagTouchEnd = useCallback(() => { pushDiag('TE') }, [pushDiag])
  const handleDiagTouchCancel = useCallback(() => { pushDiag('TC') }, [pushDiag])
  const handleDiagPointerDown = useCallback(() => { pushDiag('PD') }, [pushDiag])
  const handleDiagPointerUp = useCallback(() => { pushDiag('PU') }, [pushDiag])
  const handleDiagPointerCancel = useCallback(() => { pushDiag('PC') }, [pushDiag])

  const handleAttachmentPointerDown = useCallback((event: ReactPointerEvent<HTMLButtonElement>) => {
    attachmentPointerActivationRef.current = Boolean(onCloseKeyboard)
    if (onCloseKeyboard) event.preventDefault()
    if (diagEnabled) handleDiagPointerDown()
  }, [diagEnabled, handleDiagPointerDown, onCloseKeyboard])

  const handleAttachmentPointerUp = useCallback((event: ReactPointerEvent<HTMLButtonElement>) => {
    if (diagEnabled) handleDiagPointerUp()
    if (!onCloseKeyboard || event.button !== 0 || !attachmentPointerActivationRef.current) return

    attachmentPointerActivationRef.current = false
    if (diagSuppressClickRef.current) return

    attachmentClickSuppressionRef.current = true
    attachmentClickSuppressionTimerRef.current = setTimeout(() => {
      attachmentClickSuppressionRef.current = false
      attachmentClickSuppressionTimerRef.current = null
    }, 500)
    openAttachmentMenu(event.currentTarget)
  }, [diagEnabled, handleDiagPointerUp, onCloseKeyboard, openAttachmentMenu])

  const handleDiagClick = useCallback((event: MouseEvent<HTMLButtonElement>) => {
    if (!diagSuppressClickRef.current) pushDiag('CK')
    handleAttachmentClick(event)
  }, [pushDiag, handleAttachmentClick])
  // ── End diagnostic event handlers ───────────────────────────────────

  const send = async () => {
    if (!chosen || request.current || editing) return
    const file = isUneditedPhoto(edit) ? chosen.file : edited?.id === chosen.id && edited.edit === edit ? edited.file : undefined
    if (!file) return
    if (!file.size || file.size > CONVERSATION_IMAGE_MAX_BYTES) { setError(copy.invalid); return }
    const controller = new AbortController(); request.current = controller
    const deadline = setTimeout(() => controller.abort(), 45_000)
    setPending(true); setError(null)
    try {
      const body = new FormData(); body.set('file', file); body.set('clientMessageId', chosen.id)
      if (replyToId) body.set('replyToId', replyToId)
      const response = await fetch(buildClientApiPath(`/conversations/${encodeURIComponent(conversationId)}/images`), { method: 'POST', body, signal: controller.signal })
      if (!response.ok) throw new Error('image_send_failed')
      await response.json()
      if (mounted.current) { setChosen(null); setOpen(false); onSent(); restorePickerFocus() }
    } catch { if (mounted.current) setError(copy.error) }
    finally { clearTimeout(deadline); request.current = null; if (mounted.current) setPending(false) }
  }
  return <>
    {!hideTrigger && <button type="button" data-qa="live-demo-attachment-open" aria-label={onCloseKeyboard ? copy.attach : copy.choose}
      aria-expanded={onCloseKeyboard ? open : undefined}
      onTouchStart={e => { handleLongPressStart(e); if (diagEnabled) handleDiagTouchStart() }}
      onTouchMove={handleTouchMove}
      onTouchEnd={() => { cancelLongPress(); if (diagEnabled) handleDiagTouchEnd() }}
      onTouchCancel={() => { cancelLongPress(); if (diagEnabled) handleDiagTouchCancel() }}
      onPointerDown={handleAttachmentPointerDown}
      onPointerUp={handleAttachmentPointerUp}
      onPointerCancel={() => {
        attachmentPointerActivationRef.current = false
        cancelLongPress()
        if (diagEnabled) handleDiagPointerCancel()
      }}
      onClick={diagEnabled ? handleDiagClick : handleAttachmentClick}
      style={onCloseKeyboard ? undefined : { width: voiceButtonSize, height: voiceButtonSize }}
      className="relative inline-flex h-[33px] w-[33px] shrink-0 items-center justify-center text-gray-500 transition-all duration-200 hover:text-gray-700 active:scale-95">{onCloseKeyboard ? <Plus size={20} /> : <Photo size={18} strokeWidth={2.15} />}
      {onCloseKeyboard && earphoneMode?.enabled && (
        <span aria-hidden="true" data-earphone-mode-dot className="pointer-events-none absolute right-[4px] top-[4px] h-[7px] w-[7px] rounded-full bg-amber-500 ring-2 ring-white" />
      )}</button>}
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" aria-label={copy.choose} className="hidden"
      onChange={event => {
        const file = event.target.files?.[0]; event.target.value = ''
        if (!file) { restorePickerFocus(); return }
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > CONVERSATION_IMAGE_MAX_BYTES || !file.size) { if (hideTrigger) { toast.error(copy.invalid); restorePickerFocus(); return } setError(copy.invalid); setOpen(true); errorMenuFocusRestorePendingRef.current = true; return }
        // A valid pick opens the preview; focus returns when that preview closes.
        setOpen(true); setChosen({ file, url: URL.createObjectURL(file), id: createImageClientMessageId() }); setError(null)
      }} />
    {open && !chosen && createPortal(
      <div
        ref={attachmentMenuRef}
        data-attachment-menu
        style={anchor.side === 'above'
          ? { position: 'fixed', bottom: anchor.bottom, left: anchor.left, transform: 'translateX(-50%)', zIndex: 9999 }
          : { position: 'fixed', top: anchor.top, left: anchor.left, transform: 'translateX(-50%)', zIndex: 9999 }}
        onTouchStart={event => event.stopPropagation()}
        onTouchEnd={event => event.stopPropagation()}
        onTouchCancel={event => event.stopPropagation()}
        onPointerDown={event => event.stopPropagation()}
      >
        <div className="max-h-[calc(100dvh-16px)] w-[230px] max-w-[calc(100vw-16px)] overflow-y-auto rounded-2xl border border-[#e5e7eb] bg-white shadow-[0_8px_32px_rgba(15,23,42,0.13),0_2px_10px_rgba(15,23,42,0.07)]">
          {allowPhoto && (
          <button
            type="button"
            aria-label={copy.choose}
            // Like the send button: keep the textarea focused (and the keyboard up) on tap.
            onPointerDown={event => { if (onCloseKeyboard) event.preventDefault() }}
            onClick={event => { event.preventDefault(); event.stopPropagation(); openFilePicker() }}
            className={`flex w-full items-center justify-between px-4 py-3 text-[14px] font-medium text-slate-700 transition hover:bg-slate-50 active:bg-slate-100 ${onCloseKeyboard ? 'rounded-t-2xl' : 'rounded-2xl'}`}
          >
            <span>{copy.choose}</span>
            <Photo className="h-4 w-4 shrink-0 text-slate-400" strokeWidth={2.15} />
          </button>
          )}
          {onCloseKeyboard && earphoneMode && (
            <>
              {allowPhoto && <div className="h-px bg-gray-100" />}
              <button
                type="button"
                data-qa="live-demo-earphone-mode-menu-item"
                aria-label={earphoneMode.waiting ? `${earphoneMode.label}, ${earphoneMode.waitingLabel}` : earphoneMode.label}
                aria-pressed={earphoneMode.enabled}
                disabled={earphoneMode.disabled}
                // Keep the textarea focused; the notice dialog restores focus to it.
                onPointerDown={event => { event.preventDefault() }}
                onClick={event => { event.preventDefault(); event.stopPropagation(); if (earphoneMode.disabled) return; close(); earphoneMode.onToggle() }}
                className={`flex w-full items-center justify-between px-4 py-3 text-[14px] font-medium text-slate-700 transition hover:bg-slate-50 active:bg-slate-100 disabled:pointer-events-none disabled:opacity-40 ${allowPhoto ? '' : 'rounded-t-2xl'}`}
              >
                <span>{earphoneMode.label}</span>
                <span className="flex shrink-0 items-center gap-1.5">
                  {earphoneMode.enabled && earphoneMode.readLanguage && (
                    <span aria-hidden="true" data-earphone-mode-read-language-flag={earphoneMode.readLanguage} className="flex shrink-0 items-center text-[13px] leading-none">
                      <LanguageFlag language={earphoneMode.readLanguage} className="text-[13px] leading-none" />
                    </span>
                  )}
                  <span className={`text-[12px] font-semibold ${earphoneMode.enabled ? 'text-amber-600' : 'text-slate-400'}`}>{earphoneMode.stateLabel}</span>
                  <span className="relative inline-flex">
                    {earphoneMode.speaker
                      ? <Volume2 className={`h-4 w-4 shrink-0 ${earphoneMode.enabled ? 'text-amber-500' : 'text-slate-400'}`} strokeWidth={2.15} />
                      : <Headphones className={`h-4 w-4 shrink-0 ${earphoneMode.enabled ? 'text-amber-500' : 'text-slate-400'}`} strokeWidth={2.15} />}
                    {earphoneMode.waiting && (
                      <span aria-hidden="true" data-earphone-mode-waiting-dot className="pointer-events-none absolute -right-[3px] -top-[3px] h-[6px] w-[6px] rounded-full bg-gray-400 ring-1 ring-white" />
                    )}
                  </span>
                </span>
              </button>
            </>
          )}
          {onCloseKeyboard && voiceTalk && (
            <>
              {(allowPhoto || earphoneMode) && <div className="h-px bg-gray-100" />}
              <button
                type="button"
                data-qa="live-demo-voice-talk-menu-item"
                aria-label={voiceTalk.label}
                onPointerDown={event => { event.preventDefault() }}
                onClick={event => { event.preventDefault(); event.stopPropagation(); close(); voiceTalk.onSelect() }}
                className={`flex w-full items-center justify-between px-4 py-3 text-[14px] font-medium text-slate-700 transition hover:bg-slate-50 active:bg-slate-100 ${(allowPhoto || earphoneMode) ? '' : 'rounded-t-2xl'}`}
              >
                <span>{voiceTalk.label}</span>
                <span className="relative inline-flex">
                  <Phone className={`h-4 w-4 shrink-0 ${voiceTalk.active ? 'text-emerald-500' : 'text-slate-400'}`} strokeWidth={2.15} />
                  {voiceTalk.active && (
                    <span aria-hidden="true" className="pointer-events-none absolute -right-[3px] -top-[3px] h-[6px] w-[6px] rounded-full bg-emerald-500 ring-1 ring-white" />
                  )}
                </span>
              </button>
            </>
          )}
          {onCloseKeyboard && pip && (
            <>
              {(allowPhoto || earphoneMode || voiceTalk) && <div className="h-px bg-gray-100" />}
              <button
                type="button"
                data-qa="live-demo-picture-in-picture-composer-item"
                aria-label={pip.label}
                onPointerDown={event => { event.preventDefault() }}
                onClick={event => { event.preventDefault(); event.stopPropagation(); close(); pip.onSelect() }}
                className={`flex w-full items-center justify-between px-4 py-3 text-[14px] font-medium text-slate-700 transition hover:bg-slate-50 active:bg-slate-100 ${(allowPhoto || earphoneMode || voiceTalk) ? '' : 'rounded-t-2xl'}`}
              >
                <span>{pip.label}</span>
                <PictureInPicture2 className="h-4 w-4 shrink-0 text-slate-400" strokeWidth={2.15} />
              </button>
            </>
          )}
          {onCloseKeyboard && (
            <>
              {(allowPhoto || earphoneMode || voiceTalk || pip) && <div className="h-px bg-gray-100" />}
              <button
                type="button"
                aria-label={copy.switchToVoiceMode}
                onClick={event => { event.preventDefault(); event.stopPropagation(); close(); onCloseKeyboard() }}
                className={`flex w-full items-center justify-between px-4 py-3 text-[14px] font-medium text-slate-700 transition hover:bg-slate-50 active:bg-slate-100 ${(allowPhoto || earphoneMode || voiceTalk || pip) ? 'rounded-b-2xl' : 'rounded-2xl'}`}
              >
                <span>{copy.switchToVoiceMode}</span>
                <Keyboard className="h-4 w-4 shrink-0 text-slate-400" />
              </button>
            </>
          )}
          {error && <p role="alert" className="px-4 py-3 text-[13px] text-red-600">{error}</p>}
        </div>
      </div>,
      document.body,
    )}
    {open && chosen && <MessageMediaDialog title={chosen ? copy.preview : copy.attach} onClose={closePreview}>
      <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">{chosen ? copy.preview : copy.attach}</h2><button type="button" disabled={pending} aria-label={copy.close} onClick={closePreview} className="flex h-11 w-11 items-center justify-center rounded-full disabled:opacity-40"><X size={20} /></button></div>
      <>
        {/* Local file URLs are intentionally displayed without the Next image proxy. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={(!isUneditedPhoto(edit) && edited?.url) || chosen.url} alt={copy.preview}
          className={`max-h-[50dvh] w-full rounded-xl object-contain transition-opacity ${editing ? 'opacity-50' : ''}`} />
        <div className="mt-3 flex items-center justify-center gap-3">
          <button type="button" data-qa="live-demo-image-crop" disabled={pending} aria-label={photoCropCopy(locale).crop} title={photoCropCopy(locale).crop}
            onClick={() => { setError(null); setCropping(true) }}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-700 transition active:scale-95 active:bg-slate-200 disabled:opacity-40"><Crop size={20} /></button>
          <button type="button" data-qa="live-demo-image-rotate" disabled={pending} aria-label={copy.rotatePhoto} title={copy.rotatePhoto}
            onClick={() => { setError(null); setEdit(turnEditLeft) }}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-700 transition active:scale-95 active:bg-slate-200 disabled:opacity-40"><RotateCcw size={20} /></button>
          <button type="button" data-qa="live-demo-image-flip" disabled={pending} aria-label={copy.flipPhoto} title={copy.flipPhoto} aria-pressed={edit.transform.flipped}
            onClick={() => { setError(null); setEdit(mirrorEdit) }}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-700 transition active:scale-95 active:bg-slate-200 disabled:opacity-40"><FlipHorizontal2 size={20} /></button>
        </div>
        <button type="button" disabled={pending || editing} onClick={() => void send()} className="mt-4 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-orange-500 px-4 font-medium text-white disabled:opacity-60">{pending && <Loader2 size={18} className="animate-spin" />}{pending ? copy.sending : copy.send}</button>
      </>
      {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
      {cropping && <PhotoCropScreen source={chosen.file} initial={edit} locale={locale} onCancel={() => setCropping(false)} onDone={(_photo, next) => { setEdit(next); setCropping(false) }} />}
    </MessageMediaDialog>}
    {/* Diagnostic overlay — activated by long-pressing the + button for 2 s or ?diag=1 */}
    {diagEnabled && diagLog.length > 0 && createPortal(
      <div style={{
        position: 'fixed', top: 0, left: 0, right: 0,
        background: 'rgba(0,0,0,0.85)', color: '#0f0',
        fontSize: '10px', fontFamily: 'monospace', lineHeight: '1.4',
        padding: '6px 10px', zIndex: 9999,
        pointerEvents: 'none', wordBreak: 'break-all',
      }}>
        {diagLog.map((entry, i) => <span key={i}>{i > 0 ? ' | ' : ''}{entry}</span>)}
      </div>,
      document.body
    )}
    {/* Diagnostic activation/deactivation flash */}
    {diagFlash && createPortal(
      <div style={{
        position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%,-50%)',
        background: 'rgba(0,0,0,0.85)', color: '#fff',
        fontSize: '18px', fontWeight: 'bold', fontFamily: 'monospace',
        padding: '16px 32px', borderRadius: '12px', zIndex: 9999,
        pointerEvents: 'none',
      }}>
        {diagFlash}
      </div>,
      document.body
    )}
  </>
}
