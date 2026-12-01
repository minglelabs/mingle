import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockGetServerSession,
  mockUserFindUnique,
  mockAppEventLogFindFirst,
  mockAppMessageFindFirst,
} = vi.hoisted(() => ({
  mockGetServerSession: vi.fn(),
  mockUserFindUnique: vi.fn(),
  mockAppEventLogFindFirst: vi.fn(),
  mockAppMessageFindFirst: vi.fn(),
}))

const mockGenerateContent = vi.fn()

/** The Gemini call now takes a request object (it carries serviceTier); pull its prompt text. */
function readGeminiUserPrompt(callIndex: number): string {
  const request = mockGenerateContent.mock.calls[callIndex]?.[0] as
    | { contents?: Array<{ parts?: Array<{ text?: string }> }> }
    | undefined
  return request?.contents?.[0]?.parts?.[0]?.text ?? ''
}
const mockGetGenerativeModel = vi.fn((config?: unknown) => {
  void config
  return {
    generateContent: mockGenerateContent,
  }
})
const ensureTrackingContextMock = vi.fn()

vi.mock('next-auth', () => ({
  getServerSession: mockGetServerSession,
}))

vi.mock('@/lib/auth-options', () => ({
  getAuthOptions: () => ({}),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: mockUserFindUnique,
    },
    appEventLog: {
      findFirst: mockAppEventLogFindFirst,
    },
    appMessage: {
      findFirst: mockAppMessageFindFirst,
    },
  },
}))

vi.mock('@/lib/app-analytics', () => {
  const sanitizeNonNegativeInt = (value: unknown): number | null => {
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

  return {
    ensureTrackingContext: ensureTrackingContextMock,
    sanitizeNonNegativeInt,
  }
})

// Gemini is no longer a selectable model, but the engine still runs it when TRANSLATE_PROVIDER=gemini
// and no model is selected. These cases exercise that engine path, so the no-preference fallback
// returns no model here; the real default (GPT-6 Luna) is asserted in translation-models.test.ts.
vi.mock('@/lib/translation-models', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/translation-models')>()),
  resolveDefaultSelectableTranslationModel: () => null,
}))

vi.mock('@google/generative-ai', () => {
  class GoogleGenerativeAI {
    getGenerativeModel(config?: unknown) {
      return mockGetGenerativeModel(config)
    }
  }

  return {
    GoogleGenerativeAI,
    SchemaType: {
      BOOLEAN: 'BOOLEAN',
      STRING: 'STRING',
      OBJECT: 'OBJECT',
    },
  }
})

/** A minimal RIFF/WAVE container, base64, as a Gemini TTS audio block carries it. */
function testWavBase64(): string {
  const wav = Buffer.alloc(48)
  wav.write('RIFF', 0, 'ascii')
  wav.write('WAVE', 8, 'ascii')
  return wav.toString('base64')
}

function clearTranslationEnv() {
  delete process.env.TRANSLATE_PROVIDER
  delete process.env.TRANSLATE_MODEL
  delete process.env.TRANSLATE_BASE_URL
  delete process.env.TRANSLATE_API_KEY
  delete process.env.TRANSLATE_EXTRA_BODY
  delete process.env.DEMO_TRANSLATE_PROVIDER
  delete process.env.DEMO_TRANSLATE_MODEL
  delete process.env.DEMO_TRANSLATE_BASE_URL
  delete process.env.DEMO_TRANSLATE_API_KEY
  delete process.env.DEMO_TRANSLATE_EXTRA_BODY
  delete process.env.OPENROUTER_API_KEY
  delete process.env.TOGETHER_API_KEY
  delete process.env.DASHSCOPE_API_KEY
  delete process.env.OPENAI_API_KEY
  delete process.env.OPENAI_BASE_URL
  delete process.env.GEMINI_API_KEY
  delete process.env.ANTHROPIC_API_KEY
}

function setGeminiTranslateEnv() {
  clearTranslationEnv()
  process.env.TRANSLATE_PROVIDER = 'gemini'
  process.env.GEMINI_API_KEY = 'test-gemini-key'
}

function setQwenTranslateEnv(args?: {
  baseUrl?: string
  apiKey?: string
  model?: string
  extraBody?: Record<string, unknown>
}) {
  clearTranslationEnv()
  process.env.TRANSLATE_PROVIDER = 'qwen'
  if (args?.baseUrl) process.env.TRANSLATE_BASE_URL = args.baseUrl
  if (args?.apiKey) process.env.TRANSLATE_API_KEY = args.apiKey
  if (args?.model) process.env.TRANSLATE_MODEL = args.model
  if (args?.extraBody) process.env.TRANSLATE_EXTRA_BODY = JSON.stringify(args.extraBody)
}

async function importRouteWithEnv() {
  vi.resetModules()
  setGeminiTranslateEnv()

  const mod = await import('@/app/api/translate/finalize/route')
  return mod.POST
}

function makeJsonRequest(
  body: unknown,
  headers?: Record<string, string>,
  url = 'http://localhost:3000/api/translate/finalize',
): Request {
  return new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(headers || {}) },
    body: JSON.stringify(body),
  })
}

function setAuthenticatedTranslationModel(model: string | null) {
  mockGetServerSession.mockResolvedValue({
    user: {
      id: 'user_123',
      email: 'user@example.com',
    },
  })
  mockUserFindUnique.mockResolvedValue({
    translationModel: model,
  })
}

