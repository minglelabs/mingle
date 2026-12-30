import sharp from 'sharp'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { describePostPhotos, resetPostPhotoDescriptions } from '@/server/operator-comments/describe-photo'
import { classifyReferencePhoto } from '@/server/reference-library/classify'
import { openaiChat } from './openai-chat'

vi.mock('@/lib/prisma', () => ({ prisma: { postImage: { findMany: async () => [] } } }))
vi.mock('@/server/posts/post-image-storage', () => ({ getPostImage: vi.fn() }))

const answer = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 })
const photo = () => sharp({ create: { width: 12, height: 8, channels: 3, background: '#4a7' } }).png().toBuffer()
const sent = (fetchMock: ReturnType<typeof vi.fn>) => JSON.parse(fetchMock.mock.calls[0][1].body)

describe('photos shown to GPT', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); resetPostPhotoDescriptions() })

  it('sends the photos before the text, and text alone as a plain string', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'test')
    const fetchMock = vi.fn(async () => answer('ok'))
    await openaiChat({ system: 's', user: 'The photo.', photos: [Buffer.from('jpeg')], timeoutMs: 1000 }, fetchMock as never)
    expect(sent(fetchMock).messages[1].content).toEqual([
      { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${Buffer.from('jpeg').toString('base64')}` } },
      { type: 'text', text: 'The photo.' },
    ])
    const plain = vi.fn(async () => answer('ok'))
    await openaiChat({ system: 's', user: 'hi', timeoutMs: 1000 }, plain as never)
    expect(sent(plain).messages[1].content).toBe('hi')
  })

  it('describes a post photo and tags a reference photo on GPT-6 Luna', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'test')
    const describeFetch = vi.fn(async () => answer('A green square.'))
    vi.stubGlobal('fetch', describeFetch)
    expect(await describePostPhotos({ id: 'p1', imageObjectKey: 'k' }, { load: photo })).toBe('A green square.')
    expect(sent(describeFetch).model).toBe('gpt-6-luna')
    const tagFetch = vi.fn(async () => answer('{"kind":"thing","gender":null,"summary":"A green square.","attributes":{"style":"photo"}}'))
    vi.stubGlobal('fetch', tagFetch)
    expect(await classifyReferencePhoto(await photo())).toMatchObject({ kind: 'thing', gender: null, attributes: { style: 'photo' } })
    expect(sent(tagFetch)).toMatchObject({ model: 'gpt-6-luna', response_format: { type: 'json_object' } })
  })
})
