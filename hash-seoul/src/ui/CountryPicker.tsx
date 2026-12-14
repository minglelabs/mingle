// Where the visitor is from: the chosen country as one row; a tap opens a list to search (as HashChat's
// nationality picker does). The country is chosen already when this shows (from where the visitor
// connects, else from the browser's language), so most people only look at it.

import { useMemo, useState } from 'react';
import { COUNTRY_CODES, MAJOR_COUNTRIES, countryFlag } from '../../shared/country.ts';
import { t } from '../i18n/copy.ts';

function countryNames(lang: string): (code: string) => string {
  let names: Intl.DisplayNames | null = null;
  try {
    names = new Intl.DisplayNames([lang], { type: 'region' });
  } catch {
    // an old browser: the codes themselves
  }
  return (code) => names?.of(code) ?? code;
}

export function CountryPicker({ value, lang, onChange }: { value: string; lang: string; onChange: (country: string) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const nameOf = useMemo(() => countryNames(lang), [lang]);
  const english = useMemo(() => countryNames('en'), []);
  const countries = useMemo(() => {
    const collator = new Intl.Collator(lang);
    return COUNTRY_CODES.map((code) => ({ code, name: nameOf(code) })).sort((a, b) => collator.compare(a.name, b.name));
  }, [lang, nameOf]);
  const shown = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    if (needle) return countries.filter(({ code, name }) => name.toLocaleLowerCase().includes(needle) || english(code).toLowerCase().includes(needle) || code.toLowerCase() === needle);
    // The chosen one, then the countries most visitors come from, then everybody A to Z.
    const first = [...new Set([value, ...MAJOR_COUNTRIES].filter(Boolean))];
    return [...first.map((code) => countries.find((country) => country.code === code)!).filter(Boolean), ...countries.filter(({ code }) => !first.includes(code))];
  }, [countries, english, query, value]);

  return (
    <div className="country">
      <button type="button" className="country-row" aria-expanded={open} data-testid="country-row" onClick={() => setOpen(!open)}>
        <span className="country-flag" aria-hidden="true">{countryFlag(value) || '🌐'}</span>
        <span className="country-name" data-testid="country-name">{value ? nameOf(value) : t('country.pick')}</span>
        <span className={open ? 'country-more open' : 'country-more'} aria-hidden="true">⌄</span>
      </button>
      {open && (
        <div className="country-list">
          <input type="search" value={query} placeholder={t('country.search')} autoCorrect="off" spellCheck={false} data-testid="country-search" onChange={(event) => setQuery(event.target.value)} />
          <ul role="listbox">
            {shown.length === 0 && <li className="country-none">{t('country.none')}</li>}
            {shown.map(({ code, name }) => (
              <li key={code}>
                <button
                  type="button"
                  role="option"
                  aria-selected={code === value}
                  className={code === value ? 'on' : ''}
                  data-testid={`country-${code}`}
                  onClick={() => {
                    onChange(code);
                    setOpen(false);
                    setQuery('');
                  }}
                >
                  <span className="country-flag" aria-hidden="true">{countryFlag(code)}</span>
                  <span className="country-name">{name}</span>
                  {code === value && <span aria-hidden="true">✓</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
