import sharp from 'sharp'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ list: vi.fn(), claim: vi.fn(), mark: vi.fn(async () => {}), load: vi.fn(), persona: vi.fn(), draw: vi.fn(), put: vi.fn() }))

vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: vi.fn(async () => ({ image: null, locationCity: 'Osaka', locationCountry: 'JP', operatorAccount: { avatarSpec: { category: 'face', subtype: 'selfie' } } })) },
    operatorAccount: { findUnique: vi.fn(async () => null) },
    operatorPostReserve: { findFirst: vi.fn(async () => null) },
  },
}))
vi.mock('@/server/reference-library/library', async (original) => ({
  ...(await original<typeof import('@/server/reference-library/library')>()),
  listReferencePhotos: m.list, claimReferencePhoto: m.claim, markReferenceImage: m.mark, loadReferenceBytes: m.load,
}))
vi.mock('@/server/operator-avatars/generate', () => ({ loadAvatarPersona: m.persona, requestAvatarImage: m.draw, SEEDREAM_IMAGE_MODEL: 'seedream' }))
vi.mock('@/server/posts/post-image-storage', () => ({ putPostImage: m.put, getPostImage: vi.fn() }))

import { drawReservePostImage } from './post-image'

const photo = async (width: number, height: number) => ({ bytes: await sharp({ create: { width, height, channels: 3, background: '#888888' } }).jpeg().toBuffer(), mimeType: 'image/jpeg' })

beforeEach(async () => {
  vi.clearAllMocks()
  m.persona.mockResolvedValue({ gender: 'female', age: 25, country: 'JP', city: 'Osaka', languages: ['ja'], bio: null })
  m.draw.mockResolvedValue({ ok: true, bytes: (await photo(30, 40)).bytes, model: 'x' })
  m.load.mockResolvedValue(await photo(30, 40))
})

describe('a redraw from the photo the post has now', () => {
  it('attaches that photo, keeps the face and lets the feedback decide what changes', async () => {
    const current = await photo(30, 40)
    const drawn = await drawReservePostImage('op1', '[self] a selfie', undefined, { postText: '雨の日' }, { current, feedback: '배경이랑 옷차림 아예 바꿔서' })
    expect(drawn).not.toBeNull()
    expect(drawn?.photoDescription).toBeUndefined()
    const [prompt, options] = m.draw.mock.calls[0]
    expect(options.reference).toBe(current)
    expect(prompt).toContain('exactly the same face')
    expect(prompt).toContain('wins over every other line: 배경이랑 옷차림 아예 바꿔서')
    expect(prompt).toContain('雨の日')
    expect(m.claim).not.toHaveBeenCalled()
  })

  it('without feedback is another shot of the same moment, and a hidden face stays hidden', async () => {
    await drawReservePostImage('op1', '[self_back] walking away', undefined, {}, { current: await photo(30, 40) })
    const prompt = m.draw.mock.calls[0][0]
    expect(prompt).toContain('Another shot from the same moment')
    expect(prompt).toContain('must stay hidden')
  })

  it('sits left of a photo staff attached to the feedback', async () => {
    await drawReservePostImage('op1', '[self] a selfie', await photo(80, 40), {}, { current: await photo(40, 40), feedback: '이 옷으로' })
    const [prompt, options] = m.draw.mock.calls[0]
    expect(prompt).toContain('LEFT: the photo this post has now')
    expect((await sharp(options.reference.bytes).metadata()).width).toBe(1024 + 24 + 2048)
  })
})

describe('a redraw from a library photo with feedback', () => {
  const library = { id: 'lib', objectKey: 'lib.jpg', kind: 'thing', gender: null, attributes: null, summary: 'A handwritten notebook page.', note: null, usedBy: null }

  it('puts the feedback above keeping the photo as it is, and tells the text writer', async () => {
    m.claim.mockResolvedValue(library)
    const drawn = await drawReservePostImage('op1', '[scene] a notebook', undefined, {}, { fromLibrary: true, feedback: '밤 분위기로' })
    expect(m.draw.mock.calls[0][0]).toContain('wins over every line above; only what it does not mention stays as in the attached photo: 밤 분위기로')
    expect(drawn?.photoDescription).toContain('밤 분위기로')
  })

  it('still takes a writing photo as it is when staff wrote nothing', async () => {
    m.claim.mockResolvedValue(library)
    await drawReservePostImage('op1', '[scene] a notebook', undefined, {}, { fromLibrary: true })
    expect(m.draw).not.toHaveBeenCalled()
  })
})
