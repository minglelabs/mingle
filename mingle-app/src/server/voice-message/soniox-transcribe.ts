/**
 * A finished recording turned into text by Soniox's file API (docs.soniox.com,
 * read 2026-12-24): upload, create a transcription, wait for it, read it, and
 * delete both there. About $0.10 per hour of audio. Live speech recognition
 * (mingle-stt) is separate and is not touched by this.
 */
import { sonioxNameContext } from './soniox-names'

const API = 'https://api.soniox.com/v1'
const MODEL = 'stt-async-v6'
const POLL_MS = 400
const TIMEOUT_MS = 45_000

export type VoiceTranscript = { text: string; language: string | null }

class SonioxError extends Error {}

type Token = { text?: unknown; language?: unknown }

/** The language most of the recording's letters were spoken in, as Soniox's code; null when it named none. */
export function mainTokenLanguage(tokens: unknown): string | null {
  const letters = new Map<string, number>()
  for (const token of Array.isArray(tokens) ? tokens as Token[] : []) {
    if (typeof token?.text !== 'string' || typeof token.language !== 'string' || !token.language) continue
    letters.set(token.language, (letters.get(token.language) ?? 0) + token.text.trim().length)
  }
  let main: string | null = null
  for (const [language, count] of letters) if (count > 0 && count > (main ? letters.get(main)! : 0)) main = language
  return main
}

/** Throws when Soniox could not do it; an empty text means nobody was heard. */
export async function transcribeVoiceRecording(bytes: Uint8Array, languageHints: string[]): Promise<VoiceTranscript> {
  const apiKey = (process.env.SONIOX_API_KEY || '').trim()
  if (!apiKey) throw new SonioxError('missing_credentials')
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  const call = async (method: string, path: string, init: { body?: BodyInit; json?: unknown; signal?: AbortSignal } = {}) => {
    const response = await fetch(`${API}${path}`, {
      method,
      headers: { Authorization: `Bearer ${apiKey}`, ...(init.json ? { 'Content-Type': 'application/json' } : {}) },
      body: init.json ? JSON.stringify(init.json) : init.body,
      cache: 'no-store',
      signal: init.signal ?? signal,
    })
    // The step and the status only: an error body could repeat what was said.
    if (!response.ok) throw new SonioxError(`${method} ${path.split('/')[1]} ${response.status}`)
    return response.status === 204 ? {} : await response.json() as Record<string, unknown>
  }

  let fileId: unknown = null
  let jobId: unknown = null
  try {
    const form = new FormData()
    form.set('file', new File([new Uint8Array(bytes)], 'voice.wav', { type: 'audio/wav' }))
    fileId = (await call('POST', '/files', { body: form })).id
    if (typeof fileId !== 'string') throw new SonioxError('no_file_id')
    const job = await call('POST', '/transcriptions', { json: {
      model: MODEL,
      file_id: fileId,
      enable_language_identification: true,
      context: sonioxNameContext(languageHints),
      ...(languageHints.length > 0 ? { language_hints: languageHints } : {}),
    } })
    jobId = job.id
    if (typeof jobId !== 'string') throw new SonioxError('no_transcription_id')
    let status = job.status
    while (status !== 'completed') {
      if (status === 'error' || status === 'failed') throw new SonioxError('transcription_failed')
      signal.throwIfAborted()
      await new Promise((resolve) => setTimeout(resolve, POLL_MS))
      status = (await call('GET', `/transcriptions/${jobId}`)).status
    }
    const transcript = await call('GET', `/transcriptions/${jobId}/transcript`)
    return {
      text: typeof transcript.text === 'string' ? transcript.text.replace(/\s+/g, ' ').trim() : '',
      language: mainTokenLanguage(transcript.tokens),
    }
  } finally {
    // Nothing said here stays with Soniox (it would keep them for 30 days). The text does not wait for it.
    const cleanup = AbortSignal.timeout(10_000)
    void (async () => {
      if (typeof jobId === 'string') await call('DELETE', `/transcriptions/${jobId}`, { signal: cleanup }).catch(() => {})
      if (typeof fileId === 'string') await call('DELETE', `/files/${fileId}`, { signal: cleanup }).catch(() => {})
    })()
  }
}
