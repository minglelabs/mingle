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

import { cliWriterAlive, CLI_ALIVE_MS, requestCliText } from './cli-writer'

const request = { instructions: 'be short', input: { a: 1 }, schema: { type: 'object' }, effort: 'low' }
const quick = { pollMs: 1, claimWaitMs: 20, answerWaitMs: 60 }
const seen = (msAgo: number) => ({ value: { seenAt: new Date(Date.now() - msAgo).toISOString() } })

describe('chat texts handed to the Claude CLI', () => {
  beforeEach(() => {
    vi.clearAllMocks()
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
    expect(await requestCliText(request, quick)).toBeNull()
    db.setting.mockResolvedValue({ value: { seenAt: null } })
    expect(await cliWriterAlive()).toBe(false)
    db.setting.mockResolvedValue(null)
    expect(await cliWriterAlive()).toBe(false)
    expect(db.create).not.toHaveBeenCalled()
  })

  it.each([
    ['nobody took it', { state: 'waiting', answer: null }],
    ['it never finished', { state: 'writing', answer: null }],
    ['the CLI failed', { state: 'failed', answer: null }],
    ['the row is gone', null],
  ])('gives up and deletes the row when %s', async (_name, row) => {
    db.find.mockResolvedValue(row)
    expect(await requestCliText(request, quick)).toBeNull()
    expect(db.remove).toHaveBeenCalledWith({ where: { id: 'job' } })
  })

  it('never throws when the database does', async () => {
    db.setting.mockRejectedValue(new Error('down'))
    expect(await requestCliText(request, quick)).toBeNull()
  })

  it('gives the CLI no tools, no settings and none of the server secrets', () => {
    const script = readFileSync(join(process.cwd(), 'scripts/claude-cli-writer.mts'), 'utf8')
    expect(script).toContain("'--tools', '', '--strict-mcp-config', '--setting-sources', ''")
    expect(script).not.toContain('...process.env')
    expect(script).toContain("const MODEL = 'claude-opus-5-6'")
  })
})
