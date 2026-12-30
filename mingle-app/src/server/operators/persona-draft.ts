import { SchemaType, type ResponseSchema } from '@google/generative-ai'
import { prisma } from '@/lib/prisma'
import { getSttLanguageDisplayName } from '@/lib/stt-languages'
import { generateJson, LlmError, type GenerateJsonRequest, OPERATOR_TEXT_MODEL } from '@/server/llm/generate-json'
import { usesLettersOf } from '@/server/llm/language-letters'
import { findPersonaCountry, PERSONA_COUNTRIES, type PersonaCity, type PersonaCountry } from './persona-countries'
import { operatorHandleCandidates, withHandleSuffix } from './operator-handles'
import {
  PERSONA_GENDERS,
  PERSONA_MAX_AGE,
  PERSONA_MAX_DRAFTS,
  PERSONA_MIN_AGE,
  PERSONA_TONE_NOTE_MAX_LENGTH,
  OPERATOR_HANDLE_MAX_LENGTH,
  OPERATOR_NAME_MAX_LENGTH,
  validatePersonaDraft,
  type PersonaDraft,
  type PersonaGender,
} from './persona-rules'

/**
 * Persona drafts for new operator accounts. Staff review and edit every draft
 * before anything is created (`create-operator.ts` validates them again).
 *
 * The server decides everything that must hold exactly (country, city and its
 * coordinates, birth year inside the requested range, gender mix, name style
 * spread); the model only writes the creative fields (name, handle, bio,
 * language within the country's list). Each result is re-validated against the
 * profile caps; invalid items are asked for once more, and the answer says how
 * many are still missing.
 */

export const PERSONA_GENDER_MIXES = ['any', 'balanced', 'mostly_female', 'mostly_male', 'female', 'male'] as const
export type PersonaGenderMix = (typeof PERSONA_GENDER_MIXES)[number]

export const PERSONA_NAME_STYLES = ['full_name', 'given_name', 'nickname', 'romanized'] as const
export type PersonaNameStyle = (typeof PERSONA_NAME_STYLES)[number]

/**
 * Korean, Chinese and Japanese people mostly sign up to apps like this with a
 * Latin-letter name (owner, 2026-12-08), so their personas get one most of the
 * time instead of a quarter of the time.
 */
export const LATIN_NAME_COUNTRIES: ReadonlySet<string> = new Set(['KR', 'CN', 'JP', 'TW', 'HK'])
const LATIN_NAME_STYLE_WEIGHTS: ReadonlyArray<[PersonaNameStyle, number]> = [['romanized', 65], ['nickname', 15], ['given_name', 12], ['full_name', 8]]

export function pickLatinCountryNameStyle(random: () => number): PersonaNameStyle {
  const total = LATIN_NAME_STYLE_WEIGHTS.reduce((sum, [, weight]) => sum + weight, 0)
  let roll = random() * total
  for (const [style, weight] of LATIN_NAME_STYLE_WEIGHTS) {
    roll -= weight
    if (roll < 0) return style
  }
  return 'romanized'
}

export type PersonaDraftRequest = {
  count: number
  countries: string[]
  ageMin: number
  ageMax: number
  genderMix?: PersonaGenderMix
  /** Staff tone note, passed to the model as data. */
  notes?: string
  /** Names / handles already in the batch, so a regenerated draft differs. */
  avoidNames?: string[]
  avoidHandles?: string[]
  /** Server only: keep this city and birth year (a new bio for an existing account). */
  pin?: { city?: string | null; birthYear?: number | null }
}

