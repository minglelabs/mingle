import { SchemaType, type ResponseSchema } from '@google/generative-ai'
import { getSttLanguageDisplayName } from '@/lib/stt-languages'
import { generateJson, type GenerateJsonRequest, OPERATOR_POST_TEXT_MODEL } from '@/server/llm/generate-json'
import { hasContactDetails } from '@/server/operators/persona-rules'
import { encodePostPhoto, INTRO_PHOTO_SETUP, PHOTO_BOOTH_MARKER, PHOTO_BOOTH_SETUP, pickPostPhoto, PROFILE_PHOTO_MARKER, type PostPhotoKind } from './post-photo'
import { canonicalizeSttLanguageCode } from '@/lib/stt-languages'
import { learnerLevelForDots, learnerPlan, posterProfile, type LearnerPlan, type PosterProfile } from './poster-profile'

/**
 * Writes latent posts for one operator account: original short posts in the
 * account's own language and voice, in the style common on language-exchange
 * apps. The server picks the topics (so one account's 200 posts cover many
 * subjects); the model only writes the text. Because a post may go out
 * months later, nothing in it may depend on the date.
 */
export const RESERVE_CHUNK_SIZE = 20
export const RESERVE_POST_MAX_CHARS = 200
/**
 * Hard limits on a generated post (owner, 2026-12-15: "포스팅들도 글 너무 길어";
 * the prompt alone left the median at about 45 characters and hellos at 135).
 * Width counts a Hangul, kana or Chinese character as two, so the limit reads
 * the same in every script. A post over it is dropped and the next run
 * writes another one.
 */
export const RESERVE_POST_MAX_LINES = 2
export const RESERVE_POST_MAX_WIDTH = 50
/** Self-introductions and hellos: name / age / city may stand on three short lines. */
export const RESERVE_INTRO_MAX_LINES = 3
export const RESERVE_INTRO_MAX_WIDTH = 70
const IMAGE_PROMPT_MAX_CHARS = 600
const AVOID_SAMPLE_MAX = 40
const AVOID_SAMPLE_CHARS = 60
const CALL_TIMEOUT_MS = 120_000
/** Post text: Claude Opus 5.6 on the Anthropic API, never the ChatGPT pool (staff decided 2026-11-22; photos stay on the pool). */
export const RESERVE_DEFAULT_MODEL = OPERATOR_POST_TEXT_MODEL

export function resolveReserveModel(env: NodeJS.ProcessEnv = process.env): string {
  return env.OPERATOR_POST_RESERVE_MODEL?.trim() || RESERVE_DEFAULT_MODEL
}

