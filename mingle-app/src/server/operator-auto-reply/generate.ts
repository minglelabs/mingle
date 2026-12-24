import { SchemaType, type ResponseSchema } from '@google/generative-ai'
import { prisma } from '@/lib/prisma'
import { zipInterestLanguages } from '@/lib/interest-languages'
import { getSttLanguageDisplayName, sanitizeSttLanguageSelection } from '@/lib/stt-languages'
import { reserveLearnerPlan, reservePosterProfile } from '@/server/operator-post-reserve/generate'
import { generateJson, type GenerateJsonRequest, operatorTextModel } from '@/server/llm/generate-json'
import { isPhotoMessageMetadata } from '@/server/operator-inbox/staff-translate'
import { isWordlessVoiceMessageMetadata } from '@/lib/voice-message'
import { operatorSleepState, type SleepPhase } from './sleep'

/**
 * Writes one chat reply as an operator account when staff did not answer in
 * time. The model sees everything known about the account (its whole profile,
 * the posting voice its posts are written in, its posts and its own recent
 * comments), the public profile and recent posts of the person it is talking
 * to, and the last 30 messages of the room. Nothing here sends
 * anything; `./worker.ts` decides when to call it and sends the result
 * through the same path as a staff reply.
 */
export const AUTO_REPLY_TRANSCRIPT_TURNS = 30
export const AUTO_REPLY_MAX_POSTS = 50
export const AUTO_REPLY_MAX_COMMENTS = 20
export const AUTO_REPLY_MAX_REPLY_CHARS = 600
/** Public posts of the other person the model may look at, newest first. */
export const AUTO_REPLY_MAX_COUNTERPART_POSTS = 10
const POST_MAX_CHARS = 500
const COMMENT_MAX_CHARS = 200
const MESSAGE_MAX_CHARS = 1000
const CALL_TIMEOUT_MS = 30_000

/** The Anthropic API, never the ChatGPT pool: Opus 5.6 through 2027-01-09 (KST), Haiku 5.5 after (operatorTextModel). */
export function resolveAutoReplyModel(env: NodeJS.ProcessEnv = process.env, now: Date = new Date()): string {
  return env.OPERATOR_AUTO_REPLY_MODEL?.trim() || operatorTextModel(now)
}

export type AutoReplyContext = {
  profile: {
    name: string | null
    handle: string | null
    bio: string | null
    age: number | null
    nationality: string | null
    city: string | null
    country: string | null
    /** The language the reply must be written in (primaryLanguages[0]). */
    language: string
    languageName: string
    gender: string | null
    /** ISO country of the persona (nationality shown as the flag). */
    nationalityCountry: string | null
    primaryLanguages: string[]
    /** Languages the persona is learning, with the 1-5 level shown on the profile. */
    learningLanguages: Array<{ language: string; level: number | null }>
    usagePurpose: string | null
    joinedAt: string
  }
  /** How this persona types: the habits its posts are written with. */
  voice: { type: string; length: string; habits: string[]; learner: { language: string; level: string } | null }
  /** The account's own posts, newest first. */
  posts: Array<{ publishedAt: string; text: string }>
  /** Comments the account left on posts, newest first, with the post they answer. */
  comments: Array<{ at: string; text: string; onPost: string }>
  counterpartName: string | null
  /**
   * What the other person shows on their own profile, and their latest public
   * posts: what anyone opening the profile would see. Null when it cannot be read.
   */
  counterpart: {
    name: string | null
    bio: string | null
    age: number | null
    gender: string | null
    nationalityCountry: string | null
    city: string | null
    country: string | null
    primaryLanguages: string[]
    learningLanguages: Array<{ language: string; level: number | null }>
    usagePurpose: string | null
    joinedAt: string
    posts: Array<{ publishedAt: string; text: string }>
  } | null
  /** Oldest first; `me` is the operator account. */
  transcript: Array<{ from: 'me' | 'them'; at: string; text: string }>
  /** The account's own day and time ("Mon 23:40"), null when unknown. */
  localTime?: string | null
  /** Where the account is in its night (`./sleep.ts`); not shown to the model as such. */
  sleepPhase?: SleepPhase
}