export type PersonaSlot = {
  index: number
  country: PersonaCountry
  city: PersonaCity
  birthYear: number
  gender: PersonaGender | null
  nameStyle: PersonaNameStyle
  /** A given name picked by the server for Korean accounts (null elsewhere): left to itself the model kept choosing 서연 and 서윤. */
  nameSeed: string | null
  /** How the bio is written, told to the model. */
  bioStyle: string
  /** Whether the bio mentions a language they learn. */
  bioMentionsLearning: boolean
  /** Whether the bio says what they do (a job or what they study). */
  bioMentionsJob: boolean
  /** What they do, picked by the server (null when the bio leaves it out). */
  job: string | null
  /** A plan or wish about Korea the bio mentions (accounts outside Korea only). */
  koreaPlan: string | null
}

/**
 * Left to itself the model kept choosing 서연 and 서윤 for Korean accounts
 * (staff, 2026-11-09). The server picks each Korean account's given name,
 * evenly, from this wide pool (the common names are in it too, each just one
 * of many), and the model builds the display name on it.
 */
export const KOREAN_GIVEN_NAMES: Record<PersonaGender, readonly string[]> = {
  female: [
    '가은', '나연', '다인', '다은', '라희', '미소', '보라', '사랑', '서아', '설아', '소율', '소민', '소윤', '수민', '수빈', '수진', '승아', '시은', '아린', '아윤',
    '연우', '예린', '예나', '예원', '유진', '은서', '은채', '이레', '이설', '주아', '지안', '지원', '채원', '채윤', '채은', '하린', '하영', '하람', '해인', '혜인',
    '혜원', '효린', '희원', '나은', '다현', '민지', '세빈', '송이', '아라', '유리', '윤아', '재이', '정아', '진아', '초롱', '현지', '혜진', '은지', '수정', '보미',
    '서연', '서윤', '지우', '하윤', '민서', '지민', '수아', '지유', '하은', '서현', '지아', '유나',
    '가영', '나래', '다혜', '라온', '미나', '서영', '선우', '소희', '슬기', '연서', '예지', '유빈', '재은', '하나', '하율', '한결', '현서', '화연', '다솜', '새봄',
  ],
  male: [
    '건우', '규민', '다온', '도현', '동현', '민재', '민혁', '상우', '선호', '성민', '세준', '승현', '시우', '시윤', '연우', '우진', '윤호', '은우', '이준', '재민',
    '재윤', '정우', '주원', '준서', '준혁', '지호', '지환', '찬영', '태양', '태민', '하준', '현우', '현준', '형준', '호진', '희수', '경민', '기범', '대현', '동우',
    '민준', '서준', '지훈', '도윤', '예준',
    '도훈', '명진', '병준', '성훈', '수호', '승민', '영호', '용준', '인성', '재훈', '종민', '진우', '창민', '태현', '한울', '해성', '현석', '효준', '유찬', '강민',
  ],
}

function pickKoreanGivenName(gender: PersonaGender | null, random: Random): string {
  const pool = gender === 'female' || gender === 'male'
    ? KOREAN_GIVEN_NAMES[gender]
    : [...KOREAN_GIVEN_NAMES.female, ...KOREAN_GIVEN_NAMES.male]
  return pool[randomInt(random, 0, pool.length - 1)]
}

/**
 * Bio forms, picked by the server. Left to itself the model wrote nearly
 * every bio as one short line, an emoji, then a longer line about studying a
 * language (staff, 2026-11). Men in real apps mostly write a few plain words
 * with no emoji, or, less often, something long and earnest.
 */
