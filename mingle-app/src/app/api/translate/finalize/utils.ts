import { classifyChineseLanguage } from "@/lib/chinese-variant"
import { canonicalizeTranslationLanguageCode } from "@/lib/translation-languages"

export type RecentTurnContext = {
  sourceLanguage: string
  sourceText: string
  translations: Record<string, string>
  ageMs?: number
  isFinalized: boolean
}

export type CurrentTurnPreviousState = {
  sourceLanguage: string
  sourceText: string
  translations: Record<string, string>
}

type ParsedTranslationJson = Record<string, unknown>

function sanitizeNonNegativeInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const floored = Math.floor(value)
    return floored >= 0 ? floored : null
  }
  if (typeof value === 'string') {
    const parsed = Number.parseInt(value, 10)
    if (!Number.isFinite(parsed)) return null
    return parsed >= 0 ? parsed : null
  }
  return null
}

function sanitizeMarkerText(raw: string): string {
  return raw.replace(/<\/?(?:end|fin)>/gi, '').trim()
}

function parseTranslationsPayload(raw: unknown, sourceLanguage: string): Record<string, string> {
  const payload = (
    typeof raw === 'object'
    && raw !== null
  ) ? raw as Record<string, unknown> : {}

  const translations: Record<string, string> = {}
  for (const [language, translatedText] of Object.entries(payload)) {
    if (typeof translatedText !== 'string') continue
    const normalizedLanguage = normalizeLang(language)
    if (!normalizedLanguage || normalizedLanguage === sourceLanguage) continue
    const cleaned = sanitizeMarkerText(translatedText)
    if (!cleaned) continue
    translations[normalizedLanguage] = cleaned
  }

  return translations
}

export function normalizeLang(input: string): string {
  return canonicalizeTranslationLanguageCode(input)
}

export function normalizeSelectedLanguages(raw: unknown[]): string[] {
  const languages = new Set<string>()
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const normalized = normalizeLang(item)
    if (!normalized) continue
    languages.add(normalized)
  }
  return Array.from(languages)
}

export function normalizeTargetLanguages(raw: unknown[], sourceLanguage: string): string[] {
  // Compare canonical codes: a zh-TW source excludes only zh-TW, never zh-CN.
  const sourceKey = normalizeLang(sourceLanguage) || sourceLanguage
  return normalizeSelectedLanguages(raw).filter((language) => language !== sourceKey)
}

/**
 * Canonical code for a model-provided language, accepting the Chinese names
 * and aliases models answer with ('Chinese', 'Mandarin', 'cmn', 'zh-Hant').
 * Generic Chinese comes back as `zh` and is resolved to a variant later.
 */
export function normalizeModelLanguage(input: string): string {
  return classifyChineseLanguage(input) || normalizeLang(input)
}

function parseTranslationJson(raw: string): ParsedTranslationJson | null {
  const withoutThinking = raw
    .replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, '')
    .trim()
  const base = withoutThinking.replace(/^```json?\n?/, '').replace(/\n?```$/, '')
  let parsed: ParsedTranslationJson | null = null

  try {
    parsed = JSON.parse(base) as ParsedTranslationJson
  } catch {
    const start = base.indexOf('{')
    const end = base.lastIndexOf('}')
    if (start >= 0 && end > start) {
      const sliced = base.slice(start, end + 1)
      try {
        parsed = JSON.parse(sliced) as ParsedTranslationJson
      } catch {
        parsed = null
      }
    }
  }

  return parsed
}

export function parseTranslations(raw: string): Record<string, string> {
  const parsed = parseTranslationJson(raw)

  if (!parsed) return {}
  const output: Record<string, string> = {}

  for (const [key, value] of Object.entries(parsed)) {
    if (typeof value !== 'string') continue
    const normalizedKey = normalizeModelLanguage(key)
    if (!normalizedKey) continue
    const cleaned = sanitizeMarkerText(value)
    if (!cleaned) continue
    output[normalizedKey] = cleaned
  }
  return output
}

export function isBlankTranslationJson(raw: string, targetLanguages: string[]): boolean {
  const parsed = parseTranslationJson(raw)
  if (!parsed) return false

  const normalizedTargets = new Set(targetLanguages.map(normalizeLang).filter(Boolean))
  let sawBlankTranslation = false

  for (const [key, value] of Object.entries(parsed)) {
    if (typeof value !== 'string') continue
    const normalizedKey = normalizeLang(key)
    if (!normalizedKey) continue
    if (normalizedTargets.size > 0 && !normalizedTargets.has(normalizedKey)) continue

    const cleaned = sanitizeMarkerText(value)
    if (cleaned) return false
    sawBlankTranslation = true
  }

  return sawBlankTranslation
}

