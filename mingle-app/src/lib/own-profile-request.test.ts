import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchOwnProfile } from './own-profile-request'

afterEach(() => vi.unstubAllGlobals())

describe('fetchOwnProfile', () => {
  it('sends one request for those who ask together, and everyone can read the answer', async () => {
    const send = vi.fn(async () => new Response(JSON.stringify({ name: '남' }), { status: 200 }))
    vi.stubGlobal('fetch', send)
    const answers = await Promise.all([fetchOwnProfile(), fetchOwnProfile(), fetchOwnProfile()])
    expect(send).toHaveBeenCalledTimes(1)
    expect(await Promise.all(answers.map((answer) => answer.json()))).toEqual(Array(3).fill({ name: '남' }))
  })

  it('asks again afterwards, also after a failure', async () => {
    const send = vi.fn()
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockImplementation(async () => new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', send)
    await expect(fetchOwnProfile()).rejects.toThrow('offline')
    expect((await fetchOwnProfile()).ok).toBe(true)
    await fetchOwnProfile()
    expect(send).toHaveBeenCalledTimes(3)
  })
})