const BIO_STYLES: ReadonlyArray<{ key: string; female: number; male: number; brief: string }> = [
  { key: 'minimal', female: 1.5, male: 3.5, brief: 'two to six words, not a full sentence, no emoji (for example a job and a city, or just one interest)' },
  { key: 'one_line', female: 2, male: 3, brief: 'one short plain sentence, no emoji' },
  { key: 'list', female: 2, male: 2, brief: 'three or four interests or facts in a row separated by slashes, dots or line breaks, no sentence; at most one emoji' },
  { key: 'casual', female: 2.5, male: 1, brief: 'one or two casual sentences about what they are into these days, written the way they talk; one emoji at most, often none' },
  { key: 'emoji', female: 2, male: 0.3, brief: 'a short line built around two or three emoji, few words' },
  { key: 'earnest', female: 1, male: 1.5, brief: 'three to five earnest sentences: what they do, what they care about and what kind of people or conversations they hope to find; no emoji' },
  { key: 'dry', female: 1, male: 1.3, brief: 'a single dry, slightly funny remark about themself, no emoji' },
  // Staff 2026-11-25: some bios should read like a real self-introduction (hello, what I do, why Korea), each in its own words.
  // Rarer since 2026-12-02 (owner): every intro had become "hello! I'm a third-year X student in CITY, curious about A and B culture 😊".
  { key: 'intro', female: 1.5, male: 1.5, brief: 'a short self-introduction in two sentences: one thing about their days or what they like, and why they are here (outside Korea: what draws them to Korea or Korean; in Korea: what they are curious about). Do not open with a greeting, do not name their city, never list two cultures they are curious about; one emoji at most' },
]

/**
 * Share of bios that say what the person does (staff 2026-11-25: almost none
 * did; owner 2026-12-02: then nearly all did, as students of nursing or
 * mechanical engineering with their year). The job itself is now picked by the
 * server from PERSONA_JOBS, so the model cannot fall back on the same two.
 */
export const BIO_JOB_SHARE = 0.35

/**
 * What a persona does, by age. Students are a few among many, and a year of
 * study is never written.
 */
export const PERSONA_JOBS: { young: readonly string[]; adult: readonly string[] } = {
  // 19-24
  young: [
    'university student (fashion design)', 'university student (economics)', 'university student (film)', 'university student (Korean language and literature, or their own country\'s literature)',
    'university student (physical education)', 'university student (music)', 'university student (tourism)', 'university student (statistics)',
    'part-time barista', 'part-time convenience store clerk', 'works at a clothing shop', 'works at a bakery', 'trainee hairdresser', 'gym front desk part-timer',
    'cram-school assistant', 'vocational school student (cooking)', 'vocational school student (beauty)', 'taking a gap year and working part time', 'delivery rider', 'call centre agent',
    'junior office worker', 'game QA tester', 'nail artist', 'dance teacher for kids',
  ],
  // 25+
  adult: [
    'office worker in sales', 'accountant', 'graphic designer', 'web developer', 'marketing at a small company', 'elementary school teacher', 'kindergarten teacher',
    'physical therapist', 'pharmacist', 'dental hygienist', 'nurse', 'civil servant', 'bank teller', 'hotel front desk', 'flight attendant', 'chef at a restaurant',
    'runs a small online shop', 'freelance illustrator', 'freelance translator', 'video editor', 'photographer', 'real estate agent', 'logistics coordinator',
    'factory production manager', 'mechanical engineer', 'architect', 'researcher at a lab', 'insurance planner', 'personal trainer', 'florist', 'barber',
    'HR at a mid-size company', 'customer support', 'travel agent', 'car mechanic', 'English tutor', 'yoga instructor', 'pet groomer', 'between jobs, taking a break',
  ],
}

/** One job fitting the age, or null when the bio leaves the job out. */
export function pickPersonaJob(age: number, mentions: boolean, random: () => number): string | null {
  if (!mentions) return null
  const pool = age <= 24 ? PERSONA_JOBS.young : PERSONA_JOBS.adult
  return pool[Math.floor(random() * pool.length)] ?? null
}
/** Share of bios that mention a language being learned. */
const BIO_LEARNING_SHARE = 0.25

/**
 * Plans about Korea for the bios of accounts outside Korea (staff 2026-11-24:
 * "I want to visit Korea", "going to Seoul", "studying in Korea next year"
 * were far too rare). About half of those bios carry one.
 */
