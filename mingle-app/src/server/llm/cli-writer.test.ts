import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ setting: vi.fn(), create: vi.fn(), find: vi.fn(), remove: vi.fn() }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    adminSetting: { findUnique: db.setting },
    llmCliJob: { create: db.create, findUnique: db.find, deleteMany: db.remove },
  },
}))

import { __resetCliMissesForTests, CLI_ALIVE_MS, CLI_GONE_MS, CliReplyMissed, cliWriterState, noteCliMiss, planCliReply, requestCliText } from './cli-writer'

const request = { instructions: 'be short', input: { a: 1 }, schema: { type: 'object' }, effort: 'low' }
const quick = { pollMs: 1, claimWaitMs: 20, answerWaitMs: 60 }
const seen = (msAgo: number) => ({ value: { seenAt: new Date(Date.now() - msAgo).toISOString() }, updatedAt: new Date(Date.now() - msAgo) })
const saidGoodbye = (msAgo: number) => ({ value: { seenAt: null }, updatedAt: new Date(Date.now() - msAgo) })

describe('chat texts handed to the Claude CLI', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    __resetCliMissesForTests()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    db.setting.mockResolvedValue(seen(1000))
    db.create.mockResolvedValue({ id: 'job' })
    db.remove.mockResolvedValue({ count: 1 })
  })

  it('returns the answer and leaves nothing behind', async () => {
    db.find.mockResolvedValueOnce({ state: 'waiting', answer: null }).mockResolvedValueOnce({ state: 'writing', answer: null }).mockResolvedValue({ state: 'done', answer: '{"reply":"ㅇㅇ"}' })
    expect(await requestCliText(request, quick)).toBe('{"reply":"ㅇㅇ"}')
    expect(db.remove).toHaveBeenCalledWith({ where: { id: 'job' } })
  })

  it('does not ask a Mac that is off, or was never on', async () => {
    db.setting.mockResolvedValue(seen(CLI_ALIVE_MS + 1000))
    await expect(requestCliText(request, quick)).rejects.toMatchObject({ code: 'cli_missed', reason: 'not_there' })
    db.setting.mockResolvedValue(saidGoodbye(1000))
    expect(await cliWriterState()).toBe('away')
    db.setting.mockResolvedValue(null)
    expect(await cliWriterState()).toBe('gone')
    expect(db.create).not.toHaveBeenCalled()
  })

  it.each([
    ['nobody took it', { state: 'waiting', answer: null }, 'not_there'],
    ['it never finished', { state: 'writing', answer: null }, 'timeout'],
    ['the CLI failed', { state: 'failed', answer: null }, 'failed'],
    ['the row is gone', null, 'failed'],
  ])('gives up and deletes the row when %s', async (_name, row, reason) => {
    db.find.mockResolvedValue(row)
    await expect(requestCliText(request, quick)).rejects.toMatchObject({ reason })
    expect(db.remove).toHaveBeenCalledWith({ where: { id: 'job' } })
  })

  // Owner, 2026-12-29: wait until the Mac is back; the API (Haiku) only after it has been off too long.
  it('makes replies wait while the Mac is off, and lets the API answer after two hours', async () => {
    expect(await planCliReply('m', 0)).toBe('cli')
    for (const off of [seen(CLI_ALIVE_MS + 1000), seen(CLI_GONE_MS - 60_000), saidGoodbye(1000)]) {
      db.setting.mockResolvedValue(off)
      expect(await planCliReply('m', 60_000)).toBe('later')
      // This one reply has waited long enough, e.g. while the Mac comes and goes.
      expect(await planCliReply('m', CLI_GONE_MS)).toBe('api')
    }
    for (const gone of [seen(CLI_GONE_MS + 1000), saidGoodbye(CLI_GONE_MS + 1000), null]) {
      db.setting.mockResolvedValue(gone)
      expect(await planCliReply('m', 0)).toBe('api')
    }
    // Back on: the CLI writes again, also what waited longest.
    db.setting.mockResolvedValue(seen(1000))
    expect(await planCliReply('m', CLI_GONE_MS * 3)).toBe('cli')
  })

  it('leaves one reply to the API after three real failures, not when the Mac was away', async () => {
    for (let i = 0; i < 5; i += 1) noteCliMiss('m', new CliReplyMissed('not_there'))
    expect(await planCliReply('m', CLI_GONE_MS)).toBe('cli')
    noteCliMiss('m', new CliReplyMissed('failed'))
    noteCliMiss('m', new CliReplyMissed('unusable'))
    expect(await planCliReply('m', 0)).toBe('cli')
    expect(await planCliReply('m', CLI_GONE_MS)).toBe('api')
    noteCliMiss('m', new CliReplyMissed('timeout'))
    expect(await planCliReply('m', 0)).toBe('api')
    expect(await planCliReply('other', 0)).toBe('cli')
  })

  it('waits when the database cannot be read', async () => {
    db.setting.mockRejectedValue(new Error('down'))
    expect(await planCliReply('m', 0)).toBe('later')
    await expect(requestCliText(request, quick)).rejects.toMatchObject({ code: 'cli_missed' })
  })

  it('gives the CLI no tools, no settings and none of the server secrets', () => {
    const script = readFileSync(join(process.cwd(), 'scripts/claude-cli-writer.mts'), 'utf8')
    expect(script).toContain("'--tools', '', '--strict-mcp-config', '--setting-sources', ''")
    expect(script).not.toContain('...process.env')
    expect(script).toContain("const MODEL = 'claude-opus-5-6'")
  })
})
