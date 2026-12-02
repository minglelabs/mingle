'use client'

import { useRouter } from 'next/navigation'
import type { AccountListScope } from '@/server/operators/operator-admin-query'
import { listHref } from './account-items'

/** 국적 filter of the accounts tab: picking a country reloads the list with it, keeping the search and the scope. */
export function CountryFilter({
  options,
  value,
  query,
  scope,
}: {
  options: Array<{ code: string; name: string; count: number }>
  value: string
  query: string
  scope: AccountListScope
}) {
  const router = useRouter()
  if (options.length === 0 && !value) return null
  // A country chosen under another scope may have no account here: keep it selectable so it can be cleared.
  const shown = value && !options.some((option) => option.code === value) ? [{ code: value, name: value, count: 0 }, ...options] : options
  return (
    <div className="mt-3 flex items-center gap-2 text-sm">
      <label htmlFor="account-country" className="shrink-0 font-semibold text-slate-700">국적</label>
      <select
        id="account-country"
        data-qa="admin-account-country-filter"
        value={value}
        onChange={(event) => router.push(listHref(query, 1, scope, event.target.value))}
        className="h-10 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
      >
        <option value="">전체 국적</option>
        {shown.map((option) => (
          <option key={option.code} value={option.code}>{option.name} ({option.count})</option>
        ))}
      </select>
    </div>
  )
}
