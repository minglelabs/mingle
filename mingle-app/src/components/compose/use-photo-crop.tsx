'use client'

import { useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { photoCropCopy } from '@/i18n/photo-crop-copy'
import type { PhotoEdit } from '@/lib/photo-crop'
import type { PreparedImage } from './compose-image'
import { blurActiveField } from './keyboard-leave'
import PhotoCropScreen from './photo-crop-screen'

/**
 * The crop screen of a write screen. A photo cropped before opens whole again,
 * with the frame where it was left, so a crop can be undone until it is posted.
 * `onCropped` puts the new picture in place and returns the address it shows.
 */
export function usePhotoCrop(locale: string, onCropped: (index: number, prepared: PreparedImage) => string | null): {
  openCrop: (index: number, url: string) => void
  cropScreen: ReactNode
} {
  const [target, setTarget] = useState<{ index: number; source: File; edit: PhotoEdit | null } | null>(null)
  const edits = useRef(new Map<string, { source: File; edit: PhotoEdit }>())
  const opening = useRef(false)

  async function openCrop(index: number, url: string) {
    if (opening.current) return
    opening.current = true
    blurActiveField(document)
    try {
      const earlier = edits.current.get(url)
      if (earlier) {
        setTarget({ index, ...earlier })
        return
      }
      const response = await fetch(url)
      if (!response.ok) throw new Error('photo_unavailable')
      const blob = await response.blob()
      setTarget({ index, source: new File([blob], 'photo.jpg', { type: blob.type || 'image/jpeg' }), edit: null })
    } catch {
      toast(photoCropCopy(locale).failed)
    } finally {
      opening.current = false
    }
  }

  return {
    openCrop: (index, url) => void openCrop(index, url),
    cropScreen: target ? (
      <PhotoCropScreen
        source={target.source}
        initial={target.edit}
        locale={locale}
        onCancel={() => setTarget(null)}
        onDone={({ file, width, height }, edit) => {
          const url = onCropped(target.index, { file, originalWidth: width, originalHeight: height })
          if (url) edits.current.set(url, { source: target.source, edit })
          setTarget(null)
        }}
      />
    ) : null,
  }
}
