import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(join(__dirname, path), 'utf8')

// Owner, 2026-12-01: deep in the feed there was no way to refresh short of
// climbing back to the first post. Tapping the feed tab again refreshes it and
// lands on the new first post at once, with no long scroll up.
describe('feed tab re-tap', () => {
  it('tells the open feed instead of doing nothing', () => {
    const tabBar = read('../components/bottom-tab-bar.tsx')
    expect(tabBar).toContain('if (isShownTab(isFeedActive, feedPath)) {\n              window.dispatchEvent(new Event(FEED_TAB_RESELECT_EVENT));')
  })

  // Owner, 2026-12-04: two tabs lit at once and a dead chats tab while a tab
  // switch hung (the URL was chats, the voice rooms still on screen).
  it('lights only the tab of the screen on show, and a mismatch navigates again', () => {
    const tabBar = read('../components/bottom-tab-bar.tsx')
    expect(tabBar).toContain('const isConversationsActive = activeRoute === "conversations";')
    expect(tabBar).toContain('const isVoiceActive = activeRoute === "voice";')
    expect(tabBar).not.toContain('pathname.startsWith(`${voicePath}/`)')
    expect(tabBar).toContain('if (isShownTab(isConversationsActive, conversationsPath)) return;')
  })

  it('runs the pull refresh, which jumps to the top rather than scrolling', () => {
    const shell = read('../components/feed/feed-shell.tsx')
    expect(shell).toContain('window.addEventListener(FEED_TAB_RESELECT_EVENT, onReselect);')
    expect(shell).toContain('if (scrollEl) scrollEl.scrollTop = 0;')
    expect(shell).not.toContain('behavior: "smooth"')
  })
})
