import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  session: vi.fn(), key: vi.fn(), enabled: vi.fn(), read: vi.fn(), job: vi.fn(), translate: vi.fn(), limit: vi.fn(), after: vi.fn(),
}))
vi.mock('next/server', async importOriginal => ({ ...await importOriginal<typeof import('next/server')>(), after: m.after }))
vi.mock('next-auth', () => ({ getServerSession: m.session }))
vi.mock('@/lib/auth-options', () => ({ getAuthOptions: () => ({}) }))
vi.mock('@/server/posts/post-image-access', () => ({ findReadablePostImageKey: m.key }))
vi.mock('@/server/rate-limit/rate-limit', () => ({ rateLimitGuard: m.limit }))
vi.mock('@/server/conversation-image-text', () => ({
  isConversationImageTextEnabled: m.enabled,
  readPostImageTextState: m.read,
  runPostImageTextJob: m.job,
  runPostImageTextTranslations: m.translate,
}))

import { GET } from './route'

const get = (query: string) => GET(new NextRequest(`http://localhost/api/posts/p1/image-text${query}`), { params: Promise.resolve({ postId: 'p1' }) })
const pending = { status: 'pending', blocks: [], translations: [], retryAfterMs: 1500 }

beforeEach(() => {
  vi.resetAllMocks()
  m.session.mockResolvedValue({ user: { id: 'u1' } })
  m.key.mockResolvedValue('post-images/a/1.jpg')
  m.enabled.mockReturnValue(true)
  m.limit.mockReturnValue(null)
  m.after.mockImplementation((task: () => unknown) => { void task() })
  m.read.mockResolvedValue({ response: pending, runImageJob: true, translateLanguages: [] })
})

describe('GET /posts/{postId}/image-text', () => {
  it('starts reading an unread photo in the viewer language', async () => {
    const response = await get('?index=2&languages=ko')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual(pending)
    expect(m.key).toHaveBeenCalledWith('p1', 'u1', '2')
    expect(m.job).toHaveBeenCalledWith({ imageKey: 'post-images/a/1.jpg', postId: 'p1', languages: ['ko'] })
  })

  it('a photo already read only gets the missing language', async () => {
    m.read.mockResolvedValue({ response: pending, runImageJob: false, translateLanguages: ['ja'] })
    await get('?languages=ja')
    expect(m.translate).toHaveBeenCalledWith({ imageKey: 'post-images/a/1.jpg', languages: ['ja'] })
    expect(m.job).not.toHaveBeenCalled()
  })

  it('a stored result starts nothing and is not limited', async () => {
    m.read.mockResolvedValue({ response: { status: 'empty', blocks: [], translations: [] }, runImageJob: false, translateLanguages: [] })
    expect((await get('?languages=ko')).status).toBe(200)
    expect(m.after).not.toHaveBeenCalled()
    expect(m.limit).not.toHaveBeenCalled()
  })

  it('refuses a signed-out viewer, a photo they may not see, and a missing language', async () => {
    expect((await get('')).status).toBe(400)
    m.key.mockResolvedValue(null)
    expect((await get('?languages=ko')).status).toBe(404)
    m.session.mockResolvedValue(null)
    expect((await get('?languages=ko')).status).toBe(401)
    expect(m.after).not.toHaveBeenCalled()
  })

  it('answers disabled when the feature is off, and starts nothing over the limit', async () => {
    m.limit.mockReturnValue(new Response(null, { status: 429 }))
    expect((await get('?languages=ko')).status).toBe(429)
    expect(m.after).not.toHaveBeenCalled()
    m.enabled.mockReturnValue(false)
    expect((await (await get('?languages=ko')).json()).status).toBe('disabled')
  })
})