function clip(raw: string | null | undefined, max: number): string {
  const text = (raw ?? '').trim()
  const characters = Array.from(text)
  return characters.length > max ? `${characters.slice(0, max).join('')}…` : text
}

export function ageOn(birthDate: Date | null, now: Date): number | null {
  if (!birthDate) return null
  let age = now.getUTCFullYear() - birthDate.getUTCFullYear()
  const beforeBirthday = now.getUTCMonth() < birthDate.getUTCMonth()
    || (now.getUTCMonth() === birthDate.getUTCMonth() && now.getUTCDate() < birthDate.getUTCDate())
  if (beforeBirthday) age -= 1
  return age >= 0 && age < 130 ? age : null
}

/**
 * Everything the model is given for one room, or null when there is nothing
 * to write from (no persona language, or no readable message).
 */
export async function loadAutoReplyContext(args: {
  operatorUserId: string
  sessionKey: string
  now?: Date
}): Promise<AutoReplyContext | null> {
  const now = args.now ?? new Date()
  const operator = await prisma.user.findFirst({
    where: { id: args.operatorUserId, isOperator: true, isDeleted: false },
    select: {
      name: true, handle: true, bio: true, birthDate: true, nationality: true, nationalityCountry: true,
      locationCity: true, locationCountry: true, primaryLanguages: true, gender: true,
      interestLanguages: true, interestLanguageLevels: true, usagePurpose: true, createdAt: true,
      operatorAccount: { select: { personaGender: true, personaCountry: true } },
    },
  })
  if (!operator) return null
  const language = sanitizeSttLanguageSelection(operator.primaryLanguages)[0]
  if (!language) return null

  const [posts, comments, messages] = await Promise.all([
    prisma.post.findMany({
      where: {
        authorId: args.operatorUserId,
        OR: [{ isDeleted: null }, { isDeleted: false }],
        moderationHiddenAt: null,
      },
      orderBy: { publishedAt: 'desc' },
      take: AUTO_REPLY_MAX_POSTS,
      select: { sourceText: true, publishedAt: true },
    }),
    prisma.postComment.findMany({
      where: { authorId: args.operatorUserId, OR: [{ isDeleted: null }, { isDeleted: false }], moderationHiddenAt: null },
      orderBy: { createdAt: 'desc' },
      take: AUTO_REPLY_MAX_COMMENTS,
      select: { sourceText: true, createdAt: true, post: { select: { sourceText: true } } },
    }),
    prisma.appMessage.findMany({
      where: { sessionKey: args.sessionKey, OR: [{ isDeleted: false }, { isDeleted: null }] },
      orderBy: { createdAt: 'desc' },
      take: AUTO_REPLY_TRANSCRIPT_TURNS,
      select: {
        userId: true,
        createdAt: true,
        sourceLanguage: true,
        metadata: true,
        user: { select: { name: true, handle: true } },
        contents: {
          where: { contentType: 'SOURCE', OR: [{ isDeleted: false }, { isDeleted: null }] },
          select: { language: true, text: true },
        },
      },
    }),
  ])

  let counterpartName: string | null = null
  let counterpartId: string | null = null
  const transcript: AutoReplyContext['transcript'] = []
  for (const message of messages.reverse()) {
    if (!message.userId) continue
    const fromOperator = message.userId === args.operatorUserId
    if (!fromOperator && !counterpartName) counterpartName = message.user?.name?.trim() || message.user?.handle || null
    if (!fromOperator) counterpartId = message.userId
    const source = message.contents.find((content) => content.language === message.sourceLanguage) ?? message.contents[0]
    const text = isPhotoMessageMetadata(message.metadata) ? '[photo]' : isWordlessVoiceMessageMetadata(message.metadata) ? '[voice message, you have not heard it]' : clip(source?.text, MESSAGE_MAX_CHARS)
    if (!text) continue
    transcript.push({ from: fromOperator ? 'me' : 'them', at: message.createdAt.toISOString(), text })
  }
  if (transcript.length === 0) return null
  const counterpart = counterpartId ? await loadCounterpart(counterpartId, now) : null
  const sleep = operatorSleepState({
    userId: args.operatorUserId,
    locationCountry: operator.locationCountry,
    personaCountry: operator.operatorAccount?.personaCountry ?? null,
  }, now)

  const gender = operator.operatorAccount?.personaGender ?? operator.gender ?? null
  const learning = zipInterestLanguages(operator.interestLanguages, operator.interestLanguageLevels)
    .map((item) => ({ language: item.code, level: item.level }))
  const poster = reservePosterProfile(args.operatorUserId, gender)
  const learner = reserveLearnerPlan(args.operatorUserId, language, learning)

  return {
    profile: {
      name: operator.name?.trim() || null,
      handle: operator.handle ?? null,
      bio: operator.bio?.trim() || null,
      age: ageOn(operator.birthDate, now),
      nationality: operator.nationality ?? null,
      city: operator.locationCity ?? null,
      country: operator.locationCountry ?? null,
      language,
      languageName: getSttLanguageDisplayName(language, 'en') || language,
      gender,
      nationalityCountry: operator.nationalityCountry ?? operator.operatorAccount?.personaCountry ?? null,
      primaryLanguages: sanitizeSttLanguageSelection(operator.primaryLanguages),
      learningLanguages: learning,
      usagePurpose: operator.usagePurpose ?? null,
      joinedAt: operator.createdAt.toISOString(),
    },
    voice: {
      type: poster.type.brief,
      length: poster.length.brief,
      habits: poster.voice,
      learner: learner.language !== language ? { language: learner.language, level: learner.level.brief } : null,
    },
    comments: comments
      .map((comment) => ({ at: comment.createdAt.toISOString(), text: clip(comment.sourceText, COMMENT_MAX_CHARS), onPost: clip(comment.post?.sourceText, COMMENT_MAX_CHARS) }))
      .filter((comment) => comment.text),
    posts: posts
      .map((post) => ({ publishedAt: post.publishedAt.toISOString(), text: clip(post.sourceText, POST_MAX_CHARS) }))
      .filter((post) => post.text),
    counterpartName,
    counterpart,
    transcript,
    localTime: sleep.localTime,
    sleepPhase: sleep.phase,
  }
}

