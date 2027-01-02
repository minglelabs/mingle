'use client'

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type SyntheticEvent } from 'react'
import { createPortal } from 'react-dom'
import { FlipHorizontal2, Loader2, RotateCcw } from 'lucide-react'
import {
  flipHorizontal,
  IDENTITY_IMAGE_TRANSFORM,
  isIdentityTransform,
  rotateLeft,
} from '@/components/LivePhoneDemo/conversation-image-transform'
import { registerNativeEdgeSwipeSuppression } from '@/components/slide-surface'
import { resolveConversationImageCopy } from '@/i18n/conversation-image-copy'
import { photoCropCopy } from '@/i18n/photo-crop-copy'
import { holdNativeAndroidBackCapability, registerNativeBackHandler } from '@/lib/native-back-handler'
import {
  cropPixels,
  FULL_CROP,
  isFullCrop,
  mirrorCrop,
  moveCrop,
  ratioCrop,
  resizeCrop,
  turnCropLeft,
  type CropHandle,
  type CropRect,
  type PhotoEdit,
} from '@/lib/photo-crop'
import { useNativeBannerSuppression } from '@/lib/use-native-banner-suppression'
import { ComposeImageError, preparedSizeError, type PreparedImage } from './compose-image'

const RATIOS = [
  { label: null, value: null },
  { label: '1:1', value: 1 },
  { label: '4:5', value: 4 / 5 },
  { label: '9:16', value: 9 / 16 },
  { label: '16:9', value: 16 / 9 },
] as const

const CORNERS: CropHandle[] = [{ h: -1, v: -1 }, { h: 1, v: -1 }, { h: -1, v: 1 }, { h: 1, v: 1 }]
const SIDES: CropHandle[] = [{ h: 0, v: -1 }, { h: 0, v: 1 }, { h: -1, v: 0 }, { h: 1, v: 0 }]
/** The smallest the frame gets on screen, so its handles stay apart. */
const MIN_FRAME_PX = 64

const WHOLE: PhotoEdit = { transform: IDENTITY_IMAGE_TRANSFORM, rect: FULL_CROP, ratio: null }

/** Cuts the framed part out of the photo as shown, into a new JPEG. */
async function cutPhoto(image: HTMLImageElement, source: File, edit: PhotoEdit): Promise<PreparedImage> {
  const { naturalWidth, naturalHeight } = image
  if (isIdentityTransform(edit.transform) && isFullCrop(edit.rect)) {
    return { file: source, originalWidth: naturalWidth, originalHeight: naturalHeight }
  }
  const sideways = edit.transform.quarterTurns % 2 === 1
  const width = sideways ? naturalHeight : naturalWidth
  const height = sideways ? naturalWidth : naturalHeight
  const cut = cropPixels(edit.rect, width, height)
  const canvas = document.createElement('canvas')
  canvas.width = cut.width
  canvas.height = cut.height
  const context = canvas.getContext('2d')
  if (!context) throw new ComposeImageError('encode_failed')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, cut.width, cut.height)
  context.translate(width / 2 - cut.x, height / 2 - cut.y)
  // Mirrored on screen axes, after the turn, as the preview shows it.
  if (edit.transform.flipped) context.scale(-1, 1)
  context.rotate((edit.transform.quarterTurns * Math.PI) / 2)
  context.drawImage(image, -naturalWidth / 2, -naturalHeight / 2)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92))
  if (!blob?.size) throw new ComposeImageError('encode_failed')
  const sizeError = preparedSizeError(blob.size)
  if (sizeError) throw new ComposeImageError(sizeError)
  return {
    file: new File([blob], source.name, { type: 'image/jpeg', lastModified: Date.now() }),
    originalWidth: cut.width,
    originalHeight: cut.height,
  }
}

/**
 * Crops a photo about to be posted (owner, 2027-01-02): a frame with handles
 * over the whole photo, common shapes, and the turn and mirror of the chat
 * room's photo screen.
 */
