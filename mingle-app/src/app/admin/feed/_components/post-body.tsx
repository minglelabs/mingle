'use client'

import { useState } from 'react'
import PostLanguageChips, { ORIGINAL_CHIP } from '@/components/feed/post-language-chips'

/**
 * A post's text with the same language flags as the app card: the original
 * and every finished translation of the current body, switchable in place.
 */
export function PostBody({ sourceText, sourceLanguage, translations, initialLanguage, className = 'mt-3 text-[15px] leading-6' }: {
  sourceText: string
  sourceLanguage: string | null
  translations: ReadonlyArray<{ language: string; text: string }>
  /** Shown first when the text has it (the app shows a reader their own language first); else the original. */
  initialLanguage?: string
  className?: string
}) {
  const [selected, setSelected] = useState(() => (translations.some((translation) => translation.language === initialLanguage) ? initialLanguage as string : ORIGINAL_CHIP))
  const shown = translations.find((translation) => translation.language === selected)?.text ?? sourceText
  return (
    <>
      <p className={`whitespace-pre-wrap break-words text-slate-900 ${className}`}>{shown}</p>
      {translations.length ? (
        <div className="-ml-1 mt-1">
          <PostLanguageChips
            sourceLanguage={sourceLanguage}
            languages={translations.map((translation) => translation.language)}
            selected={selected}
            loadingLanguage={null}
            locale="ko"
            originalLabel="원문"
            onSelect={setSelected}
          />
        </div>
      ) : null}
    </>
  )
}
