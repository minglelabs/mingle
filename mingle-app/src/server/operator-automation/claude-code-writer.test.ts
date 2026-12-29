import { describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ find: vi.fn(), upsert: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: { adminSetting: { findUnique: m.find, upsert: m.upsert } } }))

import { claudeCodeCovers, COMMENT_GRACE_MS, lastClaudeCodeRun, markClaudeCodeRun } from './claude-code-writer'

const NOW = new Date('2026-12-29T06:00:00Z')

describe('the Claude Code writer', () => {
  it('covers the work only while its last run is recent', () => {
    expect(claudeCodeCovers(null, NOW, COMMENT_GRACE_MS)).toBe(false)
    expect(claudeCodeCovers(new Date(NOW.getTime() - 2 * 60 * 60_000), NOW, COMMENT_GRACE_MS)).toBe(true)
    expect(claudeCodeCovers(new Date(NOW.getTime() - 3 * 60 * 60_000), NOW, COMMENT_GRACE_MS)).toBe(false)
    // A clock ahead of ours never switches the server off.
    expect(claudeCodeCovers(new Date(NOW.getTime() + 60_000), NOW, COMMENT_GRACE_MS)).toBe(false)
  })

  it('reads back the mark it wrote, and nothing else', async () => {
    await markClaudeCodeRun(NOW)
    m.find.mockResolvedValue({ value: m.upsert.mock.calls[0][0].update.value })
    await expect(lastClaudeCodeRun()).resolves.toEqual(NOW)
    m.find.mockResolvedValue({ value: { lastRunAt: 'soon' } })
    await expect(lastClaudeCodeRun()).resolves.toBeNull()
    m.find.mockResolvedValue(null)
    await expect(lastClaudeCodeRun()).resolves.toBeNull()
  })
})
