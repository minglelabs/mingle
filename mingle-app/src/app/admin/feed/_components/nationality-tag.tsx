import FlagEmoji from '@/components/flag-emoji'
import { countryFlagEmoji, getCountryDisplayName, normalizeNationalityCountry } from '@/lib/nationality'

/** A member's nationality as flag and code ("🇯🇵 JP"), the country's name on hover. */
export function NationalityTag({ country, count }: { country: string | null | undefined; /** How many, in a summary. */ count?: number }) {
  const code = normalizeNationalityCountry(country)
  return (
    <span title={code ? getCountryDisplayName(code, 'ko') : undefined} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
      {code ? <FlagEmoji emoji={countryFlagEmoji(code)} className="leading-none" /> : null}
      {code ?? '국적 없음'}
      {count === undefined ? null : <span className="tabular-nums text-slate-900">{count}</span>}
    </span>
  )
}
