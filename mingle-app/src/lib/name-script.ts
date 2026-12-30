/** The languages names are written again in (src/server/name-transliteration.ts). */
export const NAME_LANGUAGES = ['en', 'ko', 'ja', 'zh-CN'] as const
export type NameLanguage = (typeof NAME_LANGUAGES)[number]

const LETTERS = /[\p{L}]/gu
const IN_SCRIPT: Record<NameLanguage, RegExp> = {
  en: /^[\p{Script=Latin}]$/u,
  ko: /^[\p{Script=Hangul}]$/u,
  ja: /^[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}ー]$/u,
  'zh-CN': /^[\p{Script=Han}]$/u,
}

/** Whether the name has letters a reader of this language would not read (so it is worth writing again). */
export function needsTransliteration(name: string | null | undefined, language: NameLanguage): boolean {
  const letters = (name ?? '').match(LETTERS) ?? []
  if (letters.length === 0) return false
  return letters.some((letter) => !IN_SCRIPT[language].test(letter))
}
