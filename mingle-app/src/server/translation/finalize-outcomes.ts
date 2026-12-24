/**
 * What became of a message's own translation request (`/translate/finalize`),
 * kept in this server's memory for the moment the message is being stored.
 *
 * A message and its translation request leave the sender's phone together. The
 * translation used to reach the others only through that phone: the server
 * answered the phone, and the phone sent the answer back. Over a connection
 * that stalls (a member in mainland China, 2026-12-24: 11, 23 and 119 s for a
 * translation the server had made in about 2) everybody waited for it. With
 * the outcome at hand the server stores its own answer, and when the request
 * was refused (no Hash), failed or never came it translates at once.
 */
export type FinalizeResult = {
  /** The text that was translated: only a message with the same text takes the result. */
  sourceText: string
  sourceLanguage: string | null
  translations: Record<string, string>
  provider: string | null
  model: string | null
}

type Entry = {
  /** Resolves with the result, or null when the request ended without one. */
  done: Promise<FinalizeResult | null>
  settle: (result: FinalizeResult | null) => void
}

const KEEP_MS = 60_000
/** A request that has not reached the server by then is not waited for. */
export const FINALIZE_ARRIVAL_WAIT_MS = 1_500
/** A request being answered is waited for this long. */
export const FINALIZE_ANSWER_WAIT_MS = 8_000
const POLL_MS = 100

// Two routes use this, and each may be bundled with its own copy of this file.
const store = globalThis as typeof globalThis & { __mingleFinalizeOutcomes?: Map<string, Entry> }
const outcomes = (store.__mingleFinalizeOutcomes ??= new Map<string, Entry>())

const keyOf = (sessionKey: string, clientMessageId: string) => JSON.stringify([sessionKey, clientMessageId])
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** A message's final translation request arrived. Call the answer once: with the result, or null. */
export function beginFinalize(sessionKey: string | null | undefined, clientMessageId: string | null | undefined): (result: FinalizeResult | null) => void {
  if (!sessionKey || !clientMessageId) return () => undefined
  const key = keyOf(sessionKey, clientMessageId)
  let settle: Entry['settle'] = () => undefined
  const done = new Promise<FinalizeResult | null>((resolve) => { settle = resolve })
  const entry: Entry = { done, settle }
  outcomes.set(key, entry)
  const timer = setTimeout(() => {
    settle(null)
    if (outcomes.get(key) === entry) outcomes.delete(key)
  }, KEEP_MS)
  timer.unref?.()
  return settle
}

/** The result of the message's own request, or null when the server has to translate it itself. */
export async function waitForFinalize(sessionKey: string, clientMessageId: string, sourceText: string): Promise<FinalizeResult | null> {
  const key = keyOf(sessionKey, clientMessageId)
  const arriveBy = Date.now() + FINALIZE_ARRIVAL_WAIT_MS
  while (!outcomes.has(key) && Date.now() < arriveBy) await sleep(POLL_MS)
  const entry = outcomes.get(key)
  if (!entry) return null
  const result = await Promise.race([entry.done, sleep(FINALIZE_ANSWER_WAIT_MS).then(() => null)])
  return result && result.sourceText.trim() === sourceText.trim() ? result : null
}