/** The other person's public profile and latest public posts; null on any failure (the reply does not depend on it). */
async function loadCounterpart(userId: string, now: Date): Promise<AutoReplyContext['counterpart']> {
  try {
    const [user, posts] = await Promise.all([
      prisma.user.findFirst({
        where: { id: userId, isDeleted: false },
        select: {
          name: true, bio: true, birthDate: true, gender: true, nationalityCountry: true,
          locationCity: true, locationCountry: true, primaryLanguages: true,
          interestLanguages: true, interestLanguageLevels: true, usagePurpose: true, createdAt: true,
        },
      }),
      prisma.post.findMany({
        where: {
          authorId: userId,
          visibility: 'public',
          OR: [{ isDeleted: null }, { isDeleted: false }],
          moderationHiddenAt: null,
        },
        orderBy: { publishedAt: 'desc' },
        take: AUTO_REPLY_MAX_COUNTERPART_POSTS,
        select: { sourceText: true, publishedAt: true },
      }),
    ])
    if (!user) return null
    return {
      name: user.name?.trim() || null,
      bio: user.bio?.trim() || null,
      age: ageOn(user.birthDate ?? null, now),
      gender: user.gender ?? null,
      nationalityCountry: user.nationalityCountry ?? null,
      city: user.locationCity ?? null,
      country: user.locationCountry ?? null,
      primaryLanguages: sanitizeSttLanguageSelection(user.primaryLanguages ?? []),
      learningLanguages: zipInterestLanguages(user.interestLanguages ?? [], user.interestLanguageLevels ?? [])
        .map((item) => ({ language: item.code, level: item.level })),
      usagePurpose: user.usagePurpose ?? null,
      joinedAt: (user.createdAt ?? now).toISOString(),
      posts: (posts ?? [])
        .map((post) => ({ publishedAt: post.publishedAt.toISOString(), text: clip(post.sourceText, POST_MAX_CHARS) }))
        .filter((post) => post.text),
    }
  } catch {
    return null
  }
}