export default function PhotoCropScreen({
  source,
  initial,
  locale,
  onCancel,
  onDone,
}: {
  source: File
  initial: PhotoEdit | null
  locale: string
  onCancel: () => void
  onDone: (prepared: PreparedImage, edit: PhotoEdit) => void
}) {
  const copy = photoCropCopy(locale)
  const imageCopy = resolveConversationImageCopy(locale)
  const [edit, setEdit] = useState<PhotoEdit>(initial ?? WHOLE)
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null)
  const [stage, setStage] = useState({ width: 0, height: 0 })
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const imageRef = useRef<HTMLImageElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ id: number; x: number; y: number; rect: CropRect; handle: CropHandle | null } | null>(null)
  useNativeBannerSuppression()

  useEffect(() => {
    const next = URL.createObjectURL(source)
    if (imageRef.current) imageRef.current.src = next
    return () => URL.revokeObjectURL(next)
  }, [source])

  useEffect(() => {
    const element = stageRef.current
    if (!element) return
    const measure = () => setStage({ width: element.clientWidth, height: element.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // Back closes this screen alone, and a handle pulled from the screen's edge is not a swipe back.
  const cancelRef = useRef(onCancel)
  useEffect(() => { cancelRef.current = onCancel }, [onCancel])
  useEffect(() => {
    const releases = [
      registerNativeBackHandler(() => { cancelRef.current(); return true }, 90),
      holdNativeAndroidBackCapability(),
      registerNativeEdgeSwipeSuppression(),
    ]
    return () => releases.forEach((release) => release())
  }, [])

  const sideways = edit.transform.quarterTurns % 2 === 1
  const photoWidth = natural ? (sideways ? natural.height : natural.width) : 0
  const photoHeight = natural ? (sideways ? natural.width : natural.height) : 0
  const scale = natural && stage.width ? Math.min(stage.width / photoWidth, stage.height / photoHeight) : 0
  const width = photoWidth * scale
  const height = photoHeight * scale
  const changed = !isIdentityTransform(edit.transform) || !isFullCrop(edit.rect)

  const startDrag = (handle: CropHandle | null) => (event: ReactPointerEvent<HTMLElement>) => {
    event.stopPropagation()
    if (dragRef.current || saving || !scale) return
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY, rect: edit.rect, handle }
  }
  const drag = (event: ReactPointerEvent<HTMLElement>) => {
    event.stopPropagation()
    const from = dragRef.current
    if (!from || from.id !== event.pointerId) return
    const dx = (event.clientX - from.x) / width
    const dy = (event.clientY - from.y) / height
    setEdit((current) => ({
      ...current,
      rect: from.handle
        ? resizeCrop(from.rect, from.handle, dx, dy, {
            minWidth: Math.min(1, MIN_FRAME_PX / width),
            minHeight: Math.min(1, MIN_FRAME_PX / height),
            shape: current.ratio ? (current.ratio * photoHeight) / photoWidth : null,
          })
        : moveCrop(from.rect, dx, dy),
    }))
  }
  const endDrag = (event: ReactPointerEvent<HTMLElement>) => {
    event.stopPropagation()
    if (dragRef.current?.id === event.pointerId) dragRef.current = null
  }
  const dragProps = (handle: CropHandle | null) => ({
    onPointerDown: startDrag(handle),
    onPointerMove: drag,
    onPointerUp: endDrag,
    onPointerCancel: endDrag,
  })

  const turn = () => setEdit((current) => ({
    ...current,
    transform: rotateLeft(current.transform),
    // A chosen shape stays upright as chosen; a free frame turns with the photo.
    rect: current.ratio ? ratioCrop(current.ratio, photoHeight, photoWidth) : turnCropLeft(current.rect),
  }))
  const mirror = () => setEdit((current) => ({ ...current, transform: flipHorizontal(current.transform), rect: mirrorCrop(current.rect) }))

  async function finish() {
    const image = imageRef.current
    if (!image || !natural || saving) return
    setSaving(true)
    setFailed(false)
    try {
      onDone(await cutPhoto(image, source, edit), edit)
    } catch {
      setFailed(true)
      setSaving(false)
    }
  }

  // The portal's events still reach the panel it was opened from, which would take them for its swipe.
  const keep = (event: SyntheticEvent) => event.stopPropagation()

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={copy.crop}
      data-qa="photo-crop"
      className="fixed inset-0 z-[200] flex touch-none select-none flex-col bg-black text-white"
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 10px)' }}
      onPointerDown={keep}
      onPointerMove={keep}
      onPointerUp={keep}
      onTouchStart={keep}
      onTouchMove={keep}
      onTouchEnd={keep}
      onClick={keep}
    >
      <div className="flex h-14 shrink-0 items-center justify-between gap-3 px-2">
        <button type="button" onClick={onCancel} className="h-11 rounded-full px-3 text-[16px] active:bg-white/10">{copy.cancel}</button>
        <button
          type="button"
          data-qa="photo-crop-done"
          onClick={() => void finish()}
          disabled={!natural || saving}
          className="relative h-11 rounded-full px-3 text-[16px] font-bold text-amber-400 active:bg-white/10 disabled:opacity-60"
        >
          <span className={saving ? 'opacity-0' : ''}>{copy.done}</span>
          {saving ? <Loader2 size={18} className="absolute inset-0 m-auto animate-spin" aria-hidden="true" /> : null}
        </button>
      </div>

      <div className="min-h-0 flex-1 px-7 py-5">
        <div ref={stageRef} className="relative h-full w-full" dir="ltr">
          <div className="absolute" style={{ left: (stage.width - width) / 2, top: (stage.height - height) / 2, width, height }} data-qa="photo-crop-photo">
            <div className="absolute inset-0 overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                ref={imageRef}
                alt=""
                draggable={false}
                onLoad={(event) => setNatural({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
                onError={() => setFailed(true)}
                className="absolute left-1/2 top-1/2 max-w-none"
                style={{
                  width: sideways ? height : width,
                  height: sideways ? width : height,
                  transform: `translate(-50%, -50%) scaleX(${edit.transform.flipped ? -1 : 1}) rotate(${edit.transform.quarterTurns * 90}deg)`,
                }}
              />
              <div
                className="absolute"
                style={{ ...percent(edit.rect), boxShadow: '0 0 0 4000px rgba(0,0,0,0.6)' }}
                aria-hidden="true"
              />
            </div>
            {scale ? (
              <div
                className="absolute cursor-move border border-white"
                style={percent(edit.rect)}
                data-qa="photo-crop-frame"
                {...dragProps(null)}
              >
                {[1, 2].map((line) => (
                  <span key={line} aria-hidden="true">
                    <span className="absolute inset-y-0 w-px bg-white/35" style={{ left: `${(line * 100) / 3}%` }} />
                    <span className="absolute inset-x-0 h-px bg-white/35" style={{ top: `${(line * 100) / 3}%` }} />
                  </span>
                ))}
                {/* A chosen shape is sized by its corners only. */}
                {[...(edit.ratio ? [] : SIDES), ...CORNERS].map((handle) => (
                  <Handle key={`${handle.h}${handle.v}`} handle={handle} dragProps={dragProps(handle)} />
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {failed ? <p role="alert" className="shrink-0 px-6 pb-2 text-center text-[13px] text-rose-300">{copy.failed}</p> : null}
      <div className="flex shrink-0 justify-center gap-1.5 px-3 pb-2">
        {RATIOS.map(({ label, value }) => (
          <button
            key={label ?? 'free'}
            type="button"
            data-qa={`photo-crop-ratio-${label ?? 'free'}`}
            aria-pressed={edit.ratio === value}
            disabled={!natural || saving}
            onClick={() => setEdit((current) => ({ ...current, ratio: value, rect: value ? ratioCrop(value, photoWidth, photoHeight) : current.rect }))}
            className={`h-9 min-w-0 whitespace-nowrap rounded-full px-3 text-[13px] font-semibold tabular-nums transition ${edit.ratio === value ? 'bg-white text-black' : 'bg-white/12 text-white active:bg-white/25'}`}
          >
            {label ? <bdi dir="ltr">{label}</bdi> : copy.free}
          </button>
        ))}
      </div>
      <div className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center px-3">
        <span />
        <div className="flex gap-3">
          <button type="button" data-qa="photo-crop-turn" onClick={turn} disabled={!natural || saving} aria-label={imageCopy.rotatePhoto} className="flex h-11 w-11 items-center justify-center rounded-full active:bg-white/15">
            <RotateCcw size={21} aria-hidden="true" />
          </button>
          <button type="button" data-qa="photo-crop-mirror" onClick={mirror} disabled={!natural || saving} aria-label={imageCopy.flipPhoto} className="flex h-11 w-11 items-center justify-center rounded-full active:bg-white/15">
            <FlipHorizontal2 size={21} aria-hidden="true" />
          </button>
        </div>
        <button
          type="button"
          data-qa="photo-crop-reset"
          onClick={() => setEdit(WHOLE)}
          disabled={saving}
          className={`h-11 justify-self-end rounded-full px-3 text-[14px] text-white/80 active:bg-white/10 ${changed || edit.ratio ? '' : 'invisible'}`}
        >
          {copy.reset}
        </button>
      </div>
    </div>,
    document.body,
  )
}

function percent(rect: CropRect) {
  return { left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.width * 100}%`, height: `${rect.height * 100}%` }
}

/** A 44 px place to grab, drawn as a thick corner or a short bar on the side. */
function Handle({ handle, dragProps }: { handle: CropHandle; dragProps: object }) {
  const corner = handle.h !== 0 && handle.v !== 0
  const at = (side: number) => (side < 0 ? '0%' : side > 0 ? '100%' : '50%')
  return (
    <span
      data-qa={`photo-crop-handle-${handle.h}${handle.v}`}
      className="absolute flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center"
      style={{ left: at(handle.h), top: at(handle.v) }}
      {...dragProps}
    >
      <span
        aria-hidden="true"
        className={corner ? 'h-5 w-5 border-white' : handle.h ? 'h-6 w-1 rounded-full bg-white' : 'h-1 w-6 rounded-full bg-white'}
        style={corner ? {
          borderLeftWidth: handle.h < 0 ? 4 : 0,
          borderRightWidth: handle.h > 0 ? 4 : 0,
          borderTopWidth: handle.v < 0 ? 4 : 0,
          borderBottomWidth: handle.v > 0 ? 4 : 0,
          transform: `translate(${-handle.h * 8}px, ${-handle.v * 8}px)`,
        } : undefined}
      />
    </span>
  )
}