/** Post kinds seen on language-exchange apps; `weight` is the relative share. */
export const RESERVE_TOPICS: ReadonlyArray<{ key: string; weight: number; brief: string }> = [
  { key: 'daily_moment', weight: 5, brief: 'a small moment from an ordinary day (commute, errands, a walk, home)' },
  { key: 'food', weight: 5, brief: 'something they ate, cooked or crave; local food of their city' },
  { key: 'language_question', weight: 4, brief: 'a question about a language they are learning: a word, an expression, a nuance they find confusing' },
  { key: 'language_progress', weight: 3, brief: 'how their language study is going: a small win, a struggle, a habit' },
  { key: 'culture_curiosity', weight: 3, brief: 'something about another country\'s culture they are curious about, asked to people from there' },
  { key: 'own_culture', weight: 3, brief: 'something about daily life or customs where they live that foreigners may not know' },
  { key: 'media', weight: 4, brief: 'a drama, film, song, book, game or anime they enjoy, without claiming it is new' },
  { key: 'hobby', weight: 4, brief: 'a hobby or something they are practicing (sport, music, drawing, photography, cooking)' },
  { key: 'work_study', weight: 3, brief: 'work or study life in general terms: tiredness, motivation, a small complaint or joy' },
  { key: 'travel_wish', weight: 3, brief: 'a place they want to visit or a memory of a trip' },
  { key: 'recommendation_request', weight: 3, brief: 'asking others for a recommendation (music, shows, food, places, study methods)' },
  { key: 'thought', weight: 3, brief: 'a light thought or feeling, a mood, a small observation about people or life' },
  { key: 'question_to_everyone', weight: 3, brief: 'an easy question to everyone that invites replies (preferences, habits, this-or-that)' },
  { key: 'looking_for_friends', weight: 5, brief: 'looking for friends or a language partner: what they want to talk about, what they can teach in return, an invitation to message them' },
  { key: 'self_intro', weight: 4, brief: 'introducing themself in a few words: where they are from and one thing they like or do; sometimes two or three bare facts of a word or two each on separate lines' },
  // Staff 2026-11-25: hello posts from someone new (and self-introductions) are the posts that may run longer.
  { key: 'greeting', weight: 3, brief: 'a hello from someone new here: hi plus one thing (where they are from, or what they want here); one short line' },
  { key: 'place_request', weight: 3, brief: 'asking about real places or plans: where to go, what to eat or see in a named city or neighborhood, or whether anyone wants to study or talk together' },
  { key: 'photo_caption', weight: 4, brief: 'a caption of a few words for the attached photo, nothing more' },
  // Staff 2026-11-24: a very common post is a good photo of oneself with a two-line intro, mostly without a name.
  { key: 'photo_intro', weight: 6, brief: 'a photo of themself with a very short self-introduction: only their age and nationality or city, maybe one thing they like or want here, often asking back ("And you?", "where are you from?"); no name; one or two short lines' },
  { key: 'photo_intro_named', weight: 2.5, brief: 'a photo of themself with a very short self-introduction starting with their first name, then their age and nationality or city, maybe one thing they like, sometimes asking back ("And you?"); one or two short lines' },
  // Only for accounts outside Korea (pickReserveTopics `korea`): the app is where they meet Koreans.
  { key: 'korea_trip', weight: 0, brief: 'a trip to Korea they are on right now or just came back from: a named spot (a Seoul neighborhood, a palace, a market, a café street, a beach in Busan or Jeju), a Korean dish they tried there, something that surprised them; written by someone who loves Korea' },
  { key: 'korean_study', weight: 0, brief: 'studying Korean: one concrete Korean word, expression, ending or 반말/존댓말 nuance that confused or amused them, a K-drama or K-pop line they looked up, or asking Koreans how they really say something; quote the Korean itself' },
  { key: 'korean_friends', weight: 0, brief: 'Korean friends: wanting to make Korean friends or a Korean language partner, or a small concrete moment with a Korean friend (what they ate together, a phrase the friend taught them, a culture gap that made them laugh)' },
]

/** Topics of accounts outside Korea, by weight (the others sum to about 70, so these are about a fifth of their posts). */
export const KOREA_TOPIC_WEIGHTS: Readonly<Record<string, number>> = { korea_trip: 8, korean_study: 6, korean_friends: 6 }

/** Topics that always go out with a photo, and the place the photo was taken when it is not the author's city. */
const PHOTO_TOPICS = new Set(['photo_caption', 'korea_trip', 'korean_friends', 'photo_intro', 'photo_intro_named'])
const INTRO_TOPICS = new Set(['photo_intro', 'photo_intro_named'])
/** Self-introductions and hellos: the only posts that may take a third short line (RESERVE_INTRO_MAX_LINES). */
const LONG_TOPICS = new Set(['self_intro', 'greeting', 'photo_intro', 'photo_intro_named'])
const LONG_SHAPE = 'a self-introduction or hello: a few words, one or two short lines, casual, never a formal letter'
/**
 * Photo-booth prints (인생네컷) of East and Southeast Asian accounts (staff
 * 2026-11-24: about 3 % of all posts for women, 1 % for men; those accounts
 * are about 43 % and 30 % of the live ones, so these are their own shares).
 */
const PHOTO_BOOTH_SHARE = { female: 0.07, male: 0.033 } as const
const BOOTH_LANGUAGES = /^(ko|ja|zh|vi|th|id|ms|fil|tl)\b/i

/** Half the photo intros show the account's own profile photo; the other half a new flattering photo. */
const INTRO_PROFILE_PHOTO_SHARE = 0.5
const KOREA_TRIP_PLACES: ReadonlyArray<{ place: string; weight: number }> = [
  { place: 'Seoul, South Korea', weight: 6 },
  { place: 'Busan, South Korea', weight: 2 },
  { place: 'Jeju Island, South Korea', weight: 1.5 },
  { place: 'Gyeongju, South Korea', weight: 0.5 },
  { place: 'Jeonju, South Korea', weight: 0.5 },
]

function pickKoreaTripPlace(random: Random): string {
  const total = KOREA_TRIP_PLACES.reduce((sum, entry) => sum + entry.weight, 0)
  let roll = random() * total
  for (const entry of KOREA_TRIP_PLACES) {
    roll -= entry.weight
    if (roll < 0) return entry.place
  }
  return KOREA_TRIP_PLACES[0].place
}

