import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseInstallReferrer, parseInstallSourceDetail, readPendingInstallSource, storePendingInstallSource } from './install-source'

// Owner, 2026-12-02: track which store channel an Android install came from.
describe('install source', () => {
  it('reads the utm fields of a Play install referrer', () => {
    expect(parseInstallReferrer('utm_source=google-play&utm_medium=organic')).toEqual({ source: 'google-play', medium: 'organic', campaign: null, content: null, term: null })
    expect(parseInstallReferrer('utm_source=tiktok&utm_campaign=anime_1119&invite=abc12').campaign).toBe('anime_1119')
    expect(parseInstallReferrer('').source).toBeNull()
  })

  it('accepts only a Play referrer with text', () => {
    expect(parseInstallSourceDetail({ store: 'play', referrer: ' utm_source=x ' })).toEqual({ store: 'play', referrer: 'utm_source=x' })
    expect(parseInstallSourceDetail({ store: 'play', referrer: '' })).toBeNull()
    expect(parseInstallSourceDetail({ store: 'apple', referrer: 'x' })).toBeNull()
  })

  it('keeps it until it is sent', () => {
    const map = new Map<string, string>()
    const storage = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) }
    storePendingInstallSource({ store: 'play', referrer: 'utm_source=x' }, storage)
    expect(readPendingInstallSource(storage)).toEqual({ store: 'play', referrer: 'utm_source=x' })
  })

  it('is handed from the app shell and sent once after sign-in', () => {
    const app = readFileSync(join(process.cwd(), 'rn/App.tsx'), 'utf8')
    expect(app).toContain('pendingInstallReferrerRef.current = referrer.trim();')
    const host = readFileSync(join(process.cwd(), 'src/components/contacts/contact-sync-host.tsx'), 'utf8')
    expect(host).toContain('buildClientApiPath("/account/install-source")')
  })
})
