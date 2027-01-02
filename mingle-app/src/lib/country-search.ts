import { getCountryDisplayName, NATIONALITY_COUNTRY_CODES } from "@/lib/nationality";

/**
 * Finding a country by the name somebody types (owner, 2027-01-02: "국가로도
 * 검색 가능하게 … 유저의 편한 언어로 검색할 것 같긴 한데"). The language is not
 * asked: 일본, Japan, 日本, Jepang and Япония are all Japan, and so is its flag.
 */

// The app's own languages, then others our members write in.
const NAME_LANGUAGES = [
  "ko", "en", "ja", "zh-CN", "zh-TW", "fr", "de", "es", "pt", "it", "ru", "ar", "hi", "th", "vi",
  "id", "ms", "fil", "tr", "uk", "kk", "uz", "pl", "nl", "cs", "sv", "bn", "ur", "fa", "he", "mn", "km", "my",
];

/** What people call a country where the official lists say something else. */
const OTHER_NAMES: Record<string, readonly string[]> = {
  KR: ["korea", "한국", "남한", "韓國", "corea", "coreia", "coree", "корея", "เกาหลี", "कोरिया", "كوريا"],
  US: ["usa", "america", "米国", "アメリカ", "америка", "eeuu", "eua", "อเมริกา", "अमेरिका", "امريكا"],
  GB: ["uk", "england", "britain", "great britain", "イギリス", "잉글랜드", "англия", "inglaterra", "inghilterra", "angleterre", "anh"],
  AE: ["uae", "두바이"],
  AU: ["호주", "豪州"],
  CZ: ["czech", "czech republic"],
  MM: ["burma", "버마"],
  MN: ["몽고"],
  NL: ["holland"],
  SA: ["사우디", "saudi"],
  TR: ["turkey", "터키"],
  TW: ["타이완", "臺灣"],
  VN: ["viet nam", "월남"],
  ZA: ["남아공"],
};

/** The long names of these two start with China's ("中国香港特别行政区"). */
const SHORT_NAME_ONLY = new Set(["HK", "MO"]);

/** Lower case, without accents, dots and doubled spaces. */
export function foldCountryName(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").normalize("NFC").toLocaleLowerCase("en").replace(/\./g, "").replace(/\s+/g, " ").trim();
}

const displayNames = new Map<string, Intl.DisplayNames | null>();
function displayNamesOf(language: string, style: "short" | "long"): Intl.DisplayNames | null {
  const key = `${language} ${style}`;
  if (!displayNames.has(key)) {
    try {
      const names = new Intl.DisplayNames([language], { type: "region", style, fallback: "none" });
      // A phone without this language answers in its own one, which is no harm.
      displayNames.set(key, names);
    } catch {
      displayNames.set(key, null);
    }
  }
  return displayNames.get(key) ?? null;
}

const namesByCode = new Map<string, ReadonlySet<string>>();
function countryNames(code: string): ReadonlySet<string> {
  const known = namesByCode.get(code);
  if (known) return known;
  const names = new Set((OTHER_NAMES[code] ?? []).map(foldCountryName));
  for (const language of NAME_LANGUAGES) {
    for (const style of ["short", "long"] as const) {
      if (style === "long" && SHORT_NAME_ONLY.has(code)) continue;
      const name = foldCountryName(displayNamesOf(language, style)?.of(code) ?? "");
      // Two Latin letters are a country in English only ("US"): "ru" is Britain in Spanish, "my" America in Vietnamese.
      if (Array.from(name).length < 2 || (name.length === 2 && /^[a-z]+$/.test(name) && language !== "en")) continue;
      names.add(name);
    }
  }
  namesByCode.set(code, names);
  return names;
}

/** "일본", and "일본인" or "日本人" for its people. Empty for anything too short to be a country. */
function typedNames(query: string): string[] {
  const typed = foldCountryName(query);
  if (Array.from(typed).length < 2) return [];
  const people = typed.match(/^(.{2,}?) ?(?:인|사람|人)$/u);
  return people ? [typed, people[1]] : [typed];
}

function flagCountry(query: string): string | null {
  const letters = Array.from(query.trim());
  if (letters.length !== 2 || !letters.every((letter) => /\p{Regional_Indicator}/u.test(letter))) return null;
  return String.fromCharCode(...letters.map((letter) => letter.codePointAt(0)! - 0x1f1e6 + 65));
}

/** Whether `query` is the whole name of this country in any of the languages, or its flag. */
export function isCountryNamed(code: string, query: string): boolean {
  return flagCountry(query) === code || typedNames(query).some((name) => countryNames(code).has(name));
}

/** The same while the name is still being typed ("인도네", "indon"), in the reader's language or English. */
export function isCountryBeingTyped(code: string, query: string, locale: string): boolean {
  if (isCountryNamed(code, query)) return true;
  const [typed] = typedNames(query);
  if (!typed) return false;
  return [locale, "en"].some((language) => {
    const name = foldCountryName(SHORT_NAME_ONLY.has(code) ? displayNamesOf(language, "short")?.of(code) ?? "" : getCountryDisplayName(code, language));
    return name.startsWith(typed);
  });
}

/** The countries with exactly this name; none for nearly everything typed. */
export function countriesNamed(query: string): string[] {
  return NATIONALITY_COUNTRY_CODES.filter((code) => isCountryNamed(code, query));
}
