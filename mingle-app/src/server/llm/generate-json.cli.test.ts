import { SchemaType } from '@google/generative-ai'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ cli: vi.fn(), api: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))
vi.mock('@/server/llm/cli-writer', async (original) => ({ ...(await original<object>()), requestCliText: mocks.cli }))
vi.mock('@anthropic-ai/sdk', () => ({ default: class { messages = { create: mocks.api } } }))

import { generateJson, OPERATOR_TEXT_MODEL } from './generate-json'

const request = {
  instructions: 'reply', input: {}, model: OPERATOR_TEXT_MODEL, provider: 'direct' as const, writer: 'claude-cli' as const,
  responseSchema: { type: SchemaType.OBJECT as const, properties: { reply: { type: SchemaType.STRING as const } }, required: ['reply'] },
  validate: (value: unknown) => {
    const reply = (value as { reply?: unknown }).reply
    if (typeof reply !== 'string') throw new Error('bad')
    return reply
  },
}

describe('generateJson with writer: claude-cli', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('ANTHROPIC_API_KEY', 'test')
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    mocks.api.mockResolvedValue({ stop_reason: 'end_turn', content: [{ type: 'text', text: '{"reply":"api"}' }] })
  })

  it('uses the CLI answer and leaves the API alone', async () => {
    mocks.cli.mockResolvedValue('{"reply":"cli"}')
    expect(await generateJson(request)).toBe('cli')
    expect(mocks.api).not.toHaveBeenCalled()
  })

  it.each([['an unusable answer', '{"other":1}'], ['broken JSON', '{']])('misses, and leaves the API alone, after %s', async (_name, answer) => {
    mocks.cli.mockResolvedValue(answer)
    await expect(generateJson(request)).rejects.toMatchObject({ code: 'cli_missed', reason: 'unusable' })
    expect(mocks.api).not.toHaveBeenCalled()
  })

  it('writes on the API with Haiku 5.5 once the caller asks for that', async () => {
    expect(await generateJson({ ...request, writer: undefined })).toBe('api')
    expect(mocks.api.mock.calls[0][0].model).toBe('claude-haiku-5-5')
  })

  it('never asks the CLI for other texts', async () => {
    await generateJson({ ...request, writer: undefined })
    expect(mocks.cli).not.toHaveBeenCalled()
  })
})
