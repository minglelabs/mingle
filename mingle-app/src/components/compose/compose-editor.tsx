'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { Crop, Eye, ImagePlus, Loader2, Palette, Plus, RefreshCw, X } from 'lucide-react'
import type { FeedPostImageDto } from '@/lib/feed-post-dto'
import type { FeedCardAuthor } from '@/components/feed/feed-card-parts'
import FeedPostPreview from '@/components/feed/feed-post-preview'
import { resolveBackgroundPreset } from '@/lib/post-backgrounds'
import { composeCopy, formatComposeCopy, type ComposeCopy } from '@/i18n/compose-copy'
import { resolveComposePhotoCopy } from '@/i18n/compose-photo-copy'
import { photoCropCopy } from '@/i18n/photo-crop-copy'
import { captureRestorableFocus, scheduleFocusRestore } from '@/components/LivePhoneDemo/picker-focus-restore'
import { ComposeImageError, PICKER_IMAGE_TYPES, prepareComposeImage, type PreparedImage } from './compose-image'
import { composeGapCopy, type ComposeGapCopy } from './compose-gap-copy'
import { MAX_POST_LENGTH } from './compose-state'

export type ComposeEditorProps = {
  locale: string
  sourceText: string
  onChangeText: (text: string) => void
  backgroundKey: string | null
  /** Local preview URL for an image (object URL or the server image endpoint). */
  imagePreviewUrl: string | null
  imageDimensions: { width: number | null; height: number | null } | null
  /** A freshly picked+prepared image (before upload), or removal (null). */
  onPickImage: (prepared: PreparedImage | null) => void
  /** Only shown when provided (edit screen). Re-randomises the background. */
  onChangeBackground?: () => void
  /** The flag and the languages are for the preview, which draws the author row as the card does. */
  author: { name: string | null; handle: string } & FeedCardAuthor
  /** Edit: when the post went up, for the preview's author row (a new post says "now"). */
  publishedAt?: string
  /**
   * Edit: the post's 2nd and later photos. They are shown after the first so
   * the author sees they are still there; this screen cannot change them.
   */
  keptPhotos?: ReadonlyArray<FeedPostImageDto>
  disabled?: boolean
  /** Focus the body when the editor appears (new post). */
  autoFocus?: boolean
  /**
   * Wait this long before the auto-focus (compose panel: until it has slid
   * in). Focus never scrolls the page, so an off-screen field cannot drag
   * the whole app sideways.
   */
  autoFocusDelayMs?: number
  /** Controlled preview (compose overlay: back / edge swipe closes the preview first). */
  previewOpen?: boolean
  onPreviewOpenChange?: (open: boolean) => void
  /**
   * Several photos (new post): every photo in order, the first being
   * `imagePreviewUrl`. With `onAddPhotos` the picker takes many files and the
   * photos show as a row of thumbnails, each removable.
   */
  photos?: ReadonlyArray<{ id: string; url: string; width: number | null; height: number | null }>
  onAddPhotos?: (prepared: PreparedImage[]) => void
  onRemovePhoto?: (index: number) => void
  /** Opens the crop screen for the photo at this place, now shown at `url`. */
  onCropPhoto?: (index: number, url: string) => void
  /**
   * The new-post screen, photo first (owner, 2026-11-27): a big photo area on
   * top (a large "choose photos" tile until one is picked, then the photos
   * full width, swiped through) and the caption under it. Needs `onAddPhotos`.
   */
  photoFirst?: boolean
  /**
   * Asked before the web photo picker opens: true when it handled the request
   * itself (the app's own gallery), so the web picker stays closed. It calls
   * `onClosed` once its gallery has closed and the photos picked (if any) are
   * in, so the keyboard it took can come back.
   */
  onRequestPhotos?: (onClosed: () => void) => boolean
  /** A short grey note in the row of tools under the text (an hour post's deletion time). */
  toolsNote?: ReactNode
  /** Drawn in the preview under the text, as the card will (the kind of post). */
  previewControl?: ReactNode
  /** Drawn in the preview above the author row, as the card will (a call post's invitation). */
  previewHeader?: ReactNode
}