/** True for a persona living in Korea (country code or name). */
export function isKoreaCountry(country: string | null | undefined): boolean {
  const value = (country ?? '').trim().toLowerCase()
  return value === 'kr' || value === 'kor' || value === 'korea' || value === 'south korea' || value === 'republic of korea' || value === '대한민국' || value === '한국'
}

type Random = () => number

/** `count` topic keys by weight. `factors` are the account's tastes; a favored topic may repeat more within a chunk. */
export function pickReserveTopics(
  count: number,
  random: Random = Math.random,
  factors: Record<string, number> = {},
  options: { korea?: boolean } = {},
): string[] {
  const weighted = RESERVE_TOPICS.map((topic) => ({
    key: topic.key,
    weight: (options.korea ? KOREA_TOPIC_WEIGHTS[topic.key] ?? topic.weight : topic.weight) * (factors[topic.key] ?? 1),
  })).filter((topic) => topic.weight > 0)
  const total = weighted.reduce((sum, topic) => sum + topic.weight, 0)
  const used = new Map<string, number>()
  const picked: string[] = []
  let guard = count * 40
  while (picked.length < count && guard-- > 0) {
    let roll = random() * total
    let chosen = weighted[weighted.length - 1]
    for (const topic of weighted) {
      roll -= topic.weight
      if (roll < 0) {
        chosen = topic
        break
      }
    }
    const cap = (factors[chosen.key] ?? 1) > 1 ? Math.ceil(count / 3) : 2
    if ((used.get(chosen.key) ?? 0) >= cap) continue
    used.set(chosen.key, (used.get(chosen.key) ?? 0) + 1)
    picked.push(chosen.key)
  }
  return picked
}

export type LearningLanguage = { language: string; level: number | null }

/**
 * What the account is learning and how often it posts in that language. The
 * level shown on its profile (관심 언어) wins over the seeded one, so posts
 * match the profile also after staff change it.
 */
export function reserveLearnerPlan(seed: string, nativeLanguage: string, learning: readonly LearningLanguage[] = []): LearnerPlan {
  const plan = learnerPlan(seed, nativeLanguage)
  const code = canonicalizeSttLanguageCode(plan.language)
  const stored = learning.find((entry) => canonicalizeSttLanguageCode(entry.language) === code)
  const level = learnerLevelForDots(stored?.level)
  return level ? { ...plan, level } : plan
}

/** The posting personality of an account, by its id. */
export function reservePosterProfile(seed: string, gender: string | null = null): PosterProfile {
  return posterProfile(seed, RESERVE_TOPICS.map((topic) => topic.key), gender)
}

/**
 * The form of one post. The server picks it per slot: left to itself the
 * model writes every post as one complete, polite, reflective sentence.
 */
export const RESERVE_SHAPES: ReadonlyArray<{ key: string; weight: number; brief: string }> = [
  { key: 'fragment', weight: 6, brief: 'a fragment of two to eight words, not a complete sentence, like something muttered' },
  { key: 'one_liner', weight: 4, brief: 'one short blunt sentence' },
  { key: 'reaction', weight: 2, brief: 'a complaint, a groan or an excited outburst about one concrete thing that just happened' },
  { key: 'question', weight: 2, brief: 'only a short direct question, with no lead-in before it' },
  { key: 'few_lines', weight: 1.5, brief: 'one short sentence that includes one concrete detail (a number, a dish, a title, a place)' },
  { key: 'story', weight: 0.3, brief: 'a tiny story in two very short lines, ending flat or with a small joke rather than a lesson' },
  { key: 'list', weight: 0.2, brief: 'two items of a word or two, on two lines' },
]

function pickShape(random: Random, factors: Record<string, number>): { key: string; brief: string } {
  const weighted = RESERVE_SHAPES.map((shape) => ({ ...shape, weight: shape.weight * (factors[shape.key] ?? 1) }))
  const total = weighted.reduce((sum, shape) => sum + shape.weight, 0)
  let roll = random() * total
  for (const shape of weighted) {
    roll -= shape.weight
    if (roll < 0) return shape
  }
  return weighted[0]
}

export type ReservePersona = {
  name: string | null
  bio: string | null
  age: number | null
  city: string | null
  country: string | null
  /** The language every post is written in (primaryLanguages[0]). */
  language: string
  /** The profile's 관심 언어 with their 1-5 level; never sent to the model as is. */
  learning?: LearningLanguage[]
  gender?: string | null
}

