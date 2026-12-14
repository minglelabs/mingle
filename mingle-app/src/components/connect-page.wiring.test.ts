import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8')
const page = read('src/components/connect-page.tsx')
const search = read('src/components/search/unified-search.tsx')

describe('search screen (/connect)', () => {
  // QA 12-12: opened from the explore tab's search field, on an iPhone it had no back button.
  it('has a back button when it was opened over another screen, none as a tab root', () => {
    expect(page).toContain('const isTabRoot = searchParams.get(NATIVE_TAB_ROOT_QUERY_KEY) === "1";')
    expect(page).toContain('onBack={isTabRoot ? undefined : leaveSearch}')
    // Back in history when there is one; reopened here by the app, the explore tab instead.
    const leave = page.slice(page.indexOf('const leaveSearch = useCallback('), page.indexOf('}, [locale, router, searchParams]);'))
    expect(leave).toContain('if (window.history.length > 1) {\n      router.back();\n      return;\n    }')
    expect(leave).toContain('router.replace(buildNativeAwareTabPath(exploreHref(locale), searchParams, { tabRoot: true }));')
  })

  it('draws the button before the field, with the same chevron as every other screen', () => {
    const header = search.slice(search.indexOf('<div className="unified-search'), search.indexOf('role="search"'))
    expect(header).toContain('{onBack ? (')
    expect(header).toContain('onClick={onBack}')
    expect(header).toContain('aria-label={copy.back}')
    expect(header).toContain('<ChevronLeft className="rtl:-scale-x-100" size={25} strokeWidth={2.1} aria-hidden="true" />')
    // Without it the field keeps the whole row.
    expect(search).toContain('className="relative block min-w-0 flex-1"')
  })
})
