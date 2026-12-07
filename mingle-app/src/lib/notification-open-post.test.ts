import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

// Owner, 2026-12-07: "회원님의 게시물을 좋아합니다" tapped in the conversations tab stayed on the list.
describe('opening a post from the conversations tab notifications', () => {
  it('waits for the panel close (history.back) before going to the feed, and is always wired', () => {
    const list = read('../components/conversation-list.tsx')
    const start = list.indexOf('onOpenPost={(postId, commentId) => {')
    expect(start).toBeGreaterThan(-1)
    const handler = list.slice(start, list.indexOf('onUnreadCountChange', start))
    expect(handler).toContain('window.addEventListener("popstate", go)')
    expect(handler.indexOf('addEventListener("popstate"')).toBeLessThan(handler.indexOf('closeConversationSurface('))
    expect(handler).not.toContain('showPostingHeader')
  })
})
