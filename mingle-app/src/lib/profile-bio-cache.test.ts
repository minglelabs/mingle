import { describe, expect, it } from 'vitest'
import { peekProfileBio, profileBioCacheKey, rememberProfileBio } from './profile-bio-cache'
import type { ProfileBioSnapshot } from './profile-bio'

const snapshot = (over: Partial<ProfileBioSnapshot> = {}): ProfileBioSnapshot => ({
  versionId: 'v1', original: '안녕', sourceLanguage: 'ko', language: 'en', translation: 'Hi',
  status: 'succeeded', detecting: false, updating: false, ...over,
})

// Owner, 2026-12-08: a bio translation seen once should show at once next time.
describe('profile bio cache', () => {
  it('keeps a finished translation per reader, person and language', () => {
    const key = profileBioCacheKey('viewer', 'user-a', 'en')
    rememberProfileBio(key, snapshot())
    expect(peekProfileBio(key)?.translation).toBe('Hi')
    expect(peekProfileBio(profileBioCacheKey('other-viewer', 'user-a', 'en'))).toBeNull()
  })

  it('does not keep one still translating, nor the owner draft', () => {
    const running = profileBioCacheKey('viewer', 'user-b', 'en')
    rememberProfileBio(running, snapshot({ status: 'running', translation: null }))
    expect(peekProfileBio(running)).toBeNull()
    const own = profileBioCacheKey('viewer', 'viewer', 'en')
    rememberProfileBio(own, snapshot({ draft: { original: 'x', status: 'running' } }))
    expect(peekProfileBio(own)?.draft).toBeUndefined()
  })
})