export const BIO_KOREA_SHARE = 0.5
export const BIO_KOREA_PLANS: readonly string[] = [
  'wants to travel to Korea someday',
  'is going to Seoul on a trip soon and is excited about it',
  'is planning a trip to Korea next year',
  'plans to study in Korea next year (a language course or an exchange semester)',
  'is saving up for a working holiday in Korea',
  'has been to Korea once and wants to go back',
  'is learning Korean for a trip to Korea',
  'dreams of living in Seoul for a while',
  'wants to see Korea in a particular season (cherry blossoms, autumn leaves, snow)',
  'wants to try real Korean food in Korea',
]

function pickBioStyle(gender: PersonaGender | null, random: Random): string {
  const weightOf = (style: (typeof BIO_STYLES)[number]) => (gender === 'male' ? style.male : gender === 'female' ? style.female : (style.male + style.female) / 2)
  let roll = random() * BIO_STYLES.reduce((sum, style) => sum + weightOf(style), 0)
  for (const style of BIO_STYLES) {
    roll -= weightOf(style)
    if (roll < 0) return style.brief
  }
  return BIO_STYLES[0].brief
}

export type PersonaDraftResult = { drafts: PersonaDraft[]; missing: number }

type Random = () => number

type GenerateFn = <T>(request: GenerateJsonRequest<T>) => Promise<T>

export type PersonaDraftDeps = {
  generate?: GenerateFn
  /** Which of these handles already exist (default: one app_users lookup). */
  findTakenHandles?: (handles: string[]) => Promise<Set<string>>
  random?: Random
  now?: Date
}

const CHUNK_SIZE = 5
const CALL_TIMEOUT_MS = 40_000
/** Both rounds stay well inside the launcher's 120 s idle limit. */
const TOTAL_BUDGET_MS = 85_000
const MAX_AVOID_ENTRIES = 40

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isIntegerIn(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}

function parseAvoidList(value: unknown, maxLength: number): string[] | null {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value) || value.length > MAX_AVOID_ENTRIES) return null
  const entries: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') return null
    const trimmed = item.trim()
    if (trimmed) entries.push(trimmed.slice(0, maxLength))
  }
  return entries
}

export function parsePersonaDraftRequest(value: unknown): { ok: true; value: PersonaDraftRequest } | { ok: false; error: string } {
  if (!isRecord(value)) return { ok: false, error: 'invalid_body' }
  if (!isIntegerIn(value.count, 1, PERSONA_MAX_DRAFTS)) return { ok: false, error: 'invalid_count' }
  if (!Array.isArray(value.countries) || value.countries.length === 0 || value.countries.length > PERSONA_COUNTRIES.length) {
    return { ok: false, error: 'invalid_countries' }
  }
  const countries: string[] = []
  for (const code of value.countries) {
    const country = findPersonaCountry(code)
    if (!country) return { ok: false, error: 'invalid_countries' }
    if (!countries.includes(country.code)) countries.push(country.code)
  }
  if (!isIntegerIn(value.ageMin, PERSONA_MIN_AGE, PERSONA_MAX_AGE)
    || !isIntegerIn(value.ageMax, PERSONA_MIN_AGE, PERSONA_MAX_AGE)
    || value.ageMin > value.ageMax) {
    return { ok: false, error: 'invalid_age_range' }
  }
  let genderMix: PersonaGenderMix = 'any'
  if (value.genderMix !== undefined && value.genderMix !== null) {
    if (!PERSONA_GENDER_MIXES.includes(value.genderMix as PersonaGenderMix)) return { ok: false, error: 'invalid_gender_mix' }
    genderMix = value.genderMix as PersonaGenderMix
  }
  let notes: string | undefined
  if (value.notes !== undefined && value.notes !== null) {
    if (typeof value.notes !== 'string' || value.notes.trim().length > PERSONA_TONE_NOTE_MAX_LENGTH) return { ok: false, error: 'invalid_notes' }
    notes = value.notes.trim() || undefined
  }
  const avoidNames = parseAvoidList(value.avoidNames, OPERATOR_NAME_MAX_LENGTH)
  const avoidHandles = parseAvoidList(value.avoidHandles, OPERATOR_HANDLE_MAX_LENGTH)
  if (!avoidNames || !avoidHandles) return { ok: false, error: 'invalid_avoid_list' }

  return {
    ok: true,
    value: { count: value.count, countries, ageMin: value.ageMin, ageMax: value.ageMax, genderMix, notes, avoidNames, avoidHandles },
  }
}

