'use client'

import { createContext, memo, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react'
import { classifyChineseLanguage } from '@/lib/chinese-variant'
import type { PinyinPart } from '@/lib/pinyin'
import { areViewerLanguagesKnown, useViewerLanguages, type ViewerLanguages } from '@/lib/use-viewer-languages'

/**
 * Pinyin over the Chinese of a message, for a reader Chinese is not a
 * comfortable language of (owner, 2026-12-30: "중국어 표시할때는 병음을
 * 표시해주고 싶은데 중국어가 편한 언어가 아닌 사람한테", in every room and in
 * voice talk). The readings are downloaded only by such a reader, at the first
 * Chinese message; until then the text stands alone.
 */
const PinyinReader = createContext(false)

/** Whether this person is shown pinyin; not before their own languages are known. */
export function readsPinyin(languages: ViewerLanguages, uiLocale: string): boolean {
  if (!areViewerLanguagesKnown(languages)) return false
  if (languages.comfortable.length === 0) return !classifyChineseLanguage(uiLocale)
  return !languages.comfortable.some((language) => classifyChineseLanguage(language))
}

export function PinyinReaderProvider({ viewerUserId, uiLocale, children }: { viewerUserId: string | null | undefined; uiLocale: string; children: ReactNode }) {
  const languages = useViewerLanguages(viewerUserId)
  return <PinyinReader.Provider value={readsPinyin(languages, uiLocale)}>{children}</PinyinReader.Provider>
}

let toParts: ((text: string) => PinyinPart[]) | null = null
let loading = false
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }

function loadReadings(): void {
  if (toParts || loading) return
  loading = true
  void import('@/lib/pinyin')
    .then((module) => { toParts = module.pinyinParts; for (const listener of listeners) listener() })
    .catch(() => undefined)
    .finally(() => { loading = false })
}

function PinyinText({ text, language }: { text: string; language: string }) {
  const wanted = useContext(PinyinReader) && Boolean(classifyChineseLanguage(language))
  const read = useSyncExternalStore(subscribe, () => toParts, () => null)
  useEffect(() => { if (wanted) loadReadings() }, [wanted])
  const parts = useMemo(() => (wanted && read ? read(text) : null), [read, text, wanted])
  if (!parts || !parts.some((part) => part.pinyin)) return text
  return parts.map((part, index) => part.pinyin ? (
    <ruby key={index} data-pinyin>
      {part.text}
      <rt className="select-none px-px [font-size:calc(1em-6px)] font-normal leading-[1.25] tracking-tight text-gray-500">{part.pinyin}</rt>
    </ruby>
  ) : <span key={index}>{part.text}</span>)
}

export default memo(PinyinText)
