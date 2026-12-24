'use client'

import { useCallback, useMemo, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import type { ConversationImageCopy } from '@/i18n/conversation-image-copy'
import { clientApiNamespace } from '@/lib/api-contract'
import { blockNeedsTranslation, overlayBlocksFor, type ConversationImageTextBlock } from '@/lib/conversation-image-text'
import PhotoTranslateControl from './PhotoTranslateControl'
import PhotoTranslationOverlay from './PhotoTranslationOverlay'
import PhotoTranslationStatusChip from './PhotoTranslationStatusChip'
import type { ConversationImageStage } from './ZoomableConversationImage'
import {
  PHOTO_TRANSLATION_OFF,
  photoTranslationMemoryKey,
  photoTranslationSelections,
  resolvePhotoTranslationKeyedSnapshot,
  resolvePhotoTranslationProgress,
  resolvePhotoTranslationToggle,
  type PhotoTranslationChoice,
  type PhotoTranslationKeyedSnapshot,
} from './photo-translation-toggle.logic'
import { usePhotoTranslationText } from './use-photo-translation-text'

const NO_BLOCKS: readonly ConversationImageTextBlock[] = []

/**
 * Photo text translation for the photo on screen (spec §4), in a chat or in a post: the data hook runs
 * only while the viewer is open and only for the shown photo, and it follows the photo when the viewer
 * pages. With no language in `order` it asks for nothing and offers no overlay.
 */
export function useActivePhotoTranslation({ conversationId, messageId, viewerUserId, order, endpoint }: {
  /** Together the identity of the photo; for a post photo, the post and the photo's address. */
  conversationId: string
  messageId: string
  viewerUserId: string | null
  /** Languages offered, the one shown first in front. Keep the array stable between renders. */
  order: readonly string[]
  /** Where to ask when the photo is not a chat message. */
  endpoint?: string
}) {
  const reducedMotion = useReducedMotion() ?? false
  const response = usePhotoTranslationText({ conversationId, messageId, languages: order, viewerUserId: viewerUserId ?? '', endpoint })
  const memoryKey = photoTranslationMemoryKey({ apiNamespace: clientApiNamespace, viewerUserId, conversationId, messageId })
  const [selectionSnapshot, setSelectionSnapshot] = useState<PhotoTranslationKeyedSnapshot<PhotoTranslationChoice | null>>(
    () => ({ key: memoryKey, value: photoTranslationSelections.get(memoryKey) ?? null }),
  )
  const selection = resolvePhotoTranslationKeyedSnapshot(
    selectionSnapshot,
    memoryKey,
    key => photoTranslationSelections.get(key) ?? null,
  )
  const toggle = useMemo(() => resolvePhotoTranslationToggle({ order, response, selection }), [order, response, selection])
  const language = toggle.choice === PHOTO_TRANSLATION_OFF ? null : toggle.choice
  const painted = useMemo(() => overlayBlocksFor(response, language), [response, language])
  const blocks = response?.blocks ?? NO_BLOCKS
  const progress = resolvePhotoTranslationProgress({ response, toggle })
  // Blocks whose translation is on its way show where it will appear.
  const pendingBlocks = useMemo(
    () => (progress === 'translating' && language ? blocks.filter(block => blockNeedsTranslation(block, language)) : NO_BLOCKS),
    [blocks, language, progress],
  )
  const select = useCallback((choice: PhotoTranslationChoice) => {
    photoTranslationSelections.set(memoryKey, choice)
    setSelectionSnapshot({ key: memoryKey, value: choice })
  }, [memoryKey])
  const renderOverlay = useCallback((stage: ConversationImageStage) => <PhotoTranslationOverlay
    width={stage.width} height={stage.height} blocks={blocks} painted={painted}
    language={language} reducedMotion={reducedMotion} pendingBlocks={pendingBlocks} scanning={progress === 'reading'} />,
  [blocks, language, painted, pendingBlocks, progress, reducedMotion])
  return { toggle, progress, language, painted, select, renderOverlay: order.length ? renderOverlay : undefined }
}

export type ActivePhotoTranslation = ReturnType<typeof useActivePhotoTranslation>

/** The pill under the photo (translation / original), or "reading the text" while the server reads it. */
export function PhotoTranslationBar({ translation, uiLocale, copy, disabled }: {
  translation: ActivePhotoTranslation
  uiLocale: string
  copy: ConversationImageCopy
  disabled: boolean
}) {
  const reducedMotion = useReducedMotion() ?? false
  const { toggle, progress } = translation
  const appear = {
    initial: reducedMotion ? false as const : { opacity: 0, scale: 0.96 },
    animate: { opacity: 1, scale: 1 },
    exit: reducedMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, scale: 0.96 },
    transition: { duration: reducedMotion ? 0 : 0.18, ease: 'easeOut' as const },
  }
  return <AnimatePresence initial={false}>
    {toggle.visible && <motion.div key="photo-translate" {...appear}>
      <PhotoTranslateControl options={toggle.options} cycle={toggle.cycle} choice={toggle.choice} pending={toggle.pending}
        uiLocale={uiLocale} copy={copy} disabled={disabled} onSelect={translation.select} />
    </motion.div>}
    {!toggle.visible && progress === 'reading' && <motion.div key="photo-reading" {...appear}>
      <PhotoTranslationStatusChip label={copy.readingText} />
    </motion.div>}
  </AnimatePresence>
}

/** The photo is role="img", which hides the overlay from assistive tech; the translation is read here. */
export function PhotoTranslationReadout({ translation: { painted, language } }: { translation: ActivePhotoTranslation }) {
  if (!painted.length) return null
  return <div className="sr-only" lang={language ?? undefined}>
    {painted.map(({ block, text }) => <p key={block.id} dir="auto">{text}</p>)}
  </div>
}
