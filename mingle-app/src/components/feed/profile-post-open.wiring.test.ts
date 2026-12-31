import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(join(__dirname, path), 'utf8')

// Owner, 2026-12-31: the first post's comment sheet lay over the post opened from a profile.
describe('opening a post from a profile', () => {
  it('closes what the post viewer underneath had open', () => {
    expect(read('../search/profile-post-grid.tsx')).toContain('dispatchEvent(new Event(PROFILE_POST_OPEN_EVENT))')
    const shell = read('./feed-shell.tsx')
    expect(shell).toContain('window.addEventListener(PROFILE_POST_OPEN_EVENT, leave)')
    expect(shell.slice(shell.indexOf('const leave = () => {'), shell.indexOf('window.addEventListener(PROFILE_POST_OPEN_EVENT'))).toContain('setCommentPostId(null)')
  })
})