function modelPersona({ learning: _learning, ...persona }: ReservePersona): Omit<ReservePersona, 'learning'> {
  return persona
}

export type GeneratedReservePost = {
  topic: string
  text: string
  /** The language the post was written in. */
  language: string
  /** What the attached photo shows, or null for a text-only post. */
  imagePrompt: string | null
}

/**
 * Readers must never sense that a post or comment was machine-written: once
 * they do, the immersion is gone (shared by the post and comment prompts).
 */
export const IMMERSION_RULE = 'Absolutely never let it read as AI-written: readers who sense a machine lose their immersion at once and stop trusting everyone here. No polished, balanced, over-helpful or explaining tone, no textbook phrasing, no lists, no stock filler; write it the way this one person would actually thumb it out on their phone, imperfect and casual.'

export function buildReserveInstructions(persona: Pick<ReservePersona, 'language'>): string {
  const languageName = getSttLanguageDisplayName(persona.language, 'en') || persona.language
  return [
    'You ghostwrite short social posts for one person on HashChat, an app where people from different countries chat and learn each other\'s languages.',
    'The input JSON has "persona" (who is posting), "poster" (what kind of poster this person is: "type", "length" and "voice", their typing habits and quirks), "learner" (the language they are learning and their level), "slots" (one post per slot; each has a number, a "topic", a "shape", a "language" and "photo"), and "alreadyWritten" (the starts of posts this person already has).',
    `Each slot names the language to write in. ${languageName} (${persona.language}) is this person's own language: write those posts exactly the way a native speaker of the persona's age types on their phone to friends, with the slang, abbreviations, sentence endings and written laughter that are normal in that language right now.`,
    'A slot in any other language is written by this person as a learner of it, at the level in "learner". Make the level audible: the mistakes and stiffness that a native speaker of the persona\'s own language really makes in that language, not random errors. Learner posts are simpler and more polite than the person\'s native posts, the poster quirks mostly do not carry over, and a learner may add the same line in their own language underneath.',
    'When a slot has "photo", the post goes out with one phone photo of that kind; when "photo" is false there is no photo and "photo" stays empty. Write the text as a caption or remark that fits the photo, and describe the photo in "photo" in English, in one or two sentences, as a casual phone snapshot: what is in it, where, and how it is framed.',
    'Photo kinds: "self" shows the poster with their face; "self_faceless" shows the poster but not their face; "self_back" shows the poster from behind; "friends" shows the poster with friends; "scene" shows no recognizable person (a street, a view, a shop front, a pet, an object, a desk, a hand holding something, or food or a drink, which is at most one scene in three). A slot with a photo usually also has a "setup" (who took it, framing, pose; for a scene, how it is framed): follow it, and pick a concrete place in the persona\'s city and an outfit that fit the post and the person. Never a shot looking down at the poster\'s own feet, legs, shoes or lap. Refer to the poster as "the poster" and never describe their face, hair or body: that is added later. Everyone is an adult; no school uniforms.',
    'When a slot has "photoPlace", the poster is on a trip there: the photo was taken in that place, not in the persona\'s city, so pick a concrete real spot there (a named street, palace, market, café, beach or view) and write the post as a visitor.',
    'Get the real world right in the photo: a landmark is only where it really stands as seen from that spot, and anything the description says about the body is anatomically possible. Most photos are taken in ordinary daylight, indoors or at night; a sunset, dusk or evening-sun photo is rare (at most one post in fifteen), and when there is one it faces west (an east-facing beach like Haeundae or Gwangalli has sunrises, not sunsets).',
    'What is on their own screen (notes, a chat, a map, a playlist, a score) is a screenshot, not a "scene": start the description with "Screenshot of", and never describe a photo of a phone or computer screen.',
    'Never a photo of handwriting or study material (a notebook, handwritten notes, flashcards, a textbook or worksheet page): drawn, they look fake. For a study or language post, show where they are or what they see right now (the street, the subway, their room, a meal, a view) or make the post about something else.',
    'A café table with a coffee and a laptop is the most overused photo there is (staff, 2026-11-25): never use it for a study, work or language post; at most a rare photo of a café when the post is about that café itself, and then without a laptop.',
    'People post in wildly different ways, and "poster" is how this one does. It comes first: where it conflicts with the general advice below, "poster" wins. Let the type, length and voice show clearly across the set, so that this person could not be mistaken for another account. Register and punctuation hold in every post; each quirk shows in only about one post in three, never in all of them, and never in the same position twice in a row.',
    'Follow each slot\'s "shape" literally. The shapes differ on purpose: the posts must not share one length, one rhythm or one sentence ending.',
    'Keep every post very short (owner, 2026-12-08: real people here post a few words, half are under 15 characters, and many photos go up with one word or an emoji): most posts are two to six words, none runs past two short lines, whatever "poster" says about length. Hard limit, checked after you answer: at most about 50 Latin letters or 25 Korean, Japanese or Chinese characters (a hello or self-introduction: 70 / 35); a longer post is thrown away. A hello is "hi" plus one thing, never a paragraph.',
    'What makes a post sound human: it is about one specific thing (the actual dish, the actual title, the number of hours, the exact annoying thing), it starts in the middle without setting the scene, and it does not explain how the writer feels about it.',
    'What makes a post sound machine-written, so never do it: a tidy general statement about what is nice, precious or special; describing a mood or an atmosphere; a reflective conclusion or a lesson; balanced, complete, well-formed sentences one after another; addressing "everyone"; asking a survey-like question about preferences in formal wording; words like "truly", "precious", "special", "moment", "time to" used to wrap up a feeling.',
    'Imperfection is welcome: dropped subjects and particles, a run-on, an abrupt stop, a mild typo once in a while. Mild grumbling, laziness, boredom and self-mockery are more common than gratitude.',
    'Emoji and laughter only as the voice says. A habit shows in some posts, not in every one: most posts must not end the same way (same emoji position, same trailing dots, same laughter). No hashtags.',
    'Questions must not all open the same way (not always "everyone" or "does anyone"); often just ask the thing.',
    'Every post must differ from the others and from "alreadyWritten" in subject and opening words.',
    'The posts are published on unknown future days. Words like "today", "just now", "earlier" and "tonight" are fine. Never mention a date, weekday, month, season, weather, temperature, holiday, exam period or current event.',
    'Use only facts consistent with the persona. Do not invent a specific employer, school or real person. No politics, religion debate, sexual content, or anything about money or selling.',
    'Never include contact details, links, other apps, @mentions or phone numbers, and never mention HashChat or being an AI.',
    IMMERSION_RULE,
    'Answer with JSON: {"posts": [{"slot": <number>, "text": "<the post>", "photo": "<photo description or empty>"}]} with exactly one entry per slot.',
  ].join('\n')
}

