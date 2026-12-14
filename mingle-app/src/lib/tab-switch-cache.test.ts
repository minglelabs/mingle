import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

// Owner, 2026-12-07: switching tabs stuttered, the voice tab most. Every tab is its
// own route, so each switch mounted the screen again from empty and asked the
// server for everything at once.
describe('tab switches start from the last answer', () => {
  // 2026-12-15: Hash Seoul took the lounge's card; the lounge's id is still kept (to leave it out of the list).
  it('keeps the lounge id and the open rooms across switches', () => {
    expect(read('../components/voice-rooms/voice-rooms-page.tsx')).toContain('useState<string | null>(() => lastLoungeId)')
    expect(read('../components/search/open-rooms.tsx')).toContain('openRoomsCache.get(cacheKey)?.rooms ?? null')
  })

  it('keeps the unread badge and does not reload it right after a load', () => {
    const bar = read('../components/bottom-tab-bar.tsx')
    expect(bar).toContain('useState(() => lastUnreadBadge.count)')
    expect(bar).toContain('Date.now() - lastUnreadBadge.loadedAt < UNREAD_BADGE_REUSE_MS')
  })

  // Owner, 2026-12-08: after reading in the chats tab, other tabs still showed "2" on it.
  it('takes the chats list\'s own count as the latest badge', () => {
    const bar = read('../components/bottom-tab-bar.tsx')
    expect(bar).toContain('lastUnreadBadge.count = Math.max(0, Math.floor(unreadConversationMessageCount));')
  })

  it('reuses a recent "allowed" access answer, never a stop', () => {
    const gate = read('../components/onboarding/invite-gate.tsx')
    expect(gate).toContain('!lastAccess.access.allowed) return null')
    expect(gate).toContain('if (freshAllowedAccess(locale)) return;')
  })
})