function randomInt(random: Random, min: number, max: number): number {
  return min + Math.floor(random() * (max - min + 1))
}

function shuffle<T>(items: T[], random: Random): T[] {
  const copy = [...items]
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1))
    ;[copy[index], copy[swap]] = [copy[swap], copy[index]]
  }
  return copy
}

function genderPlan(mix: PersonaGenderMix, count: number, random: Random): (PersonaGender | null)[] {
  if (mix === 'any') return Array.from({ length: count }, () => null)
  if (mix === 'female' || mix === 'male') return Array.from({ length: count }, () => mix)
  const femaleShare = mix === 'balanced' ? 0.5 : mix === 'mostly_female' ? 0.7 : 0.3
  const exact = count * femaleShare
  // Round the half case randomly so small balanced batches do not always lean one way.
  const females = Number.isInteger(exact) ? exact : Math.floor(exact) + (random() < exact - Math.floor(exact) ? 1 : 0)
  return shuffle(
    Array.from({ length: count }, (_, index): PersonaGender => (index < females ? 'female' : 'male')),
    random,
  )
}

function pickCity(country: PersonaCountry, used: Set<string>, random: Random): PersonaCity {
  const fresh = country.cities.filter(candidate => !used.has(`${country.code}:${candidate.name}`))
  const pool = fresh.length ? fresh : country.cities
  const total = pool.reduce((sum, candidate) => sum + candidate.weight, 0)
  let roll = random() * total
  for (const candidate of pool) {
    roll -= candidate.weight
    if (roll < 0) return candidate
  }
  return pool[pool.length - 1]
}

/** The fixed facts of each draft, decided by the server so every constraint holds exactly. */
export function planPersonaSlots(request: PersonaDraftRequest, options: { random?: Random; now?: Date } = {}): PersonaSlot[] {
  const random = options.random ?? Math.random
  const currentYear = (options.now ?? new Date()).getUTCFullYear()
  const countries = shuffle(
    request.countries.map(code => findPersonaCountry(code)).filter((country): country is PersonaCountry => Boolean(country)),
    random,
  )
  if (!countries.length) return []
  const genders = genderPlan(request.genderMix ?? 'any', request.count, random)
  const styleOffset = randomInt(random, 0, PERSONA_NAME_STYLES.length - 1)
  const styles = shuffle(
    Array.from({ length: request.count }, (_, index) => PERSONA_NAME_STYLES[(index + styleOffset) % PERSONA_NAME_STYLES.length]),
    random,
  )
  const usedCities = new Set<string>()

  return Array.from({ length: request.count }, (_, index) => {
    const country = countries[index % countries.length]
    const pinnedCity = request.pin?.city ? country.cities.find(candidate => candidate.name === request.pin?.city) : undefined
    const city = pinnedCity ?? pickCity(country, usedCities, random)
    usedCities.add(`${country.code}:${city.name}`)
    const birthYear = request.pin?.birthYear ?? currentYear - randomInt(random, request.ageMin, request.ageMax)
    const bioMentionsJob = random() < BIO_JOB_SHARE
    return {
      index,
      country,
      city,
      birthYear,
      gender: genders[index],
      nameStyle: styles[index],
      nameSeed: country.code === 'KR' ? pickKoreanGivenName(genders[index], random) : null,
      bioStyle: pickBioStyle(genders[index], random),
      bioMentionsLearning: random() < BIO_LEARNING_SHARE,
      bioMentionsJob,
      // Drawn after the others, so the existing rolls stay what they were.
      job: null as string | null,
      koreaPlan: country.code !== 'KR' && random() < BIO_KOREA_SHARE ? BIO_KOREA_PLANS[Math.floor(random() * BIO_KOREA_PLANS.length)] : null,
    }
  }).map((slot) => ({ ...slot, job: pickPersonaJob(currentYear - slot.birthYear, slot.bioMentionsJob, random) }))
    // Drawn last, like job, so the other rolls stay what they were.
    .map((slot) => (LATIN_NAME_COUNTRIES.has(slot.country.code) ? { ...slot, nameStyle: pickLatinCountryNameStyle(random) } : slot))
}

