import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const executeRaw = vi.hoisted(() => vi.fn())
vi.mock('@/lib/prisma', () => ({ prisma: { $executeRaw: executeRaw } }))

import { noteUserSeen, resetUserSeenForTests, USER_SEEN_WRITE_INTERVAL_MS } from './user-presence'
import { ONLINE_WINDOW_MS } from './people-discovery'

const T0 = Date.UTC(2026, 11, 24, 12, 0)

// Owner, 2026-12-24: someone who had just signed up and was reading the feed was not shown as online.
describe('a member using the app is seen', () => {
  beforeEach(() => {
    resetUserSeenForTests()
    executeRaw.mockReset().mockResolvedValue(1)
  })

  it('is written with the first request, then at most once a minute, each member apart', () => {
    noteUserSeen('a', T0)
    noteUserSeen('a', T0 + USER_SEEN_WRITE_INTERVAL_MS - 1)
    noteUserSeen('b', T0 + 1)
    expect(executeRaw).toHaveBeenCalledTimes(2)
    noteUserSeen('a', T0 + USER_SEEN_WRITE_INTERVAL_MS)
    expect(executeRaw).toHaveBeenCalledTimes(3)
    expect(executeRaw.mock.calls[2].slice(1)).toContain('a')
  })

  it('is written well within the time that counts as online', () => {
    expect(USER_SEEN_WRITE_INTERVAL_MS * 2).toBeLessThan(ONLINE_WINDOW_MS)
  })

  it('never fails the request', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    executeRaw.mockRejectedValueOnce(new Error('db_unavailable'))
    expect(() => noteUserSeen('a', T0)).not.toThrow()
    await vi.waitFor(() => expect(warn).toHaveBeenCalled())
    warn.mockRestore()
  })

  it('is noted wherever a session is read', () => {
    expect(readFileSync(new URL('../lib/auth-options.ts', import.meta.url), 'utf8')).toContain('noteUserSeen(sessionUser.id)')
  })
})
