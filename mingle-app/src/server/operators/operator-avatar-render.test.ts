import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { renderOperatorAvatar } from './operator-avatar'

// Owner, 2026-12-03: a tall photo-booth strip lost its bottom row to the square crop.
describe('operator profile photo render', () => {
  it('keeps a tall 3:4 picture whole instead of cropping it square', async () => {
    const tall = await sharp({ create: { width: 768, height: 1024, channels: 3, background: '#888888' } }).png().toBuffer()
    const meta = await sharp(await renderOperatorAvatar(tall)).metadata()
    expect(meta.format).toBe('jpeg')
    expect(meta.width).toBe(1024)
    expect(meta.height).toBe(1365)
  })

  it('leaves a square picture square', async () => {
    const square = await sharp({ create: { width: 1024, height: 1024, channels: 3, background: '#888888' } }).png().toBuffer()
    const meta = await sharp(await renderOperatorAvatar(square)).metadata()
    expect([meta.width, meta.height]).toEqual([1024, 1024])
  })
})