const RESPONSE_SCHEMA: ResponseSchema = {
  type: SchemaType.OBJECT,
  properties: {
    posts: {
      type: SchemaType.ARRAY,
      items: {
        type: SchemaType.OBJECT,
        properties: { slot: { type: SchemaType.INTEGER }, text: { type: SchemaType.STRING }, photo: { type: SchemaType.STRING } },
        required: ['slot', 'text'],
      },
    },
  },
  required: ['posts'],
}

const MINGLE_PATTERN = /mingle|hash\s?chat|밍글|해시\s?챗|ミングル|ハッシュチャット/i
const HASHTAG_PATTERN = /(^|\s)#\S/

/** A usable post text, or null. */
export function cleanReservePost(raw: unknown, topic: string | null = null): string | null {
  if (typeof raw !== 'string') return null
  const text = raw.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\n{2,}/g, '\n').trim()
  if (!text || Array.from(text).length > RESERVE_POST_MAX_CHARS) return null
  const intro = topic !== null && LONG_TOPICS.has(topic)
  if (text.split('\n').length > (intro ? RESERVE_INTRO_MAX_LINES : RESERVE_POST_MAX_LINES)) return null
  if (reservePostWidth(text) > (intro ? RESERVE_INTRO_MAX_WIDTH : RESERVE_POST_MAX_WIDTH)) return null
  if (hasContactDetails(text) || MINGLE_PATTERN.test(text) || HASHTAG_PATTERN.test(text)) return null
  return text
}

const WIDE_CHAR = /[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u

/** Length as it reads: a Hangul, kana or Chinese character counts as two, line breaks not at all. */
export function reservePostWidth(text: string): number {
  return Array.from(text.replace(/\n/g, '')).reduce((sum, char) => sum + (WIDE_CHAR.test(char) ? 2 : 1), 0)
}

/** Comparison key that ignores case, spacing and punctuation. */
export function reservePostKey(text: string): string {
  return text.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '')
}

type GenerateFn = <T>(request: GenerateJsonRequest<T>) => Promise<T>

