// Where somebody is from: an ISO 3166-1 alpha-2 country, upper case ('' when
// not said). Its flag stands before the name over the head. The same list as
// HashChat's nationality picker (mingle-app/src/lib/nationality.ts).

export const COUNTRY_CODES: readonly string[] = (
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ '
  + 'CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR '
  + 'GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP '
  + 'KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT '
  + 'MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW '
  + 'SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG '
  + 'UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'
).split(' ');

const CODES = new Set(COUNTRY_CODES);

/** The countries most visitors to Korea come from: the head of the list, after the chosen one. */
export const MAJOR_COUNTRIES: readonly string[] = ['KR', 'JP', 'CN', 'TW', 'US', 'HK', 'VN', 'PH', 'TH', 'SG', 'ID', 'MY', 'RU', 'AU', 'CA', 'MN', 'IN', 'DE', 'GB', 'FR'];

/** 'kr' → 'KR'; anything that is not a country → ''. */
export function normalizeCountry(value: unknown): string {
  if (typeof value !== 'string') return '';
  const code = value.trim().toUpperCase();
  return CODES.has(code) ? code : '';
}

/** 'KR' → 🇰🇷 ('' for no country). */
export function countryFlag(country: string | undefined): string {
  const code = normalizeCountry(country);
  return code ? String.fromCodePoint(...[...code].map((char) => 0x1f1e6 + char.charCodeAt(0) - 65)) : '';
}

const LANGUAGE_COUNTRY: Record<string, string> = { ko: 'KR', en: 'US', ja: 'JP', zh: 'CN', 'zh-cn': 'CN', 'zh-tw': 'TW', 'zh-hk': 'HK', vi: 'VN', th: 'TH', id: 'ID', ms: 'MY', ru: 'RU', de: 'DE', fr: 'FR', es: 'ES', it: 'IT', pt: 'PT', mn: 'MN', hi: 'IN', tl: 'PH' };

/** A first guess from a browser's language tag: its region ('en-NA' → NA), else the language's own country. */
export function countryOfLanguage(tag: string | null | undefined): string {
  if (typeof tag !== 'string') return '';
  const parts = tag.trim().replace(/_/g, '-').split('-');
  const region = normalizeCountry(parts.find((part, index) => index > 0 && /^[A-Za-z]{2}$/.test(part)) ?? '');
  if (region) return region;
  const lower = tag.trim().toLowerCase().replace(/_/g, '-');
  return LANGUAGE_COUNTRY[lower] ?? LANGUAGE_COUNTRY[parts[0].toLowerCase()] ?? '';
}

/** A name with its flag before it, as it stands over a head. */
export function flaggedName(name: string, country: string | undefined): string {
  const flag = countryFlag(country);
  return flag ? `${flag} ${name}` : name;
}
