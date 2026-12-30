import { Prisma } from "@prisma/client";
import { defaultNationalityForLanguage } from "@/lib/nationality";
import { resolveIsKoreanSide, type KoreanSideInput } from "@/server/people-discovery";

/**
 * Which foreigners a Korean who has just joined wants to meet (owner,
 * 2026-12-31: "한국인은 유저마다 원하는 외국인 국적이 다양할텐데 그사람들 위주로
 * 보여주자 가입하자마자 보여주는거에서"). Sign-up asks for the languages of
 * interest, and nearly every Korean picks one (73 of 74 in two weeks), so that
 * answer stands for the nationality: ja → people from Japan or whose own
 * language is Japanese. For the first week the feed and Explore start with them.
 */
export const WANTED_PEOPLE_DAYS = 7;
/** Explore: somebody away longer than this is not brought forward. */
export const WANTED_SEEN_WITHIN_MS = 3 * 24 * 60 * 60 * 1000;

export type WantedPeople = {
  /** Lower-cased language codes ("ja", "zh-cn"). */
  languages: string[];
  /** ISO country codes. */
  countries: string[];
};

// A language spoken at home in more countries than the one its flag shows.
const MORE_COUNTRIES: Record<string, readonly string[]> = {
  en: ["GB", "CA", "AU", "NZ", "IE"],
  "zh-tw": ["HK", "MO"],
  de: ["AT", "CH"],
  pt: ["BR"],
  es: ["MX", "AR", "CO", "PE", "CL"],
};

const codeOf = (language: string) => language.trim().toLowerCase().replace(/_/g, "-");

export function wantedPeopleOf(
  viewer: (KoreanSideInput & { interestLanguages: readonly string[]; createdAt: Date }) | null | undefined,
  now: Date,
): WantedPeople | null {
  if (!viewer || resolveIsKoreanSide(viewer) !== true) return null;
  if (now.getTime() - viewer.createdAt.getTime() > WANTED_PEOPLE_DAYS * 86_400_000) return null;
  const own = new Set((viewer.primaryLanguages ?? []).map(codeOf));
  const languages = [...new Set(viewer.interestLanguages.map(codeOf))].filter((code) => code && code !== "ko" && !own.has(code));
  if (languages.length === 0) return null;
  const countries = languages.flatMap((code) => [defaultNationalityForLanguage(code), ...(MORE_COUNTRIES[code] ?? [])]);
  return { languages, countries: [...new Set(countries.filter((code): code is string => Boolean(code)))] };
}

/** Whether this person is one of them: by nationality, or by the first of their own languages. Never a Korean. */
export function isWantedPerson(person: KoreanSideInput, wanted: WantedPeople): boolean {
  if (resolveIsKoreanSide(person) !== false) return false;
  const country = person.nationalityCountry?.trim().toUpperCase() ?? "";
  if (country && wanted.countries.includes(country)) return true;
  return wanted.languages.includes(codeOf(person.primaryLanguages?.[0] ?? ""));
}

/** The same in SQL, for a row `u` of app_users who was here lately; the caller leaves Koreans out. */
export function wantedPersonSql(wanted: WantedPeople, seenSince: Date): Prisma.Sql {
  return Prisma.sql`(
    u.last_seen_at >= (${seenSince.toISOString()}::timestamptz AT TIME ZONE 'UTC')
    AND (upper(coalesce(u.nationality_country, '')) = ANY(${wanted.countries}::text[])
      OR lower(coalesce(u.primary_languages[1], '')) = ANY(${wanted.languages}::text[]))
  )`;
}

/** Of every four posts at the start, this many are by them while there are any. */
const WANTED_OF_FOUR = 3;
/** How many posts of the start are arranged; behind them the ordinary order goes on. */
const ARRANGED_POSTS = 40;

/**
 * Brings the unseen posts of the wanted people to the front of a ranked feed:
 * three of theirs, then one of somebody else's, each side in the order it had
 * (the posts staff chose first). `space` keeps one author from coming twice in a row.
 */
export function leadWithWantedPosts(
  ranked: readonly string[],
  options: { isWanted: (postId: string) => boolean; viewed: ReadonlySet<string>; space: (postIds: string[]) => string[] },
): string[] {
  const wanted: string[] = [];
  const others: string[] = [];
  for (const id of ranked) {
    if (options.viewed.has(id)) continue;
    if (options.isWanted(id)) wanted.push(id);
    else if (others.length < ARRANGED_POSTS) others.push(id);
  }
  if (wanted.length === 0) return [...ranked];
  const theirs = options.space(wanted.slice(0, ARRANGED_POSTS));
  const front: string[] = [];
  let taken = 0;
  let other = 0;
  while (taken < theirs.length && front.length < ARRANGED_POSTS) {
    if (front.length % 4 < WANTED_OF_FOUR || other >= others.length) front.push(theirs[taken++]);
    else front.push(others[other++]);
  }
  const moved = new Set(front);
  return [...front, ...ranked.filter((id) => !moved.has(id))];
}
