import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const source = readFileSync(join(process.cwd(), 'src/components/public-user-profile-screen.tsx'), 'utf8')

describe('public profile header name', () => {
  // ConnectPage keeps one profile screen mounted and only changes `userId`:
  // the last person's loaded profile is still in state while the next loads.
  it('never shows the previous person while another profile loads (QA 12-12)', () => {
    // The loaded profile is tied to the request it answers, in the same step.
    expect(source).toContain('setProfile(data);\n        setProfileRequestKey(normalizedUserId);')
    // The header falls back like a first load until that request has landed,
    // and keeps the name while the screen closes (`userId` already empty).
    expect(source).toContain(
      'const headerName = normalizedUserId && profileRequestKey !== normalizedUserId ? copy.userFallback : name;',
    )
    expect(source).toContain('<span className="truncate">{headerName}</span>')
    expect(source).not.toContain('<span className="truncate">{name}</span>')
  })
})