describe('/api/translate/finalize route', () => {
  it('rejects an old-account translation recovery before looking up preferences or calling AI', async () => {
    mockGetServerSession.mockResolvedValue({ user: { id: 'new_account' } })
    const { POST } = await import('./route')
    const response = await POST(new Request('https://mingle.example/api/translate/finalize', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-mingle-expected-account-id': 'old_account' },
      body: JSON.stringify({ text: 'Hello', targetLanguages: ['ko'], isFinal: true }),
    }) as never)
    expect(response.status).toBe(401)
    expect(mockUserFindUnique).not.toHaveBeenCalled()
    expect(mockGenerateContent).not.toHaveBeenCalled()
  })

  beforeEach(() => {
    vi.clearAllMocks()
    ensureTrackingContextMock.mockReturnValue({
      sessionKey: 'sess_test',
    })
    mockGetServerSession.mockResolvedValue(null)
    mockUserFindUnique.mockResolvedValue(null)
    mockAppEventLogFindFirst.mockResolvedValue(null)
    mockAppMessageFindFirst.mockResolvedValue(null)
  })

  afterEach(() => {
    clearTranslationEnv()
    vi.unstubAllGlobals()
  })

  it('interim tail fill adds only the finished sentence and keeps the fixed part', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"cutAfter":"그리고 집에 갔어.","en":"And then we went home."}',
        usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 5, totalTokenCount: 10 },
      },
    })
    const POST = await importRouteWithEnv()

    const res = await POST(makeJsonRequest({
      text: '어제 친구를 만났어. 그리고 집에 갔어. 그런데 가는',
      sourceLanguage: 'ko',
      targetLanguages: ['en'],
      isFinal: false,
      bubbleTail: {
        translatedSource: '어제 친구를 만났어.',
        translations: { en: 'I met a friend yesterday.' },
      },
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.translations).toEqual({ en: 'I met a friend yesterday. And then we went home.' })
    expect(json.tailFill).toEqual({
      translatedSource: '어제 친구를 만났어. 그리고 집에 갔어.',
      translations: { en: 'I met a friend yesterday. And then we went home.' },
      contextSource: '그리고 집에 갔어.',
      contextTranslations: { en: 'And then we went home.' },
    })
    const prompt = readGeminiUserPrompt(0)
    expect(prompt).toContain('previous (fixed): "어제 친구를 만났어."')
    expect(prompt).toContain('en: "I met a friend yesterday."')
    expect(prompt).toContain('blank: "그리고 집에 갔어. 그런데 가는"')
  })

  it('streams an interim tail fill as NDJSON: pieces first, then the usual answer once', async () => {
    const encoder = new TextEncoder()
    const content = '{"cutAfter":"그리고 집에 갔어.","en":"And then we went home."}'
    const sse = [
      `data: ${JSON.stringify({ model: 'gpt-6-luna', choices: [{ delta: { content: content.slice(0, 40) } }] })}\n\n`,
      `data: ${JSON.stringify({ choices: [{ delta: { content: content.slice(40, 55) } }] })}\n\n`,
      `data: ${JSON.stringify({ choices: [{ delta: { content: content.slice(55) }, finish_reason: 'stop' }] })}\n\n`,
      'data: [DONE]\n\n',
    ]
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of sse) controller.enqueue(encoder.encode(chunk))
        controller.close()
      },
    }), { status: 200, headers: { 'Content-Type': 'text/event-stream' } }))
    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()
    process.env.OPENAI_API_KEY = 'test-openai-key'

    const res = await POST(makeJsonRequest({
      text: '어제 친구를 만났어. 그리고 집에 갔어. 그런데 가는',
      sourceLanguage: 'ko',
      targetLanguages: ['en'],
      isFinal: false,
      stream: true,
      translationModel: 'gpt-6-luna',
      bubbleTail: {
        translatedSource: '어제 친구를 만났어.',
        translations: { en: 'I met a friend yesterday.' },
      },
    }) as never)

    expect(res.headers.get('content-type')).toContain('application/x-ndjson')
    const lines = (await res.text()).trim().split('\n').map((line) => JSON.parse(line))
    const partials = lines.filter((line) => line.type === 'partial')
    const finals = lines.filter((line) => line.type === 'final')
    expect(partials.length).toBeGreaterThan(0)
    for (const partial of partials) {
      expect(partial.translations.en.startsWith('I met a friend yesterday. ')).toBe(true)
    }
    expect(finals).toHaveLength(1)
    expect(finals[0].status).toBe(200)
    expect(finals[0].body.translations).toEqual({ en: 'I met a friend yesterday. And then we went home.' })
    expect(finals[0].body.tailFill.translatedSource).toBe('어제 친구를 만났어. 그리고 집에 갔어.')
    const payload = JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body))
    expect(payload.stream).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('ignores stream for a final request and answers plain JSON', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"sourceLanguage":"en","sourceLanguagesMixed":false,"sourceTextHasForeignScript":false,"ko":"안녕"}',
        usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 5, totalTokenCount: 10 },
      },
    })
    const POST = await importRouteWithEnv()
    const res = await POST(makeJsonRequest({
      text: 'hello', sourceLanguage: 'en', targetLanguages: ['ko'], isFinal: true, stream: true,
    }) as never)
    expect(res.headers.get('content-type')).toContain('application/json')
  })

  it('starts a new bubble from the previous bubble\'s last piece', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"cutAfter":"","ko":""}',
        usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 1, totalTokenCount: 6 },
      },
    })
    const POST = await importRouteWithEnv()

    await POST(makeJsonRequest({
      text: 'and that is why',
      sourceLanguage: 'en',
      targetLanguages: ['ko'],
      isFinal: false,
      bubbleTail: {
        translatedSource: '',
        translations: {},
        previousSource: '그래서 다시 해봤어.',
        previousSourceLanguage: 'ko',
        previousTranslations: { en: 'So I tried again.' },
      },
    }) as never)

    const prompt = readGeminiUserPrompt(0)
    expect(prompt).toContain('previous bubble ended with: "그래서 다시 해봤어."')
    expect(prompt).toContain('ko: "그래서 다시 해봤어."')
    expect(prompt).toContain('blank: "and that is why"')
  })

  it('shows the model only the last fixed piece as context', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"cutAfter":"","en":""}',
        usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 1, totalTokenCount: 6 },
      },
    })
    const POST = await importRouteWithEnv()

    await POST(makeJsonRequest({
      text: '어제 친구를 만났어. 그리고 집에 갔어. 그런데 가는',
      sourceLanguage: 'ko',
      targetLanguages: ['en'],
      isFinal: false,
      bubbleTail: {
        translatedSource: '어제 친구를 만났어. 그리고 집에 갔어.',
        translations: { en: 'I met a friend yesterday. And then we went home.' },
        contextSource: '그리고 집에 갔어.',
        contextTranslations: { en: 'And then we went home.' },
      },
    }) as never)

    const prompt = readGeminiUserPrompt(0)
    expect(prompt).toContain('previous (fixed): "그리고 집에 갔어."')
    expect(prompt).not.toContain('어제 친구를 만났어')
    expect(prompt).toContain('blank: "그런데 가는"')
  })

  it('interim tail fill with no finished sentence keeps the fixed part unchanged', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"cutAfter":"","en":""}',
        usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 1, totalTokenCount: 6 },
      },
    })
    const POST = await importRouteWithEnv()

    const res = await POST(makeJsonRequest({
      text: '어제 친구를 만났어. 그런데 가는',
      sourceLanguage: 'ko',
      targetLanguages: ['en'],
      isFinal: false,
      bubbleTail: {
        translatedSource: '어제 친구를 만났어.',
        translations: { en: 'I met a friend yesterday.' },
      },
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.translations).toEqual({ en: 'I met a friend yesterday.' })
    expect(json.tailFill).toBeUndefined()
  })

  it('shows the provisional rest after the fill but fixes only the fill', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"cutAfter":"그리고 집에 갔어.","en":"And then we went home.","rest_en":"But on the way"}',
        usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 5, totalTokenCount: 10 },
      },
    })
    const POST = await importRouteWithEnv()

    const res = await POST(makeJsonRequest({
      text: '어제 친구를 만났어. 그리고 집에 갔어. 그런데 가는',
      sourceLanguage: 'ko',
      targetLanguages: ['en'],
      isFinal: false,
      bubbleTail: {
        translatedSource: '어제 친구를 만났어.',
        translations: { en: 'I met a friend yesterday.' },
      },
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.translations).toEqual({ en: 'I met a friend yesterday. And then we went home. But on the way' })
    expect(json.tailFill.translatedSource).toBe('어제 친구를 만났어. 그리고 집에 갔어.')
    expect(json.tailFill.translations).toEqual({ en: 'I met a friend yesterday. And then we went home.' })
  })

  // Owner, 2026-12-01: "…가능하잖아, 이렇게 되면." was fixed at the comma and the tail said "like this" again.
  it('shows a cut at a comma but does not fix it, since the sentence may go on', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"cutAfter":"테스트가 가능하잖아,","en":"No, we have to keep talking to test it,","rest_en":"if it goes like this."}',
        usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 5, totalTokenCount: 10 },
      },
    })
    const POST = await importRouteWithEnv()

    const res = await POST(makeJsonRequest({
      text: '아니, 계속 말을 해 봐야 테스트가 가능하잖아, 이렇게 되면.',
      sourceLanguage: 'ko',
      targetLanguages: ['en'],
      isFinal: false,
      bubbleTail: { translatedSource: '', translations: {} },
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.translations).toEqual({ en: 'No, we have to keep talking to test it, if it goes like this.' })
    expect(json.tailFill).toBeUndefined()
  })

  it('fixes at the sentence end with its period, so the next blank does not start with "."', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"cutAfter":"이렇게 되면","en":"No, we have to keep talking to test it like this.","rest_en":"If I"}',
        usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 5, totalTokenCount: 10 },
      },
    })
    const POST = await importRouteWithEnv()

    const res = await POST(makeJsonRequest({
      text: '아니, 계속 말을 해 봐야 테스트가 가능하잖아, 이렇게 되면. 내가 지금',
      sourceLanguage: 'ko',
      targetLanguages: ['en'],
      isFinal: false,
      bubbleTail: { translatedSource: '', translations: {} },
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.tailFill.translatedSource).toBe('아니, 계속 말을 해 봐야 테스트가 가능하잖아, 이렇게 되면.')
  })

  it('shows the provisional rest when no sentence is finished yet', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"cutAfter":"","en":"","rest_en":"But on the way"}',
        usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 1, totalTokenCount: 6 },
      },
    })
    const POST = await importRouteWithEnv()

    const res = await POST(makeJsonRequest({
      text: '어제 친구를 만났어. 그런데 가는',
      sourceLanguage: 'ko',
      targetLanguages: ['en'],
      isFinal: false,
      bubbleTail: {
        translatedSource: '어제 친구를 만났어.',
        translations: { en: 'I met a friend yesterday.' },
      },
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.translations).toEqual({ en: 'I met a friend yesterday. But on the way' })
    expect(json.tailFill).toBeUndefined()
  })

  it('ignores an interim fill whose source is not the start of the tail', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"cutAfter":"전혀 다른 말.","en":"Something else."}',
        usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 5, totalTokenCount: 10 },
      },
    })
    const POST = await importRouteWithEnv()

    const res = await POST(makeJsonRequest({
      text: '그리고 집에 갔어.',
      sourceLanguage: 'ko',
      targetLanguages: ['en'],
      isFinal: false,
      bubbleTail: { translatedSource: '', translations: {} },
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.translations).toEqual({})
    expect(json.tailFill).toBeUndefined()
  })

  it('final tail fill translates the whole rest after the fixed part', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"en":"But on the way"}',
        usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 5, totalTokenCount: 10 },
      },
    })
    const POST = await importRouteWithEnv()

    const res = await POST(makeJsonRequest({
      text: '어제 친구를 만났어. 그런데 가는',
      sourceLanguage: 'ko',
      targetLanguages: ['en'],
      isFinal: true,
      bubbleTail: {
        translatedSource: '어제 친구를 만났어.',
        translations: { en: 'I met a friend yesterday.' },
      },
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.translations).toEqual({ en: 'I met a friend yesterday. But on the way' })
    expect(json.tailFill).toBeUndefined()
    expect(readGeminiUserPrompt(0)).toContain('blank: "그런데 가는"')
  })

  it('answers a fully fixed bubble without calling the model', async () => {
    const POST = await importRouteWithEnv()

    const res = await POST(makeJsonRequest({
      text: '안녕. 잘 지내?',
      sourceLanguage: 'ko',
      targetLanguages: ['en'],
      isFinal: true,
      bubbleTail: { translatedSource: '안녕. 잘 지내?', translations: { en: 'Hi. How are you?' } },
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.translations).toEqual({ en: 'Hi. How are you?' })
    expect(mockGenerateContent).not.toHaveBeenCalled()
  })

  it('adds the own-language row to a fixed bubble that mixes languages', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"sourceLanguage":"en","sourceLanguagesMixed":true,"sourceTextHasForeignScript":true,"en":"It is interesting. It is like my life."}',
        usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 5, totalTokenCount: 10 },
      },
    })
    const POST = await importRouteWithEnv()

    const res = await POST(makeJsonRequest({
      text: 'It is interesting. 내 목숨 같은데.',
      sourceLanguage: 'en',
      targetLanguages: ['ko', 'en'],
      sttLanguages: ['en', 'ko'],
      isFinal: true,
      bubbleTail: { translatedSource: 'It is interesting. 내 목숨 같은데.', translations: { ko: '흥미롭네. 내 목숨 같은데.' } },
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.translations).toEqual({ ko: '흥미롭네. 내 목숨 같은데.', en: 'It is interesting. It is like my life.' })
    expect(json.sourceLanguagesMixed).toBe(true)
    expect(mockGenerateContent).toHaveBeenCalledTimes(1)
    expect(readGeminiUserPrompt(0)).toContain('내 목숨 같은데')
  })

  it('drops the own-language row when the model finds no mix', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"sourceLanguage":"en","sourceLanguagesMixed":false,"sourceTextHasForeignScript":false,"en":"Hello there."}',
        usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 5, totalTokenCount: 10 },
      },
    })
    const POST = await importRouteWithEnv()

    const res = await POST(makeJsonRequest({
      text: 'Hello there.',
      sourceLanguage: 'en',
      targetLanguages: ['ko', 'en'],
      sttLanguages: ['en', 'es'],
      isFinal: true,
      bubbleTail: { translatedSource: 'Hello there.', translations: { ko: '안녕하세요.' } },
    }) as never)
    const json = await res.json()

    expect(json.translations).toEqual({ ko: '안녕하세요.' })
    expect(json.sourceLanguagesMixed).toBeUndefined()
  })

  it('asks nothing more for a fixed bubble in one language and one script', async () => {
    const POST = await importRouteWithEnv()

    const res = await POST(makeJsonRequest({
      text: 'Hello there.',
      sourceLanguage: 'en',
      targetLanguages: ['ko', 'en'],
      sttLanguages: ['en'],
      isFinal: true,
      bubbleTail: { translatedSource: 'Hello there.', translations: { ko: '안녕하세요.' } },
    }) as never)

    expect((await res.json()).translations).toEqual({ ko: '안녕하세요.' })
    expect(mockGenerateContent).not.toHaveBeenCalled()
  })

  it('returns translations and inline Gemini TTS audio for the removed Inworld model', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"ko":"안녕하세요"}',
        usageMetadata: {
          promptTokenCount: 11,
          candidatesTokenCount: 22,
          totalTokenCount: 33,
        },
      },
    })

    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(
        JSON.stringify({
          steps: [{ type: 'model_output', content: [{ type: 'audio', data: testWavBase64(), mime_type: 'audio/wav' }] }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ))

    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()

    const res = await POST(makeJsonRequest({
      text: 'hello',
      sourceLanguage: 'en',
      targetLanguages: ['ko'],
      tts: {
        enabled: true,
        language: 'ko',
        ttsModel: 'inworld-tts-1.5-mini',
      },
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.translations).toEqual({ ko: '안녕하세요' })
    expect(json.provider).toBe('gemini')
    expect(json.ttsLanguage).toBe('ko')
    expect(json.ttsVoiceId).toBe('ko-kr-csagent-8')
    expect(typeof json.ttsAudioBase64).toBe('string')
    expect(json.ttsAudioMime).toBe('audio/wav')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body)).model).toBe('gemini-3.8-flash-lite-tts')
  })

  it('uses Gemini TTS for inline audio when tts.ttsModel is a Gemini model and ignores the client voiceId', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"ko":"안녕하세요"}',
        usageMetadata: {},
      },
    })
    const wav = Buffer.alloc(48)
    wav.write('RIFF', 0, 'ascii')
    wav.write('WAVE', 8, 'ascii')
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(
      JSON.stringify({
        steps: [{ type: 'model_output', content: [{ type: 'audio', data: wav.toString('base64'), mime_type: 'audio/wav' }] }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    ))

    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()
    process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY || 'test-gemini-key'

    const res = await POST(makeJsonRequest({
      text: 'hello',
      sourceLanguage: 'en',
      targetLanguages: ['ko'],
      tts: { enabled: true, language: 'ko', voiceId: 'KoVoice', ttsModel: 'gemini-3.8-flash-tts' },
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.ttsAudioMime).toBe('audio/wav')
    // Korean inline audio uses the male Korean Gemini voice.
    expect(json.ttsVoiceId).toBe('ko-kr-csagent-8')
    expect(Buffer.from(json.ttsAudioBase64, 'base64').equals(wav)).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(String(fetchMock.mock.calls[0][0])).toBe('https://generativelanguage.googleapis.com/v1beta/interactions')
    const geminiBody = JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body))
    expect(geminiBody.model).toBe('gemini-3.8-flash-tts')
    expect(geminiBody.generation_config).toEqual({ speech_config: [{ voice: 'ko-kr-csagent-8' }] })
    expect(geminiBody.input[0].content[0].annotations).toEqual([{ type: 'speech_metadata', style: 'speaking rapidly' }])
  })

  it('uses the gemini-3.8-flash-lite-tts default for inline audio when tts.ttsModel is missing', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"ko":"안녕하세요"}',
        usageMetadata: {},
      },
    })
    const wav = Buffer.alloc(48)
    wav.write('RIFF', 0, 'ascii')
    wav.write('WAVE', 8, 'ascii')
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(
      JSON.stringify({
        steps: [{ type: 'model_output', content: [{ type: 'audio', data: wav.toString('base64'), mime_type: 'audio/wav' }] }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    ))

    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()
    process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY || 'test-gemini-key'

    const res = await POST(makeJsonRequest({
      text: 'hello',
      sourceLanguage: 'en',
      targetLanguages: ['ko'],
      tts: { enabled: true, language: 'ko' },
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.ttsAudioMime).toBe('audio/wav')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body)).model).toBe('gemini-3.8-flash-lite-tts')
  })

  it('retries inline audio with the other Gemini model and resolves an invalid tts.ttsModel to the default', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"ko":"안녕하세요"}',
        usageMetadata: {},
      },
    })
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response('{}', { status: 500 }))
      .mockResolvedValueOnce(new Response(
        JSON.stringify({
          steps: [{ type: 'model_output', content: [{ type: 'audio', data: testWavBase64(), mime_type: 'audio/wav' }] }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ))
      .mockResolvedValueOnce(new Response('{}', { status: 500 }))
      .mockResolvedValueOnce(new Response(
        JSON.stringify({
          steps: [{ type: 'model_output', content: [{ type: 'audio', data: testWavBase64(), mime_type: 'audio/wav' }] }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ))

    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()
    process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY || 'test-gemini-key'

    const modelOf = (index: number) => JSON.parse(String((fetchMock.mock.calls[index][1] as RequestInit).body)).model
    const retryRes = await POST(makeJsonRequest({
      text: 'hello',
      sourceLanguage: 'en',
      targetLanguages: ['ko'],
      tts: { enabled: true, language: 'ko', voiceId: 'KoVoice', ttsModel: 'gemini-3.8-flash-tts' },
    }) as never)
    const retryJson = await retryRes.json()
    expect(retryJson.ttsAudioMime).toBe('audio/wav')
    expect(retryJson.ttsVoiceId).toBe('ko-kr-csagent-8')
    expect(modelOf(0)).toBe('gemini-3.8-flash-tts')
    expect(modelOf(1)).toBe('gemini-3.8-flash-lite-tts')

    const invalidRes = await POST(makeJsonRequest({
      text: 'hello',
      sourceLanguage: 'en',
      targetLanguages: ['ko'],
      tts: { enabled: true, language: 'ko', voiceId: 'KoVoice', ttsModel: 'bogus' },
    }) as never)
    const invalidJson = await invalidRes.json()
    expect(invalidJson.ttsAudioMime).toBe('audio/wav')
    expect(fetchMock).toHaveBeenCalledTimes(4)
    expect(modelOf(2)).toBe('gemini-3.8-flash-lite-tts')
    expect(modelOf(3)).toBe('gemini-3.8-flash-tts')
  })

  it('uses previous-state fallback when provider returns empty response', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '',
        usageMetadata: {},
      },
    })

    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(
        JSON.stringify({
          steps: [{ type: 'model_output', content: [{ type: 'audio', data: testWavBase64(), mime_type: 'audio/wav' }] }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ))

    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()
    process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY || 'test-gemini-key'

    const res = await POST(makeJsonRequest({
      text: 'hello',
      sourceLanguage: 'en',
      targetLanguages: ['ko'],
      isFinal: false,
      currentTurnPreviousState: {
        sourceLanguage: 'en',
        sourceText: 'hello',
        translations: {
          ko: '이전 번역',
        },
      },
      tts: {
        enabled: true,
        language: 'ko',
      },
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.usedFallbackFromPreviousState).toBe(true)
    expect(json.translations).toEqual({ ko: '이전 번역' })
    expect(typeof json.ttsAudioBase64).toBe('string')
    expect(json.ttsAudioMime).toBe('audio/wav')
  })

  it('uses previous-state fallback for blank interim Gemini JSON without translation logs', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"en":" ","ko":" "}',
        usageMetadata: {},
      },
    })

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()

    try {
      const res = await POST(makeJsonRequest({
        text: 'これは',
        sourceLanguage: 'ja',
        targetLanguages: ['en', 'ko'],
        isFinal: false,
        currentTurnPreviousState: {
          sourceLanguage: 'ja',
          sourceText: 'これは',
          translations: {
            en: 'previous English',
            ko: '이전 한국어',
          },
        },
      }) as never)
      const json = await res.json()

      expect(res.status).toBe(200)
      expect(json.usedFallbackFromPreviousState).toBe(true)
      expect(json.translations).toEqual({
        en: 'previous English',
        ko: '이전 한국어',
      })
      expect(json.provider).toBe('gemini')
      expect(mockGenerateContent).toHaveBeenCalledTimes(1)
      expect(consoleErrorSpy).not.toHaveBeenCalled()
      expect(consoleWarnSpy).not.toHaveBeenCalled()
      expect(fetchMock).not.toHaveBeenCalled()
    } finally {
      consoleErrorSpy.mockRestore()
      consoleWarnSpy.mockRestore()
    }
  })

  it('returns partial interim provider translations while logging missing targets', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"ja":"こんにちは"}',
        usageMetadata: {},
      },
    })

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()

    try {
      const res = await POST(makeJsonRequest({
        text: '今日は長めの途中テキスト',
        sourceLanguage: 'ko',
        targetLanguages: ['en', 'ja'],
        isFinal: false,
      }) as never)
      const json = await res.json()

      expect(res.status).toBe(200)
      expect(json.translations).toEqual({
        ja: 'こんにちは',
      })
      expect(mockGenerateContent).toHaveBeenCalledTimes(1)
      expect(consoleErrorSpy).not.toHaveBeenCalled()
      expect(fetchMock).not.toHaveBeenCalled()
    } finally {
      consoleErrorSpy.mockRestore()
    }
  })

  it('fills missing interim target languages from previous state without discarding returned translations', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"ja":"こんにちは"}',
        usageMetadata: {},
      },
    })

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()

    try {
      const res = await POST(makeJsonRequest({
        text: '今日は長めの途中テキスト',
        sourceLanguage: 'ko',
        targetLanguages: ['en', 'ja'],
        isFinal: false,
        currentTurnPreviousState: {
          sourceLanguage: 'ko',
          sourceText: '今日は長めの途中テキスト',
          translations: {
            en: 'previous English',
            ja: '前の日本語',
          },
        },
      }) as never)
      const json = await res.json()

      expect(res.status).toBe(200)
      expect(json.usedFallbackFromPreviousState).toBe(true)
      expect(json.translations).toEqual({
        en: 'previous English',
        ja: 'こんにちは',
      })
      expect(mockGenerateContent).toHaveBeenCalledTimes(1)
      expect(consoleErrorSpy).not.toHaveBeenCalled()
      expect(fetchMock).not.toHaveBeenCalled()
    } finally {
      consoleErrorSpy.mockRestore()
    }
  })

  it('does not mark missing interim targets as fallback when previous state cannot fill them', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"ja":"こんにちは"}',
        usageMetadata: {},
      },
    })

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()

    try {
      const res = await POST(makeJsonRequest({
        text: '今日は長めの途中テキスト',
        sourceLanguage: 'ko',
        targetLanguages: ['en', 'ja'],
        isFinal: false,
        currentTurnPreviousState: {
          sourceLanguage: 'ko',
          sourceText: '今日は長めの途中テキスト',
          translations: {
            ja: '前の日本語',
          },
        },
      }) as never)
      const json = await res.json()

      expect(res.status).toBe(200)
      expect(json.usedFallbackFromPreviousState).toBeUndefined()
      expect(json.translations).toEqual({
        ja: 'こんにちは',
      })
      expect(mockGenerateContent).toHaveBeenCalledTimes(1)
      expect(consoleErrorSpy).not.toHaveBeenCalled()
      expect(fetchMock).not.toHaveBeenCalled()
    } finally {
      consoleErrorSpy.mockRestore()
    }
  })

  it('does not issue a second provider request for missing final target languages', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"ja":"こんにちは"}',
        usageMetadata: {},
      },
    })

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()

    try {
      const res = await POST(makeJsonRequest({
        text: 'こんにちは',
        sourceLanguage: 'ko',
        targetLanguages: ['en', 'ja'],
        isFinal: true,
      }) as never)
      const json = await res.json()

      expect(res.status).toBe(200)
      expect(json.translations).toEqual({
        ja: 'こんにちは',
      })
      expect(mockGenerateContent).toHaveBeenCalledTimes(1)
      expect(consoleErrorSpy).not.toHaveBeenCalled()
      expect(fetchMock).not.toHaveBeenCalled()
    } finally {
      consoleErrorSpy.mockRestore()
    }
  })

  it('keeps blank final Gemini JSON as a 502 response', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"th":" "}',
        usageMetadata: {},
      },
    })

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()

    try {
      const res = await POST(makeJsonRequest({
        text: 'hello',
        sourceLanguage: 'en',
        targetLanguages: ['th'],
        isFinal: true,
      }) as never)
      const json = await res.json()

      expect(res.status).toBe(502)
      expect(json).toEqual({ error: 'empty_translation_response' })
      expect(consoleErrorSpy).not.toHaveBeenCalled()
      expect(fetchMock).not.toHaveBeenCalled()
    } finally {
      consoleErrorSpy.mockRestore()
    }
  })

  it('retries once on transient provider errors before succeeding', async () => {
    mockGenerateContent
      .mockRejectedValueOnce(new Error(
        '[GoogleGenerativeAI Error]: Error fetching from https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent: [503 Service Unavailable] This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.',
      ))
      .mockResolvedValueOnce({
        response: {
          text: () => '{"ko":"안녕하세요"}',
          usageMetadata: {
            promptTokenCount: 11,
            candidatesTokenCount: 22,
            totalTokenCount: 33,
          },
        },
      })

    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()

    const res = await POST(makeJsonRequest({
      text: 'hello',
      sourceLanguage: 'en',
      targetLanguages: ['ko'],
      isFinal: true,
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.translations).toEqual({ ko: '안녕하세요' })
    expect(mockGenerateContent).toHaveBeenCalledTimes(2)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('does not immediately retry gemini rate-limit errors when the provider asks for a long retry delay', async () => {
    mockGenerateContent.mockRejectedValueOnce(new Error(
      '[GoogleGenerativeAI Error]: Error fetching from https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent: [429 Too Many Requests] You exceeded your current quota, please check your plan and billing details. Please retry in 23.05747353s. [{"@type":"type.googleapis.com/google.rpc.RetryInfo","retryDelay":"23s"}]',
    ))

    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()

    const res = await POST(makeJsonRequest({
      text: 'hello',
      sourceLanguage: 'en',
      targetLanguages: ['ko'],
      isFinal: true,
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(502)
    expect(json).toEqual({ error: 'empty_translation_response' })
    expect(mockGenerateContent).toHaveBeenCalledTimes(1)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('does not retry openai-compatible 429 errors when no retry delay is provided', async () => {
    setAuthenticatedTranslationModel('gpt-6-luna')
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(
        JSON.stringify({
          error: {
            message: 'Provider returned error',
          },
        }),
        { status: 429, headers: { 'Content-Type': 'application/json' } },
      ))

    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()
    process.env.OPENAI_API_KEY = 'test-openai-key'
    // No fallback provider configured, so only the selected one is tried.
    delete process.env.GEMINI_API_KEY

    const res = await POST(makeJsonRequest({
      text: 'hello',
      sourceLanguage: 'en',
      targetLanguages: ['ko'],
      isFinal: true,
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(502)
    expect(json).toEqual({ error: 'empty_translation_response' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(mockGenerateContent).not.toHaveBeenCalled()
  })

  it('returns provider translations as-is even when they match the source text', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"en":"Ek","ko":"Ek","ja":"Ek"}',
        usageMetadata: {},
      },
    })

    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()

    const res = await POST(makeJsonRequest({
      text: 'Ek',
      sourceLanguage: 'af',
      targetLanguages: ['en', 'ko', 'ja'],
      isFinal: false,
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.translations).toEqual({
      en: 'Ek',
      ko: 'Ek',
      ja: 'Ek',
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('uses a longer timeout for non-final GPT-6 Luna requests', async () => {
    setAuthenticatedTranslationModel('gpt-6-luna')
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: '{"en":"no","ja":"いいえ"}',
              },
              finish_reason: 'stop',
            },
          ],
          usage: {},
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ))

    vi.stubGlobal('fetch', fetchMock)
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      const controller = new AbortController()
      ;(controller.signal as AbortSignal & { __timeoutMs?: number }).__timeoutMs = ms
      return controller.signal
    })

    try {
      const POST = await importRouteWithEnv()
      process.env.OPENAI_API_KEY = 'test-openai-key'

      const res = await POST(makeJsonRequest({
        text: '아니',
        sourceLanguage: 'ko',
        targetLanguages: ['en', 'ja'],
        isFinal: false,
      }) as never)
      const json = await res.json()

      expect(res.status).toBe(200)
      expect(json.translations).toEqual({ en: 'no', ja: 'いいえ' })
      const requestInit = fetchMock.mock.calls[0]?.[1] as RequestInit
      expect(timeoutSpy).toHaveBeenCalledWith(4_000)
      expect((requestInit.signal as AbortSignal & { __timeoutMs?: number }).__timeoutMs).toBe(4_000)
    } finally {
      timeoutSpy.mockRestore()
    }
  })

  it('uses the account model over the model the app sends', async () => {
    setAuthenticatedTranslationModel('claude-haiku-5-5')
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(
        JSON.stringify({
          id: 'msg_1',
          type: 'message',
          role: 'assistant',
          model: 'claude-haiku-5-5',
          content: [{ type: 'text', text: '{"ko":"안녕하세요"}' }],
          stop_reason: 'end_turn',
          usage: { input_tokens: 10, output_tokens: 5 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ))

    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()
    process.env.OPENAI_API_KEY = 'test-openai-key'
    process.env.ANTHROPIC_API_KEY = 'test-anthropic-key'

    const res = await POST(makeJsonRequest({
      text: 'hello',
      sourceLanguage: 'en',
      targetLanguages: ['ko'],
      isFinal: true,
      translationModel: 'gpt-6-luna',
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.provider).toBe('claude')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('api.anthropic.com')
  })

  it('uses the model the app sends when the account has none stored', async () => {
    setAuthenticatedTranslationModel(null)
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"ko":"안녕하세요"}' }, finish_reason: 'stop' }],
          usage: {},
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ))

    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()
    process.env.OPENAI_API_KEY = 'test-openai-key'

    const res = await POST(makeJsonRequest({
      text: 'hello',
      sourceLanguage: 'en',
      targetLanguages: ['ko'],
      isFinal: true,
      translationModel: 'gemini-2.5-flash-lite',
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.provider).toBe('openai')
    expect(json.model).toBe('gpt-6-luna')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('runs a stored retired gemini-2.5-flash-lite preference on GPT-6 Luna in Fast mode', async () => {
    setAuthenticatedTranslationModel('gemini-2.5-flash-lite')
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"ko":"안녕하세요"}' }, finish_reason: 'stop' }],
          usage: {},
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ))

    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()
    process.env.OPENAI_API_KEY = 'test-openai-key'

    const res = await POST(makeJsonRequest({
      text: 'hello',
      sourceLanguage: 'en',
      targetLanguages: ['ko'],
      isFinal: true,
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.provider).toBe('openai')
    expect(json.model).toBe('gpt-6-luna')
    expect(mockGenerateContent).not.toHaveBeenCalled()
    const payload = JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body))
    expect(payload.model).toBe('gpt-6-luna')
    // Live translation always runs on the fast tier.
    expect(payload.service_tier).toBe('priority')
  })

  it('uses the tracking user translation model from DB for non-final requests without an auth session', async () => {
    mockGetServerSession.mockResolvedValue(null)
    mockUserFindUnique.mockImplementation(async (args: { where?: Record<string, string> }) => {
      if (args.where?.externalUserId === 'anon_test_user') {
        return { translationModel: 'gpt-6-luna' }
      }
      return null
    })

    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: '{"ko":"안녕하세요"}',
              },
              finish_reason: 'stop',
            },
          ],
          usage: {},
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ))

    vi.stubGlobal('fetch', fetchMock)
    vi.resetModules()
    setGeminiTranslateEnv()
    process.env.OPENAI_API_KEY = 'test-openai-key'

    const { POST } = await import('@/app/api/translate/finalize/route')

    const res = await POST(makeJsonRequest({
      text: 'hello',
      sourceLanguage: 'en',
      targetLanguages: ['ko'],
      isFinal: false,
    }, {
      'x-mingle-user-id': 'anon_test_user',
    }, 'http://localhost:3000/api/ios/v1.1.4/translate/finalize') as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.provider).toBe('openai')
    expect(json.infrastructureProvider).toBe('openai')
    expect(json.model).toBe('gpt-6-luna')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(mockGenerateContent).not.toHaveBeenCalled()
  })

  it('uses the session-linked tracking user translation model for non-final requests when user id cookies are unavailable', async () => {
    mockGetServerSession.mockResolvedValue(null)
    mockAppEventLogFindFirst.mockResolvedValue({ userId: 'user_from_session' })
    mockUserFindUnique.mockImplementation(async (args: { where?: Record<string, string> }) => {
      if (args.where?.id === 'user_from_session') {
        return { translationModel: 'gpt-6-luna' }
      }
      return null
    })

    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: '{"ko":"안녕하세요"}',
              },
              finish_reason: 'stop',
            },
          ],
          usage: {},
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ))

    vi.stubGlobal('fetch', fetchMock)
    vi.resetModules()
    setGeminiTranslateEnv()
    process.env.OPENAI_API_KEY = 'test-openai-key'

    const { POST } = await import('@/app/api/translate/finalize/route')

    const res = await POST(makeJsonRequest({
      text: 'hello',
      sourceLanguage: 'en',
      targetLanguages: ['ko'],
      isFinal: false,
      sessionKey: 'sess_test_user',
    }, {
      'x-mingle-session-key': 'sess_test_user',
    }, 'http://localhost:3000/api/ios/v1.1.4/translate/finalize') as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.provider).toBe('openai')
    expect(json.infrastructureProvider).toBe('openai')
    expect(json.model).toBe('gpt-6-luna')
    expect(mockAppEventLogFindFirst).toHaveBeenCalledWith({
      where: {
        sessionKey: 'sess_test_user',
        userId: { not: null },
      },
      orderBy: { createdAt: 'desc' },
      select: { userId: true },
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(mockGenerateContent).not.toHaveBeenCalled()
  })

  it('uses the OpenAI API with no reasoning and a strict JSON schema for GPT-6 Luna', async () => {
    setAuthenticatedTranslationModel('gpt-6-luna')
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
      choices: [{
        message: { content: '{"ko":"안녕하세요"}' },
        finish_reason: 'stop',
      }],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()
    process.env.OPENAI_API_KEY = 'test-openai-key'
    process.env.TRANSLATE_API_KEY = 'test-other-provider-key'
    process.env.TRANSLATE_EXTRA_BODY = JSON.stringify({ enable_thinking: false })

    const res = await POST(makeJsonRequest({
      text: 'hello',
      sourceLanguage: 'en',
      targetLanguages: ['ko'],
      isFinal: false,
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.translations).toEqual({ ko: '안녕하세요' })
    expect(json.provider).toBe('openai')
    expect(json.infrastructureProvider).toBe('openai')
    expect(json.model).toBe('gpt-6-luna')
    expect(mockGenerateContent).not.toHaveBeenCalled()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://api.openai.com/v1/chat/completions')
    const requestInit = fetchMock.mock.calls[0]?.[1] as RequestInit
    expect((requestInit.headers as Record<string, string>).Authorization).toBe('Bearer test-openai-key')
    const body = JSON.parse(String(requestInit.body)) as Record<string, unknown>
    expect(body.model).toBe('gpt-6-luna')
    expect(body.reasoning_effort).toBe('none')
    expect(body.service_tier).toBe('priority')
    expect(body.extra_body).toBeUndefined()
    expect(body.response_format).toEqual({
      type: 'json_schema',
      json_schema: {
        name: 'translate_interim_response',
        strict: true,
        schema: {
          type: 'object',
          properties: { ko: { type: 'string', description: 'Translated text for ko.' } },
          required: ['ko'],
          additionalProperties: false,
        },
      },
    })
  })

  it('rejects GPT-6 Luna when the OpenAI key is missing', async () => {
    setAuthenticatedTranslationModel('gpt-6-luna')
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()
    process.env.TRANSLATE_API_KEY = 'test-other-provider-key'

    const res = await POST(makeJsonRequest({
      text: 'hello',
      sourceLanguage: 'en',
      targetLanguages: ['ko'],
      isFinal: false,
    }) as never)

    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'No translation API key configured' })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(mockGenerateContent).not.toHaveBeenCalled()
  })

  it('uses a redetect json schema for GPT-6 Luna requests on versioned routes', async () => {
    setAuthenticatedTranslationModel('gpt-6-luna')
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: '{"sourceLanguage":"ko","sourceLanguagesMixed":false,"sourceTextHasForeignScript":false,"en":"Hello","ja":"こんにちは","ko":"안녕하세요"}',
              },
              finish_reason: 'stop',
            },
          ],
          usage: {},
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ))

    vi.stubGlobal('fetch', fetchMock)
    vi.resetModules()
    setGeminiTranslateEnv()
    process.env.OPENAI_API_KEY = 'test-openai-key'

    const { POST } = await import('@/server/api/controllers/ios/v1.0.6/translate-finalize-controller').then((m) => ({ POST: m.postTranslateFinalizeForIosV1_0_6 }))

    const res = await POST(makeJsonRequest({
      text: '그래도 느리네.',
      sourceLanguage: 'ko',
      targetLanguages: ['en', 'ja', 'ko'],
      isFinal: true,
    }, undefined, 'http://localhost:3000/api/ios/v1.0.6/translate/finalize') as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.provider).toBe('openai')
    expect(json.sourceLanguage).toBe('ko')
    expect(json.sourceLanguagesMixed).toBe(false)
    expect(json.sourceTextHasForeignScript).toBe(false)
    expect(json.translations).toEqual({
      en: 'Hello',
      ja: 'こんにちは',
      ko: '안녕하세요',
    })

    const requestInit = fetchMock.mock.calls[0]?.[1] as RequestInit
    const body = JSON.parse(String(requestInit.body)) as {
      response_format?: Record<string, unknown>
    }
    expect(body.response_format).toEqual({
      type: 'json_schema',
      json_schema: {
        name: 'translate_finalize_response',
        strict: true,
        schema: {
          type: 'object',
          properties: {
            sourceLanguage: {
              type: 'string',
              description: 'Detected source language code. Use one of the requested codes when it matches; for Chinese always answer zh-CN or zh-TW, never zh.',
            },
            sourceLanguagesMixed: {
              type: 'boolean',
              description: 'Whether the current utterance meaningfully mixes multiple source languages.',
            },
            sourceTextHasForeignScript: {
              type: 'boolean',
              description: 'Whether the current utterance contains substantive foreign script for the detected source language.',
            },
            en: {
              type: 'string',
              description: 'Translated text for en.',
            },
            ja: {
              type: 'string',
              description: 'Translated text for ja.',
            },
            ko: {
              type: 'string',
              description: 'Translated text for ko.',
            },
          },
          required: [
            'sourceLanguage',
            'sourceLanguagesMixed',
            'sourceTextHasForeignScript',
            'en',
            'ja',
            'ko',
          ],
          additionalProperties: false,
        },
      },
    })
  })

  it('falls back to previous-state translations for non-final GPT-6 Luna provider errors', async () => {
    setAuthenticatedTranslationModel('gpt-6-luna')
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(
        JSON.stringify({
          error: {
            message: 'Provider returned error',
            code: 503,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ))

    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()
    process.env.OPENAI_API_KEY = 'test-openai-key'
    delete process.env.GEMINI_API_KEY

    const res = await POST(makeJsonRequest({
      text: '응',
      sourceLanguage: 'ko',
      targetLanguages: ['en', 'ja'],
      isFinal: false,
      currentTurnPreviousState: {
        sourceLanguage: 'ko',
        sourceText: '응',
        translations: {
          en: 'Yeah.',
          ja: 'うん。',
        },
      },
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.usedFallbackFromPreviousState).toBe(true)
    expect(json.translations).toEqual({
      en: 'Yeah.',
      ja: 'うん。',
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('falls back from GPT-6 Luna to Claude Haiku when OpenAI rejects the request', async () => {
    setAuthenticatedTranslationModel('gpt-6-luna')
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(
        JSON.stringify({ error: { message: 'Incorrect API key provided' } }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      ))
      .mockResolvedValueOnce(new Response(
        JSON.stringify({
          id: 'msg_1',
          type: 'message',
          role: 'assistant',
          model: 'claude-haiku-5-5',
          content: [{ type: 'text', text: '{"ko":"안녕하세요"}' }],
          stop_reason: 'end_turn',
          usage: { input_tokens: 10, output_tokens: 5 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ))

    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()
    process.env.OPENAI_API_KEY = 'test-openai-key'
    process.env.ANTHROPIC_API_KEY = 'test-anthropic-key'

    const res = await POST(makeJsonRequest({
      text: 'hello',
      sourceLanguage: 'en',
      targetLanguages: ['ko'],
      isFinal: true,
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.provider).toBe('claude')
    expect(json.translations).toEqual({ ko: '안녕하세요' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(mockGenerateContent).not.toHaveBeenCalled()
  })

  it('asks GPT-6 Luna once more with a longer wait when a final request times out', async () => {
    setAuthenticatedTranslationModel('gpt-6-luna')
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new DOMException('The operation was aborted due to timeout', 'TimeoutError'))
      .mockResolvedValueOnce(new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"ko":"오."}' }, finish_reason: 'stop' }],
          usage: {},
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ))
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout')

    vi.stubGlobal('fetch', fetchMock)
    try {
      const POST = await importRouteWithEnv()
      process.env.OPENAI_API_KEY = 'test-openai-key'
      process.env.ANTHROPIC_API_KEY = 'test-anthropic-key'

      const res = await POST(makeJsonRequest({
        text: 'Oh.',
        sourceLanguage: 'en',
        targetLanguages: ['ko'],
        isFinal: true,
      }) as never)
      const json = await res.json()

      expect(res.status).toBe(200)
      expect(json.provider).toBe('openai')
      expect(json.translations).toEqual({ ko: '오.' })
      expect(timeoutSpy).toHaveBeenNthCalledWith(1, 8_000)
      expect(timeoutSpy).toHaveBeenNthCalledWith(2, 12_000)
      expect(fetchMock).toHaveBeenCalledTimes(2)
      for (const call of fetchMock.mock.calls) expect(String(call[0])).toContain('api.openai.com')
    } finally {
      timeoutSpy.mockRestore()
    }
  })

  it('does not ask again when an interim request times out', async () => {
    setAuthenticatedTranslationModel('gpt-6-luna')
    const fetchMock = vi.fn()
      .mockRejectedValue(new DOMException('The operation was aborted due to timeout', 'TimeoutError'))

    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()
    process.env.OPENAI_API_KEY = 'test-openai-key'

    const res = await POST(makeJsonRequest({
      text: 'Oh',
      sourceLanguage: 'en',
      targetLanguages: ['ko'],
      isFinal: false,
      currentTurnPreviousState: { sourceLanguage: 'en', sourceText: 'Oh', translations: { ko: '오' } },
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.usedFallbackFromPreviousState).toBe(true)
    expect(json.translations).toEqual({ ko: '오' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('answers text with only punctuation marks without calling the model', async () => {
    setAuthenticatedTranslationModel('gpt-6-luna')
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()
    process.env.OPENAI_API_KEY = 'test-openai-key'

    const res = await POST(makeJsonRequest({
      text: ' 。',
      sourceLanguage: 'zh-CN',
      targetLanguages: ['en', 'ko'],
      isFinal: true,
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.translations).toEqual({ en: '。', ko: '。' })
    expect(json.provider).toBe('punctuation-only')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(mockGenerateContent).not.toHaveBeenCalled()
  })

  it('keeps a bubble as it is when only a punctuation mark follows its fixed part', async () => {
    setAuthenticatedTranslationModel('gpt-6-luna')
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()
    process.env.OPENAI_API_KEY = 'test-openai-key'

    const res = await POST(makeJsonRequest({
      text: '你好。',
      sourceLanguage: 'zh-CN',
      targetLanguages: ['en'],
      isFinal: true,
      bubbleTail: { translatedSource: '你好', translations: { en: 'Hello.' } },
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.translations).toEqual({ en: 'Hello.' })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(mockGenerateContent).not.toHaveBeenCalled()
  })

  it('falls back to the default model when the user has no stored translation model', async () => {
    mockGetServerSession.mockResolvedValue({
      user: {
        id: 'user_123',
        email: 'user@example.com',
      },
    })
    mockUserFindUnique.mockResolvedValue({
      translationModel: null,
    })
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"ko":"안녕하세요"}',
        usageMetadata: {},
      },
    })

    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()

    const res = await POST(makeJsonRequest({
      text: 'hello',
      sourceLanguage: 'en',
      targetLanguages: ['ko'],
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.provider).toBe('gemini')
    expect(json.model).toBe('gemini-3.5-flash-lite')
    expect(mockGenerateContent).toHaveBeenCalledTimes(1)
    expect(fetchMock).not.toHaveBeenCalled()
    const request = mockGenerateContent.mock.calls[0]?.[0] as { serviceTier?: string, contents?: unknown[] }
    expect(request.serviceTier).toBe('priority')
    expect(request.contents).toHaveLength(1)
    expect(readGeminiUserPrompt(0).length).toBeGreaterThan(0)
  })

  it('returns 400 when text is missing', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()

    const res = await POST(makeJsonRequest({
      text: '   ',
      sourceLanguage: 'en',
      targetLanguages: ['ko'],
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(400)
    expect(json).toEqual({ error: 'text is required' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('supports provider_empty fault mode for e2e fallback checks', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"ko":"정상 번역"}',
        usageMetadata: {},
      },
    })

    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()

    const res = await POST(makeJsonRequest({
      text: 'hello',
      sourceLanguage: 'en',
      targetLanguages: ['ko'],
      isFinal: false,
      __testFaultMode: 'provider_empty',
      currentTurnPreviousState: {
        sourceLanguage: 'en',
        sourceText: 'hello',
        translations: {
          ko: 'fallback-value',
        },
      },
    }, {
      'x-mingle-live-test': '1',
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.usedFallbackFromPreviousState).toBe(true)
    expect(json.translations).toEqual({ ko: 'fallback-value' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('supports target_miss fault mode for e2e fallback checks', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"ko":"정상 번역"}',
        usageMetadata: {},
      },
    })

    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()

    const res = await POST(makeJsonRequest({
      text: 'hello',
      sourceLanguage: 'en',
      targetLanguages: ['ko', 'ja'],
      isFinal: false,
      __testFaultMode: 'target_miss',
      currentTurnPreviousState: {
        sourceLanguage: 'en',
        sourceText: 'hello',
        translations: {
          ko: 'fallback-ko',
          ja: 'fallback-ja',
        },
      },
    }, {
      'x-mingle-live-test': '1',
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.usedFallbackFromPreviousState).toBe(true)
    expect(json.translations).toEqual({
      ko: 'fallback-ko',
      ja: 'fallback-ja',
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('does not reuse previous-state fallback for final requests', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '',
        usageMetadata: {},
      },
    })

    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()

    const res = await POST(makeJsonRequest({
      text: 'hello',
      sourceLanguage: 'en',
      targetLanguages: ['ko'],
      isFinal: true,
      currentTurnPreviousState: {
        sourceLanguage: 'en',
        sourceText: 'hello',
        translations: {
          ko: 'partial fallback...',
        },
      },
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(502)
    expect(json).toEqual({ error: 'empty_translation_response' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('does not log Gemini translation details when returning 502', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '',
        usageMetadata: {},
      },
    })

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    vi.resetModules()
    setGeminiTranslateEnv()
    const { POST } = await import('@/server/api/controllers/ios/v1.0.2/translate-finalize-controller').then((m) => ({ POST: m.postTranslateFinalizeForIosV1_0_2 }))

    try {
      const res = await POST(makeJsonRequest({
        text: 'hello',
        sourceLanguage: 'en',
        targetLanguages: ['ko'],
        isFinal: true,
      }, undefined, 'http://localhost:3000/api/ios/v1.0.2/translate/finalize') as never)
      const json = await res.json()

      expect(res.status).toBe(502)
      expect(json).toEqual({ error: 'empty_translation_response' })
      expect(consoleErrorSpy).not.toHaveBeenCalled()
      expect(fetchMock).not.toHaveBeenCalled()
    } finally {
      consoleErrorSpy.mockRestore()
    }
  })

  it('accepts canonicalized target language aliases in requests and model responses', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"fil":"Kamusta","iw":"שלום","zh-tw":"你好"}',
        usageMetadata: {},
      },
    })

    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()

    const res = await POST(makeJsonRequest({
      text: 'hello',
      sourceLanguage: 'en-US',
      targetLanguages: ['fil-PH', 'iw-IL', 'zh-TW'],
    }) as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.translations).toEqual({
      tl: 'Kamusta',
      he: 'שלום',
      'zh-TW': '你好',
    })

    const modelConfig = mockGetGenerativeModel.mock.calls[0]?.[0] as unknown as {
      generationConfig?: { responseSchema?: { required?: string[] } }
    }
    expect(modelConfig.generationConfig?.responseSchema?.required).toEqual(['tl', 'he', 'zh-TW'])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([
    {
      label: 'iOS v1.0.4',
      loadRoute: () => import('@/server/api/controllers/ios/v1.0.4/translate-finalize-controller').then((m) => ({ POST: m.postTranslateFinalizeForIosV1_0_4 })),
      url: 'http://localhost:3000/api/ios/v1.0.4/translate/finalize',
    },
    {
      label: 'Android v1.0.5',
      loadRoute: () => import('@/server/api/controllers/android/v1.0.5/translate-finalize-controller').then((m) => ({ POST: m.postTranslateFinalizeForAndroidV1_0_5 })),
      url: 'http://localhost:3000/api/android/v1.0.5/translate/finalize',
    },
    {
      label: 'Android v1.0.6',
      loadRoute: () => import('@/server/api/controllers/android/v1.0.6/translate-finalize-controller').then((m) => ({ POST: m.postTranslateFinalizeForAndroidV1_0_6 })),
      url: 'http://localhost:3000/api/android/v1.0.6/translate/finalize',
    },
    {
      label: 'Android v1.0.7',
      loadRoute: () => import('@/server/api/controllers/android/v1.0.7/translate-finalize-controller').then((m) => ({ POST: m.postTranslateFinalizeForAndroidV1_0_7 })),
      url: 'http://localhost:3000/api/android/v1.0.7/translate/finalize',
    },
    {
      label: 'Android v1.0.8',
      loadRoute: () => import('@/server/api/controllers/android/v1.0.8/translate-finalize-controller').then((m) => ({ POST: m.postTranslateFinalizeForAndroidV1_0_8 })),
      url: 'http://localhost:3000/api/android/v1.0.8/translate/finalize',
    },
    {
      label: 'Android v1.0.9',
      loadRoute: () => import('@/server/api/controllers/android/v1.0.9/translate-finalize-controller').then((m) => ({ POST: m.postTranslateFinalizeForAndroidV1_0_9 })),
      url: 'http://localhost:3000/api/android/v1.0.9/translate/finalize',
    },
    {
      label: 'Android v1.0.11',
      loadRoute: () => import('@/server/api/controllers/android/v1.0.11/translate-finalize-controller').then((m) => ({ POST: m.postTranslateFinalizeForAndroidV1_0_11 })),
      url: 'http://localhost:3000/api/android/v1.0.11/translate/finalize',
    },
    {
      label: 'iOS v1.0.6',
      loadRoute: () => import('@/server/api/controllers/ios/v1.0.6/translate-finalize-controller').then((m) => ({ POST: m.postTranslateFinalizeForIosV1_0_6 })),
      url: 'http://localhost:3000/api/ios/v1.0.6/translate/finalize',
    },
    {
      label: 'iOS v1.0.7',
      loadRoute: () => import('@/server/api/controllers/ios/v1.0.7/translate-finalize-controller').then((m) => ({ POST: m.postTranslateFinalizeForIosV1_0_7 })),
      url: 'http://localhost:3000/api/ios/v1.0.7/translate/finalize',
    },
    {
      label: 'iOS v1.0.8',
      loadRoute: () => import('@/server/api/controllers/ios/v1.0.8/translate-finalize-controller').then((m) => ({ POST: m.postTranslateFinalizeForIosV1_0_8 })),
      url: 'http://localhost:3000/api/ios/v1.0.8/translate/finalize',
    },
    {
      label: 'iOS v1.0.9',
      loadRoute: () => import('@/server/api/controllers/ios/v1.0.9/translate-finalize-controller').then((m) => ({ POST: m.postTranslateFinalizeForIosV1_0_9 })),
      url: 'http://localhost:3000/api/ios/v1.0.9/translate/finalize',
    },
    {
      label: 'iOS v1.0.11',
      loadRoute: () => import('@/server/api/controllers/ios/v1.0.11/translate-finalize-controller').then((m) => ({ POST: m.postTranslateFinalizeForIosV1_0_11 })),
      url: 'http://localhost:3000/api/ios/v1.0.11/translate/finalize',
    },
  ])('redetects final source language on $label routes and returns all selected languages', async ({ loadRoute, url }) => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"sourceLanguage":"ko","sourceLanguagesMixed":false,"sourceTextHasForeignScript":false,"ko":"안녕하세요","ja":"こんにちは","en":"Hello"}',
        usageMetadata: {
          promptTokenCount: 12,
          candidatesTokenCount: 18,
          totalTokenCount: 30,
        },
      },
    })

    const fetchMock = vi.fn()
    const consoleInfoSpy = vi.spyOn(console, 'info').mockImplementation(() => {})
    vi.stubGlobal('fetch', fetchMock)
    vi.resetModules()
    setGeminiTranslateEnv()
    const { POST } = await loadRoute()

    try {
      const res = await POST(makeJsonRequest({
        text: '안녕하세요',
        sourceLanguage: 'ja',
        targetLanguages: ['en', 'ja', 'ko'],
        isFinal: true,
      }, undefined, url) as never)
      const json = await res.json()

      expect(res.status).toBe(200)
      expect(json.sourceLanguage).toBe('ko')
      expect(json.sourceLanguagesMixed).toBe(false)
      expect(json.sourceTextHasForeignScript).toBe(false)
      expect(json.translations).toEqual({
        en: 'Hello',
        ja: 'こんにちは',
        ko: '안녕하세요',
      })

      const userPrompt = readGeminiUserPrompt(0)
      expect(userPrompt).toContain('language_hints=en, ja, ko')
      expect(userPrompt).toContain('sourceLanguage=ja')
      expect(userPrompt).not.toContain('detect_source_language=')
      expect(userPrompt).not.toContain('is_final=')
      expect(userPrompt).not.toContain('If is_final=no')

      const modelConfig = mockGetGenerativeModel.mock.calls[0]?.[0] as unknown as {
        systemInstruction?: string
        generationConfig?: { responseSchema?: { required?: string[] } }
      }
      expect(modelConfig.systemInstruction).toContain(
        'Treat language_hints as reference-only hints, not a constraint. If the current text clearly indicates a different source language, choose that language even when it is not included in language_hints.',
      )
      expect(modelConfig.systemInstruction).toContain(
        'Only if the provided sourceLanguage clearly seems wrong for the current text, replace it with the source language that best matches the current text.',
      )
      expect(modelConfig.systemInstruction).toContain(
        'choose that language even when it is not included in language_hints.',
      )
      expect(modelConfig.systemInstruction).toContain(
        'For example, if "료카이데스" is given sourceLanguage=ko, it should be corrected to Japanese because it is Korean script that phonetically represents Japanese speech.',
      )
      expect(modelConfig.systemInstruction).toContain(
        'Set sourceLanguagesMixed=true only when the current text itself meaningfully mixes two or more languages within the same utterance; otherwise set it to false. For example, in "そんな답답해서 죽겠다고 내가 진짜로.", sourceLanguagesMixed should be true.',
      )
      expect(modelConfig.systemInstruction).toContain(
        'Set sourceTextHasForeignScript=true only when the current text contains substantive non-source-language characters or script for the chosen sourceLanguage; otherwise set it to false. Ignore spaces, punctuation, and digits.',
      )
      expect(modelConfig.systemInstruction).toContain(
        'For example, in "そんな답답해서 죽겠다고 내가 진짜로.", sourceTextHasForeignScript should be true, and if sourceLanguage is Japanese, "료카이데스" should also set sourceTextHasForeignScript=true because it is written in Hangul rather than Japanese script.',
      )
      expect(modelConfig.systemInstruction).not.toContain(
        'Because is_final=yes in this mode, translate the full final text from scratch.',
      )
      expect(modelConfig.systemInstruction).toContain(
        'Each requested language code holds the ENTIRE current text written in that language. When the current text mixes languages, the sourceLanguage key holds the full rendering in the source language.',
      )
      expect(modelConfig.systemInstruction).toContain(
        'Simplified and Traditional Chinese characters are the same script: never set sourceTextHasForeignScript=true only because of Simplified/Traditional differences.',
      )
      expect(modelConfig.systemInstruction).not.toContain('Chinese language codes:')
      expect(modelConfig.generationConfig?.responseSchema?.required).toEqual([
        'sourceLanguage',
        'sourceLanguagesMixed',
        'sourceTextHasForeignScript',
        'en',
        'ja',
        'ko',
      ])
      expect(consoleInfoSpy).not.toHaveBeenCalled()
      expect(fetchMock).not.toHaveBeenCalled()
    } finally {
      consoleInfoSpy.mockRestore()
    }
  })

  it('accepts declared redetected source language without retry when source text is lightly rewritten', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{\n  "sourceLanguage": "ko",\n  "ko": "먼저 14년이 지났다는 것을",\n  "ja": "まず14年が経ったことを",\n  "en": "First, that 14 years have passed"\n}',
        usageMetadata: {},
      },
    })

    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    vi.resetModules()
    setGeminiTranslateEnv()
    const { POST } = await import('@/server/api/controllers/ios/v1.0.4/translate-finalize-controller').then((m) => ({ POST: m.postTranslateFinalizeForIosV1_0_4 }))

    try {
      const res = await POST(makeJsonRequest({
        text: '先に14年経ったことを',
        targetLanguages: ['ko', 'ja', 'en'],
        isFinal: true,
      }, undefined, 'http://localhost:3000/api/ios/v1.0.4/translate/finalize') as never)
      const json = await res.json()

      expect(res.status).toBe(200)
      expect(json.sourceLanguage).toBe('ko')
      expect(json.translations).toEqual({
        ko: '먼저 14년이 지났다는 것을',
        ja: 'まず14年が経ったことを',
        en: 'First, that 14 years have passed',
      })
      expect(mockGenerateContent).toHaveBeenCalledTimes(1)
      expect(fetchMock).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('does not ask for the utterance\'s own language when the recognizer labelled one language', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"sourceLanguage":"ko","sourceLanguagesMixed":false,"sourceTextHasForeignScript":false,"ja":"今日はいい天気ですね","en":"Nice weather today"}',
        usageMetadata: {},
      },
    })
    vi.resetModules()
    setGeminiTranslateEnv()
    const { POST } = await import('@/server/api/controllers/ios/v1.0.4/translate-finalize-controller').then((m) => ({ POST: m.postTranslateFinalizeForIosV1_0_4 }))

    const res = await POST(makeJsonRequest({
      text: '오늘 날씨 좋네요',
      sourceLanguage: 'ko',
      sttLanguages: ['ko'],
      targetLanguages: ['ko', 'ja', 'en'],
      isFinal: true,
    }, undefined, 'http://localhost:3000/api/ios/v1.0.4/translate/finalize') as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(mockGenerateContent).toHaveBeenCalledTimes(1)
    const prompt = JSON.stringify(mockGenerateContent.mock.calls[0])
    // Every room language stays a hint; only ja and en are asked for.
    expect(prompt).toContain('language_hints=ko, ja, en')
    const schema = JSON.stringify(mockGetGenerativeModel.mock.calls.at(-1))
    expect(schema).not.toContain('"required":["sourceLanguage","sourceLanguagesMixed","sourceTextHasForeignScript","ko"')
    expect(json.sourceLanguage).toBe('ko')
    expect(json.translations).toEqual({
      ko: '오늘 날씨 좋네요',
      ja: '今日はいい天気ですね',
      en: 'Nice weather today',
    })
  })

  it('asks again for every language when the model says a single-label utterance is mixed', async () => {
    mockGenerateContent
      .mockResolvedValueOnce({
        response: {
          text: () => '{"sourceLanguage":"ko","sourceLanguagesMixed":true,"sourceTextHasForeignScript":false,"ja":"lean","en":"lean"}',
          usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 10, totalTokenCount: 110 },
        },
      })
      .mockResolvedValueOnce({
        response: {
          text: () => '{"sourceLanguage":"ko","sourceLanguagesMixed":true,"sourceTextHasForeignScript":false,"ko":"정말 답답해서 죽겠다고","ja":"本当にもどかしくて死にそうだって","en":"I am so frustrated I could die"}',
          usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 30, totalTokenCount: 150 },
        },
      })
    vi.resetModules()
    setGeminiTranslateEnv()
    const { POST } = await import('@/server/api/controllers/ios/v1.0.4/translate-finalize-controller').then((m) => ({ POST: m.postTranslateFinalizeForIosV1_0_4 }))

    const res = await POST(makeJsonRequest({
      text: '손나 답답해서 죽겠다고',
      sourceLanguage: 'ko',
      sttLanguages: ['ko'],
      targetLanguages: ['ko', 'ja', 'en'],
      isFinal: true,
    }, undefined, 'http://localhost:3000/api/ios/v1.0.4/translate/finalize') as never)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(mockGenerateContent).toHaveBeenCalledTimes(2)
    expect(json.sourceLanguagesMixed).toBe(true)
    expect(json.translations).toEqual({
      ko: '정말 답답해서 죽겠다고',
      ja: '本当にもどかしくて死にそうだって',
      en: 'I am so frustrated I could die',
    })
  })

  it('asks for every language when the recognizer labelled two languages', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"sourceLanguage":"ko","sourceLanguagesMixed":false,"sourceTextHasForeignScript":false,"ko":"오늘 날씨 좋네요","ja":"今日はいい天気ですね","en":"Nice weather today"}',
        usageMetadata: {},
      },
    })
    vi.resetModules()
    setGeminiTranslateEnv()
    const { POST } = await import('@/server/api/controllers/ios/v1.0.4/translate-finalize-controller').then((m) => ({ POST: m.postTranslateFinalizeForIosV1_0_4 }))

    const res = await POST(makeJsonRequest({
      text: '오늘 날씨 좋네요',
      sourceLanguage: 'ko',
      sttLanguages: ['en', 'ko'],
      targetLanguages: ['ko', 'ja', 'en'],
      isFinal: true,
    }, undefined, 'http://localhost:3000/api/ios/v1.0.4/translate/finalize') as never)

    expect(res.status).toBe(200)
    expect(mockGenerateContent).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(mockGetGenerativeModel.mock.calls.at(-1))).toContain('"ko"')
  })

  it('keeps translations when the redetected source language is outside the selectable list', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"sourceLanguage":"uz","sourceLanguagesMixed":false,"sourceTextHasForeignScript":false,"ru":"Ладно, потом.","en":"Okay, later."}',
        usageMetadata: {},
      },
    })

    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    vi.resetModules()
    setGeminiTranslateEnv()
    const { POST } = await import('@/server/api/controllers/ios/v1.0.4/translate-finalize-controller').then((m) => ({ POST: m.postTranslateFinalizeForIosV1_0_4 }))

    try {
      const res = await POST(makeJsonRequest({
        text: "Sopib qo'yib, keyin.",
        sourceLanguage: 'unknown',
        targetLanguages: ['ru', 'en'],
        isFinal: true,
      }, undefined, 'http://localhost:3000/api/ios/v1.0.4/translate/finalize') as never)
      const json = await res.json()

      expect(res.status).toBe(200)
      expect(json.sourceLanguage).toBe('uz')
      expect(json.translations).toEqual({
        ru: 'Ладно, потом.',
        en: 'Okay, later.',
      })
      expect(mockGenerateContent).toHaveBeenCalledTimes(1)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('builds compact prompt with previous state first and no recent-turns section', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"sentence":"just before this hello","ko":"안녕하세요"}',
        usageMetadata: {},
      },
    })

    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()

    const res = await POST(makeJsonRequest({
      text: 'hello',
      sourceLanguage: 'en',
      targetLanguages: ['ko'],
      currentTurnPreviousState: {
        sourceLanguage: 'en',
        sourceText: 'hello-before',
        translations: {
          ko: '이전 번역',
        },
      },
      immediatePreviousTurn: {
        sourceLanguage: 'en',
        sourceText: 'just before this',
        translations: {
          ko: '직전 번역',
        },
        ageMs: 3000,
      },
      recentTurns: [
        {
          sourceLanguage: 'en',
          sourceText: 'old recent context should be ignored',
          translations: { ko: '무시됨' },
          ageMs: 2000,
        },
      ],
    }) as never)

    expect(res.status).toBe(200)
    // The joined sentence is asked for first and never comes back as a translation.
    expect((await res.json()).translations).toEqual({ ko: '안녕하세요' })

    const userPrompt = readGeminiUserPrompt(0)
    const immediateIndex = userPrompt.indexOf('Immediate previous turn (~3s ago):')

    expect(immediateIndex).toBeGreaterThanOrEqual(0)
    expect(userPrompt).not.toContain('Previous state of current turn:')
    expect(userPrompt).not.toContain('hello-before')
    expect(userPrompt).not.toContain('이전 번역')
    expect(userPrompt).not.toContain('Recent turns (last 10s):')
    expect(userPrompt).not.toContain('Context reliability:')
    expect(userPrompt).toContain('  Translations:')
    expect(userPrompt).not.toContain('old recent context should be ignored')

    const modelConfig = mockGetGenerativeModel.mock.calls[0]?.[0] as unknown as {
      systemInstruction?: string
      generationConfig?: { responseSchema?: { required?: string[] } }
    }
    expect(modelConfig.generationConfig?.responseSchema?.required).toEqual(['sentence', 'ko'])
    const { CONTINUED_SENTENCE_RULE } = await import('@/server/translation/translate-texts')
    expect(modelConfig.systemInstruction).toBe([
      'You are an expert live-conversation translator.',
      'Return ONLY strict JSON with keys exactly matching target language codes.',
      'No explanations, no markdown, no extra keys.',
      'Always translate the ENTIRE current text for each target language.',
      'Never return only a suffix, delta or patch of the current text.',
      CONTINUED_SENTENCE_RULE,
      'If is_final=yes, translate the full final text from scratch, not an incremental update.',
    ].join('\n'))
  })

  it('omits immediate previous turn when age exceeds 5 seconds', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"ko":"안녕하세요"}',
        usageMetadata: {},
      },
    })

    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()

    const res = await POST(makeJsonRequest({
      text: 'hello',
      sourceLanguage: 'en',
      targetLanguages: ['ko'],
      immediatePreviousTurn: {
        sourceLanguage: 'en',
        sourceText: 'too old turn',
        translations: {
          ko: '오래된 턴',
        },
        ageMs: 6001,
      },
    }) as never)

    expect(res.status).toBe(200)

    const userPrompt = readGeminiUserPrompt(0)
    expect(userPrompt).not.toContain('Immediate previous turn')
  })

  it('omits immediate previous turn when ageMs is missing', async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () => '{"ko":"안녕하세요"}',
        usageMetadata: {},
      },
    })

    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const POST = await importRouteWithEnv()

    const res = await POST(makeJsonRequest({
      text: 'hello',
      sourceLanguage: 'en',
      targetLanguages: ['ko'],
      immediatePreviousTurn: {
        sourceLanguage: 'en',
        sourceText: 'turn without age',
        translations: {
          ko: 'age 없는 턴',
        },
      },
    }) as never)

    expect(res.status).toBe(200)

    const userPrompt = readGeminiUserPrompt(0)
    expect(userPrompt).not.toContain('Immediate previous turn')
    expect(userPrompt).not.toContain('turn without age')
  })

  describe('Chinese variants', () => {
    const simplifiedText = '这个问题很难'

    async function loadRedetectRoute() {
      vi.resetModules()
      setGeminiTranslateEnv()
      const { POST } = await import('@/server/api/controllers/ios/v1.0.6/translate-finalize-controller').then((m) => ({ POST: m.postTranslateFinalizeForIosV1_0_6 }))
      return POST
    }

    const redetectUrl = 'http://localhost:3000/api/ios/v1.0.6/translate/finalize'

    it('fills the sibling variant by conversion when the model copies the Chinese source', async () => {
      const { localizeChineseText } = await import('@/server/chinese-script-conversion')
      mockGenerateContent.mockResolvedValue({
        response: {
          text: () => JSON.stringify({
            sourceLanguage: 'Chinese',
            sourceLanguagesMixed: false,
            sourceTextHasForeignScript: false,
            'zh-CN': simplifiedText,
            'zh-TW': simplifiedText,
            en: 'This problem is hard',
          }),
          usageMetadata: {},
        },
      })
      vi.stubGlobal('fetch', vi.fn())
      const POST = await loadRedetectRoute()

      const res = await POST(makeJsonRequest({
        text: simplifiedText,
        sourceLanguage: 'zh-CN',
        targetLanguages: ['zh-CN', 'zh-TW', 'en'],
        isFinal: true,
      }, undefined, redetectUrl) as never)
      const json = await res.json()

      expect(res.status).toBe(200)
      expect(json.sourceLanguage).toBe('zh-CN')
      expect(json.sourceDisplayText).toBeUndefined()
      expect(json.translations).toEqual({
        'zh-CN': simplifiedText,
        'zh-TW': localizeChineseText(simplifiedText, 'zh-TW'),
        en: 'This problem is hard',
      })
      expect(json.translations['zh-TW']).not.toBe(simplifiedText)

      const modelConfig = mockGetGenerativeModel.mock.calls[0]?.[0] as unknown as {
        systemInstruction?: string
        generationConfig?: { responseSchema?: { properties?: Record<string, { description?: string }> } }
      }
      expect(modelConfig.systemInstruction).toContain(
        'Chinese language codes: zh-CN = Simplified Chinese as used in mainland China (simplified characters only); zh-TW = Traditional Chinese as used in Taiwan (traditional characters and Taiwan wording, never simplified characters). zh-CN and zh-TW are different targets.',
      )
      const properties = modelConfig.generationConfig?.responseSchema?.properties || {}
      expect(properties['zh-TW']?.description).toContain('Traditional Chinese as used in Taiwan')
      expect(properties['zh-CN']?.description).toContain('Simplified Chinese as used in mainland China')
      expect(properties.en?.description).toBe('Translated text in English.')
      expect(properties.sourceLanguage?.description).toContain('never zh')
    })

    it('resolves a generic model zh from the room variant and returns the source in its script', async () => {
      const { convertChineseScript } = await import('@/server/chinese-script-conversion')
      mockGenerateContent.mockResolvedValue({
        response: {
          text: () => JSON.stringify({
            sourceLanguage: 'zh',
            sourceLanguagesMixed: false,
            sourceTextHasForeignScript: false,
            ko: '이 문제는 어렵다',
          }),
          usageMetadata: {},
        },
      })
      vi.stubGlobal('fetch', vi.fn())
      const POST = await loadRedetectRoute()

      const res = await POST(makeJsonRequest({
        text: simplifiedText,
        targetLanguages: ['zh-TW', 'ko'],
        isFinal: true,
      }, undefined, redetectUrl) as never)
      const json = await res.json()

      expect(res.status).toBe(200)
      expect(json.sourceLanguage).toBe('zh-TW')
      expect(json.sourceDisplayText).toBe(convertChineseScript(simplifiedText, 'zh-TW'))
      expect(json.translations).toEqual({
        ko: '이 문제는 어렵다',
      })
    })

    it('uses the request variant hint when the model only says Chinese', async () => {
      const { localizeChineseText } = await import('@/server/chinese-script-conversion')
      mockGenerateContent.mockResolvedValue({
        response: {
          text: () => JSON.stringify({
            sourceLanguage: 'Mandarin',
            sourceLanguagesMixed: false,
            sourceTextHasForeignScript: false,
            'zh-TW': simplifiedText,
            ko: '이 문제는 어렵다',
          }),
          usageMetadata: {},
        },
      })
      vi.stubGlobal('fetch', vi.fn())
      const POST = await loadRedetectRoute()

      const res = await POST(makeJsonRequest({
        text: simplifiedText,
        sourceLanguage: 'zh-TW',
        targetLanguages: ['zh-CN', 'zh-TW', 'ko'],
        isFinal: true,
      }, undefined, redetectUrl) as never)
      const json = await res.json()

      expect(res.status).toBe(200)
      expect(json.sourceLanguage).toBe('zh-TW')
      expect(json.sourceDisplayText).toBeTruthy()
      expect(json.translations['zh-CN']).toBe(localizeChineseText(json.translations['zh-TW'], 'zh-CN'))
      expect(json.translations['zh-TW']).not.toBe(simplifiedText)
      expect(json.translations.ko).toBe('이 문제는 어렵다')
    })

    it('fixes a wrong-script variant for a non-Chinese source', async () => {
      const { convertChineseScript } = await import('@/server/chinese-script-conversion')
      mockGenerateContent.mockResolvedValue({
        response: {
          text: () => JSON.stringify({ 'zh-CN': simplifiedText, 'zh-TW': simplifiedText }),
          usageMetadata: {},
        },
      })
      vi.stubGlobal('fetch', vi.fn())
      const POST = await importRouteWithEnv()

      const res = await POST(makeJsonRequest({
        text: '이 문제는 어렵다',
        sourceLanguage: 'ko',
        targetLanguages: ['zh-CN', 'zh-TW'],
        isFinal: true,
      }) as never)
      const json = await res.json()

      expect(res.status).toBe(200)
      expect(json.sourceLanguage).toBeUndefined()
      expect(json.sourceDisplayText).toBeUndefined()
      expect(json.translations).toEqual({
        'zh-CN': simplifiedText,
        'zh-TW': convertChineseScript(simplifiedText, 'zh-TW'),
      })
    })

    it('converts the source for an omitted sibling variant on non-redetect requests', async () => {
      const { localizeChineseText } = await import('@/server/chinese-script-conversion')
      mockGenerateContent.mockResolvedValue({
        response: {
          text: () => JSON.stringify({ en: 'This problem is hard' }),
          usageMetadata: {},
        },
      })
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      vi.stubGlobal('fetch', vi.fn())
      const POST = await importRouteWithEnv()

      try {
        const res = await POST(makeJsonRequest({
          text: simplifiedText,
          sourceLanguage: 'zh-CN',
          targetLanguages: ['zh-CN', 'zh-TW', 'en'],
          isFinal: true,
        }) as never)
        const json = await res.json()

        expect(res.status).toBe(200)
        expect(json.translations).toEqual({
          'zh-TW': localizeChineseText(simplifiedText, 'zh-TW'),
          en: 'This problem is hard',
        })
        expect(consoleErrorSpy).not.toHaveBeenCalled()
        const modelConfig = mockGetGenerativeModel.mock.calls[0]?.[0] as unknown as {
          generationConfig?: { responseSchema?: { required?: string[] } }
          systemInstruction?: string
        }
        expect(modelConfig.generationConfig?.responseSchema?.required).toEqual(['zh-TW', 'en'])
        expect(modelConfig.systemInstruction).toContain('Chinese language codes:')
      } finally {
        consoleErrorSpy.mockRestore()
      }
    })
  })
})
