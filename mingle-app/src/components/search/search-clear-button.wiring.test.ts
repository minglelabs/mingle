import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import SearchClearButton from './search-clear-button'

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8')

/**
 * Owner, 2026-12-30: an x at the right end of the search fields of the chat
 * list and of Explore that only empties the field; "Cancel" closes the screen.
 */
describe('the x in a search field', () => {
  it('can be hit well beyond its icon', () => {
    const html = renderToStaticMarkup(createElement(SearchClearButton, { label: '검색어 지우기', onClear: vi.fn(), inputRef: { current: null } }))
    expect(html).toContain('type="button"')
    expect(html).toContain('aria-label="검색어 지우기"')
    // 44 px to touch, 18 px to see.
    expect(html).toMatch(/<button[^>]*class="[^"]*\bh-11 w-11\b/)
    expect(html).toMatch(/<span class="[^"]*h-\[18px\] w-\[18px\]/)
  })

  it('leaves the keyboard up and the screen open', () => {
    const button = read('src/components/search/search-clear-button.tsx')
    expect(button).toContain('onMouseDown={(event) => event.preventDefault()}')
    expect(button).toContain('inputRef.current?.focus({ preventScroll: true })')
    expect(read('src/components/conversation-list.tsx')).toContain('onClear={() => setQuery("")}')
    expect(read('src/components/search/unified-search.tsx')).toContain('onClear={() => feedInput("", "compositionEnd")}')
  })

  it('stands alone: the browser draws no second one', () => {
    for (const path of ['src/components/search/unified-search.tsx', 'src/components/follow-list-screen.tsx', 'src/components/invite-friends-screen.tsx']) {
      expect(read(path), path).toContain('${NO_BROWSER_CLEAR_CLASS}')
    }
  })
})