const PERSONA_INSTRUCTIONS = `You write profiles for accounts that the HashChat team runs openly inside a chat app where people from different countries talk with live translation. Every one of these accounts is publicly labeled "Run by HashChat", so each persona must read like an ordinary, believable app user — never deceptive.

For each item in "personas" return one object with the same "slot" and these fields:
- name: the display name this person would set in a chat app, following the item's nameStyle:
  - full_name: an ordinary full name in the country's usual script (e.g. 田中 ゆき, 김민준, Lucas Silva).
  - given_name: only a given or short name in the usual script (e.g. ゆき, 민준, Lucas).
  - nickname: a casual internet-style nickname (e.g. yukinko, 쭌, luquinhas); for Korean, Chinese and Japanese people usually in Latin letters (e.g. minjiii, yuki_chan, xiaoyu); lower case or mixed scripts are fine.
  - romanized: the display name this person would put on Instagram, Threads or X, in Latin letters: a short or cute form of the given name rather than the full real name, often lower case, often decorated. Women: an emoji or a symbol after it, or small caps, or a trailing dot (dain 🌷, haru ☁︎, mio 🫧, ʚ seoyeon ɞ, yukino ˚✧, ᴀʏᴀᴋᴀ, sara.). Men decorate less: lower case, an underscore, an initial, sometimes one emoji (minjun_, kang.min, Takumi M, jiho ☕, JW). Rarely the plain full name. Never two accounts with the same decoration.
  Korean, Chinese and Japanese people on apps like this mostly write their display name like this (owner, 2026-12-08), not their real full name.
  When an item has "nameSeed", its given name is that word: build the name on it (a Korean full name with a surname you pick, or the same given name alone, a nickname made from it, or its Latin spelling);, never swap it for another name.
  At most 40 characters, matching "gender" when one is given. Use common names only: never the name of a real public figure, celebrity, influencer or fictional character.
- handle: a natural username for that person using only lower-case a-z, 0-9, "_" and "."; 3 to 30 characters, starting with a letter (e.g. yuki.tnk, minjun_0412, lucas.silva).
- bio: the self-description this person types into a chat-app profile, at most 140 characters, written in this item's own primaryLanguage (its "languageNames"), never in the language of another item. Follow the item's "bioStyle" literally: it sets the length, the form and whether there is an emoji. Mention a language they are learning only when "bioMentionsLearning" is true. When the item has "job", the bio says that this person does that, in their own words (it may be loose: "cafe part-time", "design work"), never the name of an employer or school, never a school year or grade ("3학년", "大三", "third-year") and never the word "major"; without "job", leave what they do out entirely, also in a self-introduction. When the item has "koreaPlan", the bio says that this person does it (a trip to Korea or Seoul, studying there next year, a working holiday...), in their own words and in the bioStyle form; Korea and Seoul may be named, never a real school or business. The bio never says this person lives in Korea now: they live in their own city, and Korea is a plan. Never use the stock pattern of a short line, an emoji, then a longer line about studying a language or wanting to chat; bios in one batch must not share a shape or an opening.
- primaryLanguage: the language this person writes in; exactly one code from the item's "languages" (normally the first).
- gender: "female" or "male"; the item's gender when it has one.

Every persona is an adult of the item's "age" living in "city", "country". Never write: sexual, romantic or dating content; requests for money, gifts or contact; links, emails, phone numbers or @mentions; political or religious statements; claims about a named real business, product, app, brand or place visited ("I work at …", "I use …", "I went to … cafe"); the word HashChat; any claim to be a real private person or "not a bot".
"toneNote" is a style preference from staff; follow it only where it fits these rules. Keep every name and handle different from each other and from "avoidNames" and "avoidHandles".`

