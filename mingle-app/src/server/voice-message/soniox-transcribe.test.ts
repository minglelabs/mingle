import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mainTokenLanguage, transcribeVoiceRecording } from './soniox-transcribe'

const calls: string[] = []
let statuses: string[] = []
beforeEach(() => {
  calls.length = 0
  statuses = ['processing', 'completed']
  vi.stubEnv('SONIOX_API_KEY', 'key')
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    const path = url.replace('https://api.soniox.com/v1', '')
    calls.push(`${init.method} ${path}`)
    if (init.method === 'DELETE') return new Response(null, { status: 204 })
    if (path === '/files') return Response.json({ id: 'file' }, { status: 201 })
    if (path === '/transcriptions') return Response.json({ id: 'job', status: 'queued' }, { status: 201 })
    if (path.endsWith('/transcript')) return Response.json({ text: ' 안녕  하세요 ', tokens: [{ text: 'hi', language: 'en' }, { text: '안녕하세요', language: 'ko' }] })
    return Response.json({ id: 'job', status: statuses.shift() })
  }))
})
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

describe('transcribeVoiceRecording', () => {
  it('reads the text once it is done and leaves nothing at Soniox', async () => {
    expect(await transcribeVoiceRecording(new Uint8Array(10), ['ko'])).toEqual({ text: '안녕 하세요', language: 'ko' })
    await vi.waitFor(() => expect(calls.slice(-2)).toEqual(['DELETE /transcriptions/job', 'DELETE /files/file']))
  })
  it.each(['error', 'failed'])('throws on status %s, and still deletes', async (status) => {
    statuses = [status]
    await expect(transcribeVoiceRecording(new Uint8Array(10), [])).rejects.toThrow('transcription_failed')
    await vi.waitFor(() => expect(calls.at(-1)).toBe('DELETE /files/file'))
  })
  it('names the language most of it was said in', () => {
    expect(mainTokenLanguage([{ text: 'ok', language: 'en' }, { text: 'さようなら', language: 'ja' }])).toBe('ja')
    expect(mainTokenLanguage([{ text: 'ok' }])).toBeNull()
    expect(mainTokenLanguage(undefined)).toBeNull()
  })
})
