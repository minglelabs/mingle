import { describe, expect, it, vi } from 'vitest'
import { createKeptPhotos } from './kept-photos'

const photo = (size: number, fill = 1) => new Uint8Array(size).fill(fill)

describe('createKeptPhotos', () => {
  it('asks the store once for a photo', async () => {
    const kept = createKeptPhotos(1000)
    const load = vi.fn(async () => photo(100))
    expect(await kept.get('a', load)).toEqual(photo(100))
    expect(await kept.get('a', load)).toEqual(photo(100))
    expect(load).toHaveBeenCalledTimes(1)
    expect(kept.bytes()).toBe(100)
  })

  it('shares one trip among readers who ask at the same time', async () => {
    const kept = createKeptPhotos(1000)
    let finish: (value: Uint8Array) => void = () => undefined
    const load = vi.fn(() => new Promise<Uint8Array>((resolve) => { finish = resolve }))
    const both = Promise.all([kept.get('a', load), kept.get('a', load)])
    finish(photo(10))
    await both
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('drops the photo asked for longest ago when it is full', async () => {
    const kept = createKeptPhotos(800)
    for (const key of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) await kept.get(key, async () => photo(100))
    await kept.get('a', async () => photo(100)) // asked for again: the last to go
    await kept.get('i', async () => photo(100))
    expect(kept.bytes()).toBe(800)
    const again = vi.fn(async () => photo(100))
    await kept.get('a', again)
    expect(again).not.toHaveBeenCalled()
    await kept.get('b', again)
    expect(again).toHaveBeenCalledTimes(1)
  })

  it('passes a very large photo on without keeping it', async () => {
    const kept = createKeptPhotos(800)
    expect((await kept.get('big', async () => photo(500))).byteLength).toBe(500)
    expect(kept.bytes()).toBe(0)
  })

  it('does not keep a failure, nor a photo deleted while it was on its way', async () => {
    const kept = createKeptPhotos(800)
    await expect(kept.get('a', async () => { throw new Error('image_not_found') })).rejects.toThrow('image_not_found')
    expect(await kept.get('a', async () => photo(10))).toEqual(photo(10))
    let finish: (value: Uint8Array) => void = () => undefined
    const slow = kept.get('b', () => new Promise<Uint8Array>((resolve) => { finish = resolve }))
    kept.forget('b')
    finish(photo(20))
    await slow
    expect(kept.bytes()).toBe(10)
    kept.forget('a')
    expect(kept.bytes()).toBe(0)
  })
})
