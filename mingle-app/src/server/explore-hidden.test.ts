import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseDiscoveryPage } from '@/components/search/people-discovery-state'
import { PRIMARY_UI_LOCALES } from '@/i18n/mingle-locales'
import { resolveExploreVisibilityCopy } from '@/i18n/explore-visibility-copy'
import { buildPeopleDiscoverySql } from '@/server/people-discovery'

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8')

/** Leaving the explore tab without going dormant (owner, 2026-12-29). */
describe('off the explore tab', () => {
  it('is on the explore tab unless the member says otherwise', () => {
    expect(read('prisma/migrations/20261229090000_add_explore_hidden/migration.sql')).toContain('"explore_hidden" BOOLEAN NOT NULL DEFAULT false')
  })

  it('leaves the explore list only: search finds the person as before', () => {
    const sql = buildPeopleDiscoverySql({ viewerId: 'me', viewerIsKorean: true, cursor: null, take: 21 })
    expect(sql.sql).toContain('u.explore_hidden = false')
    expect(read('src/app/api/users/search/people-search-query.ts')).not.toContain('explore_hidden')
  })

  it('tells the tab apart from an empty list', () => {
    expect(parseDiscoveryPage({ users: [], hidden: true }).hidden).toBe(true)
    expect(parseDiscoveryPage({ users: [] }).hidden).toBeUndefined()
  })

  it('is said in every language of the app', () => {
    const titles = PRIMARY_UI_LOCALES.map((locale) => {
      const copy = resolveExploreVisibilityCopy(locale)
      for (const text of Object.values(copy)) expect(text.trim()).not.toBe('')
      return copy.title
    })
    expect(new Set(titles).size).toBe(PRIMARY_UI_LOCALES.length)
  })
})