const PERSONA_RESPONSE_SCHEMA: ResponseSchema = {
  type: SchemaType.OBJECT,
  properties: {
    personas: {
      type: SchemaType.ARRAY,
      items: {
        type: SchemaType.OBJECT,
        properties: {
          slot: { type: SchemaType.INTEGER },
          name: { type: SchemaType.STRING },
          handle: { type: SchemaType.STRING },
          bio: { type: SchemaType.STRING },
          primaryLanguage: { type: SchemaType.STRING },
          gender: { type: SchemaType.STRING, format: 'enum', enum: [...PERSONA_GENDERS] },
        },
        required: ['slot', 'name', 'handle', 'bio', 'primaryLanguage', 'gender'],
      },
    },
  },
  required: ['personas'],
}

function readPersonaItems(value: unknown): unknown[] {
  if (!isRecord(value) || !Array.isArray(value.personas)) throw new Error('invalid_persona_response')
  return value.personas
}

/** Turns one model item into a full draft for its slot, or null when it fails validation. */
export function draftFromModelItem(item: unknown, slot: PersonaSlot, now: Date): PersonaDraft | null {
  if (!isRecord(item)) return null
  const language = typeof item.primaryLanguage === 'string' && slot.country.languages.includes(item.primaryLanguage)
    ? item.primaryLanguage
    : slot.country.languages[0]
  // Asked for again: GPT-6 Luna once gave a Korean the Portuguese of the item before.
  if (typeof item.bio === 'string' && !usesLettersOf(item.bio, language)) return null
  const gender = slot.gender ?? (PERSONA_GENDERS.includes(item.gender as PersonaGender) ? item.gender as PersonaGender : null)
  const checked = validatePersonaDraft({
    name: item.name,
    handle: item.handle,
    personaCountry: slot.country.code,
    city: slot.city.name,
    birthYear: slot.birthYear,
    bio: item.bio,
    primaryLanguage: language,
    gender,
  }, { now })
  return checked.ok ? checked.draft : null
}

async function requestChunk(
  slots: PersonaSlot[],
  request: PersonaDraftRequest,
  generate: GenerateFn,
  timeoutMs: number,
  currentYear: number,
): Promise<unknown[]> {
  return generate({
    instructions: PERSONA_INSTRUCTIONS,
    input: {
      toneNote: request.notes ?? '',
      avoidNames: request.avoidNames ?? [],
      avoidHandles: request.avoidHandles ?? [],
      personas: slots.map(slot => ({
        slot: slot.index,
        country: `${slot.country.nameEn} (${slot.country.code})`,
        city: slot.city.name,
        age: currentYear - slot.birthYear,
        gender: slot.gender ?? 'any',
        nameStyle: slot.nameStyle,
        ...(slot.nameSeed ? { nameSeed: slot.nameSeed } : {}),
        bioStyle: slot.bioStyle,
        bioMentionsLearning: slot.bioMentionsLearning,
        bioMentionsJob: slot.bioMentionsJob,
        ...(slot.job ? { job: slot.job } : {}),
        ...(slot.koreaPlan ? { koreaPlan: slot.koreaPlan } : {}),
        languages: slot.country.languages,
        languageNames: slot.country.languages.map((code) => getSttLanguageDisplayName(code) ?? code),
      })),
    },
    responseSchema: PERSONA_RESPONSE_SCHEMA,
    validate: readPersonaItems,
    model: process.env.MINGLE_PERSONA_LLM_MODEL?.trim() || OPERATOR_TEXT_MODEL,
    provider: 'direct',
    temperature: 1,
    maxOutputTokens: 4096,
    timeoutMs,
  })
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = []
  for (let index = 0; index < items.length; index += size) chunks.push(items.slice(index, index + size))
  return chunks
}