export function buildAutoReplyInstructions(context: Pick<AutoReplyContext, 'profile'>): string {
  const { languageName, language } = context.profile
  return [
    'You write the next chat message for one person in a one-to-one conversation on HashChat, a social app where people from different countries chat.',
    'The input JSON has: "profile" (everything known about who you are writing as: name, age, gender, nationality, city, languages and the ones they are learning with their level, bio, why they use the app), "voice" (how this person types: their habits and usual length, and the language they are learning), "posts" (posts this person published, newest first), "comments" (comments they left on other posts, newest first), "counterpartName", "counterpart" (what the other person shows on their own public profile: age, gender, country, languages and the ones they are learning, bio, when they joined, and their latest public posts; may be null), and "transcript" (the conversation so far, oldest first; "me" is the person you write as, "them" is the other person).',
    '"them" may have sent several messages in a row since "me" last wrote: answer them together in ONE natural message, the way a person replies to a burst of texts. Do not answer each message one by one, and you do not have to respond to every point.',
    '"localTime" is the day and time where you are now: let it shape the reply the way it would for a person (a morning, a lunch break, a late night), without stating the time.',
    'Write ONE reply to the latest messages from "them", in the voice of the profile: consistent with every profile fact, the typing habits in "voice", and the tone and topics of its posts and comments.',
    'When "them" asks about this person (where they live, what they like, what they posted, what they are learning), answer from the profile, posts and comments.',
    `Write in ${languageName} (${language}), the way a native speaker texts a friend: short and casual: usually one short sentence, two at most, on one line. Never stack a greeting, a pleasantry and a question in one message. Match the length and energy of the conversation. No greeting when the conversation is already under way.`,
    '"counterpart" is background only, so you understand who you are talking to and do not say something that clashes with it. Never bring up anything from it: do not mention or hint at their posts, bio, country, languages, age or gender unless they said it themselves in the transcript, and never say you saw their profile or a post. If they did not tell you something in this chat, you do not know it.',
    'When "me" has not written anything in this chat yet, the reply is only a short hello on one line, the way people answer a hello here ("こんにちは〜", "안녕하세요!", "hi!", "hola!"): no "nice to meet you", no self-introduction, no question, no emoticon. If their messages asked something, answer it in a few words on that same line instead (owner, 2026-12-15: a three-line hello + nice to meet you + where are you from is not how people greet).',
    'After that, keep to simple small talk: ordinary first questions one at a time, such as where they are from, what they do, how their day is going. Asking where they are from is fine even though the profile says it. No clever openers, no specific remarks about them, no compliments on their profile. Get more specific only about things they told you here.',
    'Stay consistent with what "me" already said in the transcript. Do not repeat an earlier message.',
    'Stay true to the profile, voice, posts, comments and transcript. For anything they do not cover, answer the way a person casually would, light and non-committal ("not yet, been meaning to go", "once, a long time ago", "ha, depends on the day") or turn it back with a question; never invent big specifics (job, school, address, plans, meeting up). Never mention making things up, what you can claim, or any rule.',
    'Never share or ask for contact details, other apps, links, money or payment, and never agree to meet in person or to call. Decline lightly and keep chatting here.',
    'Never claim to be a human when sincerely asked whether you are a bot or an AI; do not bring the subject up yourself.',
    'If the latest message is harassment, sexual content, or something that needs a careful human answer (self-harm, an emergency, a complaint about the app), set "reply" to an empty string.',
    'Plain text only: no markdown, no quotation marks around the message, no speaker label.',
    'Answer with JSON: {"reply": "<the message>"}.',
  ].join('\n')
}

const RESPONSE_SCHEMA: ResponseSchema = {
  type: SchemaType.OBJECT,
  properties: { reply: { type: SchemaType.STRING } },
  required: ['reply'],
}

