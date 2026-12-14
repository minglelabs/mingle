import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { canPageStepBack, registerNativeBackHandler } from './native-back-handler'

// QA 12-12 (Galaxy): after a room was opened and closed, back on the Chats
// list did nothing, press after press, and the app never left. The entry the
// room left ahead made `history.length` 2 on the very first page.
describe('whether a page has an entry to step back to', () => {
  it('asks the Navigation API, which knows the position', () => {
    expect(canPageStepBack({ history: { length: 2 }, navigation: { canGoBack: false } } as unknown as Window)).toBe(false)
    expect(canPageStepBack({ history: { length: 2 }, navigation: { canGoBack: true } } as unknown as Window)).toBe(true)
  })

  it('falls back to the length where there is no Navigation API', () => {
    expect(canPageStepBack({ history: { length: 1 } } as unknown as Window)).toBe(false)
    expect(canPageStepBack({ history: { length: 3 } } as unknown as Window)).toBe(true)
  })
})

describe('back on a first page that has only entries ahead', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function stubPage(page: { search: string, historyLength: number, canGoBack?: boolean }) {
    const posted: string[] = []
    const fakeWindow: Record<string, unknown> = {
      location: { search: page.search, href: `https://app.test/en/conversations${page.search}` },
      history: { length: page.historyLength },
      ReactNativeWebView: { postMessage: (message: string) => { posted.push(message) } },
    }
    if (page.canGoBack !== undefined) fakeWindow.navigation = { canGoBack: page.canGoBack }
    vi.stubGlobal('window', fakeWindow)
    const release = registerNativeBackHandler(() => false)
    const dispatch = fakeWindow.__MINGLE_HANDLE_NATIVE_BACK__ as () => boolean
    const left = () => posted.some((message) => JSON.parse(message).type === 'native_back_at_tab_root')
    return { dispatch, left, release }
  }

  it('leaves the app: nothing is behind, whatever the length says', () => {
    const page = stubPage({ search: '', historyLength: 2, canGoBack: false })
    expect(page.dispatch()).toBe(true)
    expect(page.left()).toBe(true)
    page.release()
  })

  it('lets the shell step back when an entry is behind', () => {
    const page = stubPage({ search: '', historyLength: 2, canGoBack: true })
    expect(page.dispatch()).toBe(false)
    expect(page.left()).toBe(false)
    page.release()
  })

  it('leaves a tab root to the shell, as before', () => {
    const page = stubPage({ search: '?nativeTabRoot=1', historyLength: 2, canGoBack: false })
    expect(page.dispatch()).toBe(false)
    expect(page.left()).toBe(false)
    page.release()
  })
})

describe('Android back in an open room', () => {
  it('closes it the way the room back button does, stepping back from its history entry', () => {
    const source = readFileSync(new URL('../components/conversation-list.tsx', import.meta.url), 'utf8')
    const start = source.indexOf('if (!activeConversation || isCreatingConversation) return false;')
    const block = source.slice(start, start + 520)
    expect(block).toContain('void handleCloseActiveConversation();')
    // Not a replace of the room entry: that left a second copy of the list behind the list.
    expect(block).not.toContain('replaceUrl: true')
  })
})
