import sharp from 'sharp'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { contrastLines, describeReferenceForContrast } from './reference-contrast'

describe('reference contrast', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('asks the new photo to change every listed point, accessories left off', () => {
    const text = contrastLines('Head angle: tilted left\nAccessories (glasses, hat, earrings, mask): thin metal glasses').join('\n')
    expect(text).toContain('thin metal glasses')
    expect(text).toContain('must differ from the attached one in EVERY point')
    expect(text).toContain('left off unless the description above asks for them')
  })

  it('skips quietly without a key', async () => {
    vi.stubEnv('OPENAI_API_KEY', '')
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const photo = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#888' } }).jpeg().toBuffer()
    expect(await describeReferenceForContrast({ bytes: photo, mimeType: 'image/jpeg' })).toBeNull()
  })
})
