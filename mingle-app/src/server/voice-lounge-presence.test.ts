import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8')

// Owner, 2026-12-04: an empty lounge said "2 people here" (the host, always a
// member, and someone who had left the screen). The card counts who is in it now.
describe('voice lounge card', () => {
  it('shows the people in its live voice talk, not its members', () => {
    const source = read('src/server/voice-lounge.ts')
    expect(source).toContain("return { ...card, owner, languages, ...(await peopleInLoungeNow(id, viewerUserId)) }")
    expect(source).toContain("where: { channelId, status: 'live' }")
    expect(source).toContain('participants: { where: { leftAt: null }')
  })
})