/**
 * One model call: up to `topics.length` posts for the persona. Invalid and
 * duplicate items are dropped, so the result may be shorter than asked.
 * Throws `LlmError` when the call itself fails.
 */
export async function generateReservePosts(args: {
  persona: ReservePersona
  topics: string[]
  /** Texts the account already has (published or waiting), to steer away from repeats. */
  existingTexts: string[]
  generate?: GenerateFn
  model?: string
  random?: Random
  /** Decides the account's posting personality; the account id. Defaults to the persona itself. */
  seed?: string
  /** Rewriting a post staff sent back: the old text and what staff want changed. */
  revision?: { previousText: string; feedback: string | null }
  /**
   * Every post gets a photo of one of these kinds, drawn from a reference photo
   * (owner, 2026-12-22: no post without a reference photo any more).
   */
  photoKinds?: readonly PostPhotoKind[]
}): Promise<GeneratedReservePost[]> {
  const generate = args.generate ?? generateJson
  const briefs = new Map(RESERVE_TOPICS.map((topic) => [topic.key, topic.brief]))
  const random = args.random ?? Math.random
  const profile = reservePosterProfile(args.seed ?? `${args.persona.name ?? ''}|${args.persona.city ?? ''}|${args.persona.language}`, args.persona.gender ?? null)
  const seed = args.seed ?? `${args.persona.name ?? ''}|${args.persona.city ?? ''}|${args.persona.language}`
  const learner = reserveLearnerPlan(seed, args.persona.language, args.persona.learning)
  const boothShare = BOOTH_LANGUAGES.test(args.persona.language)
    ? args.persona.gender === 'female' ? PHOTO_BOOTH_SHARE.female : args.persona.gender === 'male' ? PHOTO_BOOTH_SHARE.male : 0
    : 0
  const kinds = args.photoKinds
  const selfAllowed = !kinds || kinds.includes('self')
  const slots = args.topics.map((topic, index) => {
    const language = random() < learner.share ? learner.language : args.persona.language
    // Not instead of a photo intro, which shows one good photo of them.
    const booth = selfAllowed && !INTRO_TOPICS.has(topic) && random() < boothShare
    return {
      slot: index + 1,
      topic: briefs.get(topic) ?? topic,
      shape: LONG_TOPICS.has(topic) ? LONG_SHAPE : pickShape(random, profile.shapeFactors).brief,
      language,
      photo: booth
        ? { kind: 'self' as const, setup: PHOTO_BOOTH_SETUP }
        : INTRO_TOPICS.has(topic) && selfAllowed
        ? { kind: 'self' as const, setup: INTRO_PHOTO_SETUP }
        : kinds || PHOTO_TOPICS.has(topic) || random() < profile.photoShare ? pickPostPhoto(random, kinds) : null,
      photoBooth: booth,
      photoPlace: topic === 'korea_trip' ? pickKoreaTripPlace(random) : null,
      // The profile photo itself is not drawn from a reference photo.
      profilePhoto: !kinds && INTRO_TOPICS.has(topic) && random() < INTRO_PROFILE_PHOTO_SHARE,
    }
  })
  const seen = new Set(args.existingTexts.map(reservePostKey))

  const revisionLine = args.revision
    ? `The input also has "revision": staff sent back a post of this person ("previousText"). Write a replacement for the slot that is clearly different from it${args.revision.feedback ? ', and follow the staff "feedback" first, also where it conflicts with the advice above' : ''}.`
    : null
  const items = await generate({
    instructions: [buildReserveInstructions(args.persona), ...(revisionLine ? [revisionLine] : [])].join('\n'),
    input: {
      persona: modelPersona(args.persona),
      poster: { type: profile.type.brief, length: profile.length.brief, voice: profile.voice },
      learner: { language: learner.language, level: learner.level.brief },
      slots: slots.map(({ photoPlace, profilePhoto: _profilePhoto, photoBooth: _photoBooth, ...slot }) => ({
        ...slot,
        photo: slot.photo ? slot.photo.kind : false,
        ...(slot.photo?.setup ? { setup: slot.photo.setup } : {}),
        ...(slot.photo && photoPlace ? { photoPlace } : {}),
      })),
      alreadyWritten: args.existingTexts.slice(-AVOID_SAMPLE_MAX).map((text) => Array.from(text).slice(0, AVOID_SAMPLE_CHARS).join('')),
      ...(args.revision ? { revision: { previousText: args.revision.previousText, ...(args.revision.feedback ? { feedback: args.revision.feedback } : {}) } } : {}),
    },
    responseSchema: RESPONSE_SCHEMA,
    validate: (value) => {
      const posts = (value as { posts?: unknown } | null)?.posts
      if (!Array.isArray(posts)) throw new Error('invalid_posts')
      return posts as Array<{ slot?: unknown; text?: unknown; photo?: unknown }>
    },
    model: args.model ?? resolveReserveModel(),
    provider: 'direct',
    effort: 'medium',
    temperature: 1,
    maxOutputTokens: 8192,
    timeoutMs: CALL_TIMEOUT_MS,
  })

  return collectGeneratedPosts(items, slots, args.topics, seen, args.persona.language)
}

