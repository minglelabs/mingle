import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

// Owner, 2026-12-08: new profile photos (새 프사) come from reference photos too, with the account's own face.
describe('new profile photo from a reference photo', () => {
  it('claims a library face photo first and never draws without one', () => {
    const refresh = read('./avatar-refresh.ts')
    expect(refresh).toContain('await claimAvatarReference(userId)')
    expect(refresh).toContain("return { ok: false, error: 'no_reference', need: library.need }")
    expect(refresh).toContain('if (!drawn) await releaseReferencePhoto(library.id)')
  })

  it('draws the shot LEFT with the current face RIGHT', () => {
    const generate = read('./generate.ts')
    expect(generate).toContain("const poster = Boolean(library && options.sameFace && library.kind === 'face')")
    expect(generate).toContain('[library.reference, poster ? options.sameFace : undefined, options.reference]')
  })
})