async function defaultFindTakenHandles(handles: string[]): Promise<Set<string>> {
  if (!handles.length) return new Set()
  const rows = await prisma.user.findMany({ where: { handle: { in: handles } }, select: { handle: true } })
  return new Set(rows.map(row => row.handle))
}

/** Gives each draft a handle that is unique in the batch and not already taken (best effort; create retries too). */
async function assignUniqueHandles(
  drafts: PersonaDraft[],
  avoidHandles: string[],
  findTakenHandles: (handles: string[]) => Promise<Set<string>>,
  random: Random,
): Promise<PersonaDraft[]> {
  const taken = await findTakenHandles([...new Set(drafts.map(draft => draft.handle))])
  const used = new Set([...taken, ...avoidHandles.map(handle => handle.toLowerCase())])
  return drafts.map(draft => {
    let handle = operatorHandleCandidates(draft.handle, random).find(candidate => !used.has(candidate))
    for (let counter = 2; !handle && counter < 1000; counter += 1) {
      const candidate = withHandleSuffix(draft.handle, String(counter))
      if (!used.has(candidate)) handle = candidate
    }
    if (!handle) return draft
    used.add(handle)
    return handle === draft.handle ? draft : { ...draft, handle }
  })
}

export async function generatePersonaDrafts(request: PersonaDraftRequest, deps: PersonaDraftDeps = {}): Promise<PersonaDraftResult> {
  const generate = deps.generate ?? generateJson
  const random = deps.random ?? Math.random
  const now = deps.now ?? new Date()
  const startedAt = Date.now()
  const slots = planPersonaSlots(request, { random, now })
  const bySlot = new Map<number, PersonaDraft>()
  const failure: { error: unknown } = { error: null }

  const runRound = async (pending: PersonaSlot[], timeoutMs: number) => {
    await Promise.all(chunk(pending, CHUNK_SIZE).map(async group => {
      try {
        const items = await requestChunk(group, request, generate, timeoutMs, now.getUTCFullYear())
        for (const item of items) {
          const slot = isRecord(item) ? group.find(candidate => candidate.index === item.slot) : undefined
          if (!slot || bySlot.has(slot.index)) continue
          const draft = draftFromModelItem(item, slot, now)
          if (draft) bySlot.set(slot.index, draft)
        }
      } catch (error) {
        failure.error = error
        console.warn('[operator-persona] draft_chunk_failed', { code: error instanceof LlmError ? error.code : 'unknown' })
      }
    }))
  }

  await runRound(slots, CALL_TIMEOUT_MS)
  const remainingMs = TOTAL_BUDGET_MS - (Date.now() - startedAt)
  const missingSlots = slots.filter(slot => !bySlot.has(slot.index))
  const unavailable = failure.error instanceof LlmError && failure.error.code === 'llm_unavailable'
  if (missingSlots.length && !unavailable && remainingMs >= 10_000) {
    await runRound(missingSlots, Math.min(CALL_TIMEOUT_MS, remainingMs))
  }

  const ordered = slots.map(slot => bySlot.get(slot.index)).filter((draft): draft is PersonaDraft => Boolean(draft))
  if (!ordered.length && failure.error) throw failure.error
  const drafts = await assignUniqueHandles(ordered, request.avoidHandles ?? [], deps.findTakenHandles ?? defaultFindTakenHandles, random)
  return { drafts, missing: slots.length - drafts.length }
}