/**
 * A new text for one post staff are reviewing, the photo kept: same person,
 * same language, same photo (the caption must fit it), clearly different from
 * the old text, staff feedback first. Null when nothing usable came back.
 * Throws `LlmError` when the call itself fails.
 */
export async function rewriteReservePostText(args: {
  persona: ReservePersona
  previousText: string
  /** The post's language (its own, or the persona's). */
  language: string
  /** The photo it goes out with: kind and description. Null for a text post. */
  photo: { kind: string; description: string } | null
  feedback: string | null
  existingTexts: string[]
  seed: string
  topic: string | null
  /** Everything on the account's profile, so the text sounds like this exact person. */
  profile?: {
    gender: string | null
    age: number | null
    city: string | null
    country: string | null
    bio: string | null
    speaks: string[]
    learning: Array<{ language: string; level: number | null }>
  }
  generate?: GenerateFn
}): Promise<string | null> {
  const generate = args.generate ?? generateJson
  const profile = reservePosterProfile(args.seed, args.persona.gender ?? args.profile?.gender ?? null)
  const learner = reserveLearnerPlan(args.seed, args.persona.language, args.persona.learning ?? args.profile?.learning)
  const briefs = new Map(RESERVE_TOPICS.map((topic) => [topic.key, topic.brief]))
  const items = await generate({
    instructions: [
      buildReserveInstructions(args.persona),
      'This call rewrites ONE post staff sent back, so "slots" has one slot. Its photo is already decided: "fixedPhoto" describes it. Keep that photo and write a new text that fits it as its caption; copy "fixedPhoto" unchanged into "photo" (empty when there is none).',
      `The input also has "revision": the post's current text ("previousText"). The new text must be clearly different from it in wording and opening${args.feedback ? ', and follow the staff "feedback" first, also where it conflicts with the advice above' : ''}.`,
      'Keep what the post is about (the subject of "previousText" and the photo) unless the staff "feedback" asks for something else; change how it is said.',
      'Do not copy the register, length or sentence endings of "previousText": staff sent it back, so it may be off. Write it the way this person really posts: usually a few words or one short line, never a paragraph (a self-introduction or hello: at most two short lines).',
      'Register: someone under 40 posting on a social app writes casually. In Korean that means 반말 or short 해요-style endings with ㅋㅋ/ㅠㅠ as the voice allows, never the written -습니다/-ㅂ니다 style; in other languages, the casual phone register of that age.',
      'The input also has "profile": everything on this person\'s profile (gender, age, city and country, bio, the languages they speak and the ones they learn with a level from 1 to 5). The text must be something this exact person would post: their age group\'s everyday register in their own language (a young native speaker types casually to friends, not in polite written style, unless "poster" says otherwise), their life as the bio tells it (job or study, where they live, what they like), their gender, and, when the slot is in a language they learn, that level. Use facts from the bio; never contradict the profile or invent a different life.',
    ].join('\n'),
    input: {
      persona: modelPersona(args.persona),
      poster: { type: profile.type.brief, length: profile.length.brief, voice: profile.voice },
      learner: { language: learner.language, level: learner.level.brief },
      slots: [{
        slot: 1,
        topic: args.topic ? briefs.get(args.topic) ?? args.topic : 'the same subject as previousText',
        shape: 'whatever fits this person and the photo best; usually short, as "poster" says',
        language: args.language,
        photo: args.photo ? args.photo.kind : false,
        ...(args.photo ? { fixedPhoto: args.photo.description } : {}),
      }],
      alreadyWritten: args.existingTexts.slice(-AVOID_SAMPLE_MAX).map((text) => Array.from(text).slice(0, AVOID_SAMPLE_CHARS).join('')),
      revision: { previousText: args.previousText, ...(args.feedback ? { feedback: args.feedback } : {}) },
      ...(args.profile ? { profile: args.profile } : {}),
    },
    responseSchema: RESPONSE_SCHEMA,
    validate: (value) => {
      const posts = (value as { posts?: unknown } | null)?.posts
      if (!Array.isArray(posts)) throw new Error('invalid_posts')
      return posts as Array<{ slot?: unknown; text?: unknown; photo?: unknown }>
    },
    model: resolveReserveModel(),
    provider: 'direct',
    effort: 'medium',
    temperature: 1,
    maxOutputTokens: 2048,
    timeoutMs: CALL_TIMEOUT_MS,
  })
  const previousKey = reservePostKey(args.previousText)
  for (const item of items) {
    const text = cleanReservePost(item?.text, args.topic)
    if (text && reservePostKey(text) !== previousKey) return text
  }
  return null
}

