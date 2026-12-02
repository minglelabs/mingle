'use server'

import { requireAdmin } from '@/server/admin/guard'
import { listOperatorAccounts, normalizeOperatorSearch, parseAccountListCountry, parseAccountListScope } from '@/server/operators/operator-admin-query'
import { AccountItems, listHref } from './account-items'

/** The next page of the accounts tab, rendered on the server, for the list to append. */
export async function loadMoreAccounts(rawQuery: string, rawScope: string, page: number, rawCountry = '') {
  await requireAdmin('/admin/operators')
  const query = normalizeOperatorSearch(rawQuery)
  const scope = parseAccountListScope(rawScope)
  const country = parseAccountListCountry(rawCountry)
  const list = await listOperatorAccounts({ query, page, scope, country })
  return {
    node: <AccountItems items={list.items} back={listHref(list.query, list.page, scope, country)} />,
    nextCursor: list.page < list.pageCount ? String(list.page + 1) : null,
  }
}