/** Most photos one post may carry (the server enforces the same). */
export const MAX_POST_PHOTOS = 10

/** The counter stays out of the way until the body is close to the limit. */
const COUNTER_VISIBLE_FROM = Math.floor(MAX_POST_LENGTH * 0.8)
// The app's gallery answers as it starts to slide away; the keyboard can only
// come back once it is gone and the page is in front again.
const APP_GALLERY_FOCUS_RESTORE_DELAY_MS = 700

function mapImageError(
  reason: ComposeImageError['reason'],
  copy: ComposeCopy,
  gapCopy: ComposeGapCopy,
): string {
  switch (reason) {
    case 'unsupported':
      return copy.photoUnsupported
    case 'heic_unsupported':
      return gapCopy.photoHeicUnsupported
    case 'too_large':
      return copy.photoTooLarge
    case 'decode_failed':
    case 'unavailable':
      // The web picker cannot tell a denied photo permission apart from an
      // unreadable file, so the failure message also points at Settings.
      return gapCopy.photoLoadFailed
    default:
      return copy.photoUploadFailed
  }
}

/** A 44px toolbar icon button. */
function ToolButton({
  label,
  onClick,
  onPointerDown,
  disabled,
  children,
}: {
  label: string
  onClick: () => void
  onPointerDown?: (event: PointerEvent<HTMLButtonElement>) => void
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      onPointerDown={onPointerDown}
      disabled={disabled}
      aria-label={label}
      className="inline-flex h-9 w-9 items-center justify-center rounded-full text-foreground/45 transition active:scale-90 active:bg-foreground/5 disabled:opacity-40"
    >
      {children}
    </button>
  )
}

/** A round control drawn over the attached photo. */
function PhotoOverlayButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string
  onClick: () => void
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="inline-flex h-11 w-11 items-center justify-center disabled:opacity-50"
    >
      <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm transition active:scale-90">
        {children}
      </span>
    </button>
  )
}

