import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(join(__dirname, path), 'utf8')

// Owner, 2026-12-04: the contact sync screen had too much to read, and a
// Japanese user was offered "Verify my number" (Korean numbers only).
describe('contact sync screen', () => {
  const screen = read('../components/contacts/contact-sync-screen.tsx')

  it('offers number verification to Korean users only', () => {
    expect(screen).toContain('const koreanUser = useMemo(() => isKoreanUser(locale), [locale]);')
    expect(screen).toContain('nativeSupported && ownPhone !== undefined && (ownPhone !== null || koreanUser)')
  })

  it('keeps headlines and buttons, not paragraphs', () => {
    expect(screen).not.toContain('{fill(copy.description)}')
    expect(screen).not.toContain('{phoneCopy.findBody}')
  })
})
