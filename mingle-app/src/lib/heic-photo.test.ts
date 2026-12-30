import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { isHeicHeader, jpegFromHeic, MAX_HEIC_BYTES } from '@/lib/heic-photo'

const head = (brand: string) => new Uint8Array([0, 0, 0, 24, ...[...`ftyp${brand}`].map((c) => c.charCodeAt(0)), 0, 0])
const read = (path: string) => readFileSync(join(__dirname, path), 'utf8')

describe('photos saved as HEIC', () => {
  it('knows one by its first bytes, whatever its type or name says', () => {
    for (const brand of ['heic', 'heix', 'mif1']) expect(isHeicHeader(head(brand))).toBe(true)
    for (const brand of ['avif', 'isom', 'mp42']) expect(isHeicHeader(head(brand))).toBe(false)
    expect(isHeicHeader(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(false)
  })

  it('leaves other photos, broken ones and far too large ones alone', async () => {
    expect(await jpegFromHeic(new File([new Uint8Array(40)], 'a.jpg', { type: 'image/jpeg' }))).toBeNull()
    expect(await jpegFromHeic(new File([head('heic')], 'a.heic', { type: 'image/heic' }))).toBeNull()
    expect(await jpegFromHeic({ size: MAX_HEIC_BYTES + 1 } as File)).toBeNull()
  })

  it('is tried wherever a photo is picked, and the decoder is loaded only then', () => {
    for (const path of ['pending-profile-extras.ts', '../components/compose/compose-image.ts', '../components/profile-image-cropper.tsx']) {
      expect(read(path)).toContain('await jpegFromHeic(')
    }
    expect(read('heic-photo.ts')).toContain('await import("heic-convert/browser")')
    expect(read('heic-photo.ts')).not.toMatch(/^import .*heic-convert/m)
  })
})