export default function ComposeEditor(props: ComposeEditorProps) {
  const copy = composeCopy(props.locale)
  const gapCopy = composeGapCopy(props.locale)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const [preparing, setPreparing] = useState(false)
  const [imageError, setImageError] = useState<string | null>(null)
  const [localPreview, setLocalPreview] = useState(false)
  const showPreview = props.previewOpen ?? localPreview
  const setShowPreview = (open: boolean) => {
    if (props.onPreviewOpenChange) props.onPreviewOpenChange(open)
    else setLocalPreview(open)
  }

  const length = props.sourceText.length
  const overLimit = length > MAX_POST_LENGTH
  const displayName = props.author.name?.trim() || (props.author.handle ? `@${props.author.handle}` : '')

  // Auto-focus without scrolling the page (a native autoFocus on a field that
  // is still off-screen makes iOS scroll the whole document sideways).
  const autoFocus = props.autoFocus
  const autoFocusDelayMs = props.autoFocusDelayMs ?? 0
  useEffect(() => {
    if (!autoFocus) return
    const timer = window.setTimeout(() => {
      textareaRef.current?.focus({ preventScroll: true })
    }, autoFocusDelayMs)
    return () => window.clearTimeout(timer)
  }, [autoFocus, autoFocusDelayMs])

  // The body grows with its content; the screen scrolls, not the textarea.
  useLayoutEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [props.sourceText, showPreview])

  const multi = Boolean(props.onAddPhotos)
  const photoCount = props.photos?.length ?? 0

  // The photo picker (the app's gallery or the system one) takes the keyboard
  // with it. The text box that had it is remembered and focused again once the
  // picker has closed, photos picked or not (QA 12-12; the chat room's composer
  // does the same, see picker-focus-restore).
  const pickerFocusRef = useRef<ReturnType<typeof captureRestorableFocus>>(null)
  const cancelFocusRestoreRef = useRef<(() => void) | null>(null)
  // On the press, not the click, and the press does not take the focus: a
  // button that held it afterwards would count as the person having moved on.
  const rememberPickerFocus = (event: PointerEvent<HTMLButtonElement>) => {
    pickerFocusRef.current = captureRestorableFocus(document)
    if (pickerFocusRef.current) event.preventDefault()
  }
  const restorePickerFocus = useCallback((delayMs?: number) => {
    const element = pickerFocusRef.current
    pickerFocusRef.current = null
    if (!element) return
    cancelFocusRestoreRef.current?.()
    cancelFocusRestoreRef.current = scheduleFocusRestore(element, { doc: document, timers: window, delayMs })
  }, [])
  useEffect(() => () => cancelFocusRestoreRef.current?.(), [])
  // Closing the system picker without a photo fires `cancel` (no `change`).
  useEffect(() => {
    const input = fileInputRef.current
    if (!input) return
    const onCancel = () => restorePickerFocus()
    input.addEventListener('cancel', onCancel)
    return () => input.removeEventListener('cancel', onCancel)
  }, [restorePickerFocus])

  async function handleFiles(list: FileList | null) {
    setImageError(null)
    const files = Array.from(list ?? []).slice(0, Math.max(0, MAX_POST_PHOTOS - photoCount))
    if (!files.length) {
      restorePickerFocus()
      return
    }
    setPreparing(true)
    const prepared: PreparedImage[] = []
    for (const file of files) {
      try {
        prepared.push(await prepareComposeImage(file))
      } catch (err) {
        setImageError(
          err instanceof ComposeImageError ? mapImageError(err.reason, copy, gapCopy) : gapCopy.photoLoadFailed,
        )
      }
    }
    if (prepared.length) props.onAddPhotos?.(prepared)
    setPreparing(false)
    if (fileInputRef.current) fileInputRef.current.value = ''
    restorePickerFocus()
  }

  async function handleFile(file: File | undefined) {
    setImageError(null)
    if (!file) return
    setPreparing(true)
    try {
      const prepared = await prepareComposeImage(file)
      props.onPickImage(prepared)
    } catch (err) {
      setImageError(
        err instanceof ComposeImageError ? mapImageError(err.reason, copy, gapCopy) : gapCopy.photoLoadFailed,
      )
    } finally {
      setPreparing(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const photoCopy = resolveComposePhotoCopy(props.locale)
  const [captionFocused, setCaptionFocused] = useState(false)
  // Once the keyboard is up (and the layout has followed), bring the text box into view.
  const keepCaretInView = () => {
    for (const delay of [120, 360]) {
      window.setTimeout(() => textareaRef.current?.scrollIntoView({ block: 'nearest' }), delay)
    }
  }
  const openPicker = () => {
    pickerFocusRef.current = pickerFocusRef.current ?? captureRestorableFocus(document)
    if (props.onRequestPhotos?.(() => restorePickerFocus(APP_GALLERY_FOCUS_RESTORE_DELAY_MS))) return
    fileInputRef.current?.click()
  }
  // Which photo of the swiped row is on screen (for its remove button and the counter).
  const pagerRef = useRef<HTMLDivElement>(null)
  const [pageIndex, setPageIndex] = useState(0)
  const currentPage = Math.min(pageIndex, Math.max(0, photoCount - 1))
  const onPagerScroll = () => {
    const pager = pagerRef.current
    if (!pager || pager.clientWidth === 0) return
    setPageIndex(Math.round(Math.abs(pager.scrollLeft) / pager.clientWidth))
  }

  const previewImage: FeedPostImageDto | null = props.imagePreviewUrl
    ? {
        url: props.imagePreviewUrl,
        width: props.imageDimensions?.width ?? null,
        height: props.imageDimensions?.height ?? null,
      }
    : null

  const preset = resolveBackgroundPreset(props.backgroundKey)
  // Edit: the other photos go with the first one (the post shows none without it).
  const keptPhotos = !multi && previewImage ? props.keptPhotos ?? [] : []

  const sharedTail = (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept={PICKER_IMAGE_TYPES.join(',')}
        multiple={multi}
        className="hidden"
        onChange={(e) => void (multi ? handleFiles(e.target.files) : handleFile(e.target.files?.[0]))}
      />

      {/* Full-screen preview: exactly the feed card, over the editor. */}
      {showPreview ? (
        <div className="fixed inset-0 z-[70] bg-black" role="dialog" aria-modal="true" aria-label={copy.previewTitle}>
          <FeedPostPreview
            locale={props.locale}
            text={props.sourceText}
            backgroundKey={preset.key}
            image={previewImage}
            images={multi
              ? props.photos?.map((photo) => ({ url: photo.url, width: photo.width, height: photo.height }))
              : previewImage && keptPhotos.length ? [previewImage, ...keptPhotos] : undefined}
            author={props.author}
            publishedAt={props.publishedAt}
            controlSlot={props.previewControl}
            headerSlot={props.previewHeader}
          />
          <div
            className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between px-3"
            style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 8px)' }}
          >
            <button
              type="button"
              onClick={() => setShowPreview(false)}
              aria-label={copy.backToEdit}
              className="pointer-events-auto inline-flex h-11 w-11 items-center justify-center"
            >
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition active:scale-90">
                <X size={20} strokeWidth={2.4} aria-hidden="true" />
              </span>
            </button>
            <span className="rounded-full bg-black/55 px-3 py-1.5 text-[13px] font-semibold text-white backdrop-blur-sm">
              {copy.previewTitle}
            </span>
            <span className="h-11 w-11" aria-hidden="true" />
          </div>
        </div>
      ) : null}
    </>
  )

  if (props.photoFirst && multi) {
    const photos = props.photos ?? []
    // No photo and the person is writing: the post is a text post, so the
    // text takes the screen on the post's own background (as its card will
    // show it) and the photo tile shrinks to a bar (owner, 2026-11-27: a
    // photo is never required). The same elements stay mounted, so the
    // keyboard stays up while the layout changes (same elements, new classes).
    const textMode = photos.length === 0 && (captionFocused || props.sourceText.trim().length > 0)
    return (
      <div className="pb-4" data-qa="compose-photo-first" data-text-mode={textMode ? '1' : '0'}>
        {photos.length === 0 ? (
          <button
            type="button"
            data-qa="compose-photo-pick"
            onPointerDown={rememberPickerFocus}
            onClick={openPicker}
            disabled={props.disabled || preparing}
            className={textMode
              ? 'mx-4 mt-3 flex h-11 w-[calc(100%-2rem)] items-center justify-center gap-2 rounded-xl border border-dashed border-foreground/20 text-[14px] font-semibold text-foreground/60 transition active:bg-foreground/5 disabled:opacity-70'
              : 'relative flex w-full flex-col items-center justify-center gap-2 bg-gradient-to-b from-amber-50 via-orange-50 to-orange-100 text-slate-800 transition active:brightness-95 disabled:opacity-70'}
            style={textMode ? undefined : { height: 'min(46vh, 110vw)' }}
          >
            <span className={textMode ? 'flex items-center' : 'flex h-16 w-16 items-center justify-center rounded-full bg-white text-orange-500 shadow-[0_6px_20px_rgba(249,115,22,0.25)]'}>
              {preparing ? <Loader2 size={textMode ? 18 : 28} className="animate-spin" aria-hidden="true" /> : <ImagePlus size={textMode ? 18 : 30} strokeWidth={2} aria-hidden="true" />}
            </span>
            <span className={textMode ? '' : 'text-[17px] font-bold'}>{textMode ? copy.addPhoto : photoCopy.pickTitle}</span>
            <span className={textMode ? 'hidden' : 'text-[13px] text-slate-500'}>{photoCopy.pickHint.replace('{max}', String(MAX_POST_PHOTOS))}</span>
          </button>
        ) : captionFocused ? (
          // Writing the caption: the photos shrink to a row so the text and the keyboard fit.
          <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 pt-3" data-qa="compose-photo-strip">
            {photos.map((photo) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={photo.id} src={photo.url} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover" draggable={false} />
            ))}
          </div>
        ) : (
          <div className="relative bg-slate-950" style={{ height: 'min(52vh, 125vw)' }} data-qa="compose-photo-pager">
            <div ref={pagerRef} onScroll={onPagerScroll} className="no-scrollbar flex h-full snap-x snap-mandatory overflow-x-auto">
              {photos.map((photo) => (
                <div key={photo.id} className="relative h-full w-full shrink-0 snap-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photo.url} alt="" className="h-full w-full object-contain" draggable={false} />
                </div>
              ))}
            </div>
            {photos.length > 1 ? (
              <span className="absolute start-3 top-3 rounded-full bg-black/55 px-2.5 py-1 text-[12px] font-semibold tabular-nums text-white backdrop-blur-sm" data-qa="compose-photo-counter">
                {currentPage + 1}/{photos.length}
              </span>
            ) : null}
            <div className="absolute end-1.5 top-1.5">
              <PhotoOverlayButton
                label={copy.removePhoto}
                onClick={() => {
                  props.onRemovePhoto?.(currentPage)
                  setImageError(null)
                }}
                disabled={props.disabled}
              >
                <X size={16} strokeWidth={2.6} aria-hidden="true" />
              </PhotoOverlayButton>
            </div>
            {photos.length < MAX_POST_PHOTOS ? (
              <button
                type="button"
                data-qa="compose-photo-add"
                onPointerDown={rememberPickerFocus}
                onClick={openPicker}
                disabled={props.disabled || preparing}
                className="absolute bottom-3 end-3 inline-flex h-9 items-center gap-1 rounded-full bg-white/90 px-3 text-[13px] font-bold text-slate-900 shadow-md backdrop-blur-sm active:scale-95 disabled:opacity-60"
              >
                {preparing ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Plus size={16} strokeWidth={2.6} aria-hidden="true" />}
                {photoCopy.addMore}
              </button>
            ) : null}
          </div>
        )}

        <div
          className={textMode ? 'mx-4 mt-3 flex min-h-[38vh] gap-3 rounded-3xl px-5 py-5 shadow-[0_6px_24px_rgba(15,23,42,0.10)]' : 'flex gap-3 px-4 pt-3'}
          style={textMode ? { background: preset.background, color: preset.textColor } : undefined}
          data-qa="compose-caption"
        >
          {props.author.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={props.author.imageUrl} alt="" className={textMode ? 'hidden' : 'h-9 w-9 shrink-0 rounded-full object-cover'} draggable={false} />
          ) : (
            <span aria-hidden="true" className={textMode ? 'hidden' : 'flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-[14px] font-bold text-secondary-foreground'}>
              {displayName.replace(/^@/, '').charAt(0).toUpperCase()}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <label htmlFor="compose-body" className="sr-only">{photoCopy.captionPlaceholder}</label>
            <textarea
              ref={textareaRef}
              id="compose-body"
              dir="auto"
              value={props.sourceText}
              onChange={(e) => props.onChangeText(e.target.value)}
              placeholder={textMode ? copy.editorPlaceholder : photoCopy.captionPlaceholder}
              disabled={props.disabled}
              rows={2}
              onFocus={() => {
                setCaptionFocused(true)
                keepCaretInView()
              }}
              onBlur={() => setCaptionFocused(false)}
              className={textMode
                ? 'block min-h-[3em] w-full resize-none overflow-hidden bg-transparent text-[22px] font-semibold leading-[1.45] outline-none placeholder:text-current placeholder:opacity-60'
                : 'block min-h-[3.5em] w-full resize-none overflow-hidden rounded-2xl bg-foreground/[0.05] px-3.5 py-2.5 text-[17px] leading-[1.5] outline-none placeholder:font-medium placeholder:text-foreground/70'}
              style={{ whiteSpace: 'pre-wrap' }}
            />
          </div>
        </div>
        {imageError ? <p role="alert" className="mx-4 mt-2 text-[13px] text-destructive">{imageError}</p> : null}
        <div className="mt-2 flex items-center gap-2 px-4">
          <button
            type="button"
            onClick={() => setShowPreview(true)}
            disabled={props.disabled}
            data-qa="compose-preview"
            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-foreground/5 px-3 text-[13px] font-semibold text-foreground/70 active:bg-foreground/10 disabled:opacity-50"
          >
            <Eye size={15} strokeWidth={2.2} aria-hidden="true" />
            {photoCopy.previewLabel}
          </button>
          {photos.length === 0 ? <span className="min-w-0 truncate text-[12px] text-foreground/45">{photoCopy.textOnly}</span> : null}
          <span
            role="status"
            aria-live="polite"
            className={
              length >= COUNTER_VISIBLE_FROM
                ? `ms-auto text-[13px] font-medium tabular-nums ${overLimit ? 'text-destructive' : 'text-foreground/45'}`
                : 'sr-only'
            }
          >
            {formatComposeCopy(copy.charCount, { count: length, max: MAX_POST_LENGTH })}
          </span>
        </div>
        {sharedTail}
      </div>
    )
  }

  return (
    <div className="px-4 pb-6 pt-3">
      <div className="flex gap-3">
        {props.author.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={props.author.imageUrl}
            alt=""
            className="h-10 w-10 shrink-0 rounded-full object-cover"
            draggable={false}
          />
        ) : (
          <span
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-secondary text-[15px] font-bold text-secondary-foreground"
          >
            {displayName.replace(/^@/, '').charAt(0).toUpperCase()}
          </span>
        )}

        <div className="min-w-0 flex-1">
          {displayName ? (
            <p className="truncate text-[15px] font-semibold leading-5" dir="auto">
              {displayName}
            </p>
          ) : null}

          <label htmlFor="compose-body" className="sr-only">
            {copy.editorPlaceholder}
          </label>
          <textarea
            ref={textareaRef}
            id="compose-body"
            dir="auto"
            value={props.sourceText}
            onChange={(e) => props.onChangeText(e.target.value)}
            placeholder={copy.editorPlaceholder}
            disabled={props.disabled}
            rows={1}
            onFocus={keepCaretInView}
            className={`mt-0.5 block w-full resize-none overflow-hidden bg-transparent text-[16px] leading-[1.5] outline-none ${multi ? 'min-h-[4.5em] placeholder:text-foreground/50' : 'min-h-[1.5em] placeholder:text-foreground/35'}`}
            style={{ whiteSpace: 'pre-wrap' }}
          />

          {multi && photoCount > 0 ? (
            // Swiped sideways: each photo removable, and one more tile to add more.
            <div className="no-scrollbar -mx-1 mt-2 flex gap-2 overflow-x-auto px-1 pb-1" data-qa="compose-photo-strip">
              {props.photos!.map((photo, index) => (
                <div
                  key={photo.id}
                  className="relative h-40 shrink-0 overflow-hidden rounded-2xl border border-foreground/10"
                  style={{ background: preset.background, aspectRatio: photo.width && photo.height ? `${photo.width} / ${photo.height}` : '3 / 4' }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photo.url} alt="" className="h-full w-full object-cover" draggable={false} onClick={() => props.onCropPhoto?.(index, photo.url)} />
                  <div className="absolute bottom-0.5 end-0.5" data-qa="compose-photo-crop">
                    <PhotoOverlayButton label={photoCropCopy(props.locale).crop} onClick={() => props.onCropPhoto?.(index, photo.url)} disabled={props.disabled}>
                      <Crop size={15} strokeWidth={2.4} aria-hidden="true" />
                    </PhotoOverlayButton>
                  </div>
                  <div className="absolute end-0.5 top-0.5">
                    <PhotoOverlayButton
                      label={copy.removePhoto}
                      onClick={() => {
                        props.onRemovePhoto?.(index)
                        setImageError(null)
                      }}
                      disabled={props.disabled}
                    >
                      <X size={16} strokeWidth={2.6} aria-hidden="true" />
                    </PhotoOverlayButton>
                  </div>
                </div>
              ))}
              {photoCount < MAX_POST_PHOTOS ? (
                <button
                  type="button"
                  data-qa="compose-photo-add"
                  onPointerDown={rememberPickerFocus}
                  onClick={openPicker}
                  disabled={props.disabled || preparing}
                  aria-label={copy.addPhoto}
                  className="flex h-40 w-24 shrink-0 flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-foreground/20 text-[13px] font-semibold text-foreground/55 transition active:bg-foreground/5 disabled:opacity-60"
                >
                  {preparing ? <Loader2 size={20} className="animate-spin" aria-hidden="true" /> : <Plus size={22} strokeWidth={2.2} aria-hidden="true" />}
                  <span className="tabular-nums">{photoCount}/{MAX_POST_PHOTOS}</span>
                </button>
              ) : null}
            </div>
          ) : null}

          {!multi && props.imagePreviewUrl ? (
            <div
              className="relative mt-2 overflow-hidden rounded-2xl border border-foreground/10"
              // The letterbox shows the post's own background, as the feed card does.
              style={{ background: preset.background }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={props.imagePreviewUrl} alt="" className="max-h-[44vh] w-full object-contain" />
              <div className="absolute end-0.5 top-0.5 flex">
                <PhotoOverlayButton
                  label={photoCropCopy(props.locale).crop}
                  onClick={() => props.onCropPhoto?.(0, props.imagePreviewUrl!)}
                  disabled={props.disabled || preparing}
                >
                  <Crop size={15} strokeWidth={2.4} aria-hidden="true" />
                </PhotoOverlayButton>
                <PhotoOverlayButton
                  label={copy.replacePhoto}
                  onClick={() => fileInputRef.current?.click()}
                  disabled={props.disabled || preparing}
                >
                  <RefreshCw size={15} strokeWidth={2.4} aria-hidden="true" />
                </PhotoOverlayButton>
                <PhotoOverlayButton
                  label={copy.removePhoto}
                  onClick={() => {
                    props.onPickImage(null)
                    setImageError(null)
                  }}
                  disabled={props.disabled}
                >
                  <X size={16} strokeWidth={2.6} aria-hidden="true" />
                </PhotoOverlayButton>
              </div>
            </div>
          ) : null}
          {keptPhotos.length ? (
            <div className="mt-2" data-qa="compose-kept-photos">
              <div className="no-scrollbar flex gap-2 overflow-x-auto">
                {keptPhotos.map((photo) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={photo.url} src={photo.url} alt="" className="h-20 w-20 shrink-0 rounded-xl border border-foreground/10 object-cover" draggable={false} loading="lazy" />
                ))}
              </div>
              <p className="mt-1.5 text-[12px] leading-snug text-foreground/55">{photoCopy.editOtherPhotos}</p>
            </div>
          ) : null}

          {preparing ? (
            <p role="status" aria-live="polite" className="mt-2 flex items-center gap-1.5 text-[13px] text-foreground/55">
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              {copy.photoProcessing}
            </p>
          ) : null}
          {imageError ? (
            <p role="alert" className="mt-2 text-[13px] text-destructive">
              {imageError}
            </p>
          ) : null}

          {/* Sits right under the text (Threads-style) and moves down as it grows. */}
          <div className="-ms-2 mt-1.5 flex items-center gap-0.5">
            <ToolButton
              label={!multi && props.imagePreviewUrl ? copy.replacePhoto : copy.addPhoto}
              onPointerDown={multi ? rememberPickerFocus : undefined}
              onClick={multi ? openPicker : () => fileInputRef.current?.click()}
              disabled={props.disabled || preparing || (multi && photoCount >= MAX_POST_PHOTOS)}
            >
              <ImagePlus size={20} strokeWidth={1.9} aria-hidden="true" />
            </ToolButton>
            {props.onChangeBackground ? (
              <ToolButton label={copy.changeBackground} onClick={props.onChangeBackground} disabled={props.disabled}>
                <Palette size={20} strokeWidth={1.9} aria-hidden="true" />
              </ToolButton>
            ) : null}
            <ToolButton label={copy.preview} onClick={() => setShowPreview(true)} disabled={props.disabled}>
              <Eye size={20} strokeWidth={1.9} aria-hidden="true" />
            </ToolButton>
            {props.toolsNote ? <span className="ms-1 min-w-0 truncate text-[12px] text-foreground/45">{props.toolsNote}</span> : null}

            {/* Always announced; shown once the body nears the limit. */}
            <span
              role="status"
              aria-live="polite"
              className={
                length >= COUNTER_VISIBLE_FROM
                  ? `ms-auto text-[13px] font-medium tabular-nums ${overLimit ? 'text-destructive' : 'text-foreground/45'}`
                  : 'sr-only'
              }
            >
              {formatComposeCopy(copy.charCount, { count: length, max: MAX_POST_LENGTH })}
            </span>
          </div>
        </div>
      </div>

      {sharedTail}
    </div>
  )
}