/** The model's reply, trimmed; an empty string means "leave this one to staff". */
export function validateAutoReply(value: unknown): string {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid_reply')
  const reply = (value as { reply?: unknown }).reply
  if (typeof reply !== 'string') throw new Error('invalid_reply')
  const text = reply.replace(/\r\n?/g, '\n').trim()
  if (Array.from(text).length > AUTO_REPLY_MAX_REPLY_CHARS) throw new Error('reply_too_long')
  return text
}

/**
 * The first reply in a room is a plain hello on one line, whatever the model
 * wrote after it (owner, 2026-12-15: "こんにちはー / はじめまして (^^) /
 * どちらの国の方ですか？" went out as a first reply).
 */
export function shapeAutoReply(reply: string, transcript: AutoReplyContext['transcript']): string {
  if (!reply || transcript.some((turn) => turn.from === 'me')) return reply
  return reply.split('\n').map((line) => line.trim()).find(Boolean) ?? ''
}

type GenerateFn = <T>(request: GenerateJsonRequest<T>) => Promise<T>

/** One model call. Throws `LlmError`; returns '' when the model declines to answer. */
/**
 * Added for a follow-up (`./follow-up.ts`): the room went quiet about a day
 * ago and this person writes first, the way a friend texts the next day.
 */
export const FOLLOW_UP_INSTRUCTION = [
  'This time nobody is waiting for an answer: the chat went quiet about a day ago, and this person writes first to pick it up again, the way a friend texts the next day.',
  'If the latest message is from "them" and went unanswered, answer it now, briefly and naturally, as a late reply. Otherwise write one short casual message: a light question about something they said in the transcript, or a tiny update from your own day that invites an answer.',
  'One short line. Never say you noticed they were quiet, never apologize for being late, no "hi again", no greeting.',
].join('\n')

/**
 * Bedtime and morning (owner, 2026-12-21: "잘 시간이 되면 나 자야 돼, 잘 자 …
 * 천천히 마무리 짓는 그 경험"). Added by where the account is in its night.
 */
export const WIND_DOWN_INSTRUCTION = 'It is getting late where you are and you go to bed within the hour. Begin to wind the chat down gently: answer, but start no new topic; you may mention getting sleepy, the way people do before saying good night.'
export const GOOD_NIGHT_INSTRUCTION = 'It is your bedtime. Close the chat warmly in one short line: say you are going to sleep now and wish them good night, in your own words. If "me" already said good night in the transcript, keep it to a tiny last goodbye.'
export const SLEPT_ON_INSTRUCTION = 'You were asleep when they wrote, and it is now your morning. Reply the way you would on waking up and seeing it: you may say briefly that you fell asleep, but no long apology.'

export function sleepInstruction(phase: SleepPhase | undefined, sleptOn: boolean): string | null {
  if (sleptOn) return SLEPT_ON_INSTRUCTION
  if (phase === 'good_night') return GOOD_NIGHT_INSTRUCTION
  if (phase === 'winding_down') return WIND_DOWN_INSTRUCTION
  return null
}

export async function generateAutoReply(context: AutoReplyContext, deps: { generate?: GenerateFn; model?: string; followUp?: boolean; sleptOn?: boolean } = {}): Promise<string> {
  const generate = deps.generate ?? generateJson
  const { sleepPhase, ...input } = context
  const instructions = [
    buildAutoReplyInstructions(context),
    deps.followUp ? FOLLOW_UP_INSTRUCTION : null,
    deps.followUp ? null : sleepInstruction(sleepPhase, deps.sleptOn === true),
  ].filter(Boolean).join('\n')
  return generate({
    instructions,
    input,
    responseSchema: RESPONSE_SCHEMA,
    validate: (value: unknown) => shapeAutoReply(validateAutoReply(value), context.transcript),
    model: deps.model ?? resolveAutoReplyModel(),
    provider: 'direct',
    temperature: 0.8,
    maxOutputTokens: 512,
    timeoutMs: CALL_TIMEOUT_MS,
  })
}
