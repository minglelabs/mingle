import { listTextScripts } from '@/lib/stt-language-labels'

/** Languages not written in Latin letters, with the scripts their own words use. */
const OWN_SCRIPTS: Readonly<Record<string, readonly string[]>> = {
  ko: ['hangul'],
  ja: ['kana', 'han'],
  zh: ['han'],
  th: ['thai'],
  ru: ['cyrillic'],
  uk: ['cyrillic'],
  bg: ['cyrillic'],
  kk: ['cyrillic', 'latin'],
  ar: ['arabic'],
  fa: ['arabic'],
  ur: ['arabic'],
  he: ['hebrew'],
  el: ['greek'],
  hi: ['devanagari', 'latin'],
}

const LATIN = new Set(['en', 'es', 'pt', 'fr', 'de', 'it', 'id', 'ms', 'tl', 'tr', 'vi', 'nl', 'pl', 'sv', 'ro', 'cs'])

/**
 * False when a text has words but not one letter of the language it was asked
 * for. GPT-6 Luna now and then answers in the language of the person it talks
 * to, or of the item before (2026-12-30), and the app would then translate the
 * text from the wrong language. True for a language not listed here.
 */
export function usesLettersOf(text: string, language: string): boolean {
  const scripts = listTextScripts(text)
  if (!scripts.length) return true
  // "ok", "www", "lol" are typed everywhere.
  if (scripts.length === 1 && scripts[0] === 'latin' && (text.match(/\p{L}/gu)?.length ?? 0) <= 4) return true
  const base = language.trim().toLowerCase().split('-')[0]
  const own = OWN_SCRIPTS[base] ?? (LATIN.has(base) ? ['latin'] : null)
  return !own || own.some((script) => scripts.includes(script))
}