export function parseDetectedSourceLanguage(raw: string): string {
  const parsed = parseTranslationJson(raw)
  if (!parsed) return ''

  const directCandidate = (
    typeof parsed.sourceLanguage === 'string'
      ? parsed.sourceLanguage
      : typeof parsed.sourceLang === 'string'
        ? parsed.sourceLang
        : ''
  )

  // A language outside the selectable list (e.g. Uzbek, which Soniox leaves
  // unlabeled) is still a real detection: keep the model's ISO code so the
  // translations are not thrown away as a missing source language.
  return normalizeModelLanguage(directCandidate) || normalizeUnlistedLanguageCode(directCandidate)
}

const UNDETERMINED_LANGUAGE_CODES = new Set(['und', 'unk', 'xx', 'zz', 'mul', 'zxx'])

function normalizeUnlistedLanguageCode(input: string): string {
  const match = /^([a-z]{2,3})(?:[-_][a-z0-9]{2,8})*$/i.exec(input.trim())
  if (!match) return ''
  const primary = match[1].toLowerCase()
  return UNDETERMINED_LANGUAGE_CODES.has(primary) ? '' : primary
}

export function parseSourceLanguagesMixed(raw: string): boolean {
  const parsed = parseTranslationJson(raw)
  if (!parsed) return false

  return parsed.sourceLanguagesMixed === true
}

export function parseSourceTextHasForeignScript(raw: string): boolean {
  const parsed = parseTranslationJson(raw)
  if (!parsed) return false

  return parsed.sourceTextHasForeignScript === true
}

export function parseRecentTurns(raw: unknown): RecentTurnContext[] {
  if (!Array.isArray(raw)) return []
  const items = raw.slice(-12)
  const turns: RecentTurnContext[] = []

  for (const item of items) {
    const parsed = parseRecentTurnContextItem(item)
    if (!parsed) continue
    turns.push(parsed)
  }

  return turns
}

/** One earlier bubble of the room, sent so the translation can follow the conversation. */
export type ConversationContextLine = {
  /** `self`: the person whose text is being translated. `other`: anyone else in the room. */
  speaker: 'self' | 'other'
  sourceLanguage: string
  text: string
}

export const MAX_CONVERSATION_CONTEXT_LINES = 4
export const MAX_CONVERSATION_CONTEXT_CHARS = 200

export function parseConversationContext(raw: unknown): ConversationContextLine[] {
  if (!Array.isArray(raw)) return []
  const lines: ConversationContextLine[] = []
  for (const item of raw.slice(-MAX_CONVERSATION_CONTEXT_LINES)) {
    if (!item || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    const text = typeof record.text === 'string'
      ? sanitizeMarkerText(record.text).replace(/\s+/g, ' ').slice(0, MAX_CONVERSATION_CONTEXT_CHARS).trim()
      : ''
    if (!text) continue
    lines.push({
      speaker: record.speaker === 'other' ? 'other' : 'self',
      sourceLanguage: normalizeLang(typeof record.sourceLanguage === 'string' ? record.sourceLanguage : ''),
      text,
    })
  }
  return lines
}

export function parseImmediatePreviousTurn(raw: unknown): RecentTurnContext | null {
  return parseRecentTurnContextItem(raw)
}

export function parseCurrentTurnPreviousState(raw: unknown): CurrentTurnPreviousState | null {
  if (!raw || typeof raw !== 'object') return null
  const payload = raw as Record<string, unknown>

  const sourceLanguage = normalizeLang(typeof payload.sourceLanguage === 'string' ? payload.sourceLanguage : '')
  const sourceText = typeof payload.sourceText === 'string'
    ? sanitizeMarkerText(payload.sourceText)
    : ''
  if (!sourceLanguage || !sourceText) return null

  const translations = parseTranslationsPayload(payload.translations, sourceLanguage)

  return {
    sourceLanguage,
    sourceText,
    translations,
  }
}

export function buildFallbackTranslationsFromCurrentTurnPreviousState(
  state: CurrentTurnPreviousState | null,
  targetLanguages: string[],
): Record<string, string> {
  if (!state) return {}
  const output: Record<string, string> = {}
  for (const language of targetLanguages) {
    const candidate = state.translations[language]?.trim()
    if (!candidate) continue
    output[language] = candidate
  }
  return output
}

function parseRecentTurnContextItem(raw: unknown): RecentTurnContext | null {
  if (!raw || typeof raw !== 'object') return null
  const payload = raw as Record<string, unknown>

  const sourceText = typeof payload.sourceText === 'string'
    ? sanitizeMarkerText(payload.sourceText)
    : ''
  if (!sourceText) return null
  const sourceLanguage = normalizeLang(typeof payload.sourceLanguage === 'string' ? payload.sourceLanguage : '') || 'unknown'
  const translations = parseTranslationsPayload(payload.translations, sourceLanguage)
  const ageMs = sanitizeNonNegativeInt(payload.ageMs)
  const isFinalized = payload.isFinalized === true

  return {
    sourceLanguage,
    sourceText,
    translations,
    isFinalized,
    ...(ageMs !== null ? { ageMs } : {}),
  }
}
