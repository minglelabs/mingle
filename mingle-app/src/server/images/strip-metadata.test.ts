import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { stripImageMetadata } from './strip-metadata'

// Owner, 2026-12-03: every operator-tool photo goes through their strip_meta.py steps.
describe('stripImageMetadata', () => {
  it('turns the photo upright and drops every piece of metadata', async () => {
    const tagged = await sharp({ create: { width: 40, height: 20, channels: 3, background: '#ff0000' } })
      .jpeg()
      .withMetadata({ orientation: 6, exif: { IFD0: { Copyright: 'c2pa-test', Software: 'ChatGPT' } } })
      .toBuffer()
    const clean = await stripImageMetadata(tagged)
    const meta = await sharp(clean.data).metadata()
    expect(meta.format).toBe('jpeg')
    expect([clean.width, clean.height]).toEqual([20, 40])
    expect([meta.width, meta.height]).toEqual([20, 40])
    expect(meta.exif).toBeUndefined()
    expect(meta.xmp).toBeUndefined()
    expect(meta.iptc).toBeUndefined()
    expect(meta.icc).toBeUndefined()
    expect(meta.orientation).toBeUndefined()
    expect(meta.chromaSubsampling).toBe('4:4:4')
  })

  it('puts a transparent PNG on white', async () => {
    const png = await sharp({ create: { width: 4, height: 4, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer()
    const clean = await stripImageMetadata(png)
    const { data } = await sharp(clean.data).raw().toBuffer({ resolveWithObject: true })
    expect(data[0]).toBeGreaterThan(240)
  })
})
