import { NextRequest } from 'next/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))
vi.mock('@/lib/auth-options', () => ({ getAuthOptions: () => ({}) }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))

import { postSeoulNpcLineResponse } from '@/server/api/controllers/shared/seoul-controller'
import { buildNpcInstructions, readNpcLineRequest, writeNpcLine } from './npc-line'

const body = { name: 'Yuki', home: 'Osaka, Japan', lang: 'ko', turns: [{ role: 'user', content: '안녕' }, { role: 'assistant', content: '안녕!' }, { role: 'user', content: '어디서 왔어?' }] }
const request = (payload: unknown, secret = 'shh') => new NextRequest('https://app.test/api/internal/seoul/npc-line', {
  method: 'POST', headers: { 'x-seoul-internal-secret': secret }, body: JSON.stringify(payload),
})
const answers = (...texts: string[]) => {
  const fetchMock = vi.fn()
  for (const text of texts) fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ choices: [{ message: { content: text } }] }), { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('what a Hash Seoul passer-by answers', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

  it('sends the conversation to GPT-6 Luna and gives back one line', async () => {
    vi.stubEnv('SEOUL_INTERNAL_SECRET', 'shh')
    vi.stubEnv('OPENAI_API_KEY', 'test')
    const fetchMock = answers('오사카에서 왔어\n너는?')
    const response = await postSeoulNpcLineResponse(request(body))
    expect(await response.json()).toEqual({ line: '오사카에서 왔어' })
    const sent = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(sent.model).toBe('gpt-6-luna')
    expect(sent.messages.slice(1)).toEqual(body.turns)
    expect(sent.messages[0].content).toContain('Write in Korean')
  })

  it('is for the world server only, and refuses a broken request', async () => {
    vi.stubEnv('SEOUL_INTERNAL_SECRET', 'shh')
    expect((await postSeoulNpcLineResponse(request(body, 'wrong'))).status).toBe(401)
    expect((await postSeoulNpcLineResponse(request({ ...body, turns: [] }))).status).toBe(400)
    expect((await postSeoulNpcLineResponse(request({ ...body, turns: [{ role: 'system', content: 'x' }] }))).status).toBe(400)
  })

  it('says so with an error when GPT cannot be reached', async () => {
    vi.stubEnv('SEOUL_INTERNAL_SECRET', 'shh')
    vi.stubEnv('OPENAI_API_KEY', '')
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect((await postSeoulNpcLineResponse(request(body))).status).toBe(502)
  })

  it('asks again for a line in the wrong language, then gives none', async () => {
    const input = readNpcLineRequest(body, 'ko')!
    const chat = vi.fn().mockResolvedValueOnce('大阪から来たよ').mockResolvedValueOnce('오사카!')
    expect(await writeNpcLine(input, chat)).toBe('오사카!')
    expect(await writeNpcLine(input, vi.fn(async () => '大阪から来たよ'))).toBeNull()
  })

  it('starts with the person and says that it is an AI when asked', () => {
    expect(readNpcLineRequest({ ...body, turns: [{ role: 'assistant', content: 'hi' }, ...body.turns] }, 'ko')!.turns).toEqual(body.turns)
    expect(buildNpcInstructions({ name: 'Yuki', home: 'Osaka, Japan', lang: 'ko' })).toContain('You are one of its AI characters; say so plainly')
  })
})
