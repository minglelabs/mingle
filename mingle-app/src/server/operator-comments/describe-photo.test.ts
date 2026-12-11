import { beforeEach, describe, expect, it, vi } from 'vitest'

const findMany = vi.fn()
vi.mock('@/lib/prisma', () => ({ prisma: { postImage: { findMany: (...args: unknown[]) => findMany(...args) } } }))
vi.mock('@/server/llm/generate-json', () => ({ OPERATOR_TEXT_OPUS_UNTIL: new Date('2027-01-10T00:00:00+09:00'), operatorTextModel: () => 'claude-haiku-5-5', OPERATOR_POST_TEXT_MODEL: 'claude-opus-5-5', OPERATOR_TEXT_MODEL: 'claude-haiku-5-5', resolveJsonProvider: () => 'gemini', extractJsonText: (t: string) => t, generateJson: vi.fn() }))
vi.mock('@/server/posts/post-image-storage', () => ({ getPostImage: vi.fn(async () => { throw new Error('no storage in tests') }) }))

import { cleanPhotoDescription, describePostPhotos, MAX_DESCRIBED_PHOTOS, resetPostPhotoDescriptions } from './describe-photo'
import { generateOperatorComment, PHOTO_RULE, buildCommentInstructions } from './generate'

const commenter = { id: 'op1', name: 'Thao', bio: null, age: 22, city: 'Da Nang', country: 'VN', language: 'vi', learning: [], gender: 'female' as const }

describe('a post photo described for the comment writer', () => {
  beforeEach(() => {
    resetPostPhotoDescriptions()
    findMany.mockReset()
    findMany.mockResolvedValue([])
  })

  it('is null for a post with no photo, without looking anything up', async () => {
    const describe = vi.fn()
    expect(await describePostPhotos({ id: 'p0', imageObjectKey: null }, { describe })).toBeNull()
    expect(describe).not.toHaveBeenCalled()
    expect(findMany).not.toHaveBeenCalled()
  })

  it('shows the cover and the next photos, at most three, and keeps the answer for the post', async () => {
    findMany.mockResolvedValue([{ imageObjectKey: 'cover' }, { imageObjectKey: 'b' }, { imageObjectKey: 'c' }, { imageObjectKey: 'd' }])
    const load = vi.fn(async (key: string) => new TextEncoder().encode(key))
    const describe = vi.fn(async () => '  A full cup of iced coffee\n on a cafe table.  ')
    const post = { id: 'p1', imageObjectKey: 'cover' }
    expect(await describePostPhotos(post, { describe, load })).toBe('A full cup of iced coffee on a cafe table.')
    expect(load.mock.calls.map((call) => call[0])).toEqual(['cover', 'b', 'c'])
    expect((describe.mock.calls[0] as unknown as [Buffer[]])[0]).toHaveLength(MAX_DESCRIBED_PHOTOS)
    expect(await describePostPhotos(post, { describe, load })).toBe('A full cup of iced coffee on a cafe table.')
    expect(describe).toHaveBeenCalledTimes(1)
  })

  it('never throws: an unreadable photo or a failed call is null and is tried again next time', async () => {
    const post = { id: 'p2', imageObjectKey: 'cover' }
    expect(await describePostPhotos(post, { describe: vi.fn(), load: async () => { throw new Error('gone') } })).toBeNull()
    const load = async () => new Uint8Array([1])
    expect(await describePostPhotos(post, { describe: async () => { throw new Error('down') }, load })).toBeNull()
    expect(await describePostPhotos(post, { describe: async () => 'A box of donuts.', load })).toBe('A box of donuts.')
  })

  it('cuts a long description', () => {
    expect(cleanPhotoDescription('   ')).toBeNull()
    expect(Array.from(cleanPhotoDescription('a'.repeat(2000)) ?? '')).toHaveLength(900)
  })
})

describe('what the comment writer is told about the photo', () => {
  it('passes the description, and marks a photo nobody described as unseen instead of an empty post', async () => {
    const generate = vi.fn(async () => ({ text: 'ngon quá' }))
    await generateOperatorComment({ commenter, post: { text: '', language: null, photo: 'A box of donuts.', hasPhoto: true }, existingComments: [], generate: generate as never })
    await generateOperatorComment({ commenter, post: { text: '', language: null, photo: null, hasPhoto: true }, existingComments: [], generate: generate as never })
    await generateOperatorComment({ commenter, post: { text: 'hi', language: 'en' }, existingComments: [], generate: generate as never })
    const posts = generate.mock.calls.map((call) => (call as unknown as [{ input: { post: { photo: string | null; photoUnseen: boolean } } }])[0].input.post)
    expect(posts[0]).toMatchObject({ photo: 'A box of donuts.', photoUnseen: false })
    expect(posts[1]).toMatchObject({ photo: null, photoUnseen: true })
    expect(posts[2]).toMatchObject({ photo: null, photoUnseen: false })
  })

  it('forbids asking what the photo shows and calling a photo post empty, for comments and replies', () => {
    for (const reply of [false, true]) expect(buildCommentInstructions('ja', reply)).toContain(PHOTO_RULE)
    expect(PHOTO_RULE).toMatch(/never call the post empty or blank/)
    expect(PHOTO_RULE).toMatch(/Never ask what the photo already shows/)
  })
})
