import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { SchemaType, type ResponseSchema } from '@google/generative-ai'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { generateJson } from './generate-json'
import { HANDOFF_DIR_ENV, requestHandoff } from './handoff'

const request = {
  instructions: ' Write one comment. ',
  input: { post: '비빔밥' },
  responseSchema: { type: SchemaType.OBJECT, properties: { text: { type: SchemaType.STRING } } } as ResponseSchema,
  validate: (value: unknown) => {
    const text = (value as { text?: unknown }).text
    if (typeof text !== 'string') throw new Error('bad')
    return text
  },
  model: 'claude-haiku-5-5',
  provider: 'direct' as const,
}

async function jobOf(dir: string) {
  for (let i = 0; i < 100; i += 1) {
    const name = readdirSync(dir).find((item) => item.endsWith('.job.json'))
    if (name) return JSON.parse(readFileSync(path.join(dir, name), 'utf8')) as { id: string; instructions: string; input: unknown }
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error('no job')
}

describe('texts written by a Claude Code session', () => {
  let dir: string
  beforeEach(() => { dir = mkdtempSync(path.join(os.tmpdir(), 'handoff-')); process.env[HANDOFF_DIR_ENV] = dir })
  afterEach(() => { delete process.env[HANDOFF_DIR_ENV]; rmSync(dir, { recursive: true, force: true }) })

  it('hands the request over as a file and returns the checked answer', async () => {
    const answer = generateJson(request)
    const job = await jobOf(dir)
    expect(job).toMatchObject({ instructions: 'Write one comment.', input: { post: '비빔밥' } })
    writeFileSync(path.join(dir, `${job.id}.answer.json`), JSON.stringify({ text: '맛있겠다' }))
    await expect(answer).resolves.toBe('맛있겠다')
  })

  it('turns down an answer that fails the check', async () => {
    const answer = generateJson(request)
    const refused = expect(answer).rejects.toMatchObject({ code: 'llm_invalid_response' })
    const job = await jobOf(dir)
    writeFileSync(path.join(dir, `${job.id}.answer.json`), JSON.stringify({ comment: 'x' }))
    await refused
  })

  it('gives up when nobody answers', async () => {
    await expect(requestHandoff(dir, request, { timeoutMs: 30, pollMs: 5 })).resolves.toBeNull()
  })
})
