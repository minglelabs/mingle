import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8')

/**
 * Owner, 2026-12-29: everything was slow on an account in 813 rooms. The phone
 * made the rows of all of them, each with date formatters of its own, five times
 * over to open one room and once more at every message in any of them: half a
 * second in which nothing moved.
 */
describe('an account in hundreds of rooms', () => {
  const list = read('src/components/conversation-list.tsx')

  it('has only the rows made that are drawn', () => {
    expect(list).toContain('listedConversations.slice(0, conversationRowWindow).map(toConversationItem)')
    // Its definition, and the one place that makes rows.
    expect(list.match(/\bmapConversationSummaryToItem\(/g)).toHaveLength(2)
  })

  it('has the others made only while something is searched for', () => {
    expect(list).toContain('if (!wanted && countries.length === 0) return [];')
    expect(list).toMatch(/\.slice\(0, MAX_SEARCH_ROWS\)\s*\.map\(toConversationItem\)/)
    expect(list.match(/\.map\(toConversationItem\)/g)).toHaveLength(2)
  })

  it('makes no date formatter for a row or a bubble', () => {
    for (const path of ['src/components/conversation-list.tsx', 'src/components/LivePhoneDemo/chat-bubble.timestamp.ts']) {
      expect(read(path), path).not.toMatch(/new Intl\.|toLocale(Date|Time)?String\([^)]/)
    }
  })
})