/** Letters that mark a language's own script; languages written in Latin letters have none. */
const SCRIPTS: Record<string, RegExp> = {
  ko: /\p{Script=Hangul}/u,
  ja: /[\p{Script=Hiragana}\p{Script=Katakana}]/u,
  zh: /\p{Script=Han}/u,
  ru: /\p{Script=Cyrillic}/u, kk: /\p{Script=Cyrillic}/u, uk: /\p{Script=Cyrillic}/u,
  ar: /\p{Script=Arabic}/u, fa: /\p{Script=Arabic}/u,
  th: /\p{Script=Thai}/u, hi: /\p{Script=Devanagari}/u,
}
const LATIN = /\p{Script=Latin}/u

function scriptOf(language: string): RegExp {
  const base = (canonicalizeSttLanguageCode(language) || language).split('-')[0]
  return SCRIPTS[base] ?? LATIN
}

function writtenIn(text: string, language: string): boolean {
  return scriptOf(language).test(text)
}

/** How many letters of the text are in the language's script. */
function lettersIn(text: string, language: string): number {
  const script = scriptOf(language)
  return Array.from(text).filter((char) => script.test(char)).length
}

/**
 * The language a post is really in. The model now and then writes a learner
 * slot in the person's own language anyway; it was stored as the slot's
 * language (a Japanese post marked "한국어로 씀", with no translation offered,
 * staff 2026-11-24). A post without a single letter of the slot's script is
 * taken to be in the person's own language when it is written in that one.
 */
export function languageOfPost(text: string, planned: string, own: string): string {
  if (planned === own) return planned
  if (!writtenIn(text, planned)) return writtenIn(text, own) ? own : planned
  // A post in their own language quoting a few words of the one they learn
  // (a Taiwanese post about 보고싶다 is Chinese, staff 2026-11-29) is theirs;
  // a learner post with its translation underneath stays the learner's.
  const ownScript = scriptOf(own)
  if (ownScript === scriptOf(planned)) return planned
  return lettersIn(text, own) > 2 * lettersIn(text, planned) ? own : planned
}

function collectGeneratedPosts(
  items: Array<{ slot?: unknown; text?: unknown; photo?: unknown }>,
  slots: Array<{ language: string; photo: ReturnType<typeof pickPostPhoto> | null; photoPlace: string | null; profilePhoto?: boolean; photoBooth?: boolean }>,
  topics: string[],
  seen: Set<string>,
  ownLanguage: string,
): GeneratedReservePost[] {
  const result: GeneratedReservePost[] = []
  const usedSlots = new Set<number>()
  for (const item of items) {
    const slot = typeof item?.slot === 'number' ? item.slot : Number.NaN
    if (!Number.isInteger(slot) || slot < 1 || slot > slots.length || usedSlots.has(slot)) continue
    const text = cleanReservePost(item.text, topics[slot - 1] ?? null)
    if (!text) continue
    const key = reservePostKey(text)
    if (!key || seen.has(key)) continue
    seen.add(key)
    usedSlots.add(slot)
    const plan = slots[slot - 1].photo
    const photo = plan && typeof item.photo === 'string' ? item.photo.replace(/\s+/g, ' ').trim().slice(0, IMAGE_PROMPT_MAX_CHARS) : ''
    result.push({ topic: topics[slot - 1], text, language: languageOfPost(text, slots[slot - 1].language, ownLanguage), imagePrompt: plan && photo ? encodePostPhoto(plan.kind, `${slots[slot - 1].profilePhoto ? PROFILE_PHOTO_MARKER : slots[slot - 1].photoBooth ? PHOTO_BOOTH_MARKER : ''}${photo}`, slots[slot - 1].photoPlace) : null })
  }
  return result
}
